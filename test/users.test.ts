import { describe, expect, it } from "vitest";
import { api, json, login, shopWithStaff, STAFF } from "./helpers";

describe("users and roles", () => {
  it("owner sees the users list, without password data", async () => {
    const { owner } = await shopWithStaff();
    const res = await api("/api/users", { cookie: owner });
    expect(res.status).toBe(200);
    const list = await json<Record<string, unknown>[]>(res);
    expect(list.map((u) => u.email).sort()).toEqual(["owner@example.com", "staff@example.com"]);
    for (const u of list) {
      expect(u).not.toHaveProperty("password_hash");
      expect(u).not.toHaveProperty("password_salt");
    }
  });

  it("staff calling owner-only user routes directly gets 403", async () => {
    const { staff, staffId } = await shopWithStaff();
    expect((await api("/api/users", { cookie: staff })).status).toBe(403);
    expect((await api("/api/users", { cookie: staff, body: { name: "X", email: "x@example.com", password: "password-123", role: "staff" } })).status).toBe(403);
    expect((await api(`/api/users/${staffId}`, { method: "PATCH", cookie: staff, body: { password: "taken-over-1" } })).status).toBe(403);
  });

  it("no one can reach user routes without logging in", async () => {
    expect((await api("/api/users")).status).toBe(401);
  });

  it("rejects a duplicate email and a short password", async () => {
    const { owner } = await shopWithStaff();
    expect((await api("/api/users", { cookie: owner, body: { name: "Dup", email: "STAFF@example.com", password: "password-123", role: "staff" } })).status).toBe(409);
    expect((await api("/api/users", { cookie: owner, body: { name: "Short", email: "short@example.com", password: "1234567", role: "staff" } })).status).toBe(400);
  });

  it("owner resets a staff password", async () => {
    const { owner, staffId } = await shopWithStaff();
    const res = await api(`/api/users/${staffId}`, { method: "PATCH", cookie: owner, body: { password: "new-staff-pass" } });
    expect(res.status).toBe(200);
    expect((await api("/api/login", { body: { email: STAFF.email, password: STAFF.password } })).status).toBe(401);
    await login(STAFF.email, "new-staff-pass");
  });

  it("owner cannot disable themselves", async () => {
    const { owner, ownerId } = await shopWithStaff();
    const res = await api(`/api/users/${ownerId}`, { method: "PATCH", cookie: owner, body: { disabled: true } });
    expect(res.status).toBe(400);
  });

  it("a disabled staff member with an open session is rejected on the next request, and can't log in", async () => {
    const { owner, staffId } = await shopWithStaff();
    const staffCookie = await login(STAFF.email, "new-staff-pass");
    expect((await api("/api/me", { cookie: staffCookie })).status).toBe(200);

    const res = await api(`/api/users/${staffId}`, { method: "PATCH", cookie: owner, body: { disabled: true } });
    expect(res.status).toBe(200);
    expect((await api("/api/me", { cookie: staffCookie })).status).toBe(401);
    const again = await api("/api/login", { body: { email: STAFF.email, password: "new-staff-pass" } });
    expect(again.status).toBe(401);

    await api(`/api/users/${staffId}`, { method: "PATCH", cookie: owner, body: { disabled: false } });
    await login(STAFF.email, "new-staff-pass");
  });
});

describe("people list for the salesperson picker", () => {
  it("any logged-in user gets names of active users only, nothing else", async () => {
    await shopWithStaff();
    const staff = await login(STAFF.email, "new-staff-pass");
    const res = await api("/api/people", { cookie: staff });
    expect(res.status).toBe(200);
    const people = await json<Record<string, unknown>[]>(res);
    expect(people.map((p) => Object.keys(p).sort())).toEqual([["id", "name"], ["id", "name"]]);
    expect((await api("/api/people")).status).toBe(401);
  });
});
