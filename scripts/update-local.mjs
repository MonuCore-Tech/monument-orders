// `npm run update` (shop computer installs): backs up data/, brings in the
// newest release (keeping your own changes), installs, and updates the
// database. Stop the app first (Ctrl+C in its window), then run this.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { runUpdate } from "./apply-update.mjs";
import { backupLocal } from "./backup-local.mjs";

const root = join(import.meta.dirname, "..");
const isWindows = process.platform === "win32";

function run(cmd, args, label) {
  console.log(`\n> ${label}`);
  const r = spawnSync(isWindows ? `${cmd}.cmd` : cmd, args, { cwd: root, stdio: "inherit", shell: isWindows });
  if (r.status !== 0) {
    console.error(`\nThat step failed (${label}). Your data backup is in the backups/ folder.`);
    process.exit(r.status ?? 1);
  }
}

console.log("Backing up your data first…");
backupLocal();

const code = await runUpdate({ dir: root }).catch((e) => {
  console.error(`Update failed: ${e.message}`);
  return 1;
});
if (code === 10) process.exit(0);
if (code !== 0) {
  console.error("\nNothing was changed. See update-report.md in this folder.");
  process.exit(code);
}

run("npm", ["install"], "Installing");
run("npx", ["wrangler", "d1", "migrations", "apply", "DB", "--local", "--persist-to", "data"], "Updating the database");
console.log("\nDone. Start the app again with: npm start");
