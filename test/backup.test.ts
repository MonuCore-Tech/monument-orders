import { version as CURRENT } from "../version.json";
import { env, SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { BACKUP_TABLES, backupFilename, buildBackupZip, readBackupZip, type BackupData } from "../shared/backup";
import { api, json, login, shopWithStaff } from "./helpers";

async function snapshot() {
  const out: Record<string, unknown[]> = {};
  for (const t of BACKUP_TABLES) {
    out[t] = (await env.DB.prepare(`SELECT * FROM "${t}" ORDER BY rowid`).all()).results;
  }
  return out;
}

/** Does what the Backup screen does in the browser: fetch data + files, zip them. */
async function downloadBackup(owner: string): Promise<Uint8Array> {
  const res = await api("/api/backup/data", { cookie: owner });
  expect(res.status).toBe(200);
  const data = await json<BackupData>(res);
  const files = [];
  for (const a of data.tables.attachments as { id: string; r2_key: string }[]) {
    const f = await api(`/api/backup/file/${a.id}`, { cookie: owner });
    expect(f.status).toBe(200);
    files.push({ key: a.r2_key, bytes: new Uint8Array(await f.arrayBuffer()) });
  }
  return buildBackupZip(data, files);
}

/** Does what the Restore button does in the browser: check, upload files, then load the data. */
async function restoreBackup(owner: string, zip: Uint8Array, confirm?: string) {
  const { data, files } = readBackupZip(zip);
  const check = await api("/api/restore/check", { cookie: owner, body: { confirm } });
  if (check.status !== 200) return check;
  for (const [key, bytes] of files) {
    const up = await SELF.fetch(`http://shop.test/api/restore/file?key=${encodeURIComponent(key)}`, {
      method: "PUT",
      headers: { cookie: owner, "content-type": "application/octet-stream" },
      body: bytes,
    });
    expect(up.status).toBe(200);
  }
  return api("/api/restore", { cookie: owner, body: { confirm, data } });
}

const PDF = new TextEncoder().encode("%PDF-1.4 signed cemetery form");

describe("backup and restore", () => {
  let zip: Uint8Array;
  let before: Record<string, unknown[]>;

  it("names the file by date", () => {
    expect(backupFilename(new Date("2026-12-06T15:00:00Z"))).toBe("monument-orders-backup-2026-12-06.zip");
  });

  it("only the owner can download a backup", async () => {
    const { staff } = await shopWithStaff();
    expect((await api("/api/backup/data", { cookie: staff })).status).toBe(403);
    expect((await api("/api/restore", { cookie: staff, body: { confirm: "REPLACE", data: {} } })).status).toBe(403);
  });

  it("backs up every row and file", async () => {
    const { owner, staff } = await shopWithStaff();
    const cust = await json<{ id: string }>(
      await api("/api/customers", { cookie: staff, body: { name: "Backup Sample", phone: "555-0101", deceased: [{ name: "Ann Sample", cemetery_name: "Hillside" }] } }),
    );
    const order = await json<{ id: string }>(
      await api("/api/orders", { cookie: staff, body: { customer_id: cust.id, product_type: "Bench", total_cents: 250000 } }),
    );
    await api(`/api/orders/${order.id}/payments`, { cookie: staff, body: { paid_on: "2026-12-06", amount_cents: 50000, method: "check", is_deposit: true } });
    await api(`/api/orders/${order.id}`, { method: "PATCH", cookie: staff, body: { status: "design" } });
    const fd = new FormData();
    fd.append("file", new File([PDF], "form.pdf", { type: "application/pdf" }));
    await api(`/api/orders/${order.id}/attachments`, { cookie: staff, body: fd });

    before = await snapshot();
    zip = await downloadBackup(owner);
    const { data, files } = readBackupZip(zip);
    expect(data.format).toBe(1);
    expect(data.version).toBe(CURRENT);
    expect(Object.keys(data.tables).sort()).toEqual([...BACKUP_TABLES].sort());
    expect(data.tables).not.toHaveProperty("sessions");
    expect(data.tables).not.toHaveProperty("login_attempts");
    expect(files.size).toBe(1);
    expect([...files.values()][0]).toEqual(PDF);
  });

  it("refuses to restore over a shop with data unless told REPLACE", async () => {
    const { owner } = await shopWithStaff();
    const res = await restoreBackup(owner, zip);
    expect(res.status).toBe(409);
  });

  it("refuses a file key that didn't come from a backup", async () => {
    const { owner } = await shopWithStaff();
    const res = await SELF.fetch("http://shop.test/api/restore/file?key=../../etc", { method: "PUT", headers: { cookie: owner }, body: "x" });
    expect(res.status).toBe(400);
  });

  it("refuses a file that isn't a backup", async () => {
    const { owner } = await shopWithStaff();
    expect((await api("/api/restore", { cookie: owner, body: { confirm: "REPLACE", data: { format: 99, tables: {} } } })).status).toBe(400);
    expect(() => readBackupZip(new Uint8Array([1, 2, 3]))).toThrow();
  });

  it("restore after changes and a wiped file gives back identical rows and file bytes", async () => {
    const { owner, staff } = await shopWithStaff();
    // Make changes after the backup: a new customer, an edited order, a lost file.
    await api("/api/customers", { cookie: staff, body: { name: "After Backup Sample" } });
    const orderId = (before.orders[0] as { id: string }).id;
    await api(`/api/orders/${orderId}`, { method: "PATCH", cookie: staff, body: { status: "complete", total_cents: 1 } });
    const key = (before.attachments[0] as { r2_key: string }).r2_key;
    await env.FILES.delete(key);

    const res = await restoreBackup(owner, zip, "REPLACE");
    expect(res.status).toBe(200);
    expect(await snapshot()).toEqual(before);
    expect(new Uint8Array((await env.FILES.get(key, "arrayBuffer"))!)).toEqual(PDF);
    // Sessions are cleared by a restore: everyone logs in again.
    expect((await api("/api/me", { cookie: owner })).status).toBe(401);
  });

  it("restores into an empty shop without asking (moving from local to cloud)", async () => {
    // Empty the shop's work but keep logins, like a freshly set-up cloud shop.
    for (const t of ["customers", "deceased", "orders", "payments", "attachments", "activity", "order_counters"]) {
      await env.DB.prepare(`DELETE FROM "${t}"`).run();
    }
    const res = await api("/api/login", { body: { email: "owner@example.com", password: "owner-pass-123" } });
    const owner = /mo_session=[^;]*/.exec(res.headers.get("set-cookie") ?? "")![0];
    const r = await restoreBackup(owner, zip);
    expect(r.status).toBe(200);
    expect(await snapshot()).toEqual(before);
  });
});

describe("backup routes don't leak onto other paths", () => {
  it("an unknown API path is a plain 404", async () => {
    expect((await api("/api/no-such-thing")).status).toBe(404);
  });
});

describe("restoring a backup from an older version", () => {
  it("fills columns the old backup didn't have with their defaults", async () => {
    // Earlier restores ended every session, so log in again.
    const owner = await login("owner@example.com", "owner-pass-123");
    const staff = owner;
    const cust = await json<{ id: string }>(await api("/api/customers", { cookie: staff, body: { name: "Old Format Sample" } }));
    await api("/api/orders", { cookie: staff, body: { customer_id: cust.id, product_type: "Vase", total_cents: 5000 } });
    const data = await json<BackupData>(await api("/api/backup/data", { cookie: owner }));
    for (const o of data.tables.orders) delete o.cemetery_approval; // pretend this column came later
    const res = await api("/api/restore", { cookie: owner, body: { confirm: "REPLACE", data } });
    expect(res.status).toBe(200);
    const rows = (await env.DB.prepare("SELECT DISTINCT cemetery_approval AS a FROM orders").all<{ a: string }>()).results;
    expect(rows).toEqual([{ a: "not_needed" }]);
  });

  it("skips a file that's already saved (a restore finished on a second day)", async () => {
    const res = await api("/api/login", { body: { email: "owner@example.com", password: "owner-pass-123" } });
    const owner = /mo_session=[^;]*/.exec(res.headers.get("set-cookie") ?? "")![0];
    const key = "orders/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222-x.pdf";
    const put = () =>
      SELF.fetch(`http://shop.test/api/restore/file?key=${encodeURIComponent(key)}`, { method: "PUT", headers: { cookie: owner }, body: "same bytes" });
    expect(await (await put()).json()).toEqual({ ok: true });
    expect(await (await put()).json()).toEqual({ ok: true, skipped: true });
  });
});
