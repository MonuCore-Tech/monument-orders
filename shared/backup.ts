// The backup file: one .zip holding data.json (every table except logins in
// progress) and files/<storage key> for each attachment.
//
// The zip is built and read in the browser, not on the server: the free
// Cloudflare plan gives each request very little processing time and memory,
// and zipping a shop's photos would run out of both.
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";

export const BACKUP_FORMAT = 1;

/** Tables in the backup, in restore order. Sessions and login attempts are left out. */
export const BACKUP_TABLES = [
  "shop",
  "users",
  "customers",
  "deceased",
  "order_counters",
  "orders",
  "payments",
  "attachments",
  "activity",
] as const;

export type BackupData = {
  format: number;
  version: string;
  exportedAt: string;
  tables: Record<string, Record<string, unknown>[]>;
};

export function backupFilename(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `monument-orders-backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.zip`;
}

export function buildBackupZip(data: BackupData, files: { key: string; bytes: Uint8Array }[]): Uint8Array {
  const entries: Zippable = { "data.json": [strToU8(JSON.stringify(data, null, 1)), { level: 6 }] };
  // Pictures and PDFs are already compressed, so store them as they are.
  for (const f of files) entries[`files/${f.key}`] = [f.bytes, { level: 0 }];
  return zipSync(entries);
}

export class NotABackupError extends Error {
  constructor() {
    super("That file isn't a Monument Orders backup.");
  }
}

export function checkBackupData(data: unknown): BackupData {
  const d = data as BackupData;
  if (!d || typeof d !== "object" || d.format !== BACKUP_FORMAT || !d.tables || typeof d.tables !== "object") {
    throw new NotABackupError();
  }
  for (const t of BACKUP_TABLES) {
    if (!Array.isArray(d.tables[t])) throw new NotABackupError();
  }
  return d;
}

export function readBackupZip(zip: Uint8Array): { data: BackupData; files: Map<string, Uint8Array> } {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(zip);
  } catch {
    throw new NotABackupError();
  }
  const raw = entries["data.json"];
  if (!raw) throw new NotABackupError();
  let parsed: unknown;
  try {
    parsed = JSON.parse(strFromU8(raw));
  } catch {
    throw new NotABackupError();
  }
  const data = checkBackupData(parsed);
  const files = new Map<string, Uint8Array>();
  for (const [name, bytes] of Object.entries(entries)) {
    if (name.startsWith("files/") && !name.endsWith("/")) files.set(name.slice("files/".length), bytes);
  }
  return { data, files };
}
