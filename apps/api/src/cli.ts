import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import Database from "better-sqlite3";
import { ConfigError, loadConfig, type Config } from "./config.js";
import { openDatabase } from "./db.js";
import { AuthService } from "./services/auth.js";

// Server commands, run next to a running server: `node dist/cli.js reset-key | backup <file>`.
// SQLite in WAL mode lets them read and write while the server has the database open.

const USAGE = "Usage: node dist/cli.js reset-key | backup <file>";

export interface CliIo {
  out: (line: string) => void;
  err: (line: string) => void;
}

/** Runs one command and returns the exit code. */
export async function runCli(args: string[], config: Config, io: CliIo): Promise<number> {
  const [command, ...rest] = args;

  if (command === "reset-key" && rest.length === 0) {
    const db = openDatabase(config.dbPath);
    try {
      const code = new AuthService(db, Date.now).resetKey();
      io.out("fudd: the sign-in key and every session are gone. Payments, settings and keys for AI apps are kept.");
      io.out(`fudd: setup code ${code}`);
      return 0;
    } finally {
      db.close();
    }
  }

  if (command === "backup" && rest.length === 1) {
    const target = path.resolve(rest[0]!);
    if (existsSync(target)) {
      io.err(`fudd: ${target} already exists. Pick a new file name.`);
      return 1;
    }
    if (!existsSync(config.dbPath)) {
      io.err(`fudd: there is no database at ${config.dbPath}.`);
      return 1;
    }
    // Opened as it is, with no migrations: a backup copies what is there.
    const db = new Database(config.dbPath, { fileMustExist: true });
    try {
      db.pragma("busy_timeout = 5000");
      // SQLite's online backup: a consistent copy even while the server writes.
      await db.backup(target);
      io.out(`fudd: backed up ${config.dbPath} to ${target}`);
      return 0;
    } finally {
      db.close();
    }
  }

  io.err(USAGE);
  return 2;
}

async function main(): Promise<void> {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(`fudd: ${err.message}`);
      process.exit(1);
    }
    throw err;
  }
  try {
    process.exitCode = await runCli(process.argv.slice(2), config, {
      out: (line) => console.log(line),
      err: (line) => console.error(line),
    });
  } catch (err) {
    // A full disk, a missing folder, a locked database: one readable line.
    console.error(`fudd: ${(err as Error).message}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
