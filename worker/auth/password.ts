// Password hashing with PBKDF2-SHA256 from Web Crypto (built into Workers).
//
// Cloudflare Workers allow at most 100,000 PBKDF2 iterations, and the free plan
// allows about 10 ms of processing time per request. Measured 2026-12-06 on a
// real Cloudflare deploy (not `wrangler dev`, which enforces no limit): a login
// at 100,000 iterations used 20-32 ms of CPU, over the free-plan limit, while
// non-login requests use 1-7 ms. At 25,000 a login measured 6-17 ms (median 12),
// and 15,000 was no better (4-15 ms): the rest of a login (session write,
// database) dominates, so going lower would weaken passwords for no gain.
// Each hash stores its own iteration count. Logins upgrade a hash that is
// weaker than this number, never weaken a stronger one, so raising it later is
// safe (lowering it only affects new passwords).
// Guessing attacks are slowed mainly by the login lockout (10 tries, 15 minutes).
export const PBKDF2_ITERATIONS = 25_000;

const encoder = new TextEncoder();

export function toHex(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return new Uint8Array(bits);
}

/** Compares two byte arrays without stopping at the first difference. */
export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function hashPassword(
  password: string,
  iterations: number = PBKDF2_ITERATIONS,
): Promise<{ hash: string; salt: string; iterations: number }> {
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const hash = await derive(password, salt, iterations);
  return { hash: toHex(hash), salt: toHex(salt), iterations };
}

export async function verifyPassword(
  password: string,
  hash: string,
  salt: string,
  iterations: number,
): Promise<boolean> {
  const actual = await derive(password, fromHex(salt), iterations);
  return bytesEqual(actual, fromHex(hash));
}

/** Constant-time string comparison (hashes both sides first so lengths match). */
export async function secretsEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  return bytesEqual(new Uint8Array(ha), new Uint8Array(hb));
}

export async function sha256Hex(s: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", encoder.encode(s)));
}

export const MIN_PASSWORD_LENGTH = 8;
