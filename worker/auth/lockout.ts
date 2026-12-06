// After 10 wrong tries, a login email (or the setup code) is locked for 15 minutes.

export const MAX_TRIES = 10;
export const LOCK_MINUTES = 15;
export const LOCKED_MESSAGE = "Too many tries. Try again in 15 minutes.";

/** Key used to throttle guesses at the setup code. Can't collide with an email. */
export const SETUP_CODE_KEY = "#setup-code";

export async function isLocked(db: D1Database, key: string): Promise<boolean> {
  const row = await db
    .prepare("SELECT locked_until FROM login_attempts WHERE email = ?")
    .bind(key)
    .first<{ locked_until: string | null }>();
  return !!row?.locked_until && row.locked_until > new Date().toISOString();
}

export async function recordFailure(db: D1Database, key: string): Promise<void> {
  const row = await db
    .prepare(
      `INSERT INTO login_attempts (email, failed_count, locked_until) VALUES (?, 1, NULL)
       ON CONFLICT(email) DO UPDATE SET failed_count = failed_count + 1
       RETURNING failed_count`,
    )
    .bind(key)
    .first<{ failed_count: number }>();
  if ((row?.failed_count ?? 0) >= MAX_TRIES) {
    const until = new Date(Date.now() + LOCK_MINUTES * 60 * 1000).toISOString();
    await db
      .prepare("UPDATE login_attempts SET failed_count = 0, locked_until = ? WHERE email = ?")
      .bind(until, key)
      .run();
  }
}

export function clearFailures(db: D1Database, key: string): D1PreparedStatement {
  return db.prepare("DELETE FROM login_attempts WHERE email = ?").bind(key);
}
