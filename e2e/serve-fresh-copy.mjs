// Used by the end-to-end test: copies this project into a fresh temporary
// folder (no .dev.vars, no data/), then runs `npm start` there, exactly like a
// brand-new local install.
import { spawn } from "node:child_process";
import { cpSync, mkdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

const root = join(import.meta.dirname, "..");
export const APP_DIR = join(tmpdir(), "monument-orders-e2e");

const SKIP = new Set(["node_modules", "data", "dist", ".wrangler", ".dev.vars", ".git", "backups", "test-results", "playwright-report", ".dryrun"]);

rmSync(APP_DIR, { recursive: true, force: true });
mkdirSync(APP_DIR, { recursive: true });
cpSync(root, APP_DIR, {
  recursive: true,
  filter: (src) => {
    const rel = relative(root, src);
    return !rel || !SKIP.has(rel.split(/[\\/]/)[0]);
  },
});
symlinkSync(join(root, "node_modules"), join(APP_DIR, "node_modules"), process.platform === "win32" ? "junction" : "dir");

const child = spawn(process.execPath, ["scripts/start-local.mjs"], { cwd: APP_DIR, stdio: "inherit", env: process.env });
const stop = () => child.kill("SIGINT");
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
child.on("exit", (code) => process.exit(code ?? 0));
