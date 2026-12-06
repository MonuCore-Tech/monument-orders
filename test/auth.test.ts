import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { hashPassword, PBKDF2_ITERATIONS, verifyPassword } from "../worker/auth/password";
import { api, cookieFrom, json, login, OWNER, SETUP_CODE } from "./helpers";

describe("passwords", () => {
  it("hashes with PBKDF2 and verifies", async () => {
    const h = await hashPassword("granite-and-bronze", 1000);
    expect(h.iterations).toBe(1000);
    expect(h.salt).toMatch(/^[0-9a-f]{32}$/);
    expect(await verifyPassword("granite-and-bronze", h.hash, h.salt, h.iterations)).toBe(true);
    expect(await verifyPassword("granite-and-bronzE", h.hash, h.salt, h.iterations)).toBe(false);
  });
  it("never goes above the Workers limit of 100,000 iterations", () => {
    expect(PBKDF2_ITERATIONS).toBeLessThanOrEqual(100000);
    expect(PBKDF2_ITERATIONS).toBeGreaterThanOrEqual(10000);
  });
});

describe("first-run setup", () => {
  it("says setup is needed before anyone exists", async () => {
    expect(await json(await api("/api/setup/status"))).toEqual({ needsSetup: true });
    expect((await api("/api/me")).status).toBe(401);
  });

  it("rejects a wrong setup code", async () => {
    const res = await api("/api/setup", {
      body: { setupCode: "nope", shopName: "X", timezone: "UTC", ...OWNER },
    });
    expect(res.status).toBe(403);
  });

  it("rejects a short password", async () => {
    const res = await api("/api/setup", {
      body: { setupCode: SETUP_CODE, shopName: "X", timezone: "UTC", ...OWNER, password: "short" },
    });
    expect(res.status).toBe(400);
  });

  it("works once, logs the owner in, then is gone for good", async () => {
    const res = await api("/api/setup", {
      body: { setupCode: SETUP_CODE, shopName: "Test Monuments", timezone: "America/Chicago", ...OWNER, email: "Owner@Example.com" },
    });
    expect(res.status).toBe(200);
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Path=/");
    expect(setCookie).not.toContain("Secure"); // plain http here
    const cookie = cookieFrom(res);

    const me = await json(await api("/api/me", { cookie }));
    expect(me).toMatchObject({
      name: OWNER.name,
      email: "owner@example.com",
      role: "owner",
      shop: { name: "Test Monuments", timezone: "America/Chicago" },
    });

    expect(await json(await api("/api/setup/status"))).toEqual({ needsSetup: false });
    const again = await api("/api/setup", {
      body: { setupCode: SETUP_CODE, shopName: "Other", timezone: "UTC", name: "X", email: "x@example.com", password: "password-123" },
    });
    expect(again.status).toBe(409);
  });

  it("sets Secure on the cookie over https", async () => {
    const res = await api("/api/login", { body: { email: OWNER.email, password: OWNER.password } });
    expect(res.status).toBe(200);
    const httpsRes = await (await import("cloudflare:test")).SELF.fetch("https://shop.test/api/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: OWNER.email, password: OWNER.password }),
    });
    expect(httpsRes.headers.get("set-cookie")).toContain("Secure");
  });

  it("logs out", async () => {
    const cookie = await login(OWNER.email, OWNER.password);
    expect((await api("/api/me", { cookie })).status).toBe(200);
    expect((await api("/api/logout", { method: "POST", cookie })).status).toBe(200);
    expect((await api("/api/me", { cookie })).status).toBe(401);
  });

  it("does not store session tokens in plain text", async () => {
    const cookie = await login(OWNER.email, OWNER.password);
    const token = cookie.split("=")[1];
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM sessions WHERE id = ?").bind(token).first<{ n: number }>();
    expect(row?.n).toBe(0);
  });
});

describe("login lockout", () => {
  it("locks an email for 15 minutes after 10 wrong tries, even for the right password", async () => {
    for (let i = 0; i < 10; i++) {
      const res = await api("/api/login", { body: { email: OWNER.email, password: "wrong-password" } });
      expect(res.status).toBe(401);
    }
    const res = await api("/api/login", { body: { email: OWNER.email, password: OWNER.password } });
    expect(res.status).toBe(429);
    expect((await json<{ error: string }>(res)).error).toBe("Too many tries. Try again in 15 minutes.");
  });

  it("the setup code resets the owner's password and clears the lockout", async () => {
    const wrong = await api("/api/reset-owner", {
      body: { setupCode: "nope", email: OWNER.email, password: "brand-new-pass" },
    });
    expect(wrong.status).toBe(403);
    const res = await api("/api/reset-owner", {
      body: { setupCode: SETUP_CODE, email: OWNER.email, password: "brand-new-pass" },
    });
    expect(res.status).toBe(200);
    expect((await api("/api/login", { body: { email: OWNER.email, password: OWNER.password } })).status).toBe(401);
    expect((await api("/api/login", { body: { email: OWNER.email, password: "brand-new-pass" } })).status).toBe(200);
  });

  it("re-hashes an old password with the current iteration count at login", async () => {
    await env.DB.prepare("UPDATE users SET password_iterations = 1000, password_hash = ?, password_salt = ? WHERE email = ?")
      .bind(...(await (async () => { const h = await hashPassword("brand-new-pass", 1000); return [h.hash, h.salt]; })()), OWNER.email)
      .run();
    expect((await api("/api/login", { body: { email: OWNER.email, password: "brand-new-pass" } })).status).toBe(200);
    const row = await env.DB.prepare("SELECT password_iterations AS n FROM users WHERE email = ?").bind(OWNER.email).first<{ n: number }>();
    expect(row?.n).toBe(PBKDF2_ITERATIONS);
  });

  it("never weakens a stronger stored password at login", async () => {
    const strong = PBKDF2_ITERATIONS * 2;
    const h = await hashPassword("brand-new-pass", strong);
    await env.DB.prepare("UPDATE users SET password_iterations = ?, password_hash = ?, password_salt = ? WHERE email = ?")
      .bind(strong, h.hash, h.salt, OWNER.email)
      .run();
    expect((await api("/api/login", { body: { email: OWNER.email, password: "brand-new-pass" } })).status).toBe(200);
    const row = await env.DB.prepare("SELECT password_iterations AS n FROM users WHERE email = ?").bind(OWNER.email).first<{ n: number }>();
    expect(row?.n).toBe(strong);
  });
});

describe("requests from other websites", () => {
  it("rejects changes sent from a different origin", async () => {
    const res = await api("/api/login", {
      body: { email: OWNER.email, password: "brand-new-pass" },
      headers: { origin: "https://evil.example" },
    });
    expect(res.status).toBe(403);
  });
});

describe("guessing many at once", () => {
  it("parallel wrong logins can't get past 10 tries", async () => {
    const email = "parallel@example.com";
    const results = await Promise.all(Array.from({ length: 25 }, () => api("/api/login", { body: { email, password: "nope-nope-nope" } })));
    const counts = results.reduce<Record<number, number>>((m, r) => ((m[r.status] = (m[r.status] ?? 0) + 1), m), {});
    expect(counts[401]).toBeLessThanOrEqual(10);
    expect(counts[429]).toBeGreaterThanOrEqual(15);
  });
});
