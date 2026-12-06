import { Hono } from "hono";
import { BACKUP_FORMAT, BACKUP_TABLES, checkBackupData, NotABackupError } from "../../shared/backup";
import versionInfo from "../../version.json";
import { requireOwner, requireUser } from "../middleware";
import type { AppEnv } from "../types";
import { readJson } from "../validate";
import { MAX_FILE_BYTES } from "./attachments";

// Owner only. The browser builds the .zip from these pieces (see shared/backup.ts).
const backup = new Hono<AppEnv>();
backup.use("/backup/*", requireUser, requireOwner);
backup.use("/restore", requireUser, requireOwner);
backup.use("/restore/*", requireUser, requireOwner);

backup.get("/backup/data", async (c) => {
  const db = c.env.DB;
  const tables: Record<string, unknown[]> = {};
  for (const t of BACKUP_TABLES) {
    tables[t] = (await db.prepare(`SELECT * FROM "${t}" ORDER BY rowid`).all()).results;
  }
  return c.json({ format: BACKUP_FORMAT, version: versionInfo.version, exportedAt: new Date().toISOString(), tables });
});

backup.get("/backup/file/:id", async (c) => {
  const row = await c.env.DB.prepare("SELECT r2_key, content_type FROM attachments WHERE id = ?")
    .bind(c.req.param("id"))
    .first<{ r2_key: string; content_type: string }>();
  if (!row) return c.json({ error: "That file wasn't found." }, 404);
  const body = await c.env.FILES.get(row.r2_key, "stream");
  if (!body) return c.json({ error: "That file is missing from storage." }, 404);
  return new Response(body, { headers: { "content-type": "application/octet-stream" } });
});

// Rows go in as JSON chunks (one bound value each), which keeps every
// statement well inside D1's limits, then the whole restore runs as one
// transaction: it either all happens or none of it does.
const CHUNK_CHARS = 400_000;

function chunkRows(rows: Record<string, unknown>[]): string[] {
  const chunks: string[] = [];
  let current: string[] = [];
  let size = 0;
  for (const r of rows) {
    const s = JSON.stringify(r);
    if (size + s.length > CHUNK_CHARS && current.length) {
      chunks.push(`[${current.join(",")}]`);
      current = [];
      size = 0;
    }
    current.push(s);
    size += s.length + 1;
  }
  if (current.length) chunks.push(`[${current.join(",")}]`);
  return chunks;
}

function checkRows(rows: unknown[]): Record<string, unknown>[] {
  for (const r of rows) {
    if (!r || typeof r !== "object" || Array.isArray(r)) throw new NotABackupError();
    for (const v of Object.values(r)) {
      if (v !== null && !["string", "number", "boolean"].includes(typeof v)) throw new NotABackupError();
    }
  }
  return rows as Record<string, unknown>[];
}

backup.post("/restore", async (c) => {
  const db = c.env.DB;
  const body = await readJson(c);
  let data;
  try {
    data = checkBackupData(body.data);
  } catch (e) {
    if (e instanceof NotABackupError) return c.json({ error: e.message }, 400);
    throw e;
  }
  const users = data.tables.users as { role?: string }[];
  if (!users.some((u) => u.role === "owner")) {
    return c.json({ error: "That backup has no owner login, so it can't be restored." }, 400);
  }

  if ((await needsConfirm(db)) && body.confirm !== "REPLACE") return c.json({ error: CONFIRM_MESSAGE }, 409);

  const statements: D1PreparedStatement[] = [];
  for (const t of [...BACKUP_TABLES].reverse()) statements.push(db.prepare(`DELETE FROM "${t}"`));
  statements.push(db.prepare("DELETE FROM sessions"));
  for (const t of BACKUP_TABLES) {
    const rows = checkRows(data.tables[t]);
    if (!rows.length) continue;
    // Column names come from the database itself, never from the file.
    const { results: cols } = await db.prepare(`PRAGMA table_info("${t}")`).all<{ name: string; dflt_value: string | null }>();
    const names = cols.map((col) => `"${col.name}"`).join(", ");
    // A backup from an older version may lack newer columns: use their defaults.
    const values = cols
      .map((col) =>
        col.dflt_value === null
          ? `json_extract(value, '$."${col.name}"')`
          : `CASE WHEN json_type(value, '$."${col.name}"') IS NULL THEN ${col.dflt_value} ELSE json_extract(value, '$."${col.name}"') END`,
      )
      .join(", ");
    for (const chunk of chunkRows(rows)) {
      statements.push(db.prepare(`INSERT INTO "${t}" (${names}) SELECT ${values} FROM json_each(?)`).bind(chunk));
    }
  }
  try {
    await db.batch(statements);
  } catch (e) {
    console.error(e);
    return c.json({ error: "That backup couldn't be loaded. Nothing was changed." }, 400);
  }
  const fileCount = (data.tables.attachments as unknown[]).length;
  return c.json({ ok: true, files: fileCount });
});

// Restore order (the browser does this): 1) /restore/check, 2) upload every
// file with /restore/file, 3) /restore with the data, which logs everyone out.
// Files go first because step 3 ends the owner's session.

async function needsConfirm(db: D1Database): Promise<boolean> {
  const row = await db
    .prepare("SELECT (SELECT COUNT(*) FROM customers) + (SELECT COUNT(*) FROM orders) AS n")
    .first<{ n: number }>();
  return (row?.n ?? 0) > 0;
}

const CONFIRM_MESSAGE =
  "This shop already has customers or orders. Restoring replaces all of them. Type REPLACE to confirm.";

backup.post("/restore/check", async (c) => {
  const body = await readJson(c);
  if ((await needsConfirm(c.env.DB)) && body.confirm !== "REPLACE") return c.json({ error: CONFIRM_MESSAGE }, 409);
  return c.json({ ok: true });
});

const FILE_KEY = /^orders\/[0-9a-f-]{36}\/[0-9a-f-]{36}-[A-Za-z0-9._-]{1,80}$/;

backup.put("/restore/file", async (c) => {
  const key = c.req.query("key") ?? "";
  if (!FILE_KEY.test(key)) return c.json({ error: "That file name isn't from a backup." }, 400);
  const bytes = await c.req.arrayBuffer();
  if (bytes.byteLength > MAX_FILE_BYTES) return c.json({ error: "File is over 20 MB" }, 413);
  // Already saved by an earlier, unfinished restore? Skip it: the free plan
  // allows only 1,000 file saves a day, so a big restore may take two days.
  const existing = await c.env.FILES.get(key, "arrayBuffer");
  if (existing && existing.byteLength === bytes.byteLength) return c.json({ ok: true, skipped: true });
  try {
    await c.env.FILES.put(key, bytes);
  } catch (e) {
    if (/limit/i.test(String((e as Error)?.message))) {
      return c.json(
        {
          error:
            "Cloudflare's free plan saves up to 1,000 files a day, and today's are used up. Run the restore again tomorrow with the same file: files already saved are skipped.",
        },
        429,
      );
    }
    throw e;
  }
  return c.json({ ok: true });
});

export default backup;
