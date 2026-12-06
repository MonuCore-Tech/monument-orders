// `npm run seed`: loads clearly fake demo customers and orders into the LOCAL
// database (data/ folder), so you can try the app. Never runs by itself.
// Refuses if anyone has already been set up. Cloud: refused unless you pass
// `-- --remote --yes-demo` (only do that on a throwaway test install).
import { spawnSync } from "node:child_process";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEMO_OWNER, DEMO_STAFF, seedStatements } from "./seed-data.mjs";

const root = join(import.meta.dirname, "..");
const isWindows = process.platform === "win32";
const npx = isWindows ? "npx.cmd" : "npx";
const remote = process.argv.includes("--remote");
if (remote && !process.argv.includes("--yes-demo")) {
  console.error("Refusing to put demo data in your cloud shop. (Add --yes-demo only for a throwaway test install.)");
  process.exit(1);
}
const where = remote ? ["--remote"] : ["--local", "--persist-to", "data"];

function wrangler(args, opts = {}) {
  return spawnSync(npx, ["wrangler", ...args], { cwd: root, encoding: "utf8", shell: isWindows, ...opts });
}

// Same hashing as the app (worker/auth/password.ts): PBKDF2-SHA256, 100,000 rounds.
function hash(password) {
  const salt = randomBytes(16);
  const h = pbkdf2Sync(password, salt, 100_000, 32, "sha256");
  return { hash: h.toString("hex"), salt: salt.toString("hex"), iterations: 100_000 };
}

function todayInChicago() {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const g = (t) => p.find((x) => x.type === t).value;
  return `${g("year")}-${g("month")}-${g("day")}`;
}

console.log("Making sure the database is up to date…");
const mig = wrangler(["d1", "migrations", "apply", "DB", ...where], { stdio: "inherit" });
if (mig.status !== 0) process.exit(mig.status ?? 1);

const check = wrangler(["d1", "execute", "DB", ...where, "--json", "--command", "SELECT COUNT(*) AS n FROM users"]);
let users = -1;
try {
  users = JSON.parse(check.stdout)[0].results[0].n;
} catch {
  console.error("Couldn't read the database:\n" + check.stdout + check.stderr);
  process.exit(1);
}
if (users > 0) {
  console.error("This shop is already set up, so demo data was not added. (Demo data only goes into an empty shop.)");
  process.exit(1);
}

const sql = seedStatements({ today: todayInChicago(), owner: hash(DEMO_OWNER.password), staff: hash(DEMO_STAFF.password) }).join(";\n") + ";\n";
const dir = mkdtempSync(join(tmpdir(), "mo-seed-"));
const file = join(dir, "seed.sql");
writeFileSync(file, sql);
const run = wrangler(["d1", "execute", "DB", ...where, "--file", file, "--yes"], { stdio: "inherit" });
rmSync(dir, { recursive: true, force: true });
if (run.status !== 0) process.exit(run.status ?? 1);

console.log(`
Demo data loaded. Log in with:
  Owner: ${DEMO_OWNER.email} / ${DEMO_OWNER.password}
  Staff: ${DEMO_STAFF.email} / ${DEMO_STAFF.password}
Start the app with: npm start
`);
