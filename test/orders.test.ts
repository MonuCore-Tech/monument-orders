import { describe, expect, it } from "vitest";
import { yearInTimezone } from "../shared/orderNumber";
import { STATUSES } from "../shared/statuses";
import { api, json, shopWithStaff } from "./helpers";

type Activity = { kind: string; field: string | null; old_value: string | null; new_value: string | null; user_name: string | null };
type OrderPage = {
  order: { id: string; number: string; status: string; total_cents: number; cemetery_approval: string };
  customer: { id: string; name: string };
  payments: { id: string; amount_cents: number; voided_at: string | null }[];
  activity: Activity[];
  balance_cents: number;
  paid_cents: number;
};

let customerId = "";
let salespersonId = "";

async function ready() {
  const s = await shopWithStaff();
  if (!customerId) {
    const res = await api("/api/customers", {
      cookie: s.staff,
      body: { name: "Mary Sample", phone: "(555) 010-1234", deceased: [{ name: "John Sample" }] },
    });
    customerId = (await json<{ id: string }>(res)).id;
    salespersonId = s.staffId;
  }
  return s;
}

function orderBody(extra: Record<string, unknown> = {}) {
  return {
    customer_id: customerId,
    order_date: "2026-12-06",
    salesperson_id: salespersonId,
    product_type: "Upright",
    granite_color: "Jet Black",
    size: "3-0 x 0-8 x 2-0",
    design_notes: "Praying hands, rose border",
    total_cents: 500000,
    cemetery_approval: "pending",
    ...extra,
  };
}

async function createOrder(cookie: string, extra: Record<string, unknown> = {}) {
  const res = await api("/api/orders", { cookie, body: orderBody(extra) });
  expect(res.status).toBe(201);
  return json<{ id: string; number: string }>(res);
}

async function getOrder(cookie: string, id: string) {
  const res = await api(`/api/orders/${id}`, { cookie });
  expect(res.status).toBe(200);
  return json<OrderPage>(res);
}

