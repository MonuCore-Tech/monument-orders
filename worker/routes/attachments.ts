import { Hono } from "hono";
import { activityStatement } from "../activity";
import { requireOwner, requireUser } from "../middleware";
import { newId, now, type AppEnv } from "../types";

// Proof images, photos and signed forms. Files live in Workers KV (binding
// FILES); the attachments table keeps the name, type and storage key.

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
const TOO_BIG = "File is over 20 MB";

/** Images (except SVG, which can carry scripts) and PDFs. */
export function allowedType(type: string): boolean {
  const t = type.toLowerCase();
  if (t === "application/pdf") return true;
  return t.startsWith("image/") && !t.includes("svg");
}

export function safeFilename(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[-.]+/, "");
  return (cleaned || "file").slice(-80);
}

export const orderAttachments = new Hono<AppEnv>();
orderAttachments.use("*", requireUser);

orderAttachments.post("/:id/attachments", async (c) => {
  const db = c.env.DB;
  const orderId = c.req.param("id");
  const order = await db.prepare("SELECT id FROM orders WHERE id = ? AND deleted_at IS NULL").bind(orderId).first();
  if (!order) return c.json({ error: "That order wasn't found." }, 404);

  // Refuse obviously oversized uploads before reading them.
  const declared = Number(c.req.header("content-length") ?? 0);
  if (declared > MAX_FILE_BYTES + 64 * 1024) return c.json({ error: TOO_BIG }, 413);

  let file: File | null = null;
  try {
    const form = await c.req.formData();
    const f = form.get("file");
    if (f && typeof f !== "string") file = f;
  } catch {
    file = null;
  }
  if (!file) return c.json({ error: "Choose a file to upload." }, 400);
  if (file.size > MAX_FILE_BYTES) return c.json({ error: TOO_BIG }, 413);
  if (!allowedType(file.type)) return c.json({ error: "Only pictures and PDF files can be added." }, 415);

  const id = newId();
  const filename = file.name.slice(0, 200) || "file";
  const key = `orders/${orderId}/${newId()}-${safeFilename(filename)}`;
  const user = c.get("user");
  await c.env.FILES.put(key, await file.arrayBuffer(), { metadata: { contentType: file.type } });
  const at = now();
  await db.batch([
    db
      .prepare(
        `INSERT INTO attachments (id, order_id, r2_key, filename, content_type, size_bytes, uploaded_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(id, orderId, key, filename, file.type, file.size, user.id, at),
    activityStatement(db, { orderId, userId: user.id, kind: "attachment", field: "added", newValue: filename }, at),
  ]);
  return c.json({ id, filename, content_type: file.type, size_bytes: file.size }, 201);
});

export const attachments = new Hono<AppEnv>();
attachments.use("*", requireUser);

type AttachmentRow = { id: string; order_id: string; r2_key: string; filename: string; content_type: string; deleted_at: string | null };

attachments.get("/:id", async (c) => {
  const row = await c.env.DB.prepare(
    `SELECT a.* FROM attachments a JOIN orders o ON o.id = a.order_id
      WHERE a.id = ? AND a.deleted_at IS NULL AND (o.deleted_at IS NULL OR ? = 'owner')`,
  )
    .bind(c.req.param("id"), c.get("user").role)
    .first<AttachmentRow>();
  if (!row) return c.json({ error: "That file wasn't found." }, 404);
  const body = await c.env.FILES.get(row.r2_key, "stream");
  if (!body) return c.json({ error: "That file is missing from storage." }, 404);
  return new Response(body, {
    headers: {
      "content-type": allowedType(row.content_type) ? row.content_type : "application/octet-stream",
      "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(row.filename)}`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox",
    },
  });
});

attachments.delete("/:id", requireOwner, async (c) => {
  const db = c.env.DB;
  const row = await db.prepare("SELECT * FROM attachments WHERE id = ? AND deleted_at IS NULL").bind(c.req.param("id")).first<AttachmentRow>();
  if (!row) return c.json({ error: "That file wasn't found." }, 404);
  const at = now();
  // Soft delete: hidden from the order, but the file is kept and can be restored.
  await db.batch([
    db.prepare("UPDATE attachments SET deleted_at = ? WHERE id = ?").bind(at, row.id),
    activityStatement(db, { orderId: row.order_id, userId: c.get("user").id, kind: "attachment", field: "deleted", oldValue: row.filename }, at),
  ]);
  return c.json({ ok: true });
});

attachments.post("/:id/restore", requireOwner, async (c) => {
  const db = c.env.DB;
  const row = await db.prepare("SELECT * FROM attachments WHERE id = ? AND deleted_at IS NOT NULL").bind(c.req.param("id")).first<AttachmentRow>();
  if (!row) return c.json({ error: "That file wasn't found in the deleted list." }, 404);
  const at = now();
  await db.batch([
    db.prepare("UPDATE attachments SET deleted_at = NULL WHERE id = ?").bind(row.id),
    activityStatement(db, { orderId: row.order_id, userId: c.get("user").id, kind: "attachment", field: "restored", newValue: row.filename }, at),
  ]);
  return c.json({ ok: true });
});
