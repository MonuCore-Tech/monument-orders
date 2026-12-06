export type Shop = { name: string; timezone: string };

export async function getShop(db: D1Database): Promise<Shop> {
  const row = await db.prepare("SELECT name, timezone FROM shop WHERE id = 'shop'").first<Shop>();
  return row ?? { name: "", timezone: "UTC" };
}

/** Escapes % and _ for a LIKE pattern (use with ESCAPE '\'). */
export function likePattern(s: string): string {
  return `%${s.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}

/** SQL for an order's balance: total minus payments that weren't voided. */
export const BALANCE_SQL = `(o.total_cents - COALESCE((SELECT SUM(p.amount_cents) FROM payments p WHERE p.order_id = o.id AND p.voided_at IS NULL), 0))`;
