import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, json, shopWithStaff } from "./helpers";

type Version = {
  current: string;
  latest: string | null;
  latestNotes: string | null;
  updateAvailable: boolean;
  needsAttention: boolean;
  justUpdatedTo: string | null;
  actionsUrl: string | null;
};

const realFetch = globalThis.fetch;
function mockGitHub(handler: () => Response | Promise<Response>) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith("https://api.github.com/")) return handler();
    return realFetch(input, init);
  });
}

async function clearCache() {
  await env.DB.prepare("DELETE FROM kv WHERE key LIKE 'release:%'").run();
}

afterEach(() => vi.restoreAllMocks());

describe("version check", () => {
  it("is owner only", async () => {
    const { staff } = await shopWithStaff();
    expect((await api("/api/version", { cookie: staff })).status).toBe(403);
  });

  it("reports a newer release with its notes", async () => {
    const { owner } = await shopWithStaff();
    const spy = mockGitHub(() => Response.json({ tag_name: "v0.2.0", body: "Adds a vase color field." }));
    const v = await json<Version>(await api("/api/version", { cookie: owner }));
    expect(v).toMatchObject({ current: "0.1.0", latest: "0.2.0", latestNotes: "Adds a vase color field.", updateAvailable: true, needsAttention: false });
    expect(v.actionsUrl).toBeNull(); // the shop's own repo isn't known to the app
    // cached: a second call doesn't ask GitHub again
    await api("/api/version", { cookie: owner });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("says nothing when already on the latest version", async () => {
    const { owner } = await shopWithStaff();
    await clearCache();
    mockGitHub(() => Response.json({ tag_name: "v0.1.0", body: "" }));
    const v = await json<Version>(await api("/api/version", { cookie: owner }));
    expect(v).toMatchObject({ latest: "0.1.0", updateAvailable: false });
  });

  it("stays quiet when GitHub can't be reached", async () => {
    const { owner } = await shopWithStaff();
    await clearCache();
    mockGitHub(() => {
      throw new TypeError("network down");
    });
    const res = await api("/api/version", { cookie: owner });
    expect(res.status).toBe(200);
    expect(await json<Version>(res)).toMatchObject({ current: "0.1.0", latest: null, updateAvailable: false });
  });

  it("flags an update that has waited more than 2 days as needing attention", async () => {
    const { owner } = await shopWithStaff();
    await clearCache();
    mockGitHub(() => Response.json({ tag_name: "v0.3.0", body: "" }));
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
    await env.DB.prepare("INSERT OR REPLACE INTO kv (key, value, updated_at) VALUES ('update:first-seen:0.3.0', ?, ?)")
      .bind(threeDaysAgo, threeDaysAgo)
      .run();
    const v = await json<Version>(await api("/api/version", { cookie: owner }));
    expect(v).toMatchObject({ latest: "0.3.0", updateAvailable: true, needsAttention: true });
  });

  it("says 'Updated to' once after the version changes", async () => {
    const { owner } = await shopWithStaff();
    mockGitHub(() => Response.json({ tag_name: "v0.1.0", body: "" }));
    await env.DB.prepare("INSERT OR REPLACE INTO kv (key, value, updated_at) VALUES ('seen-version', '0.0.9', ?)").bind(new Date().toISOString()).run();
    const first = await json<Version>(await api("/api/version", { cookie: owner }));
    expect(first.justUpdatedTo).toBe("0.1.0");
    const second = await json<Version>(await api("/api/version", { cookie: owner }));
    expect(second.justUpdatedTo).toBeNull();
  });
});