describe("orders", () => {
  const year = yearInTimezone(new Date(), "America/Chicago");

  it("two orders created at the same moment get distinct, consecutive numbers", async () => {
    const { staff } = await ready();
    const [a, b] = await Promise.all([createOrder(staff), createOrder(staff)]);
    expect([a.number, b.number].sort()).toEqual([`${year}-0001`, `${year}-0002`]);
  });

  it("a new order starts as New and logs its creation", async () => {
    const { staff } = await ready();
    const { id, number } = await createOrder(staff);
    expect(number).toBe(`${year}-0003`);
    const page = await getOrder(staff, id);
    expect(page.order.status).toBe("new");
    expect(page.customer.name).toBe("Mary Sample");
    expect(page.activity.map((a) => a.kind)).toEqual(["created"]);
    expect(page.balance_cents).toBe(500000);
  });

  it("rejects bad input", async () => {
    const { staff } = await ready();
    for (const bad of [
      { product_type: "Obelisk" },
      { cemetery_approval: "maybe" },
      { total_cents: -1 },
      { total_cents: 12.5 },
      { customer_id: "nobody" },
      { order_date: "12/06/2026" },
    ]) {
      expect((await api("/api/orders", { cookie: staff, body: orderBody(bad) })).status, JSON.stringify(bad)).toBe(400);
    }
  });

  it("walks an order through all 9 statuses, logging each with labels", async () => {
    const { staff } = await ready();
    const { id } = await createOrder(staff);
    // Back up a step first, then go forward through every status: any → any is allowed.
    for (const s of ["design", "new", ...STATUSES.map((x) => x.key).slice(1)]) {
      const res = await api(`/api/orders/${id}`, { method: "PATCH", cookie: staff, body: { status: s } });
      expect(res.status).toBe(200);
    }
    const page = await getOrder(staff, id);
    expect(page.order.status).toBe("complete");
    const statusRows = page.activity.filter((a) => a.kind === "status").reverse();
    expect(statusRows.map((a) => a.new_value)).toEqual(["Design", "New", ...STATUSES.slice(1).map((s) => s.label)]);
    expect(statusRows.at(-1)).toMatchObject({ old_value: "Installed", new_value: "Complete", user_name: "Sam Staff" });
    expect(STATUSES.slice(1).every((s) => statusRows.some((r) => r.new_value === s.label))).toBe(true);
    expect((await api(`/api/orders/${id}`, { method: "PATCH", cookie: staff, body: { status: "lost" } })).status).toBe(400);
  });

  it("logs field edits with old and new values, and approval changes", async () => {
    const { staff } = await ready();
    const { id } = await createOrder(staff);
    await api(`/api/orders/${id}`, {
      method: "PATCH",
      cookie: staff,
      body: { granite_color: "India Red", total_cents: 525000, cemetery_approval: "approved", size: "3-0 x 0-8 x 2-0" },
    });
    const page = await getOrder(staff, id);
    const rows = page.activity.filter((a) => a.kind !== "created");
    expect(rows).toHaveLength(3); // size didn't change
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "field", field: "granite_color", old_value: "Jet Black", new_value: "India Red" }),
        expect.objectContaining({ kind: "field", field: "total_cents", old_value: "$5,000.00", new_value: "$5,250.00" }),
        expect.objectContaining({ kind: "approval", old_value: "Pending", new_value: "Approved" }),
      ]),
    );
  });

  it("deposit plus final payment brings the balance to $0; voiding brings it back", async () => {
    const { staff } = await ready();
    const { id } = await createOrder(staff);
    const dep = await api(`/api/orders/${id}/payments`, {
      cookie: staff,
      body: { paid_on: "2026-12-06", amount_cents: 100000, method: "check", is_deposit: true },
    });
    expect(dep.status).toBe(201);
    const fin = await api(`/api/orders/${id}/payments`, {
      cookie: staff,
      body: { paid_on: "2026-12-20", amount_cents: 400000, method: "card", is_deposit: false },
    });
    const finalId = (await json<{ id: string }>(fin)).id;
    expect((await getOrder(staff, id)).balance_cents).toBe(0);

    expect((await api(`/api/payments/${finalId}/void`, { method: "POST", cookie: staff })).status).toBe(200);
    const page = await getOrder(staff, id);
    expect(page.balance_cents).toBe(400000);
    expect(page.paid_cents).toBe(100000);
    expect(page.payments.find((p) => p.id === finalId)?.voided_at).toBeTruthy();
    expect(page.activity[0]).toMatchObject({ kind: "payment_void" });
    expect((await api(`/api/payments/${finalId}/void`, { method: "POST", cookie: staff })).status).toBe(409);

    const list = await json<{ id: string; balance_cents: number }[]>(await api("/api/orders", { cookie: staff }));
    expect(list.find((o) => o.id === id)?.balance_cents).toBe(400000);
  });

  it("rejects a zero or missing payment amount", async () => {
    const { staff } = await ready();
    const { id } = await createOrder(staff);
    for (const amount_cents of [0, -100, undefined, 10.5]) {
      const res = await api(`/api/orders/${id}/payments`, {
        cookie: staff,
        body: { paid_on: "2026-12-06", amount_cents, method: "cash", is_deposit: false },
      });
      expect(res.status).toBe(400);
    }
    const bad = await api(`/api/orders/${id}/payments`, {
      cookie: staff,
      body: { paid_on: "2026-12-06", amount_cents: 100, method: "bitcoin", is_deposit: false },
    });
    expect(bad.status).toBe(400);
  });

  it("corrects a payment with the change logged", async () => {
    const { staff } = await ready();
    const { id } = await createOrder(staff);
    const p = await json<{ id: string }>(
      await api(`/api/orders/${id}/payments`, { cookie: staff, body: { paid_on: "2026-12-06", amount_cents: 10000, method: "cash", is_deposit: true } }),
    );
    const res = await api(`/api/payments/${p.id}`, { method: "PATCH", cookie: staff, body: { amount_cents: 15000 } });
    expect(res.status).toBe(200);
    const page = await getOrder(staff, id);
    expect(page.paid_cents).toBe(15000);
    expect(page.activity[0]).toMatchObject({ kind: "payment", old_value: "$100.00", new_value: "$150.00" });
  });

  it("staff can add a note to the log", async () => {
    const { staff } = await ready();
    const { id } = await createOrder(staff);
    expect((await api(`/api/orders/${id}/notes`, { cookie: staff, body: { note: "Family called about the font." } })).status).toBe(201);
    const page = await getOrder(staff, id);
    expect(page.activity[0]).toMatchObject({ kind: "note", user_name: "Sam Staff" });
  });

  it("filters the list by status and searches by number or customer name", async () => {
    const { staff } = await ready();
    const all = await json<{ number: string; status: string }[]>(await api("/api/orders", { cookie: staff }));
    const complete = await json<{ status: string }[]>(await api("/api/orders?status=complete", { cookie: staff }));
    expect(complete.length).toBeGreaterThan(0);
    expect(complete.every((o) => o.status === "complete")).toBe(true);
    const byNumber = await json<{ number: string }[]>(await api(`/api/orders?q=${year}-0002`, { cookie: staff }));
    expect(byNumber.map((o) => o.number)).toEqual([`${year}-0002`]);
    const byName = await json<unknown[]>(await api("/api/orders?q=mary", { cookie: staff }));
    expect(byName.length).toBe(all.length);
  });

  it("the customer page lists their orders with balances", async () => {
    const { staff } = await ready();
    const page = await json<{ orders: { number: string; balance_cents: number; status: string }[] }>(
      await api(`/api/customers/${customerId}`, { cookie: staff }),
    );
    expect(page.orders.length).toBeGreaterThanOrEqual(3);
    expect(page.orders[0]).toHaveProperty("balance_cents");
  });

  it("only the owner deletes an order; deleted orders are hidden and restorable", async () => {
    const { staff, owner } = await ready();
    const { id } = await createOrder(staff);
    expect((await api(`/api/orders/${id}`, { method: "DELETE", cookie: staff })).status).toBe(403);
    expect((await api(`/api/orders/${id}`, { method: "DELETE", cookie: owner })).status).toBe(200);
    const list = await json<{ id: string }[]>(await api("/api/orders", { cookie: staff }));
    expect(list.some((o) => o.id === id)).toBe(false);
    expect((await api(`/api/orders/${id}`, { cookie: staff })).status).toBe(404);
    expect((await api(`/api/orders/${id}`, { cookie: owner })).status).toBe(200); // owner can still open it to restore
    const deleted = await json<{ id: string }[]>(await api("/api/orders?deleted=1", { cookie: owner }));
    expect(deleted.map((o) => o.id)).toEqual([id]);
    expect((await api(`/api/orders/${id}/restore`, { method: "POST", cookie: owner })).status).toBe(200);
    const back = await json<{ id: string }[]>(await api("/api/orders", { cookie: staff }));
    expect(back.some((o) => o.id === id)).toBe(true);
    const page = await getOrder(staff, id);
    expect(page.activity.slice(0, 2).map((a) => a.kind)).toEqual(["restored", "deleted"]);
  });

  it("a customer with orders can't be deleted until the orders are", async () => {
    const { owner } = await ready();
    expect((await api(`/api/customers/${customerId}`, { method: "DELETE", cookie: owner })).status).toBe(409);
  });

  it("order numbers are never reused, even after a delete", async () => {
    const { staff, owner } = await ready();
    const a = await createOrder(staff);
    await api(`/api/orders/${a.id}`, { method: "DELETE", cookie: owner });
    const b = await createOrder(staff);
    expect(Number(b.number.split("-")[1])).toBe(Number(a.number.split("-")[1]) + 1);
  });
});
