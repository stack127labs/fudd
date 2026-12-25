import type { DB } from "../db.js";
import { validation } from "../errors.js";
import { isCurrency } from "../currencies.js";

/** Names of the rows in the `settings` table. */
export type SettingKey = "currency" | "password_hash" | "setup_code";

export function readSetting(db: DB, key: SettingKey): string | null {
  const row = db.prepare(`SELECT value FROM settings WHERE key = ?`).get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function writeSetting(db: DB, key: SettingKey, value: string): void {
  db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`).run(
    key,
    value,
  );
}

export function deleteSetting(db: DB, key: SettingKey): void {
  db.prepare(`DELETE FROM settings WHERE key = ?`).run(key);
}

export function cleanCurrency(value: string): string {
  const code = value.trim().toUpperCase();
  if (!isCurrency(code)) throw validation("Pick a currency from the list.");
  return code;
}

export interface Settings {
  /** Null only before setup. */
  currency: string | null;
}

/** What the person can change in Settings. The currency only changes how amounts are shown. */
export class SettingsService {
  constructor(
    private readonly db: DB,
    private readonly changed: () => void,
  ) {}

  get(): Settings {
    return { currency: readSetting(this.db, "currency") };
  }

  update(patch: { currency: string }): Settings {
    writeSetting(this.db, "currency", cleanCurrency(patch.currency));
    this.changed();
    return this.get();
  }
}
