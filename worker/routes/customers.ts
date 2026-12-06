import { Hono } from "hono";
import { isIsoDate } from "../../shared/orderNumber";
import { phoneDigits } from "../../shared/phone";
import { activityStatement } from "../activity";
import { HttpError, requireOwner, requireUser } from "../middleware";
import { BALANCE_SQL, likePattern } from "../shop";
import { newId, now, type AppEnv } from "../types";
import { has, optStr, readJson, reqStr } from "../validate";

const customers = new Hono<AppEnv>();
customers.use("*", requireUser);

const CUSTOMER_FIELDS = [
  ["name", "Name"],
  ["phone", "Phone"],
  ["email", "Email"],
  ["address", "Mailing address"],
  ["notes", "Notes"],
] as const;

const DECEASED_COLUMNS = ["name", "birth_date", "death_date", "cemetery_name", "cemetery_city", "cemetery_section_lot"] as const;

type DeceasedInput = {
  id: string | null;
  name: string;
  birth_date: string | null;
  death_date: string | null;
  cemetery_name: string | null;
  cemetery_city: string | null;
  cemetery_section_lot: string | null;
};

function readDeceased(raw: unknown): DeceasedInput[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new HttpError(400, "The list of people who passed is not right.");
  return raw.map((item) => {
    if (!item || typeof item !== "object") throw new HttpError(400, "The list of people who passed is not right.");
    const d = item as Record<string, unknown>;
    const birth = optStr(d, "birth_date", { label: "Birth date" });
    const death = optStr(d, "death_date", { label: "Death date" });
    if (birth && !isIsoDate(birth)) throw new HttpError(400, "Birth date should be a date.");
    if (death && !isIsoDate(death)) throw new HttpError(400, "Death date should be a date.");
    return {
      id: optStr(d, "id"),
      name: reqStr(d, "name", { label: "Name of the person who passed", max: 200 }),
      birth_date: birth,
      death_date: death,
      cemetery_name: optStr(d, "cemetery_name", { label: "Cemetery", max: 200 }),
      cemetery_city: optStr(d, "cemetery_city", { label: "Cemetery city", max: 200 }),
      cemetery_section_lot: optStr(d, "cemetery_section_lot", { label: "Section / lot", max: 200 }),
    };
  });
}

function insertDeceased(db: D1Database, customerId: string, d: DeceasedInput) {
  return db
    .prepare(
      `INSERT INTO deceased (id, customer_id, name, birth_date, death_date, cemetery_name, cemetery_city, cemetery_section_lot)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(newId(), customerId, d.name, d.birth_date, d.death_date, d.cemetery_name, d.cemetery_city, d.cemetery_section_lot);
}

customers.get("/", async (c) => {
  const q = (c.req.query("q") ?? "").trim();
  const deleted = c.req.query("deleted") === "1" && c.get("user").role === "owner";
  const where: string[] = [deleted ? "c.deleted_at IS NOT NULL" : "c.deleted_at IS NULL"];
  const params: unknown[] = [];
  if (q) {
    const like = likePattern(q);
    const parts = [
      "c.name LIKE ? ESCAPE '\\'",
      "EXISTS (SELECT 1 FROM deceased d WHERE d.customer_id = c.id AND d.deleted_at IS NULL AND d.name LIKE ? ESCAPE '\\')",
    ];
    params.push(like, like);
    const digits = q.replace(/\D/g, "");
    if (digits.length >= 3) {
      parts.push("c.phone_digits LIKE ? ESCAPE '\\'");
      params.push(likePattern(phoneDigits(digits)));
    }
    where.push(`(${parts.join(" OR ")})`);
  }
  const { results } = await c.env.DB.prepare(
    `SELECT c.id, c.name, c.phone, c.email, c.deleted_at,
            (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id AND o.deleted_at IS NULL) AS order_count,
            (SELECT GROUP_CONCAT(d.name, ', ') FROM deceased d WHERE d.customer_id = c.id AND d.deleted_at IS NULL) AS deceased_names
       FROM customers c
      WHERE ${where.join(" AND ")}
      ORDER BY c.name COLLATE NOCASE
      LIMIT 300`,
  )
    .bind(...params)
    .all();
  return c.json(results);
});

customers.post("/", async (c) => {
  const db = c.env.DB;
  const body = await readJson(c);
  const name = reqStr(body, "name", { label: "Name", max: 200 });
  const phone = optStr(body, "phone", { label: "Phone", max: 50 });
  const deceased = readDeceased(body.deceased);
  const id = newId();
  await db.batch([
    db
      .prepare(
        `INSERT INTO customers (id, name, phone, phone_digits, email, address, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        name,
        phone,
        phone ? phoneDigits(phone) : null,
        optStr(body, "email", { label: "Email", max: 254 }),
        optStr(body, "address", { label: "Mailing address", max: 500 }),
        optStr(body, "notes", { label: "Notes", max: 5000 }),
        now(),
      ),
    ...deceased.map((d) => insertDeceased(db, id, d)),
  ]);
  return c.json({ id }, 201);
});

