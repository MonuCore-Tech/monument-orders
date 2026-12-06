import { Hono } from "hono";
import { APPROVAL_LABELS, PAYMENT_METHOD_LABELS, PRODUCT_TYPES, type Approval, type PaymentMethod } from "../../shared/labels";
import { balanceCents, formatCents, paidCents } from "../../shared/money";
import { formatOrderNumber, isIsoDate, todayInTimezone, yearInTimezone } from "../../shared/orderNumber";
import { FIRST_STATUS, findStatus, STATUSES, statusLabel } from "../../shared/statuses";
import { activityStatement, getActivity } from "../activity";
import { HttpError, requireOwner, requireUser } from "../middleware";
import { BALANCE_SQL, getShop, likePattern } from "../shop";
import { newId, now, type AppEnv } from "../types";
import { has, optStr, readJson, reqStr } from "../validate";

const orders = new Hono<AppEnv>();
orders.use("*", requireUser);

export const payments = new Hono<AppEnv>();
payments.use("*", requireUser);

type OrderRow = {
  id: string;
  number: string;
  customer_id: string;
  deceased_id: string | null;
  order_date: string;
  salesperson_id: string | null;
  product_type: string;
  granite_color: string | null;
  size: string | null;
  design_notes: string | null;
  status: string;
  cemetery_approval: string;
  total_cents: number;
  deleted_at: string | null;
};

type PaymentRow = {
  id: string;
  order_id: string;
  paid_on: string;
  amount_cents: number;
  method: string;
  is_deposit: number;
  voided_at: string | null;
  voided_by: string | null;
};

// ---- input checks ---------------------------------------------------------

function checkProductType(v: unknown): string {
  if (typeof v !== "string" || !(PRODUCT_TYPES as readonly string[]).includes(v)) {
    throw new HttpError(400, "Pick a product type from the list.");
  }
  return v;
}

function checkApproval(v: unknown): Approval {
  if (typeof v !== "string" || !(v in APPROVAL_LABELS)) throw new HttpError(400, "Pick a cemetery approval from the list.");
  return v as Approval;
}

function checkStatus(v: unknown): string {
  if (typeof v !== "string" || !findStatus(v)) throw new HttpError(400, "Pick a status from the list.");
  return v;
}

function checkMethod(v: unknown): PaymentMethod {
  if (typeof v !== "string" || !(v in PAYMENT_METHOD_LABELS)) throw new HttpError(400, "Pick how they paid: Cash, Check, Card or Other.");
  return v as PaymentMethod;
}

function checkCents(v: unknown, label: string, { positive = false } = {}): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0 || (positive && v === 0)) {
    throw new HttpError(400, positive ? `${label} must be more than $0.00.` : `${label} must be a dollar amount.`);
  }
  return v;
}

function checkDate(v: unknown, label: string): string {
  if (!isIsoDate(v)) throw new HttpError(400, `${label} should be a date.`);
  return v;
}

async function checkCustomer(db: D1Database, id: unknown): Promise<{ id: string; name: string }> {
  if (typeof id !== "string") throw new HttpError(400, "Pick a customer.");
  const row = await db.prepare("SELECT id, name FROM customers WHERE id = ? AND deleted_at IS NULL").bind(id).first<{ id: string; name: string }>();
  if (!row) throw new HttpError(400, "That customer wasn't found.");
  return row;
}

async function checkDeceased(db: D1Database, id: unknown, customerId: string): Promise<{ id: string; name: string } | null> {
  if (id === null || id === undefined || id === "") return null;
  if (typeof id !== "string") throw new HttpError(400, "Pick who the stone is for.");
  const row = await db
    .prepare("SELECT id, name FROM deceased WHERE id = ? AND customer_id = ? AND deleted_at IS NULL")
    .bind(id, customerId)
    .first<{ id: string; name: string }>();
  if (!row) throw new HttpError(400, "That person isn't listed on this customer.");
  return row;
}

