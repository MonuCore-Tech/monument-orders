import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { DEMO_OWNER, seedStatements } from "../scripts/seed-data.mjs";
import { todayInTimezone } from "../shared/orderNumber";
import { STATUSES } from "../shared/statuses";
import { hashPassword } from "../worker/auth/password";
import { api, json, login } from "./helpers";

type Dashboard = {
  byStatus: { key: string; orders: unknown[] }[];
  balanceDue: { orders: { balanceCents: number }[]; totalCents: number };
  awaitingProof: unknown[];
};

describe("demo data", () => {
  it("loads, covers every status, and fills every dashboard list", async () => {
    const h = await hashPassword(DEMO_OWNER.password, 1000);
    const statements = seedStatements({ today: todayInTimezone(new Date(), "America/Chicago"), owner: h, staff: h });
    await env.DB.batch(statements.map((s) => env.DB.prepare(s)));

    const cookie = await login(DEMO_OWNER.email, DEMO_OWNER.password);
    const orders = await json<{ status: string; balance_cents: number; number: string }[]>(await api("/api/orders", { cookie }));
    expect(new Set(orders.map((o) => o.status))).toEqual(new Set(STATUSES.map((s) => s.key)));
    expect(orders.length).toBeGreaterThanOrEqual(9);
    expect(orders.filter((o) => o.balance_cents === 0).length).toBeGreaterThanOrEqual(1);
    expect(orders.filter((o) => o.balance_cents > 0).length).toBeGreaterThanOrEqual(2);

    const d = await json<Dashboard>(await api("/api/dashboard", { cookie }));
    expect(d.byStatus.every((col) => col.orders.length > 0)).toBe(true);
    expect(d.balanceDue.orders.length).toBeGreaterThan(0);
    expect(d.balanceDue.totalCents).toBeGreaterThan(0);
    expect(d.awaitingProof.length).toBeGreaterThan(0);

    // Clearly fake: Sample surnames, 555-01xx phones, example.com emails.
    const customers = (await env.DB.prepare("SELECT name, phone_digits, email FROM customers").all<{ name: string; phone_digits: string; email: string }>()).results;
    expect(customers).toHaveLength(6);
    for (const c of customers) {
      expect(c.name).toMatch(/Sampl/);
      expect(c.phone_digits).toMatch(/^555010\d{4}$/);
      expect(c.email).toMatch(/@example\.com$/);
    }

    // New orders continue after the demo numbers.
    const cust = await json<{ id: string }>(await api("/api/customers", { cookie, body: { name: "Next Sample" } }));
    const created = await json<{ number: string }>(await api("/api/orders", { cookie, body: { customer_id: cust.id, product_type: "Other" } }));
    const maxDemo = Math.max(...orders.map((o) => Number(o.number.split("-")[1])));
    expect(Number(created.number.split("-")[1])).toBe(maxDemo + 1);
  });
});