async function loadCustomer(db: D1Database, id: string, includeDeleted: boolean) {
  const customer = await db
    .prepare("SELECT * FROM customers WHERE id = ?")
    .bind(id)
    .first<Record<string, string | null>>();
  if (!customer || (customer.deleted_at && !includeDeleted)) return null;
  return customer;
}

customers.get("/:id", async (c) => {
  const db = c.env.DB;
  const id = c.req.param("id");
  const customer = await loadCustomer(db, id, c.get("user").role === "owner");
  if (!customer) return c.json({ error: "That customer wasn't found." }, 404);
  const [deceased, orders] = await Promise.all([
    db.prepare("SELECT * FROM deceased WHERE customer_id = ? AND deleted_at IS NULL ORDER BY rowid").bind(id).all(),
    db
      .prepare(
        `SELECT o.id, o.number, o.status, o.product_type, o.order_date, o.total_cents, ${BALANCE_SQL} AS balance_cents,
                d.name AS deceased_name
           FROM orders o LEFT JOIN deceased d ON d.id = o.deceased_id
          WHERE o.customer_id = ? AND o.deleted_at IS NULL
          ORDER BY o.created_at DESC`,
      )
      .bind(id)
      .all(),
  ]);
  return c.json({ customer, deceased: deceased.results, orders: orders.results });
});

