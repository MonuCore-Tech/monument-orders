// Prints the size of the built Worker (the server part of the app), raw and
// gzip-compressed. Cloudflare's free plan allows up to 3 MB compressed.
// Run `npm run build` first.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const LIMIT = 3 * 1024 * 1024;
const dir = join(import.meta.dirname, "..", "dist", "monument_orders");
let raw = 0;
let gz = 0;
for (const name of readdirSync(dir)) {
  if (!/\.(m?js|wasm)$/.test(name)) continue;
  const buf = readFileSync(join(dir, name));
  raw += statSync(join(dir, name)).size;
  gz += gzipSync(buf, { level: 9 }).length;
}
const kb = (n) => `${(n / 1024).toFixed(1)} KiB`;
console.log(`Worker bundle: ${kb(raw)} raw, ${kb(gz)} gzip (limit 3072.0 KiB gzip)`);
if (gz > LIMIT) {
  console.error("Too big for the free plan.");
  process.exit(1);
}
