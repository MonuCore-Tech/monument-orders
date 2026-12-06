import { describe, expect, it } from "vitest";
import { STATUSES } from "../shared/statuses";
import { api, json, shopWithStaff } from "./helpers";

type Card = { id: string; number: string; customerName: string; productType: string; status: string; balanceCents: number; orderDate: string };
type Dashboard = {
  byStatus: { key: string; label: string; color: string; orders: Card[] }[];
  balanceDue: { orders: Card[]; totalCents: number };
  awaitingProof: Card[];
};

async function seed(cookie: string, owner: string) {
  const cust = await json<{ id: string }>(await api("/api/customers", { cookie, body: { name: "Dash Sample" } }));
  const make = async (status: string, total: number, paid: number) => {
    const o = await json<{ id: string }>(
      await api("/api/orders", { cookie, body: { customer_id: cust.id, product_type: "Slant", total_cents: total } }),
    );
    if (status !== "new") await api(`/api/orders/${o.id}`, { method: "PATCH", cookie, body: { status } });
    if (paid) await api(`/api/orders/${o.id}/payments`, { cookie, body: { paid_on: "2026-12-01", amount_cents: paid, method: "cash", is_deposit: true } });
    return o.id;
  };
  const ids = {
    newOwing: await make("new", 300000, 100000), // owes 2,000
    proof1: await make("proof_sent", 200000, 200000), // paid in full
    proof2: await make("proof_sent", 150000, 0), // owes 1,500
    completeOwing: await make("complete", 100000, 75000), // owes 250, complete
    completePaid: await make("complete", 50000, 50000),
    overpaid: await make("installed", 10000, 15000), // credit, not owing
    deleted: await make("design", 999900, 0),
  };
  await api(`/api/orders/${ids.deleted}`, { method: "DELETE", cookie: owner });
  // a voided payment must not count
  const v = await json<{ id: string }>(
    await api(`/api/orders/${ids.proof1}/payments`, { cookie, body: { paid_on: "2026-12-02", amount_cents: 1, method: "cash", is_deposit: false } }),
  );
  await api(`/api/payments/${v.id}/void`, { method: "POST", cookie });
  return ids;
}

describe("dashboard", () => {
  it("groups open orders by status, totals what's owed, and lists proofs out", async () => {
    const { staff, owner } = await shopWithStaff();
    const ids = await seed(staff, owner);
    const res = await api("/api/dashboard", { cookie: staff });
    expect(res.status).toBe(200);
    const d = await json<Dashboard>(res);

    expect(d.byStatus.map((s) => s.key)).toEqual(STATUSES.filter((s) => s.open).map((s) => s.key));
    const count = (key: string) => d.byStatus.find((s) => s.key === key)!.orders.length;
    expect(count("new")).toBe(1);
    expect(count("proof_sent")).toBe(2);
    expect(count("installed")).toBe(1);
    expect(count("design")).toBe(0); // the deleted one is hidden

    expect(d.balanceDue.orders.map((o) => o.id).sort()).toEqual([ids.newOwing, ids.proof2, ids.completeOwing].sort());
    expect(d.balanceDue.totalCents).toBe(200000 + 150000 + 25000);
    const sumOfCards = d.balanceDue.orders.reduce((s, o) => s + o.balanceCents, 0);
    expect(sumOfCards).toBe(d.balanceDue.totalCents);

    expect(d.awaitingProof.map((o) => o.id).sort()).toEqual([ids.proof1, ids.proof2].sort());
    expect(d.awaitingProof[0]).toMatchObject({ customerName: "Dash Sample", productType: "Slant", status: "proof_sent" });
  });

  it("needs a login", async () => {
    expect((await api("/api/dashboard")).status).toBe(401);
  });
});
