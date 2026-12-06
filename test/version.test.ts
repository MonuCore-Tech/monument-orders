import { version as CURRENT } from "../version.json";
import { env, SELF } from "cloudflare:test";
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
    expect(v).toMatchObject({ current: CURRENT, latest: "0.2.0", latestNotes: "Adds a vase color field.", updateAvailable: true, needsAttention: false });
    expect(v.actionsUrl).toBeNull(); // the shop's own repo isn't known to the app
    // cached: a second call doesn't ask GitHub again
    await api("/api/version", { cookie: owner });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("says nothing when already on the latest version", async () => {
    const { owner } = await shopWithStaff();
    await clearCache();
    mockGitHub(() => Response.json({ tag_name: `v${CURRENT}`, body: "" }));
    const v = await json<Version>(await api("/api/version", { cookie: owner }));
    expect(v).toMatchObject({ latest: CURRENT, updateAvailable: false });
  });

  it("stays quiet when GitHub can't be reached", async () => {
    const { owner } = await shopWithStaff();
    await clearCache();
    mockGitHub(() => {
      throw new TypeError("network down");
    });
    const res = await api("/api/version", { cookie: owner });
    expect(res.status).toBe(200);
    expect(await json<Version>(res)).toMatchObject({ current: CURRENT, latest: null, updateAvailable: false });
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
    mockGitHub(() => Response.json({ tag_name: `v${CURRENT}`, body: "" }));
    await env.DB.prepare("INSERT OR REPLACE INTO kv (key, value, updated_at) VALUES ('seen-version', '0.0.9', ?)").bind(new Date().toISOString()).run();
    const first = await json<Version>(await api("/api/version", { cookie: owner }));
    expect(first.justUpdatedTo).toBe(CURRENT);
    const second = await json<Version>(await api("/api/version", { cookie: owner }));
    expect(second.justUpdatedTo).toBeNull();
  });
});

type Setup = { updatesSetup: { state: "hidden" | "needs-address" | "needs-file"; shopRepo: string | null } };

async function resetSetup() {
  await env.DB.prepare("DELETE FROM kv WHERE key IN ('shop-repo', 'updates-setup-done') OR key LIKE 'workflow-check:%'").run();
}

function mockGitHubFiles(found: boolean) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith("https://raw.githubusercontent.com/")) return new Response(found ? "name: Auto update" : "404: Not Found", { status: found ? 200 : 404 });
    if (url.startsWith("https://api.github.com/")) return Response.json({ tag_name: `v${CURRENT}`, body: "" });
    return realFetch(input, init);
  });
}

describe("turning on automatic updates", () => {
  it("asks an online shop for its GitHub copy's address", async () => {
    const { owner } = await shopWithStaff();
    await resetSetup();
    mockGitHubFiles(false);
    const v = await json<Setup>(await api("/api/version", { cookie: owner }));
    expect(v.updatesSetup).toEqual({ state: "needs-address", shopRepo: null });
  });

  it("stays hidden on a shop computer", async () => {
    const { owner } = await shopWithStaff();
    await resetSetup();
    mockGitHubFiles(false);
    const res = await SELF.fetch("http://192.168.1.20:8787/api/version", { headers: { cookie: owner } });
    expect((await json<Setup>(res)).updatesSetup.state).toBe("hidden");
  });

  it("saves the address, then offers the button until the file is there", async () => {
    const { owner, staff } = await shopWithStaff();
    await resetSetup();
    expect((await api("/api/version/shop-repo", { method: "PUT", cookie: staff, body: { address: "pat/mo" } })).status).toBe(403);
    const bad = await api("/api/version/shop-repo", { method: "PUT", cookie: owner, body: { address: "my shop" } });
    expect(bad.status).toBe(400);
    expect((await json<{ error: string }>(bad)).error).toMatch(/github\.com/);

    const ok = await api("/api/version/shop-repo", { method: "PUT", cookie: owner, body: { address: "https://github.com/pat/monument-orders-test" } });
    expect(ok.status).toBe(200);
    const spy = mockGitHubFiles(false);
    const v = await json<Setup>(await api("/api/version", { cookie: owner }));
    expect(v.updatesSetup).toEqual({ state: "needs-file", shopRepo: "pat/monument-orders-test" });
    const asked = spy.mock.calls.map((c) => String(c[0] instanceof Request ? c[0].url : c[0]));
    expect(asked).toContain("https://raw.githubusercontent.com/pat/monument-orders-test/HEAD/.github/workflows/auto-update.yml");
  });

  it("goes quiet once GitHub has the update file", async () => {
    const { owner } = await shopWithStaff();
    await resetSetup();
    await api("/api/version/shop-repo", { method: "PUT", cookie: owner, body: { address: "pat/monument-orders-test" } });
    mockGitHubFiles(true);
    expect((await json<Setup>(await api("/api/version", { cookie: owner }))).updatesSetup.state).toBe("hidden");
    // remembered: no more checks needed
    vi.restoreAllMocks();
    const spy = mockGitHubFiles(false);
    expect((await json<Setup>(await api("/api/version", { cookie: owner }))).updatesSetup.state).toBe("hidden");
    expect(spy.mock.calls.some((c) => String(c[0] instanceof Request ? c[0].url : c[0]).includes("raw.githubusercontent"))).toBe(false);
  });

  it("can be dismissed by the Owner (private copies GitHub won't show us)", async () => {
    const { owner, staff } = await shopWithStaff();
    await resetSetup();
    mockGitHubFiles(false);
    expect((await api("/api/version/updates-setup-done", { method: "POST", cookie: staff })).status).toBe(403);
    expect((await api("/api/version/updates-setup-done", { method: "POST", cookie: owner })).status).toBe(200);
    expect((await json<Setup>(await api("/api/version", { cookie: owner }))).updatesSetup.state).toBe("hidden");
  });
});
