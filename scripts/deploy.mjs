// `npm run deploy`: what Cloudflare runs to publish the app (the Deploy to
// Cloudflare button and every automatic redeploy use this command).
//
// 1. Build the app.
// 2. If the database already exists, record a restore point (a D1 "bookmark")
//    and print it, so a bad update can be rolled back with:
//      npx wrangler d1 time-travel restore DB --bookmark=<bookmark>
// 3. Update the database (migrations). If that fails, stop: the old version
//    keeps running.
// 4. Publish the new version.
// On the very first deploy the database may not exist yet; then we publish
// first (which creates it) and update the empty database right after.
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const isWindows = process.platform === "win32";
const npx = isWindows ? "npx.cmd" : "npx";

function wrangler(args, { quiet = false } = {}) {
  return spawnSync(npx, ["wrangler", ...args], {
    cwd: root,
    encoding: "utf8",
    stdio: quiet ? "pipe" : "inherit",
    shell: isWindows,
  });
}

function must(result, label) {
  if (result.status !== 0) {
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    console.error(`\n${label} failed. Nothing new was published.`);
    process.exit(result.status ?? 1);
  }
}

console.log("> Building");
must(spawnSync(npx, ["vite", "build"], { cwd: root, stdio: "inherit", shell: isWindows }), "Building");

const info = wrangler(["d1", "info", "DB", "--json"], { quiet: true });
const databaseExists = info.status === 0;
// Only treat this as a first deploy when Cloudflare clearly says the database
// doesn't exist. Any other problem (network, login) stops here, so new code
// never goes live on an old database.
const infoText = `${info.stdout ?? ""}\n${info.stderr ?? ""}`;
const clearlyMissing = /not found|couldn't find|could not find|does not exist|no database|database_id/i.test(infoText);
if (!databaseExists && !clearlyMissing) {
  process.stdout.write(infoText);
  console.error("\nCouldn't check the database (see above). Nothing new was published. Try again in a few minutes.");
  process.exit(1);
}

if (databaseExists) {
  const tt = wrangler(["d1", "time-travel", "info", "DB", "--json"], { quiet: true });
  if (tt.status === 0) {
    try {
      const j = JSON.parse(tt.stdout);
      const bookmark = j.bookmark ?? j.result?.bookmark;
      console.log(`\nRestore point before this update (D1 bookmark): ${bookmark}`);
      console.log(`To undo a bad update: npx wrangler d1 time-travel restore DB --bookmark=${bookmark}\n`);
    } catch {
      console.log(tt.stdout);
    }
  } else {
    console.log("Couldn't record a restore point (continuing; Cloudflare keeps 30 days of database history anyway).");
  }
  console.log("> Updating the database");
  must(wrangler(["d1", "migrations", "apply", "DB", "--remote"]), "Updating the database");
  console.log("> Publishing");
  must(wrangler(["deploy"]), "Publishing");
} else {
  console.log("> First deploy: publishing (this creates the database and file storage)");
  must(wrangler(["deploy"]), "Publishing");
  console.log("> Setting up the database");
  must(wrangler(["d1", "migrations", "apply", "DB", "--remote"]), "Setting up the database");
}
console.log("\nDone.");
