import path from "node:path";
import { pathToFileURL } from "node:url";
import { openDatabase, type DB } from "./db.js";
import { DEMO_PAYMENTS, DEMO_TIMEZONE } from "./demo-data.js";
import { rupeesToPaise } from "./money.js";
import { createServices } from "./services/index.js";
import { parsePaidAt } from "./services/payments.js";

/**
 * Fill a database with the demo payments. Refuses when payments already exist
 * unless `force`, which deletes every payment first. Returns how many it added.
 */
export function seedDemo(db: DB, opts: { force?: boolean } = {}): number {
  const existing = (db.prepare(`SELECT COUNT(*) AS n FROM payments`).get() as { n: number }).n;
  if (existing > 0 && !opts.force) {
    throw new Error(`The database already has ${existing} payments. Use --force to delete them and reseed.`);
  }
  const services = createServices(db, { timezone: DEMO_TIMEZONE });
  db.transaction(() => {
    if (existing > 0) db.prepare(`DELETE FROM payments`).run();
    for (const [date, time, category, rupees, note] of DEMO_PAYMENTS) {
      const cat = services.categories.resolve(category);
      services.payments.create({
        amountMinor: rupeesToPaise(rupees),
        categoryId: cat.id,
        note,
        paidAt: parsePaidAt(`${date}T${time}:00`, DEMO_TIMEZONE),
      });
    }
  })();
  return DEMO_PAYMENTS.length;
}

function parseArgs(argv: string[]): { db?: string; force: boolean } {
  const out: { db?: string; force: boolean } = { force: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--force") out.force = true;
    else if (arg === "--db") out.db = argv[++i];
    else if (arg.startsWith("--db=")) out.db = arg.slice(5);
    else if (arg === "--") continue;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return out;
}

function cli(): void {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error((err as Error).message);
    process.exit(2);
  }
  if (!args.db) {
    console.error("Usage: pnpm seed:demo --db <path> [--force]");
    process.exit(2);
  }
  const file = path.resolve(args.db);
  const db = openDatabase(file);
  try {
    const count = seedDemo(db, { force: args.force });
    console.log(`Added ${count} demo payments to ${file}`);
  } catch (err) {
    console.error((err as Error).message);
    process.exitCode = 1;
  } finally {
    db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  cli();
}
