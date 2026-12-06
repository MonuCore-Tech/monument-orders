import type { Context } from "hono";
import { HttpError } from "./middleware";

// Small input checks. Error messages are shown to shop staff, so keep them plain.

export async function readJson(c: Context): Promise<Record<string, unknown>> {
  try {
    const body = await c.req.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw new HttpError(400, "Something was wrong with that form. Please try again.");
}

type StrOpts = { max?: number; label?: string };

/** Required text: trimmed, not empty. */
export function reqStr(body: Record<string, unknown>, key: string, opts: StrOpts = {}): string {
  const v = optStr(body, key, opts);
  if (!v) throw new HttpError(400, `${opts.label ?? key} is required.`);
  return v;
}

/** Optional text: trimmed; empty becomes null. */
export function optStr(body: Record<string, unknown>, key: string, opts: StrOpts = {}): string | null {
  const v = body[key];
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") throw new HttpError(400, `${opts.label ?? key} should be text.`);
  const t = v.trim();
  if (t.length > (opts.max ?? 2000)) throw new HttpError(400, `${opts.label ?? key} is too long.`);
  return t === "" ? null : t;
}

export function has(body: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, key);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function checkEmail(email: string): string {
  const e = normalizeEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 254) {
    throw new HttpError(400, "That email address doesn't look right.");
  }
  return e;
}

export function cents(body: Record<string, unknown>, key: string, label: string): number {
  const v = body[key];
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0) {
    throw new HttpError(400, `${label} must be a dollar amount.`);
  }
  return v;
}
