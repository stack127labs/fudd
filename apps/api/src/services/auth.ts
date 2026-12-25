import { randomUUID } from "node:crypto";
import type { DB } from "../db.js";
import { AppError, notFound, validation } from "../errors.js";
import {
  formatSetupCode,
  hashPassword,
  newSetupCode,
  normalizeSetupCode,
  randomToken,
  secretsEqual,
  sha256,
  verifyPassword,
} from "../secrets.js";
import { toIso } from "../time.js";
import { deleteSetting, readSetting, writeSetting } from "./settings.js";

export const SESSION_PREFIX = "fudd_s_";
export const KEY_PREFIX = "fudd_k_";
/** A session unused this long stops working. Also the cookie's Max-Age. */
export const SESSION_IDLE_MS = 90 * 24 * 60 * 60 * 1000;
export const MAX_SESSIONS = 20;
export const MAX_KEYS = 10;
/** Last-used times are written at most this often, so reads stay reads. */
const TOUCH_EVERY_MS = 60_000;

/**
 * Who made a request: a signed-in session or a key for AI apps. `touched` is set when this
 * request moved the session's last-used time on (at most once a minute).
 */
export type Caller = { kind: "session"; id: string; touched?: true } | { kind: "key"; id: string };

/** What every refused caller is told. */
export const signInFirst = () => new AppError("unauthorized", "Sign in first.");

export interface ApiKey {
  id: string;
  name: string;
  start: string;
  createdAt: string;
  lastUsedAt: string | null;
}

interface KeyRow {
  id: string;
  name: string;
  start: string;
  created_at: number;
  last_used_at: number | null;
}

function toKey(row: KeyRow): ApiKey {
  return {
    id: row.id,
    name: row.name,
    start: row.start,
    createdAt: toIso(row.created_at),
    lastUsedAt: row.last_used_at === null ? null : toIso(row.last_used_at),
  };
}

/** A new sign-in key: 8 to 200 characters. */
export function checkNewPassword(value: string): string {
  const length = [...value].length;
  if (length === 0) throw validation("Enter a sign-in key.");
  if (length < 8 || length > 200) throw validation("The sign-in key needs 8 to 200 characters.");
  return value;
}

/** A key's or an app's name: 1 to 40 characters after trimming. */
export function cleanLabel(value: string): string {
  const name = value.trim();
  if (name.length === 0) throw validation("Enter a name.");
  if ([...name].length > 40) throw validation("Name can be at most 40 characters.");
  return name;
}

/**
 * The install's one sign-in key, its setup code, sessions and keys for AI apps.
 * Nothing is cached: `reset-key` changes the database while the server runs.
 */
export class AuthService {
  constructor(
    private readonly db: DB,
    private readonly now: () => number,
  ) {}

  isSetUp(): boolean {
    return readSetting(this.db, "password_hash") !== null;
  }

  /** The setup code to print at start, made once and kept until used. Null after setup. */
  pendingSetupCode(): string | null {
    return this.db.transaction(() => {
      if (this.isSetUp()) return null;
      let code = readSetting(this.db, "setup_code");
      if (code === null) {
        code = newSetupCode();
        writeSetting(this.db, "setup_code", code);
      }
      return formatSetupCode(code);
    })();
  }

  /** For a forgotten sign-in key: back to setup with a new code. Keeps data, settings and keys. */
  resetKey(): string {
    return this.db.transaction(() => {
      const code = newSetupCode();
      deleteSetting(this.db, "password_hash");
      this.db.prepare(`DELETE FROM sessions`).run();
      writeSetting(this.db, "setup_code", code);
      return formatSetupCode(code);
    })();
  }

  checkSetupCode(typed: string): boolean {
    const stored = readSetting(this.db, "setup_code");
    // Compare even when there is no code, so the answer takes the same time.
    return secretsEqual(normalizeSetupCode(typed), stored ?? "") && stored !== null;
  }

  /**
   * Stores the first sign-in key (and the currency when given) and uses up the setup code.
   * Returns the stored hash, the proof `createSession` asks for.
   */
  async finishSetup(code: string, password: string, currency: string | null): Promise<string> {
    const hash = await hashPassword(password);
    this.db.transaction(() => {
      // Another setup or a `reset-key` may have finished while the hash was being made.
      if (this.isSetUp()) throw new AppError("already_set_up", "This fudd is already set up.");
      if (!this.checkSetupCode(code)) throw new AppError("wrong_setup_code", "That setup code is wrong.");
      writeSetting(this.db, "password_hash", hash);
      if (currency !== null) writeSetting(this.db, "currency", currency);
      deleteSetting(this.db, "setup_code");
    })();
    return hash;
  }

  /**
   * The stored hash when `password` is the sign-in key, else null. Checking takes a while,
   * and the key can change or be reset meanwhile: hand the hash to `createSession` or
   * `changePassword`, which refuse when it is no longer the stored one.
   */
  async matchPassword(password: string): Promise<string | null> {
    const stored = readSetting(this.db, "password_hash");
    if (stored === null) return null;
    return (await verifyPassword(password, stored)) ? stored : null;
  }

  /** Throws unless `proof` is still the stored hash. Call inside the transaction that acts on it. */
  private requireCurrentKey(proof: string): void {
    if (readSetting(this.db, "password_hash") !== proof) {
      throw new AppError("wrong_password", "That sign-in key is wrong.");
    }
  }

