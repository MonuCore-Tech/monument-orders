import { Hono } from "hono";
import { compareVersions } from "../../scripts/update-plan.mjs";
import versionInfo from "../../version.json";
import { requireOwner, requireUser } from "../middleware";
import { now, type AppEnv } from "../types";

// Tells the Owner when a new version is out. Asks GitHub at most once a day
// and stays quiet if GitHub can't be reached.

const DAY_MS = 24 * 60 * 60 * 1000;
const ATTENTION_AFTER_MS = 2 * DAY_MS; // automatic update runs daily; 2 days late means something's stuck

type Release = { latest: string | null; notes: string | null };

async function kvGet(db: D1Database, key: string) {
  return db.prepare("SELECT value, updated_at FROM kv WHERE key = ?").bind(key).first<{ value: string | null; updated_at: string }>();
}

async function kvSet(db: D1Database, key: string, value: string | null) {
  await db
    .prepare("INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .bind(key, value, now())
    .run();
}

async function latestRelease(db: D1Database, repo: string): Promise<Release> {
  const cacheKey = `release:${repo}`;
  const cached = await kvGet(db, cacheKey);
  if (cached && Date.now() - Date.parse(cached.updated_at) < DAY_MS && cached.value) {
    return JSON.parse(cached.value) as Release;
  }
  let release: Release = { latest: null, notes: null };
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { "user-agent": "monument-orders", accept: "application/vnd.github+json" },
    });
    if (res.ok) {
      const j = (await res.json()) as { tag_name?: string; body?: string };
      if (j.tag_name) release = { latest: j.tag_name.replace(/^v/, ""), notes: (j.body ?? "").slice(0, 4000) || null };
    }
  } catch {
    // offline or GitHub down: say nothing
  }
  // Cache failures too, so a GitHub outage doesn't slow every dashboard load.
  await kvSet(db, cacheKey, JSON.stringify(release));
  return release;
}

const version = new Hono<AppEnv>();
version.use("*", requireUser, requireOwner);

version.get("/", async (c) => {
  const db = c.env.DB;
  const current = versionInfo.version;
  const repo = c.env.UPDATE_REPO || versionInfo.repo;
  const known = !!repo && !repo.startsWith("OWNER/");

  // "Updated to X" shows once after the version changes.
  const seen = await kvGet(db, "seen-version");
  let justUpdatedTo: string | null = null;
  if (seen?.value !== current) {
    if (seen?.value && compareVersions(current, seen.value) > 0) justUpdatedTo = current;
    await kvSet(db, "seen-version", current);
  }

  const { latest, notes } = known ? await latestRelease(db, repo) : { latest: null, notes: null };
  const updateAvailable = !!latest && compareVersions(latest, current) > 0;
  let needsAttention = false;
  if (updateAvailable) {
    const firstSeenKey = `update:first-seen:${latest}`;
    const first = await kvGet(db, firstSeenKey);
    if (!first) await kvSet(db, firstSeenKey, now());
    else needsAttention = Date.now() - Date.parse(first.value ?? first.updated_at) > ATTENTION_AFTER_MS;
  }
  return c.json({
    current,
    latest,
    latestNotes: updateAvailable ? notes : null,
    updateAvailable,
    needsAttention,
    justUpdatedTo,
    originalRepo: known ? repo : null,
    // The shop's own copy on GitHub isn't known to the app, so the notice explains where to look.
    actionsUrl: null,
  });
});

export default version;