async function checkSalesperson(db: D1Database, id: unknown): Promise<{ id: string; name: string } | null> {
  if (id === null || id === undefined || id === "") return null;
  if (typeof id !== "string") throw new HttpError(400, "Pick a salesperson.");
  const row = await db.prepare("SELECT id, name FROM users WHERE id = ?").bind(id).first<{ id: string; name: string }>();
  if (!row) throw new HttpError(400, "That salesperson wasn't found.");
  return row;
}

async function loadOrder(db: D1Database, id: string, includeDeleted = false): Promise<OrderRow> {
  const row = await db.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first<OrderRow>();
  if (!row || (row.deleted_at && !includeDeleted)) throw new HttpError(404, "That order wasn't found.");
  return row;
}

function paymentSummary(p: Pick<PaymentRow, "amount_cents" | "method" | "is_deposit">): string {
  const method = PAYMENT_METHOD_LABELS[p.method as PaymentMethod] ?? p.method;
  return `${formatCents(p.amount_cents)} by ${method}${p.is_deposit ? " (deposit)" : ""}`;
}

// ---- orders ---------------------------------------------------------------

orders.get("/", async (c) => {
  const status = c.req.query("status");
  const q = (c.req.query("q") ?? "").trim();
  const deleted = c.req.query("deleted") === "1" && c.get("user").role === "owner";
  const where = [deleted ? "o.deleted_at IS NOT NULL" : "o.deleted_at IS NULL"];
  const params: unknown[] = [];
  if (status === "open") {
    // Finished statuses come from the status list (open: false).
    const closed = STATUSES.filter((s) => !s.open).map((s) => s.key);
    if (closed.length) {
      where.push(`o.status NOT IN (${closed.map(() => "?").join(", ")})`);
      params.push(...closed);
    }
  } else if (status) {
    where.push("o.status = ?");
    params.push(status);
  }
  if (q) {
    where.push("(o.number LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\' OR d.name LIKE ? ESCAPE '\\')");
    const like = likePattern(q);
    params.push(like, like, like);
  }
  const { results } = await c.env.DB.prepare(
    `SELECT o.id, o.number, o.customer_id, c.name AS customer_name, d.name AS deceased_name, o.product_type,
            o.status, o.order_date, o.total_cents, o.cemetery_approval, ${BALANCE_SQL} AS balance_cents, o.deleted_at
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       LEFT JOIN deceased d ON d.id = o.deceased_id
      WHERE ${where.join(" AND ")}
      ORDER BY o.created_at DESC, o.number DESC
      LIMIT 500`,
  )
    .bind(...params)
    .all();
  return c.json(results);
});

orders.post("/", async (c) => {
  const db = c.env.DB;
  const user = c.get("user");
  const body = await readJson(c);
  const customer = await checkCustomer(db, body.customer_id);
  const deceased = await checkDeceased(db, body.deceased_id, customer.id);
  const salesperson = await checkSalesperson(db, body.salesperson_id ?? user.id);
  const shop = await getShop(db);
  const created = new Date();
  const orderDate = body.order_date === undefined || body.order_date === "" ? todayInTimezone(created, shop.timezone) : checkDate(body.order_date, "Order date");
  const productType = checkProductType(body.product_type);
  const approval = body.cemetery_approval === undefined ? "not_needed" : checkApproval(body.cemetery_approval);
  const total = body.total_cents === undefined ? 0 : checkCents(body.total_cents, "Total price");
  // The yearly counter follows the shop's own calendar, not the server's (UTC).
  const year = yearInTimezone(created, shop.timezone);
  const id = newId();
  const at = created.toISOString();

  // One batch = one transaction: bump the year's counter and use the new value
  // for this order's number, so two orders saved at once never share a number.
  const results = await db.batch([
    db
      .prepare(
        `INSERT INTO order_counters (year, last_number) VALUES (?, 1)
         ON CONFLICT(year) DO UPDATE SET last_number = last_number + 1
         RETURNING last_number`,
      )
      .bind(year),
    db
      .prepare(
        `INSERT INTO orders (id, number, customer_id, deceased_id, order_date, salesperson_id, product_type, granite_color,
                             size, design_notes, status, cemetery_approval, total_cents, created_at, updated_at)
         SELECT ?, printf('%d-%04d', year, last_number), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
           FROM order_counters WHERE year = ?`,
      )
      .bind(
        id,
        customer.id,
        deceased?.id ?? null,
        orderDate,
        salesperson?.id ?? null,
        productType,
        optStr(body, "granite_color", { label: "Granite color", max: 200 }),
        optStr(body, "size", { label: "Size", max: 200 }),
        optStr(body, "design_notes", { label: "Inscription and design notes", max: 10000 }),
        FIRST_STATUS,
        approval,
        total,
        at,
        at,
        year,
      ),
    activityStatement(db, { orderId: id, userId: user.id, kind: "created", newValue: statusLabel(FIRST_STATUS) }, at),
  ]);
  const n = (results[0].results[0] as { last_number: number }).last_number;
  return c.json({ id, number: formatOrderNumber(year, n) }, 201);
});