  /**
   * Changes the sign-in key and ends every session but `keepSessionId`. Keys stay.
   * `proof` is what `matchPassword` returned for the current key.
   */
  async changePassword(password: string, keepSessionId: string, proof: string): Promise<void> {
    const hash = await hashPassword(password);
    this.db.transaction(() => {
      this.requireCurrentKey(proof);
      // The session that asked may have been ended while the hash was being made.
      const own = this.db.prepare(`SELECT 1 FROM sessions WHERE id = ?`).get(keepSessionId);
      if (!own) throw signInFirst();
      writeSetting(this.db, "password_hash", hash);
      this.db.prepare(`DELETE FROM sessions WHERE id != ?`).run(keepSessionId);
    })();
  }

  /**
   * A new session token. `proof` is the hash `matchPassword` or `finishSetup` returned; the
   * session is refused when the key changed or was reset since. The oldest unused sessions
   * go to keep at most MAX_SESSIONS.
   */
  createSession(proof: string): string {
    const token = randomToken(SESSION_PREFIX);
    const now = this.now();
    this.db.transaction(() => {
      this.requireCurrentKey(proof);
      this.db.prepare(`DELETE FROM sessions WHERE last_used_at <= ?`).run(now - SESSION_IDLE_MS);
      this.db
        .prepare(
          `DELETE FROM sessions WHERE id IN (
             SELECT id FROM sessions ORDER BY last_used_at DESC, created_at DESC LIMIT -1 OFFSET ?)`,
        )
        .run(MAX_SESSIONS - 1);
      this.db
        .prepare(`INSERT INTO sessions (id, token_hash, created_at, last_used_at) VALUES (?, ?, ?, ?)`)
        .run(randomUUID(), sha256(token), now, now);
    })();
    return token;
  }

  endSession(id: string): void {
    this.db.prepare(`DELETE FROM sessions WHERE id = ?`).run(id);
  }

  /**
   * The session or key a token belongs to, or null. Nothing works before setup, not even
   * keys kept through `reset-key`. Tokens are looked up by their SHA-256: a hash lookup
   * reveals nothing about the token through timing.
   */
  identify(token: string): Caller | null {
    if (!this.isSetUp()) return null;
    if (token.startsWith(SESSION_PREFIX)) return this.identifySession(token);
    if (token.startsWith(KEY_PREFIX)) return this.identifyKey(token);
    return null;
  }

  private identifySession(token: string): Caller | null {
    const row = this.db.prepare(`SELECT id, last_used_at FROM sessions WHERE token_hash = ?`).get(sha256(token)) as
      | { id: string; last_used_at: number }
      | undefined;
    if (!row) return null;
    const now = this.now();
    if (now - row.last_used_at >= SESSION_IDLE_MS) {
      this.endSession(row.id);
      return null;
    }
    if (now - row.last_used_at >= TOUCH_EVERY_MS) {
      this.db.prepare(`UPDATE sessions SET last_used_at = ? WHERE id = ?`).run(now, row.id);
      return { kind: "session", id: row.id, touched: true };
    }
    return { kind: "session", id: row.id };
  }

  /**
   * Whether a caller identified earlier may still act. A request's body and a live stream can
   * take as long as the other side likes, and sign-out, a key change, `reset-key` or deleting
   * the key may have happened since. Only reads: it does not count as using the session.
   */
  stillAllowed(caller: Caller): boolean {
    if (!this.isSetUp()) return false;
    if (caller.kind === "key") {
      return this.db.prepare(`SELECT 1 FROM api_keys WHERE id = ?`).get(caller.id) !== undefined;
    }
    const row = this.db.prepare(`SELECT last_used_at FROM sessions WHERE id = ?`).get(caller.id) as
      | { last_used_at: number }
      | undefined;
    return row !== undefined && this.now() - row.last_used_at < SESSION_IDLE_MS;
  }

  private identifyKey(token: string): Caller | null {
    const row = this.db.prepare(`SELECT id, last_used_at FROM api_keys WHERE key_hash = ?`).get(sha256(token)) as
      | { id: string; last_used_at: number | null }
      | undefined;
    if (!row) return null;
    const now = this.now();
    if (row.last_used_at === null || now - row.last_used_at >= TOUCH_EVERY_MS) {
      this.db.prepare(`UPDATE api_keys SET last_used_at = ? WHERE id = ?`).run(now, row.id);
    }
    return { kind: "key", id: row.id };
  }

  listKeys(): ApiKey[] {
    const rows = this.db
      .prepare(`SELECT id, name, start, created_at, last_used_at FROM api_keys ORDER BY created_at DESC, rowid DESC`)
      .all() as KeyRow[];
    return rows.map(toKey);
  }

  /** The new key, shown this once. */
  createKey(name: string): ApiKey & { key: string } {
    const label = cleanLabel(name);
    const key = randomToken(KEY_PREFIX);
    const id = randomUUID();
    const start = key.slice(0, KEY_PREFIX.length + 4);
    const now = this.now();
    this.db.transaction(() => {
      const { n } = this.db.prepare(`SELECT COUNT(*) AS n FROM api_keys`).get() as { n: number };
      if (n >= MAX_KEYS) throw new AppError("too_many_keys", "Delete a key first.");
      this.db
        .prepare(`INSERT INTO api_keys (id, name, start, key_hash, created_at) VALUES (?, ?, ?, ?, ?)`)
        .run(id, label, start, sha256(key), now);
    })();
    return { ...toKey({ id, name: label, start, created_at: now, last_used_at: null }), key };
  }

  deleteKey(id: string): void {
    const result = this.db.prepare(`DELETE FROM api_keys WHERE id = ?`).run(id);
    if (result.changes === 0) throw notFound("Key not found.");
  }
}
