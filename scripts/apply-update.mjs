// Brings this copy of Monument Orders up to the latest release of the
// original project (the `repo` in version.json). Used by the "Auto update"
// GitHub Action and by `npm run update` on local installs.
//
// It downloads the release you're on and the newest release, and applies the
// differences file by file (see scripts/update-plan.mjs). Your own edits are
// kept. If the release and your copy changed the same file differently, it
// stops without changing anything and explains which files need a person.
//
// Exit codes: 0 updated, 10 already up to date, 2 needs attention, 1 error.
// No npm packages needed: only Node's built-ins.
import { appendFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";
import { compareVersions, isIgnored, planUpdate } from "./update-plan.mjs";

const root = join(import.meta.dirname, "..");
const token = process.env.GITHUB_TOKEN;
const headers = { "user-agent": "monument-orders-updater", accept: "application/vnd.github+json" };
if (token) headers.authorization = `Bearer ${token}`;

function output(key, value) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
}

function report(text) {
  const file = process.env.UPDATE_REPORT || join(root, "update-report.md");
  writeFileSync(file, text);
  return file;
}

async function getJson(url) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`GitHub said ${res.status} for ${url}`);
  return res.json();
}

async function getBytes(url) {
  const res = await fetch(url, { headers, redirect: "follow" });
  if (!res.ok) throw new Error(`GitHub said ${res.status} for ${url}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Minimal .zip reader (stored and deflated entries), enough for GitHub's zipballs. */
export function unzip(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Not a zip file");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = new Map();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("Bad zip directory");
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith("/")) continue;
    const lNameLen = dv.getUint16(local + 26, true);
    const lExtraLen = dv.getUint16(local + 28, true);
    const start = local + 30 + lNameLen + lExtraLen;
    const raw = buf.subarray(start, start + csize);
    files.set(name, method === 0 ? raw : new Uint8Array(inflateRawSync(raw)));
  }
  return files;
}

/** GitHub zipballs put everything in one top folder; strip it. */
function stripTop(files) {
  const out = new Map();
  for (const [name, bytes] of files) out.set(name.slice(name.indexOf("/") + 1), bytes);
  return out;
}

function readTree(dir) {
  const out = new Map();
  const walk = (d) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const full = join(d, entry.name);
      const rel = relative(dir, full).split(sep).join("/");
      if (isIgnored(rel)) continue;
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) out.set(rel, new Uint8Array(readFileSync(full)));
    }
  };
  walk(dir);
  return out;
}

export async function runUpdate({ dir = root } = {}) {
  const info = JSON.parse(readFileSync(join(dir, "version.json"), "utf8"));
  const repo = info.repo;
  if (!repo || repo.startsWith("OWNER/")) {
    console.log("version.json doesn't name the original project yet, so there's nothing to update from.");
    output("status", "uptodate");
    return 10;
  }
  const latest = await getJson(`https://api.github.com/repos/${repo}/releases/latest`);
  const to = String(latest.tag_name).replace(/^v/, "");
  if (compareVersions(to, info.version) <= 0) {
    console.log(`Already on the latest version (${info.version}).`);
    output("status", "uptodate");
    return 10;
  }
  console.log(`Updating from ${info.version} to ${to}…`);
  let oldRel;
  try {
    oldRel = stripTop(unzip(await getBytes(`https://api.github.com/repos/${repo}/zipball/v${info.version}`)));
  } catch {
    const file = report(
      `# Update needs attention\n\nThe release this copy is on (v${info.version}) couldn't be downloaded from ${repo}, so the update can't tell your changes apart from the new version's. Nothing was changed.\n\nSee "Updates" in the README for how to update by hand.\n`,
    );
    console.error(`Couldn't download v${info.version}. Details in ${file}`);
    output("status", "conflict");
    return 2;
  }
  const newRel = stripTop(unzip(await getBytes(latest.zipball_url)));
  const plan = planUpdate(oldRel, newRel, readTree(dir));

  if (plan.conflicts.length) {
    const file = report(
      `# Update needs attention\n\nVersion ${to} is out, but these files were changed both in your copy and in the new version, so they can't be updated automatically:\n\n${plan.conflicts.map((f) => `- \`${f}\``).join("\n")}\n\nNothing was changed. See "Update needs attention" in the README: the simplest fix is to ask Claude Code (or a helper) to bring in version ${to} and keep your changes to those files.\n`,
    );
    console.error(`Update needs attention: ${plan.conflicts.join(", ")}. Details in ${file}`);
    output("status", "conflict");
    output("version", to);
    return 2;
  }

  for (const [path, bytes] of plan.write) {
    const full = join(dir, ...path.split("/"));
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, bytes);
  }
  for (const path of plan.remove) rmSync(join(dir, ...path.split("/")), { force: true });
  // Make sure version.json says the new version even if the shop edited it.
  const v = JSON.parse(readFileSync(join(dir, "version.json"), "utf8"));
  if (v.version !== to) writeFileSync(join(dir, "version.json"), JSON.stringify({ ...v, version: to }, null, 2) + "\n");

  console.log(`Updated to ${to}: ${plan.write.size} files changed, ${plan.remove.length} removed.`);
  output("status", "updated");
  output("version", to);
  if (plan.workflowChanges.length) {
    report(
      `# Copy the new GitHub workflow by hand\n\nVersion ${to} changed these files, which GitHub doesn't let the automatic update change:\n\n${plan.workflowChanges.map((f) => `- \`${f}\``).join("\n")}\n\nOpen each file in the original project (${repo}), copy its contents, and paste them over the same file in your copy on GitHub (pencil icon → paste → Commit changes).\n`,
    );
    output("workflow_changed", "true");
  }
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runUpdate().then(
    (code) => process.exit(code),
    (e) => {
      console.error(`Update failed: ${e.message}`);
      output("status", "error");
      process.exit(1);
    },
  );
}

