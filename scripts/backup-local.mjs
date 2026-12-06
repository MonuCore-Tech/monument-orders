// Local installs only: copies the whole data/ folder (database and files) to
// backups/data-YYYY-MM-DD-HHMM/. Stop the app (npm start) first for a clean copy.
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const data = join(root, "data");

export function backupLocal() {
  if (!existsSync(data)) {
    console.log("No data/ folder yet, so there's nothing to back up.");
    return null;
  }
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  const name = `data-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  const dest = join(root, "backups", name);
  mkdirSync(join(root, "backups"), { recursive: true });
  cpSync(data, dest, { recursive: true, errorOnExist: false, force: true });
  console.log(`Backed up data/ to backups/${name}`);
  return dest;
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("backup-local.mjs")) {
  backupLocal();
}
