// `npm start`: runs Monument Orders on this computer for the whole shop.
//
// 1. First time only: makes up a setup code, saves it in .dev.vars, prints it.
// 2. Builds the app.
// 3. Updates the database (data/ folder) to the latest version.
// 4. Starts the app on this computer's network, so phones and other computers
//    on the shop Wi-Fi can open it.
import { spawn, spawnSync } from "node:child_process";
import { randomInt } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const port = Number(process.env.PORT || 8787);
const isWindows = process.platform === "win32";
const npx = isWindows ? "npx.cmd" : "npx";

const WORDS = [
  "granite", "marble", "bronze", "maple", "cedar", "river", "meadow", "willow", "harbor", "summit",
  "valley", "prairie", "orchard", "lantern", "anchor", "garden", "falcon", "juniper", "aspen", "birch",
  "canyon", "ember", "harvest", "island", "lake", "mesa", "oak", "pine", "quarry", "ridge",
];

function makeSetupCode() {
  const pick = () => WORDS[randomInt(WORDS.length)];
  return `${pick()}-${pick()}-${pick()}-${randomInt(10, 100)}`;
}

function ensureSetupCode() {
  const file = join(root, ".dev.vars");
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  const m = /^SETUP_CODE=(.*)$/m.exec(text);
  if (m && m[1].trim()) return { code: m[1].trim(), isNew: false };
  const code = makeSetupCode();
  const line = `SETUP_CODE=${code}`;
  const next = m ? text.replace(/^SETUP_CODE=.*$/m, line) : `${text}${text && !text.endsWith("\n") ? "\n" : ""}# Your shop's setup code. Needed to set up the shop and to reset the Owner password.\n${line}\n`;
  writeFileSync(file, next);
  return { code, isNew: true };
}

function box(lines) {
  const width = Math.max(...lines.map((l) => l.length));
  const bar = "+" + "-".repeat(width + 2) + "+";
  console.log(["", bar, ...lines.map((l) => `| ${l.padEnd(width)} |`), bar, ""].join("\n"));
}

function run(args, label) {
  console.log(`\n> ${label}`);
  const r = spawnSync(npx, args, { cwd: root, stdio: "inherit", shell: isWindows });
  if (r.status !== 0) {
    console.error(`\nThat step failed (${label}). Scroll up for the reason.`);
    process.exit(r.status ?? 1);
  }
}

function lanAddresses() {
  const out = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === "IPv4" && !a.internal) out.push(a.address);
    }
  }
  return out;
}

const { code, isNew } = ensureSetupCode();
if (isNew) {
  box([
    "Your setup code is:",
    "",
    `    ${code}`,
    "",
    "Write this down. You need it to set up your shop,",
    "and again if the Owner ever forgets their password.",
    "(It's also saved in the .dev.vars file in this folder.)",
  ]);
}

run(["vite", "build", "--logLevel", "warn"], "Building the app");
run(["wrangler", "d1", "migrations", "apply", "DB", "--local", "--persist-to", "data"], "Updating the database");

const dev = spawn(
  npx,
  ["wrangler", "dev", "--ip", "0.0.0.0", "--port", String(port), "--persist-to", "data", "--log-level", "warn", "--show-interactive-dev-session=false"],
  { cwd: root, stdio: ["ignore", "inherit", "inherit"], shell: isWindows },
);

setTimeout(() => {
  const lines = ["Monument Orders is running.", "", `On this computer:  http://localhost:${port}`];
  for (const ip of lanAddresses()) lines.push(`On the shop Wi-Fi: http://${ip}:${port}`);
  lines.push("", "Leave this window open. Press Ctrl+C to stop.");
  if (!isNew) lines.push(`Setup code: in the .dev.vars file in this folder.`);
  box(lines);
}, 2500);

const stop = () => dev.kill("SIGINT");
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
dev.on("exit", (status) => process.exit(status ?? 0));
