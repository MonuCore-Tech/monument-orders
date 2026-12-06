import { newId, now } from "./types";

export type ActivityKind =
  | "created"
  | "field"
  | "status"
  | "payment"
  | "payment_void"
  | "approval"
  | "attachment"
  | "note"
  | "deleted"
  | "restored";

export type ActivityEntry = {
  orderId: string;
  userId: string | null;
  kind: ActivityKind;
  field?: string | null;
  oldValue?: string | null;
  newValue?: string | null;
  note?: string | null;
};

/** A statement that adds one line to an order's activity log (run it in a batch). */
export function activityStatement(db: D1Database, e: ActivityEntry, at: string = now()): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO activity (id, order_id, user_id, at, kind, field, old_value, new_value, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(newId(), e.orderId, e.userId, at, e.kind, e.field ?? null, e.oldValue ?? null, e.newValue ?? null, e.note ?? null);
}

export async function logActivity(db: D1Database, e: ActivityEntry): Promise<void> {
  await activityStatement(db, e).run();
}

export async function getActivity(db: D1Database, orderId: string) {
  const { results } = await db
    .prepare(
      `SELECT a.id, a.at, a.kind, a.field, a.old_value, a.new_value, a.note, a.user_id, u.name AS user_name
         FROM activity a LEFT JOIN users u ON u.id = a.user_id
        WHERE a.order_id = ?
        ORDER BY a.at DESC, a.rowid DESC`,
    )
    .bind(orderId)
    .all();
  return results;
}