orders.get("/:id", async (c) => {
  const db = c.env.DB;
  const order = await loadOrder(db, c.req.param("id"), c.get("user").role === "owner");
  const [customer, deceased, salesperson, paymentRows, attachmentRows, activity] = await Promise.all([
    db.prepare("SELECT * FROM customers WHERE id = ?").bind(order.customer_id).first(),
    order.deceased_id ? db.prepare("SELECT * FROM deceased WHERE id = ?").bind(order.deceased_id).first() : null,
    order.salesperson_id ? db.prepare("SELECT id, name FROM users WHERE id = ?").bind(order.salesperson_id).first() : null,
    db.prepare("SELECT * FROM payments WHERE order_id = ? ORDER BY paid_on, rowid").bind(order.id).all<PaymentRow>(),
    db
      .prepare(
        `SELECT a.id, a.filename, a.content_type, a.size_bytes, a.created_at, a.deleted_at, u.name AS uploaded_by_name
           FROM attachments a LEFT JOIN users u ON u.id = a.uploaded_by
          WHERE a.order_id = ? AND (a.deleted_at IS NULL OR ? = 'owner')
          ORDER BY a.created_at`,
      )
      .bind(order.id, c.get("user").role)
      .all(),
    getActivity(db, order.id),
  ]);
  const pays = paymentRows.results.map((p) => ({ ...p, is_deposit: !!p.is_deposit }));
  return c.json({
    order,
    customer,
    deceased,
    salesperson,
    payments: pays,
    attachments: attachmentRows.results,
    activity,
    paid_cents: paidCents(pays),
    balance_cents: balanceCents(order.total_cents, pays),
  });
});

