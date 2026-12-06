import { Hono } from "hono";
import { hashPassword } from "../auth/password";
import { deleteUserSessions } from "../auth/session";
import { requireOwner, requireUser } from "../middleware";
import { newId, now, type AppEnv } from "../types";
import { checkEmail, has, readJson, reqStr } from "../validate";
import { checkPassword } from "./auth";

// Owner only: the server checks this, not just the menu.
const users = new Hono<AppEnv>();
users.use("*", requireUser, requireOwner);

const PUBLIC_COLUMNS = "id, name, email, role, disabled, created_at";

users.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT ${PUBLIC_COLUMNS} FROM users ORDER BY role = 'owner' DESC, name COLLATE NOCASE`,
  ).all();
  return c.json(results.map((u) => ({ ...u, disabled: !!u.disabled })));
});

users.post("/", async (c) => {
  const db = c.env.DB;
  const body = await readJson(c);
  const name = reqStr(body, "name", { label: "Name", max: 120 });
  const email = checkEmail(reqStr(body, "email", { label: "Email" }));
  const password = checkPassword(body.password);
  const exists = await db.prepare("SELECT 1 AS x FROM users WHERE email = ?").bind(email).first();
  if (exists) return c.json({ error: "Someone already uses that email." }, 409);
  const h = await hashPassword(password);
  const id = newId();
  await db
    .prepare(
      `INSERT INTO users (id, name, email, role, password_hash, password_salt, password_iterations, disabled, created_at)
       VALUES (?, ?, ?, 'staff', ?, ?, ?, 0, ?)`,
    )
    .bind(id, name, email, h.hash, h.salt, h.iterations, now())
    .run();
  return c.json({ id, name, email, role: "staff", disabled: false }, 201);
});

users.patch("/:id", async (c) => {
  const db = c.env.DB;
  const id = c.req.param("id");
  const me = c.get("user");
  const body = await readJson(c);
  const target = await db.prepare("SELECT id FROM users WHERE id = ?").bind(id).first();
  if (!target) return c.json({ error: "That person wasn't found." }, 404);

  const writes: D1PreparedStatement[] = [];
  if (has(body, "name")) {
    writes.push(db.prepare("UPDATE users SET name = ? WHERE id = ?").bind(reqStr(body, "name", { label: "Name", max: 120 }), id));
  }
  if (has(body, "disabled")) {
    const disabled = body.disabled === true;
    if (disabled && id === me.id) return c.json({ error: "You can't turn off your own login." }, 400);
    writes.push(db.prepare("UPDATE users SET disabled = ? WHERE id = ?").bind(disabled ? 1 : 0, id));
    if (disabled) writes.push(deleteUserSessions(db, id));
  }
  if (has(body, "password")) {
    const h = await hashPassword(checkPassword(body.password));
    writes.push(
      db
        .prepare("UPDATE users SET password_hash = ?, password_salt = ?, password_iterations = ? WHERE id = ?")
        .bind(h.hash, h.salt, h.iterations, id),
    );
    // A new password signs that person out everywhere (except the owner's own session).
    if (id !== me.id) writes.push(deleteUserSessions(db, id));
  }
  if (writes.length) await db.batch(writes);
  const row = await db.prepare(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = ?`).bind(id).first();
  return c.json({ ...row, disabled: !!row?.disabled });
});

export default users;
