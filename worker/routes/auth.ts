import { Hono } from "hono";
import { isValidTimezone } from "../../shared/orderNumber";
import { claimAttempt, clearFailures, LOCKED_MESSAGE, SETUP_CODE_KEY } from "../auth/lockout";
import { hashPassword, MIN_PASSWORD_LENGTH, PBKDF2_ITERATIONS, secretsEqual, verifyPassword } from "../auth/password";
import { createSession, deleteUserSessions, endSession } from "../auth/session";
import { HttpError, requireUser } from "../middleware";
import { newId, now, type AppEnv } from "../types";
import { checkEmail, normalizeEmail, readJson, reqStr } from "../validate";

const auth = new Hono<AppEnv>();

export function checkPassword(pw: unknown): string {
  if (typeof pw !== "string" || pw.length < MIN_PASSWORD_LENGTH) {
    throw new HttpError(400, `Passwords need at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  if (pw.length > 200) throw new HttpError(400, "That password is too long.");
  return pw;
}

/** A short setup code could be guessed, and it can reset the Owner password. */
export const MIN_SETUP_CODE_LENGTH = 12;

/** Checks the setup code. Every try counts toward a 15-minute lock after 10. */
async function checkSetupCode(db: D1Database, envCode: string | undefined, given: unknown) {
  if (!envCode || envCode.trim() === "") {
    throw new HttpError(
      500,
      "This shop has no setup code yet. Set SETUP_CODE in Cloudflare (Workers & Pages → monument-orders → Settings → Variables and Secrets), or run `npm start` on a shop computer.",
    );
  }
  if (envCode.trim().length < MIN_SETUP_CODE_LENGTH) {
    throw new HttpError(
      500,
      `This shop's setup code is too short to be safe (it needs at least ${MIN_SETUP_CODE_LENGTH} characters, like maple-granite-river-42). Change SETUP_CODE in Cloudflare (Workers & Pages → monument-orders → Settings → Variables and Secrets), then try again.`,
    );
  }
  if (!(await claimAttempt(db, SETUP_CODE_KEY))) throw new HttpError(429, LOCKED_MESSAGE);
  if (typeof given !== "string" || !(await secretsEqual(given.trim(), envCode.trim()))) {
    throw new HttpError(403, "That setup code isn't right.");
  }
}

async function anyUsers(db: D1Database): Promise<boolean> {
  return !!(await db.prepare("SELECT 1 AS x FROM users LIMIT 1").first());
}

auth.get("/setup/status", async (c) => {
  return c.json({ needsSetup: !(await anyUsers(c.env.DB)) });
});

auth.post("/setup", async (c) => {
  const db = c.env.DB;
  if (await anyUsers(db)) return c.json({ error: "This shop is already set up. Please log in." }, 409);
  const body = await readJson(c);
  await checkSetupCode(db, c.env.SETUP_CODE, body.setupCode);
  const shopName = reqStr(body, "shopName", { label: "Shop name", max: 120 });
  const timezone = reqStr(body, "timezone", { label: "Timezone", max: 64 });
  if (!isValidTimezone(timezone)) throw new HttpError(400, "That timezone isn't recognized.");
  const name = reqStr(body, "name", { label: "Your name", max: 120 });
  const email = checkEmail(reqStr(body, "email", { label: "Email" }));
  const password = checkPassword(body.password);

  const h = await hashPassword(password);
  const id = newId();
  const at = now();
  // One transaction: the owner is only created if there are still no users,
  // so two people racing through setup can't both become owner.
  const [userInsert] = await db.batch([
    db
      .prepare(
        `INSERT INTO users (id, name, email, role, password_hash, password_salt, password_iterations, disabled, created_at)
         SELECT ?, ?, ?, 'owner', ?, ?, ?, 0, ? WHERE NOT EXISTS (SELECT 1 FROM users)`,
      )
      .bind(id, name, email, h.hash, h.salt, h.iterations, at),
    db
      .prepare(
        `INSERT INTO shop (id, name, timezone, created_at)
         SELECT 'shop', ?, ?, ? WHERE EXISTS (SELECT 1 FROM users WHERE id = ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, timezone = excluded.timezone`,
      )
      .bind(shopName, timezone, at, id),
    clearFailures(db, SETUP_CODE_KEY),
  ]);
  if (!userInsert.meta.changes) return c.json({ error: "This shop is already set up. Please log in." }, 409);
  await createSession(c, id);
  return c.json({ ok: true });
});

