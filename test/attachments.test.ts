import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { api, json, shopWithStaff } from "./helpers";

let orderId = "";

async function ready() {
  const s = await shopWithStaff();
  if (!orderId) {
    const cust = await json<{ id: string }>(await api("/api/customers", { cookie: s.staff, body: { name: "File Sample" } }));
    const order = await json<{ id: string }>(
      await api("/api/orders", { cookie: s.staff, body: { customer_id: cust.id, product_type: "Flat marker", total_cents: 90000 } }),
    );
    orderId = order.id;
  }
  return s;
}

function form(bytes: Uint8Array, type: string, name: string) {
  const fd = new FormData();
  fd.append("file", new File([bytes], name, { type }));
  return fd;
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5]);

describe("attachments", () => {
  let attachmentId = "";

  it("uploads a proof image and downloads the same bytes", async () => {
    const { staff } = await ready();
    const res = await api(`/api/orders/${orderId}/attachments`, { cookie: staff, body: form(PNG, "image/png", "proof v1 (final).png") });
    expect(res.status).toBe(201);
    const a = await json<{ id: string; filename: string }>(res);
    attachmentId = a.id;
    expect(a.filename).toBe("proof v1 (final).png");

    const dl = await api(`/api/attachments/${a.id}`, { cookie: staff });
    expect(dl.status).toBe(200);
    expect(dl.headers.get("content-type")).toBe("image/png");
    expect(dl.headers.get("content-disposition")).toContain("inline");
    expect(new Uint8Array(await dl.arrayBuffer())).toEqual(PNG);

    const row = await env.DB.prepare("SELECT r2_key FROM attachments WHERE id = ?").bind(a.id).first<{ r2_key: string }>();
    expect(row?.r2_key).toMatch(new RegExp(`^orders/${orderId}/[0-9a-f-]{36}-proof-v1-final-.png$`));

    const page = await json<{ attachments: { id: string }[]; activity: { kind: string; new_value: string }[] }>(
      await api(`/api/orders/${orderId}`, { cookie: staff }),
    );
    expect(page.attachments.map((x) => x.id)).toContain(a.id);
    expect(page.activity[0]).toMatchObject({ kind: "attachment", new_value: "proof v1 (final).png" });
  });

  it("accepts a PDF", async () => {
    const { staff } = await ready();
    const res = await api(`/api/orders/${orderId}/attachments`, {
      cookie: staff,
      body: form(new TextEncoder().encode("%PDF-1.4 sample"), "application/pdf", "signed-form.pdf"),
    });
    expect(res.status).toBe(201);
  });

  it("refuses other file types with 415", async () => {
    const { staff } = await ready();
    const res = await api(`/api/orders/${orderId}/attachments`, { cookie: staff, body: form(new Uint8Array([1]), "application/zip", "a.zip") });
    expect(res.status).toBe(415);
  });

  it("refuses files over 20 MB with 413", async () => {
    const { staff } = await ready();
    const big = new Uint8Array(20 * 1024 * 1024 + 1);
    const res = await api(`/api/orders/${orderId}/attachments`, { cookie: staff, body: form(big, "image/jpeg", "huge.jpg") });
    expect(res.status).toBe(413);
    expect((await json<{ error: string }>(res)).error).toBe("File is over 20 MB");
  });

  it("needs a login to download", async () => {
    await ready();
    expect((await api(`/api/attachments/${attachmentId}`)).status).toBe(401);
  });

  it("only the owner deletes an attachment, softly, and can restore it", async () => {
    const { staff, owner } = await ready();
    expect((await api(`/api/attachments/${attachmentId}`, { method: "DELETE", cookie: staff })).status).toBe(403);
    expect((await api(`/api/attachments/${attachmentId}`, { method: "DELETE", cookie: owner })).status).toBe(200);
    const page = await json<{ attachments: { id: string }[] }>(await api(`/api/orders/${orderId}`, { cookie: staff }));
    expect(page.attachments.map((x) => x.id)).not.toContain(attachmentId);
    expect((await api(`/api/attachments/${attachmentId}`, { cookie: staff })).status).toBe(404);
    // the file itself is kept
    const row = await env.DB.prepare("SELECT r2_key FROM attachments WHERE id = ?").bind(attachmentId).first<{ r2_key: string }>();
    expect(await env.FILES.get(row!.r2_key)).not.toBeNull();
    expect((await api(`/api/attachments/${attachmentId}/restore`, { method: "POST", cookie: owner })).status).toBe(200);
    expect((await api(`/api/attachments/${attachmentId}`, { cookie: staff })).status).toBe(200);
  });
});
