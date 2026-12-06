import { SELF } from "cloudflare:test";

export const BASE = "http://shop.test";
export const SETUP_CODE = "test-setup-code";
export const OWNER = { name: "Pat Owner", email: "owner@example.com", password: "owner-pass-123" };
export const STAFF = { name: "Sam Staff", email: "staff@example.com", password: "staff-pass-123" };

export type ApiOptions = { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> };

export async function api(path: string, opts: ApiOptions = {}) {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.cookie) headers.cookie = opts.cookie;
  let body: BodyInit | undefined;
  if (opts.body instanceof FormData) body = opts.body;
  else if (opts.body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  return SELF.fetch(`${BASE}${path}`, { method: opts.method ?? (body ? "POST" : "GET"), headers, body });
}

export async function json<T = Record<string, unknown>>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

export function cookieFrom(res: Response): string {
  const raw = res.headers.get("set-cookie") ?? "";
  const m = /mo_session=[^;]*/.exec(raw);
  if (!m) throw new Error(`no session cookie in: ${raw}`);
  return m[0];
}

export async function setupShop(timezone = "America/Chicago"): Promise<string> {
  const res = await api("/api/setup", {
    body: { setupCode: SETUP_CODE, shopName: "Test Monuments", timezone, ...OWNER },
  });
  if (res.status !== 200) throw new Error(`setup failed: ${res.status} ${await res.text()}`);
  return cookieFrom(res);
}

export async function login(email: string, password: string): Promise<string> {
  const res = await api("/api/login", { body: { email, password } });
  if (res.status !== 200) throw new Error(`login failed: ${res.status} ${await res.text()}`);
  return cookieFrom(res);
}

/** Sets up the shop (once per test file) and returns owner and staff cookies. */
let cached: { owner: string; staff: string; staffId: string; ownerId: string } | null = null;
export async function shopWithStaff() {
  if (cached) return cached;
  const owner = await setupShop();
  const created = await api("/api/users", { cookie: owner, body: { ...STAFF, role: "staff" } });
  if (created.status !== 201) throw new Error(`add staff failed: ${created.status} ${await created.text()}`);
  const staffId = (await json<{ id: string }>(created)).id;
  const me = await json<{ id: string }>(await api("/api/me", { cookie: owner }));
  const staff = await login(STAFF.email, STAFF.password);
  cached = { owner, staff, staffId, ownerId: me.id };
  return cached;
}
