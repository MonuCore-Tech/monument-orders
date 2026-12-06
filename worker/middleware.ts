import type { MiddlewareHandler } from "hono";
import { readSessionUser } from "./auth/session";
import type { AppEnv } from "./types";

export class HttpError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 413 | 415 | 429 | 500,
    message: string,
  ) {
    super(message);
  }
}

/** Logged-in, not-disabled user required. */
export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = await readSessionUser(c);
  if (!user) return c.json({ error: "Please log in." }, 401);
  c.set("user", user);
  await next();
};

/** Owner only. Use after requireUser. */
export const requireOwner: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.get("user")?.role !== "owner") {
    return c.json({ error: "Only the owner can do that." }, 403);
  }
  await next();
};

/**
 * Blocks changes sent from other websites. Browsers add an Origin header to
 * POST/PATCH/DELETE requests; if it names a different site, refuse.
 * (The session cookie is also SameSite=Lax, which covers most of this.)
 */
export const sameOriginForChanges: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    const origin = c.req.header("origin");
    if (origin && origin !== "null") {
      let host: string | null;
      try {
        host = new URL(origin).host;
      } catch {
        host = null;
      }
      if (host !== new URL(c.req.url).host) {
        return c.json({ error: "That request came from another website and was blocked." }, 403);
      }
    }
  }
  await next();
};