orders.patch("/:id", async (c) => {
  const db = c.env.DB;
  const user = c.get("user");
  const order = await loadOrder(db, c.req.param("id"));
  const body = await readJson(c);

  const sets: Record<string, unknown> = {};
  const log: { kind: "field" | "status" | "approval"; field: string; old: string | null; new: string | null }[] = [];
  const change = (field: keyof OrderRow, value: unknown, kind: "field" | "status" | "approval", oldLabel: string | null, newLabel: string | null) => {
    if (value === order[field]) return;
    sets[field] = value;
    log.push({ kind, field, old: oldLabel, new: newLabel });
  };

  let customerId = order.customer_id;
  if (has(body, "customer_id")) {
    const cust = await checkCustomer(db, body.customer_id);
    const old = await db.prepare("SELECT name FROM customers WHERE id = ?").bind(order.customer_id).first<{ name: string }>();
    change("customer_id", cust.id, "field", old?.name ?? null, cust.name);
    customerId = cust.id;
  }
  if (has(body, "deceased_id") || customerId !== order.customer_id) {
    const requested = has(body, "deceased_id") ? body.deceased_id : order.deceased_id;
    // Moving an order to another customer clears a deceased person who isn't theirs.
    const d =
      customerId !== order.customer_id && !has(body, "deceased_id")
        ? null
        : await checkDeceased(db, requested, customerId);
    const old = order.deceased_id
      ? await db.prepare("SELECT name FROM deceased WHERE id = ?").bind(order.deceased_id).first<{ name: string }>()
      : null;
    change("deceased_id", d?.id ?? null, "field", old?.name ?? null, d?.name ?? null);
  }
  if (has(body, "salesperson_id")) {
    const s = await checkSalesperson(db, body.salesperson_id);
    const old = order.salesperson_id
      ? await db.prepare("SELECT name FROM users WHERE id = ?").bind(order.salesperson_id).first<{ name: string }>()
      : null;
    change("salesperson_id", s?.id ?? null, "field", old?.name ?? null, s?.name ?? null);
  }
  if (has(body, "order_date")) {
    const v = checkDate(body.order_date, "Order date");
    change("order_date", v, "field", order.order_date, v);
  }
  if (has(body, "product_type")) {
    const v = checkProductType(body.product_type);
    change("product_type", v, "field", order.product_type, v);
  }
  for (const [field, label, max] of [
    ["granite_color", "Granite color", 200],
    ["size", "Size", 200],
    ["design_notes", "Inscription and design notes", 10000],
  ] as const) {
    if (has(body, field)) {
      const v = optStr(body, field, { label, max });
      change(field, v, "field", order[field], v);
    }
  }
  if (has(body, "status")) {
    const v = checkStatus(body.status);
    change("status", v, "status", statusLabel(order.status), statusLabel(v));
  }
  if (has(body, "cemetery_approval")) {
    const v = checkApproval(body.cemetery_approval);
    change("cemetery_approval", v, "approval", APPROVAL_LABELS[order.cemetery_approval as Approval] ?? order.cemetery_approval, APPROVAL_LABELS[v]);
  }
  if (has(body, "total_cents")) {
    const v = checkCents(body.total_cents, "Total price");
    change("total_cents", v, "field", formatCents(order.total_cents), formatCents(v));
  }

  if (log.length) {
    const at = now();
    const cols = Object.keys(sets);
    await db.batch([
      db
        .prepare(`UPDATE orders SET ${cols.map((k) => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = ?`)
        .bind(...cols.map((k) => sets[k]), at, order.id),
      ...log.map((l) =>
        activityStatement(db, { orderId: order.id, userId: user.id, kind: l.kind, field: l.field, oldValue: l.old, newValue: l.new }, at),
      ),
    ]);
  }
  return c.json({ ok: true, changed: log.length });
});

orders.delete("/:id", requireOwner, async (c) => {
  const db = c.env.DB;
  const order = await loadOrder(db, c.req.param("id"));
  const at = now();
  await db.batch([
    db.prepare("UPDATE orders SET deleted_at = ?, updated_at = ? WHERE id = ?").bind(at, at, order.id),
    activityStatement(db, { orderId: order.id, userId: c.get("user").id, kind: "deleted" }, at),
  ]);
  return c.json({ ok: true });
});

orders.post("/:id/restore", requireOwner, async (c) => {
  const db = c.env.DB;
  const order = await loadOrder(db, c.req.param("id"), true);
  if (!order.deleted_at) return c.json({ ok: true });
  const at = now();
  await db.batch([
    db.prepare("UPDATE orders SET deleted_at = NULL, updated_at = ? WHERE id = ?").bind(at, order.id),
    // An order can't come back without its customer.
    db.prepare("UPDATE customers SET deleted_at = NULL WHERE id = ?").bind(order.customer_id),
    activityStatement(db, { orderId: order.id, userId: c.get("user").id, kind: "restored" }, at),
  ]);
  return c.json({ ok: true });
});

// ---- notes ----------------------------------------------------------------

orders.post("/:id/notes", async (c) => {
  const db = c.env.DB;
  const order = await loadOrder(db, c.req.param("id"));
  const body = await readJson(c);
  const note = reqStr(body, "note", { label: "Note", max: 5000 });
  await activityStatement(db, { orderId: order.id, userId: c.get("user").id, kind: "note", note }).run();
  return c.json({ ok: true }, 201);
});

// ---- payments -------------------------------------------------------------

