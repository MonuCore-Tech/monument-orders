import { applyD1Migrations, env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

// Data-safety rule: no migration may lose a shop's data.
// For every point in the migration history, we build the database up to that
// point, put one row in every table, apply the remaining migrations, and check
// every row is still there.

const SKIP = /^(sqlite_|_cf_|d1_migrations)/;

async function tableNames(): Promise<string[]> {
  const { results } = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
  ).all<{ name: string }>();
  return results.map((r) => r.name).filter((n) => !SKIP.test(n));
}

async function wipeDatabase() {
  const { results } = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
  ).all<{ name: string }>();
  for (const { name } of results) {
    await env.DB.prepare(`DROP TABLE IF EXISTS "${name}"`).run();
  }
}

type Column = { name: string; type: string; notnull: number; pk: number };

async function insertOneRow(table: string, seq: number) {
  const { results: cols } = await env.DB.prepare(`PRAGMA table_info("${table}")`).all<Column>();
  const names = cols.map((c) => `"${c.name}"`).join(", ");
  const values = cols.map((c) => (/INT/i.test(c.type) ? seq : `${table}-${c.name}-${seq}`));
  await env.DB.prepare(
    `INSERT INTO "${table}" (${names}) VALUES (${cols.map(() => "?").join(", ")})`,
  )
    .bind(...values)
    .run();
}

async function countRows(table: string): Promise<number> {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).first<{ n: number }>();
  return row?.n ?? 0;
}

describe("migrations", () => {
  const migrations = env.TEST_MIGRATIONS;

  it("there is at least one migration", () => {
    expect(migrations.length).toBeGreaterThan(0);
  });

  it("no migration drops a table without first copying its rows", () => {
    for (const m of migrations) {
      const sql = m.queries.join("\n");
      if (/DROP\s+TABLE/i.test(sql)) {
        expect(sql, `${m.name} drops a table without copying rows`).toMatch(
          /INSERT\s+INTO[\s\S]+?SELECT[\s\S]+?FROM/i,
        );
      }
    }
  });

  for (let k = 1; k <= migrations.length; k++) {
    it(`rows written after migration ${k} survive every later migration`, async () => {
      await wipeDatabase();
      await applyD1Migrations(env.DB, migrations.slice(0, k));
      const tables = await tableNames();
      expect(tables.length).toBeGreaterThan(0);
      for (const [i, t] of tables.entries()) await insertOneRow(t, i + 1);
      const before = Object.fromEntries(await Promise.all(tables.map(async (t) => [t, await countRows(t)])));

      await applyD1Migrations(env.DB, migrations); // the rest (and nothing twice)
      await applyD1Migrations(env.DB, migrations); // re-running is a no-op

      for (const t of tables) expect(await countRows(t), `rows in ${t}`).toBe(before[t]);
    });
  }

  it("has every table the app needs", async () => {
    await wipeDatabase();
    await applyD1Migrations(env.DB, migrations);
    const tables = await tableNames();
    for (const t of [
      "shop", "users", "sessions", "login_attempts", "customers", "deceased",
      "order_counters", "orders", "payments", "attachments", "activity",
    ]) {
      expect(tables).toContain(t);
    }
  });
});
