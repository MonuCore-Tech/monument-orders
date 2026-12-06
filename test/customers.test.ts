import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { api, json, shopWithStaff } from "./helpers";

type Customer = { id: string; name: string; phone: string | null };

async function addCustomer(cookie: string, body: Record<string, unknown>) {
  const res = await api("/api/customers", { cookie, body });
  expect(res.status).toBe(201);
  return json<{ id: string }>(res);
}

describe("customers", () => {
  it("adds a customer with a deceased person and cemetery", async () => {
    const { staff } = await shopWithStaff();
    const { id } = await addCustomer(staff, {
      name: "Mary Sample",
      phone: "(555) 010-1234",
      email: "mary@example.com",
      address: "1 Main St, Sampletown",
      deceased: [
        { name: "John Sample", birth_date: "1940-03-01", death_date: "2026-11-20", cemetery_name: "Hillside", cemetery_city: "Sampletown", cemetery_section_lot: "B-12" },
      ],
    });
    const page = await json<{ customer: Customer; deceased: Record<string, string>[]; orders: unknown[] }>(
      await api(`/api/customers/${id}`, { cookie: staff }),
    );
    expect(page.customer.name).toBe("Mary Sample");
    expect(page.deceased).toHaveLength(1);
    expect(page.deceased[0]).toMatchObject({ name: "John Sample", cemetery_name: "Hillside", cemetery_section_lot: "B-12" });
    expect(page.orders).toEqual([]);
  });

  it("requires a name", async () => {
    const { staff } = await shopWithStaff();
    expect((await api("/api/customers", { cookie: staff, body: { name: "  " } })).status).toBe(400);
  });

  it("finds a customer by phone no matter how it's typed", async () => {
    const { staff } = await shopWithStaff();
    for (const q of ["555.010.1234", "5550101234", "010-1234", "(555) 010"]) {
      const list = await json<Customer[]>(await api(`/api/customers?q=${encodeURIComponent(q)}`, { cookie: staff }));
      expect(list.map((c) => c.name), q).toContain("Mary Sample");
    }
  });

  it("finds a customer by name, any case, and by the deceased person's name", async () => {
    const { staff } = await shopWithStaff();
    await addCustomer(staff, { name: "Robert Example" });
    const byName = await json<Customer[]>(await api("/api/customers?q=mary", { cookie: staff }));
    expect(byName.map((c) => c.name)).toEqual(["Mary Sample"]);
    const byDeceased = await json<Customer[]>(await api("/api/customers?q=john", { cookie: staff }));
    expect(byDeceased.map((c) => c.name)).toEqual(["Mary Sample"]);
  });

  it("edits customer fields and the deceased list", async () => {
    const { staff } = await shopWithStaff();
    const { id } = await addCustomer(staff, { name: "Edit Sample", deceased: [{ name: "First Sample" }] });
    const before = await json<{ deceased: { id: string }[] }>(await api(`/api/customers/${id}`, { cookie: staff }));
    const res = await api(`/api/customers/${id}`, {
      method: "PATCH",
      cookie: staff,
      body: {
        phone: "555-0199",
        deceased: [
          { id: before.deceased[0].id, name: "First Sample", cemetery_name: "Oak Grove" },
          { name: "Second Sample" },
        ],
      },
    });
    expect(res.status).toBe(200);
    const after = await json<{ customer: Customer; deceased: { name: string; cemetery_name: string | null }[] }>(
      await api(`/api/customers/${id}`, { cookie: staff }),
    );
    expect(after.customer.phone).toBe("555-0199");
    expect(after.deceased.map((d) => [d.name, d.cemetery_name])).toEqual([
      ["First Sample", "Oak Grove"],
      ["Second Sample", null],
    ]);
  });

  it("only the owner deletes (softly) and restores a customer", async () => {
    const { staff, owner } = await shopWithStaff();
    const { id } = await addCustomer(staff, { name: "Gone Sample" });
    expect((await api(`/api/customers/${id}`, { method: "DELETE", cookie: staff })).status).toBe(403);
    expect((await api(`/api/customers/${id}`, { method: "DELETE", cookie: owner })).status).toBe(200);
    const list = await json<Customer[]>(await api("/api/customers?q=gone", { cookie: staff }));
    expect(list).toEqual([]);
    expect((await api(`/api/customers/${id}`, { cookie: staff })).status).toBe(404);
    expect((await api(`/api/customers/${id}/restore`, { method: "POST", cookie: staff })).status).toBe(403);
    expect((await api(`/api/customers/${id}/restore`, { method: "POST", cookie: owner })).status).toBe(200);
    const back = await json<Customer[]>(await api("/api/customers?q=gone", { cookie: staff }));
    expect(back.map((c) => c.name)).toEqual(["Gone Sample"]);
  });

  it("an out-of-date form can't drop a person; only the owner removes, softly, and every change is logged", async () => {
    const { staff, owner } = await shopWithStaff();
    const { id } = await addCustomer(staff, { name: "Stale Sample", deceased: [{ name: "Ann Sample", cemetery_section_lot: "B-12" }] });
    const order = await json<{ id: string }>(
      await api("/api/orders", { cookie: staff, body: { customer_id: id, product_type: "Upright", total_cents: 1000 } }),
    );
    const before = await json<{ deceased: { id: string }[] }>(await api(`/api/customers/${id}`, { cookie: staff }));
    const ann = before.deceased[0].id;
    // Someone else adds a second person...
    await api(`/api/customers/${id}`, { method: "PATCH", cookie: staff, body: { deceased: [{ name: "Ben Sample" }] } });
    // ...then an old form saves with only Ann, changing her lot.
    const res = await api(`/api/customers/${id}`, { method: "PATCH", cookie: staff, body: { deceased: [{ id: ann, cemetery_section_lot: "B-21" }] } });
    expect(res.status).toBe(200);
    const after = await json<{ deceased: { id: string; name: string; cemetery_section_lot: string | null }[] }>(
      await api(`/api/customers/${id}`, { cookie: staff }),
    );
    expect(after.deceased.map((d) => [d.name, d.cemetery_section_lot])).toEqual([
      ["Ann Sample", "B-21"],
      ["Ben Sample", null],
    ]);
    const ben = after.deceased[1].id;

    expect((await api(`/api/customers/${id}`, { method: "PATCH", cookie: staff, body: { remove_deceased: [ben] } })).status).toBe(403);
    expect((await api(`/api/customers/${id}`, { method: "PATCH", cookie: owner, body: { remove_deceased: [ben] } })).status).toBe(200);
    const gone = await json<{ deceased: { name: string }[] }>(await api(`/api/customers/${id}`, { cookie: staff }));
    expect(gone.deceased.map((d) => d.name)).toEqual(["Ann Sample"]);
    const row = await env.DB.prepare("SELECT deleted_at FROM deceased WHERE id = ?").bind(ben).first<{ deleted_at: string | null }>();
    expect(row?.deleted_at).toBeTruthy(); // kept in the database

    const page = await json<{ activity: { field: string | null; old_value: string | null; new_value: string | null; note: string | null }[] }>(
      await api(`/api/orders/${order.id}`, { cookie: staff }),
    );
    expect(page.activity).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "deceased", old_value: null, new_value: "Ben Sample" }),
        expect.objectContaining({ field: "deceased_cemetery_section_lot", old_value: "B-12", new_value: "B-21", note: "Ann Sample" }),
        expect.objectContaining({ field: "deceased", old_value: "Ben Sample", new_value: null }),
      ]),
    );
  });
});