customers.patch("/:id", async (c) => {
  const db = c.env.DB;
  const user = c.get("user");
  const id = c.req.param("id");
  const customer = await loadCustomer(db, id, false);
  if (!customer) return c.json({ error: "That customer wasn't found." }, 404);
  const body = await readJson(c);
  const writes: D1PreparedStatement[] = [];
  const changes: { field: string; old: string | null; new: string | null }[] = [];

  for (const [field, label] of CUSTOMER_FIELDS) {
    if (!has(body, field)) continue;
    const value =
      field === "name" ? reqStr(body, field, { label, max: 200 }) : optStr(body, field, { label, max: field === "notes" ? 5000 : 500 });
    if (value === customer[field]) continue;
    changes.push({ field, old: customer[field], new: value });
    writes.push(db.prepare(`UPDATE customers SET ${field} = ? WHERE id = ?`).bind(value, id));
    if (field === "phone") {
      writes.push(db.prepare("UPDATE customers SET phone_digits = ? WHERE id = ?").bind(value ? phoneDigits(value) : null, id));
    }
  }

  // People who passed. Entries with an id change only the fields sent; entries
  // without an id are added. Nobody is removed just by being left out of the
  // list (so an out-of-date form can't drop someone another person added).
  // Removing someone is Owner-only and soft (`remove_deceased: [ids]`).
  const personChanges: { name: string; field: string; old: string | null; new: string | null }[] = [];
  if (has(body, "deceased") || has(body, "remove_deceased")) {
    const { results: existing } = await db
      .prepare("SELECT * FROM deceased WHERE customer_id = ? AND deleted_at IS NULL")
      .bind(id)
      .all<Record<string, string | null> & { id: string; name: string }>();
    const raw = body.deceased ?? [];
    if (!Array.isArray(raw)) throw new HttpError(400, "The list of people who passed is not right.");
    for (const item of raw) {
      if (!item || typeof item !== "object") throw new HttpError(400, "The list of people who passed is not right.");
      const d = item as Record<string, unknown>;
      const personId = optStr(d, "id");
      if (!personId) {
        const [p] = readDeceased([d]);
        writes.push(insertDeceased(db, id, p));
        personChanges.push({ name: p.name, field: "deceased", old: null, new: p.name });
        continue;
      }
      const row = existing.find((e) => e.id === personId);
      if (!row) throw new HttpError(400, "One of those people isn't on this customer.");
      const [full] = readDeceased([{ ...row, ...d }]);
      for (const col of DECEASED_COLUMNS) {
        if (!has(d, col) || full[col] === row[col]) continue;
        personChanges.push({ name: full.name, field: `deceased_${col}`, old: row[col], new: full[col] });
        writes.push(db.prepare(`UPDATE deceased SET ${col} = ? WHERE id = ?`).bind(full[col], personId));
      }
    }
    const removals = body.remove_deceased ?? [];
    if (!Array.isArray(removals)) throw new HttpError(400, "The list of people to remove is not right.");
    if (removals.length && user.role !== "owner") return c.json({ error: "Only the owner can remove someone." }, 403);
    for (const rid of removals) {
      const row = existing.find((e) => e.id === rid);
      if (!row) continue;
      const used = await db
        .prepare("SELECT number FROM orders WHERE deceased_id = ? AND deleted_at IS NULL LIMIT 1")
        .bind(rid)
        .first<{ number: string }>();
      if (used) throw new HttpError(409, `Order ${used.number} is for ${row.name}. Change that order first, then remove them.`);
      writes.push(db.prepare("UPDATE deceased SET deleted_at = ? WHERE id = ?").bind(now(), rid));
      personChanges.push({ name: row.name, field: "deceased", old: row.name, new: null });
    }
  }

  // Customer changes also show up in the log of each of their orders.
  if (changes.length || personChanges.length) {
    const { results: orderIds } = await db
      .prepare("SELECT id FROM orders WHERE customer_id = ? AND deleted_at IS NULL")
      .bind(id)
      .all<{ id: string }>();
    for (const o of orderIds) {
      for (const ch of changes) {
        writes.push(
          activityStatement(db, { orderId: o.id, userId: user.id, kind: "field", field: `customer_${ch.field}`, oldValue: ch.old, newValue: ch.new }),
        );
      }
      for (const ch of personChanges) {
        writes.push(
          activityStatement(db, { orderId: o.id, userId: user.id, kind: "field", field: ch.field, oldValue: ch.old, newValue: ch.new, note: ch.name }),
        );
      }
    }
  }
  if (writes.length) await db.batch(writes);
  return c.json({ ok: true });
});

customers.delete("/:id", requireOwner, async (c) => {
  const db = c.env.DB;
  const id = c.req.param("id");
  const customer = await loadCustomer(db, id, false);
  if (!customer) return c.json({ error: "That customer wasn't found." }, 404);
  const open = await db.prepare("SELECT COUNT(*) AS n FROM orders WHERE customer_id = ? AND deleted_at IS NULL").bind(id).first<{ n: number }>();
  if (open && open.n > 0) {
    return c.json({ error: "This customer still has orders. Delete those orders first." }, 409);
  }
  await db.prepare("UPDATE customers SET deleted_at = ? WHERE id = ?").bind(now(), id).run();
  return c.json({ ok: true });
});

customers.post("/:id/restore", requireOwner, async (c) => {
  const res = await c.env.DB.prepare("UPDATE customers SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL")
    .bind(c.req.param("id"))
    .run();
  if (!res.meta.changes) return c.json({ error: "That customer wasn't found in the deleted list." }, 404);
  return c.json({ ok: true });
});

export default customers;
