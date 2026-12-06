// Database tables. Every id is a text UUID unless noted, every timestamp is ISO
// text, and money is always whole cents (integers), never floats.
//
// RULE: changes here must never lose a shop's data. After editing, run
// `npm run db:generate` and read the new SQL file in drizzle/. If it rebuilds a
// table (DROP TABLE), it must copy the rows across first. `npm test` checks this.
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const shop = sqliteTable("shop", {
  id: text("id").primaryKey(), // always "shop"
  name: text("name").notNull(),
  timezone: text("timezone").notNull(),
  created_at: text("created_at").notNull(),
});

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(), // stored lowercased
    role: text("role", { enum: ["owner", "staff"] }).notNull(),
    password_hash: text("password_hash").notNull(),
    password_salt: text("password_salt").notNull(),
    password_iterations: integer("password_iterations").notNull(),
    disabled: integer("disabled").notNull().default(0),
    created_at: text("created_at").notNull(),
  },
  (t) => [uniqueIndex("users_email_unique").on(t.email)],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(), // random 32-byte hex token
    user_id: text("user_id").notNull(),
    expires_at: text("expires_at").notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.user_id)],
);

export const loginAttempts = sqliteTable("login_attempts", {
  email: text("email").primaryKey(),
  failed_count: integer("failed_count").notNull().default(0),
  locked_until: text("locked_until"),
});

export const customers = sqliteTable(
  "customers",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    phone: text("phone"),
    phone_digits: text("phone_digits"),
    email: text("email"),
    address: text("address"),
    notes: text("notes"),
    created_at: text("created_at").notNull(),
    deleted_at: text("deleted_at"),
  },
  (t) => [index("customers_name_idx").on(t.name), index("customers_phone_idx").on(t.phone_digits)],
);

export const deceased = sqliteTable(
  "deceased",
  {
    id: text("id").primaryKey(),
    customer_id: text("customer_id").notNull(),
    name: text("name").notNull(),
    birth_date: text("birth_date"),
    death_date: text("death_date"),
    cemetery_name: text("cemetery_name"),
    cemetery_city: text("cemetery_city"),
    cemetery_section_lot: text("cemetery_section_lot"),
    deleted_at: text("deleted_at"),
  },
  (t) => [index("deceased_customer_idx").on(t.customer_id)],
);

export const orderCounters = sqliteTable("order_counters", {
  year: integer("year").primaryKey(),
  last_number: integer("last_number").notNull(),
});

export const orders = sqliteTable(
  "orders",
  {
    id: text("id").primaryKey(),
    number: text("number").notNull(),
    customer_id: text("customer_id").notNull(),
    deceased_id: text("deceased_id"),
    order_date: text("order_date").notNull(), // YYYY-MM-DD in the shop's timezone
    salesperson_id: text("salesperson_id"),
    product_type: text("product_type").notNull(),
    granite_color: text("granite_color"),
    size: text("size"),
    design_notes: text("design_notes"),
    status: text("status").notNull(), // a key from shared/statuses.ts
    cemetery_approval: text("cemetery_approval").notNull().default("not_needed"),
    total_cents: integer("total_cents").notNull().default(0),
    created_at: text("created_at").notNull(),
    updated_at: text("updated_at").notNull(),
    deleted_at: text("deleted_at"),
  },
  (t) => [
    uniqueIndex("orders_number_unique").on(t.number),
    index("orders_customer_idx").on(t.customer_id),
    index("orders_status_idx").on(t.status),
  ],
);

export const payments = sqliteTable(
  "payments",
  {
    id: text("id").primaryKey(),
    order_id: text("order_id").notNull(),
    paid_on: text("paid_on").notNull(),
    amount_cents: integer("amount_cents").notNull(),
    method: text("method").notNull(), // cash | check | card | other
    is_deposit: integer("is_deposit").notNull().default(0),
    voided_at: text("voided_at"),
    voided_by: text("voided_by"),
  },
  (t) => [index("payments_order_idx").on(t.order_id)],
);

export const attachments = sqliteTable(
  "attachments",
  {
    id: text("id").primaryKey(),
    order_id: text("order_id").notNull(),
    r2_key: text("r2_key").notNull(),
    filename: text("filename").notNull(),
    content_type: text("content_type").notNull(),
    size_bytes: integer("size_bytes").notNull(),
    uploaded_by: text("uploaded_by"),
    created_at: text("created_at").notNull(),
    deleted_at: text("deleted_at"),
  },
  (t) => [index("attachments_order_idx").on(t.order_id)],
);

export const activity = sqliteTable(
  "activity",
  {
    id: text("id").primaryKey(),
    order_id: text("order_id").notNull(),
    user_id: text("user_id"),
    at: text("at").notNull(),
    kind: text("kind").notNull(),
    field: text("field"),
    old_value: text("old_value"),
    new_value: text("new_value"),
    note: text("note"),
  },
  (t) => [index("activity_order_idx").on(t.order_id, t.at)],
);

/** Small settings and cached values (for example, the latest release info). */
export const kv = sqliteTable("kv", {
  key: text("key").primaryKey(),
  value: text("value"),
  updated_at: text("updated_at").notNull(),
});
