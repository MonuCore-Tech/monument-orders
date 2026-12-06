// After 10 wrong tries, a login email (or the setup code) is locked for 15 minutes.
//
// Each attempt is counted *before* the password or code is checked, in one
// database step, so firing many guesses at once can't slip past the limit.
// A correct attempt clears the count.

export const MAX_TRIES = 10;
export const LOCK_MINUTES = 15;
export const LOCKED_MESSAGE = "Too many tries. Try again in 15 minutes.";

/** Key used to throttle guesses at the setup code. Can't collide with an email. */
export const SETUP_CODE_KEY = "#setup-code";

/** Counts one attempt. Returns false if this key is locked (or just became locked). */
export async function claimAttempt(db: D1Database, key: string): Promise<boolean> {
  const nowIso = new Date().toISOString();
  const row = await db
    .prepare(
      `INSERT INTO login_attempts (email, failed_count, locked_until) VALUES (?1, 1, NULL)
       ON CONFLICT(email) DO UPDATE SET
         failed_count = CASE WHEN locked_until IS NOT NULL AND locked_until <= ?2 THEN 1 ELSE failed_count + 1 END,
         locked_until = CASE WHEN locked_until IS NOT NULL AND locked_until <= ?2 THEN NULL ELSE locked_until END
       RETURNING failed_count, locked_until`,
    )
    .bind(key, nowIso)
    .first<{ failed_count: number; locked_until: string | null }>();
  if (row?.locked_until && row.locked_until > nowIso) return false;
  if ((row?.failed_count ?? 0) > MAX_TRIES) {
    const until = new Date(Date.now() + LOCK_MINUTES * 60 * 1000).toISOString();
    await db
      .prepare("UPDATE login_attempts SET locked_until = ? WHERE email = ? AND locked_until IS NULL")
      .bind(until, key)
      .run();
    return false;
  }
  return true;
}

export function clearFailures(db: D1Database, key: string): D1PreparedStatement {
  return db.prepare("DELETE FROM login_attempts WHERE email = ?").bind(key);
}