orders.post("/:id/payments", async (c) => {
  const db = c.env.DB;
  const order = await loadOrder(db, c.req.param("id"));
  const body = await readJson(c);
  const p = {
    id: newId(),
    paid_on: checkDate(body.paid_on, "Payment date"),
    amount_cents: checkCents(body.amount_cents, "Amount", { positive: true }),
    method: checkMethod(body.method),
    is_deposit: body.is_deposit === true ? 1 : 0,
  };
  const at = now();
  await db.batch([
    db
      .prepare("INSERT INTO payments (id, order_id, paid_on, amount_cents, method, is_deposit) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(p.id, order.id, p.paid_on, p.amount_cents, p.method, p.is_deposit),
    db.prepare("UPDATE orders SET updated_at = ? WHERE id = ?").bind(at, order.id),
    activityStatement(db, { orderId: order.id, userId: c.get("user").id, kind: "payment", newValue: paymentSummary(p) }, at),
  ]);
  return c.json({ id: p.id }, 201);
});

async function loadPayment(db: D1Database, id: string) {
  const p = await db.prepare("SELECT * FROM payments WHERE id = ?").bind(id).first<PaymentRow>();
  if (!p) throw new HttpError(404, "That payment wasn't found.");
  await loadOrder(db, p.order_id); // 404 if the order was deleted
  return p;
}

payments.patch("/:id", async (c) => {
  const db = c.env.DB;
  const p = await loadPayment(db, c.req.param("id"));
  if (p.voided_at) return c.json({ error: "That payment was voided. Add a new payment instead." }, 409);
  const body = await readJson(c);
  const sets: Record<string, unknown> = {};
  const log: { field: string; old: string; new: string }[] = [];
  if (has(body, "amount_cents")) {
    const v = checkCents(body.amount_cents, "Amount", { positive: true });
    if (v !== p.amount_cents) {
      sets.amount_cents = v;
      log.push({ field: "amount_cents", old: formatCents(p.amount_cents), new: formatCents(v) });
    }
  }
  if (has(body, "paid_on")) {
    const v = checkDate(body.paid_on, "Payment date");
    if (v !== p.paid_on) {
      sets.paid_on = v;
      log.push({ field: "paid_on", old: p.paid_on, new: v });
    }
  }
  if (has(body, "method")) {
    const v = checkMethod(body.method);
    if (v !== p.method) {
      sets.method = v;
      log.push({ field: "method", old: PAYMENT_METHOD_LABELS[p.method as PaymentMethod] ?? p.method, new: PAYMENT_METHOD_LABELS[v] });
    }
  }
  if (has(body, "is_deposit")) {
    const v = body.is_deposit === true ? 1 : 0;
    if (v !== p.is_deposit) {
      sets.is_deposit = v;
      log.push({ field: "is_deposit", old: p.is_deposit ? "Deposit" : "Not a deposit", new: v ? "Deposit" : "Not a deposit" });
    }
  }
  if (log.length) {
    const at = now();
    const cols = Object.keys(sets);
    await db.batch([
      db.prepare(`UPDATE payments SET ${cols.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).bind(...cols.map((k) => sets[k]), p.id),
      db.prepare("UPDATE orders SET updated_at = ? WHERE id = ?").bind(at, p.order_id),
      ...log.map((l) =>
        activityStatement(db, { orderId: p.order_id, userId: c.get("user").id, kind: "payment", field: l.field, oldValue: l.old, newValue: l.new }, at),
      ),
    ]);
  }
  return c.json({ ok: true });
});

payments.post("/:id/void", async (c) => {
  const db = c.env.DB;
  const p = await loadPayment(db, c.req.param("id"));
  if (p.voided_at) return c.json({ error: "That payment was already voided." }, 409);
  const user = c.get("user");
  const at = now();
  await db.batch([
    db.prepare("UPDATE payments SET voided_at = ?, voided_by = ? WHERE id = ? AND voided_at IS NULL").bind(at, user.id, p.id),
    db.prepare("UPDATE orders SET updated_at = ? WHERE id = ?").bind(at, p.order_id),
    activityStatement(db, { orderId: p.order_id, userId: user.id, kind: "payment_void", oldValue: paymentSummary(p) }, at),
  ]);
  return c.json({ ok: true });
});

export default orders;
