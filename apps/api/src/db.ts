import Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";

export type DB = Database.Database;

export const SEED_CATEGORIES = [
  { name: "Rent", emoji: "🏠", color: "#8E6BC1", isDefault: false },
  { name: "Groceries", emoji: "🛒", color: "#6FA644", isDefault: false },
  { name: "Food", emoji: "🍔", color: "#F0803C", isDefault: false },
  { name: "Bills", emoji: "🧾", color: "#D9A520", isDefault: false },
  { name: "Shopping", emoji: "🛍️", color: "#D9588C", isDefault: false },
  { name: "Transport", emoji: "🚌", color: "#4A86D9", isDefault: false },
  { name: "Health", emoji: "💊", color: "#2FA39A", isDefault: false },
  { name: "Other", emoji: "📦", color: "#9A8F8A", isDefault: true },
] as const;

/**
 * Key used for case-insensitive name uniqueness. Upper-casing first folds
 * letters with more than one lower-case form (Σ, σ and ς all become σ).
 */
export function nameKey(name: string): string {
  return name.normalize("NFC").toUpperCase().toLowerCase().normalize("NFC");
}

type Migration = (db: DB, now: number) => void;

// Append only. Index + 1 is the schema version kept in PRAGMA user_version.
const MIGRATIONS: Migration[] = [
  (db, now) => {
    db.exec(`
      CREATE TABLE categories (
        id          TEXT PRIMARY KEY,
        name        TEXT NOT NULL,
        name_key    TEXT NOT NULL UNIQUE,
        emoji       TEXT NOT NULL,
        color       TEXT NOT NULL,
        is_default  INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
        position    INTEGER NOT NULL,
        created_at  INTEGER NOT NULL
      );
      CREATE UNIQUE INDEX categories_one_default ON categories (is_default) WHERE is_default = 1;

      CREATE TABLE payments (
        id            TEXT PRIMARY KEY,
        amount_minor  INTEGER NOT NULL CHECK (amount_minor > 0 AND amount_minor <= 99999999999),
        category_id   TEXT NOT NULL REFERENCES categories (id),
        note          TEXT NOT NULL DEFAULT '',
        paid_at       INTEGER NOT NULL,
        created_at    INTEGER NOT NULL,
        updated_at    INTEGER NOT NULL
      );
      CREATE INDEX payments_paid_at ON payments (paid_at DESC, created_at DESC);
      CREATE INDEX payments_category ON payments (category_id, paid_at);
    `);
    const insert = db.prepare(
      `INSERT INTO categories (id, name, name_key, emoji, color, is_default, position, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    SEED_CATEGORIES.forEach((c, i) => {
      insert.run(randomUUID(), c.name, nameKey(c.name), c.emoji, c.color, c.isDefault ? 1 : 0, i, now);
    });
  },
  // Sign-in for a self-hosted install. A database from before this has no sign-in key and no
  // currency, so it opens in the "needs setup" state with its payments and categories kept.
  (db) => {
    db.exec(`
      -- One row per value: currency, the sign-in key's scrypt hash, the setup code.
      CREATE TABLE settings (
        key    TEXT PRIMARY KEY,
        value  TEXT NOT NULL
      );

      -- Only the SHA-256 of a session token is kept.
      CREATE TABLE sessions (
        id            TEXT PRIMARY KEY,
        token_hash    TEXT NOT NULL UNIQUE,
        created_at    INTEGER NOT NULL,
        last_used_at  INTEGER NOT NULL
      );
      CREATE INDEX sessions_last_used ON sessions (last_used_at);

      -- Keys for AI apps and scripts; only the SHA-256 is kept, plus the first characters to show.
      CREATE TABLE api_keys (
        id            TEXT PRIMARY KEY,
        name          TEXT NOT NULL,
        start         TEXT NOT NULL,
        key_hash      TEXT NOT NULL UNIQUE,
        created_at    INTEGER NOT NULL,
        last_used_at  INTEGER
      );
    `);
  },
];

/** Applies the migrations not yet applied. `target` stops early (tests build an old database). */
export function migrate(db: DB, now = Date.now(), target = MIGRATIONS.length): void {
  const current = db.pragma("user_version", { simple: true }) as number;
  for (let v = current; v < target; v++) {
    db.transaction(() => {
      MIGRATIONS[v]!(db, now);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
}

/** Open (creating if needed) a database file, apply settings and migrations. */
export function openDatabase(file: string): DB {
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  if (file !== ":memory:") db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  migrate(db);
  return db;
}
