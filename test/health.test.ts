import { version as CURRENT } from "../version.json";
import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("health", () => {
  it("GET /api/health answers with the version", async () => {
    const res = await SELF.fetch("http://shop.test/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, version: CURRENT });
  });
});
