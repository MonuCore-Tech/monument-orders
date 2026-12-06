// The shop's own copy of the app on GitHub, used to switch on automatic updates.
// The "Deploy to Cloudflare" button copies the app without its .github folder,
// so the daily update file has to be added once by the shop. These helpers
// turn what the Owner pastes into "owner/name" and build a GitHub link that
// opens the update file already filled in.

const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;

/** "https://github.com/pat/monument-orders(.git|/…)" or "pat/monument-orders" → "pat/monument-orders". */
export function parseGithubRepo(input: string): string | null {
  let s = input.trim();
  const url = /^(?:https?:\/\/)?(?:www\.)?github\.com\/(.*)$/i.exec(s);
  if (url) s = url[1];
  else if (/[:.]/.test(s.split("/")[0] ?? "")) return null; // some other website
  const [owner, rawName] = s.split("/");
  const name = (rawName ?? "").replace(/\.git$/i, "");
  if (!owner || !name || !NAME.test(owner) || !REPO.test(name) || name === "." || name === "..") return null;
  return `${owner}/${name}`;
}

export const UPDATE_WORKFLOW_PATH = ".github/workflows/auto-update.yml";

/** GitHub's "new file" page with the update file filled in; the Owner only presses Commit. */
export function enableUpdatesUrl(repo: string, workflow: string, branch = "main"): string {
  const q = new URLSearchParams({ filename: UPDATE_WORKFLOW_PATH, value: workflow });
  return `https://github.com/${repo}/new/${branch}?${q}`;
}

/** True for a shop-computer install (opened by a local or shop-network address). */
export function isLocalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h === "::1" || h.endsWith(".local") || h.endsWith(".localhost")) return true;
  const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}
