import { Hono } from "hono";
import { isOpenStatus, STATUSES, statusColor, statusLabel } from "../../shared/statuses";
import { requireUser } from "../middleware";
import { BALANCE_SQL } from "../shop";
import type { AppEnv } from "../types";

export type OrderCard = {
  id: string;
  number: string;
  customerName: string;
  productType: string;
  status: string;
  balanceCents: number;
  orderDate: string;
};

const dashboard = new Hono<AppEnv>();
dashboard.use("*", requireUser);

dashboard.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT o.id, o.number, c.name AS customerName, o.product_type AS productType, o.status,
            ${BALANCE_SQL} AS balanceCents, o.order_date AS orderDate
       FROM orders o JOIN customers c ON c.id = o.customer_id
      WHERE o.deleted_at IS NULL
      ORDER BY o.order_date, o.number`,
  ).all<OrderCard>();

  // Open statuses from the list, plus any old status key still on an order
  // (e.g. a status that was removed), so no open order ever disappears.
  const columns = STATUSES.filter((s) => s.open).map((s) => ({ key: s.key, label: s.label, color: s.color, orders: [] as OrderCard[] }));
  for (const o of results) {
    if (!isOpenStatus(o.status)) continue;
    let col = columns.find((x) => x.key === o.status);
    if (!col) {
      col = { key: o.status, label: statusLabel(o.status), color: statusColor(o.status), orders: [] };
      columns.push(col);
    }
    col.orders.push(o);
  }
  const owing = results.filter((o) => o.balanceCents > 0);
  return c.json({
    byStatus: columns,
    balanceDue: { orders: owing, totalCents: owing.reduce((sum, o) => sum + o.balanceCents, 0) },
    awaitingProof: results.filter((o) => o.status === "proof_sent"),
  });
});

export default dashboard;
