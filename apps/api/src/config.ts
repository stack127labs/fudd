import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isValidTimeZone } from "./time.js";

/** `apps/api`, whether running from `src/` or `dist/`. */
export const API_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export interface Config {
  token: string;
  port: number;
  host: string;
  dbPath: string;
  timezone: string;
  webDist: string;
  /** Folder holding the published Android build. */
  appDir: string;
}

/** Minimal .env parser: KEY=value, optional quotes, # comments. */
export function parseDotEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let value = m[2]!;
    const quote = value[0];
    if ((quote === '"' || quote === "'") && value.length >= 2 && value.endsWith(quote)) {
      value = value.slice(1, -1);
      if (quote === '"') value = value.replace(/\\n/g, "\n");
    } else {
      const hash = value.indexOf(" #");
      if (hash >= 0) value = value.slice(0, hash);
      value = value.trim();
    }
    out[m[1]!] = value;
  }
  return out;
}

/** Fill unset variables from a .env file (default: the repo root's), if it exists. Never overrides. */
export const ROOT_DOTENV = path.resolve(API_ROOT, "../../.env");

export function loadDotEnv(env: NodeJS.ProcessEnv = process.env, file: string = ROOT_DOTENV): void {
  if (!existsSync(file)) return;
  const values = parseDotEnv(readFileSync(file, "utf8"));
  for (const [key, value] of Object.entries(values)) {
    if (env[key] === undefined || env[key] === "") env[key] = value;
  }
}

export class ConfigError extends Error {}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, dotEnvFile: string | null = ROOT_DOTENV): Config {
  if (dotEnvFile) loadDotEnv(env, dotEnvFile);
  const token = env.FUDD_API_TOKEN ?? "";
  if (token.trim() === "") {
    throw new ConfigError("FUDD_API_TOKEN is not set. Set it in the environment or in the repo-root .env.");
  }
  const port = Number(env.PORT || 8787);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new ConfigError("PORT must be a number from 0 to 65535.");
  }
  const timezone = env.FUDD_TIMEZONE || "Asia/Kolkata";
  if (!isValidTimeZone(timezone)) throw new ConfigError(`FUDD_TIMEZONE "${timezone}" is not a known time zone.`);
  return {
    token,
    port,
    host: env.HOST || "127.0.0.1",
    dbPath: path.resolve(API_ROOT, env.FUDD_DB_PATH || "./data/fudd.db"),
    timezone,
    webDist: path.resolve(API_ROOT, env.FUDD_WEB_DIST || "../web/dist"),
    appDir: path.resolve(API_ROOT, env.FUDD_APP_DIR || "./data/app"),
  };
}