type UserRow = {
  id: string;
  role: string;
  disabled: number;
  password_hash: string;
  password_salt: string;
  password_iterations: number;
};

auth.post("/login", async (c) => {
  const db = c.env.DB;
  const body = await readJson(c);
  const email = normalizeEmail(typeof body.email === "string" ? body.email : "");
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || !password) return c.json({ error: "Enter your email and password." }, 400);
  if (!(await claimAttempt(db, email))) return c.json({ error: LOCKED_MESSAGE }, 429);

  const user = await db
    .prepare(
      "SELECT id, role, disabled, password_hash, password_salt, password_iterations FROM users WHERE email = ?",
    )
    .bind(email)
    .first<UserRow>();
  let ok = false;
  if (user) {
    ok = await verifyPassword(password, user.password_hash, user.password_salt, user.password_iterations);
  } else {
    await hashPassword(password); // same work either way, so timing doesn't reveal which emails exist
  }
  if (!ok || !user) return c.json({ error: "Wrong email or password." }, 401);
  if (user.disabled) {
    return c.json({ error: "This login has been turned off. Ask the shop owner." }, 401);
  }

  const writes = [clearFailures(db, email)];
  // Only upgrade weaker hashes; never weaken a stronger stored one.
  if (user.password_iterations < PBKDF2_ITERATIONS) {
    const h = await hashPassword(password);
    writes.push(
      db
        .prepare("UPDATE users SET password_hash = ?, password_salt = ?, password_iterations = ? WHERE id = ?")
        .bind(h.hash, h.salt, h.iterations, user.id),
    );
  }
  // Tidy up expired sessions now and then.
  writes.push(db.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now()));
  await db.batch(writes);
  await createSession(c, user.id);
  return c.json({ ok: true });
});

auth.post("/logout", async (c) => {
  await endSession(c);
  return c.json({ ok: true });
});

auth.post("/reset-owner", async (c) => {
  const db = c.env.DB;
  const body = await readJson(c);
  await checkSetupCode(db, c.env.SETUP_CODE, body.setupCode);
  const email = checkEmail(reqStr(body, "email", { label: "Email" }));
  const password = checkPassword(body.password);
  const owner = await db
    .prepare("SELECT id FROM users WHERE email = ? AND role = 'owner'")
    .bind(email)
    .first<{ id: string }>();
  if (!owner) return c.json({ error: "No owner login uses that email." }, 404);
  const h = await hashPassword(password);
  await db.batch([
    db
      .prepare(
        "UPDATE users SET password_hash = ?, password_salt = ?, password_iterations = ?, disabled = 0 WHERE id = ?",
      )
      .bind(h.hash, h.salt, h.iterations, owner.id),
    deleteUserSessions(db, owner.id),
    clearFailures(db, email),
    clearFailures(db, SETUP_CODE_KEY),
  ]);
  return c.json({ ok: true });
});

auth.get("/me", requireUser, async (c) => {
  const user = c.get("user");
  const shop = await c.env.DB.prepare("SELECT name, timezone FROM shop WHERE id = 'shop'").first<{
    name: string;
    timezone: string;
  }>();
  return c.json({ ...user, shop: shop ?? { name: "", timezone: "UTC" } });
});

/** Names of active users, for the salesperson picker. Open to staff; no emails or roles. */
auth.get("/people", requireUser, async (c) => {
  const { results } = await c.env.DB.prepare("SELECT id, name FROM users WHERE disabled = 0 ORDER BY name COLLATE NOCASE").all();
  return c.json(results);
});

export default auth;
