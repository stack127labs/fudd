import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

// Password hashing and random secrets, all from node:crypto.

/** scrypt cost. Stored with each hash, so it can be raised later without breaking old hashes. */
const SCRYPT = { N: 32768, r: 8, p: 1 };
const KEY_LENGTH = 32;

function scryptAsync(password: string, salt: Buffer, keylen: number, opts: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // 128 * N * r bytes of memory, with room to spare.
    const maxmem = 256 * (opts.N ?? 16384) * (opts.r ?? 8);
    scrypt(password.normalize("NFC"), salt, keylen, { ...opts, maxmem }, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

/** `scrypt$N$r$p$salt$hash`, salt and hash in base64. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, KEY_LENGTH, SCRYPT);
  return ["scrypt", SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString("base64"), hash.toString("base64")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const given = await scryptAsync(password, Buffer.from(salt, "base64"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  });
  return timingSafeEqual(given, expected);
}

export function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Constant-time comparison; hashing first makes the lengths equal. */
export function secretsEqual(given: string, expected: string): boolean {
  return timingSafeEqual(Buffer.from(sha256(given), "hex"), Buffer.from(sha256(expected), "hex"));
}

/** A prefix and 32 random bytes in base64url. */
export function randomToken(prefix: string): string {
  return prefix + randomBytes(32).toString("base64url");
}

/** No 0/O or 1/I, so the code is easy to read from a log and type. */
const SETUP_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** 8 characters, stored without the dash. */
export function newSetupCode(): string {
  let code = "";
  for (let i = 0; i < 8; i++) code += SETUP_ALPHABET[randomInt(SETUP_ALPHABET.length)];
  return code;
}

/** `K7QM2XPA` → `K7QM-2XPA`. */
export function formatSetupCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** What a person typed, as stored: dashes and spaces dropped, upper case. */
export function normalizeSetupCode(typed: string): string {
  return typed.replace(/[\s-]/g, "").toUpperCase();
}
