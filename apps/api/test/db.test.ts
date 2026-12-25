import Database from "better-sqlite3";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { migrate, openDatabase } from "../src/db.js";
import { createApp } from "../src/http/app.js";
import { createServices } from "../src/services/index.js";
import { nodeEnv, PASSWORD } from "./helpers.js";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "fudd-db-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** A database as the version before sign-in left it: schema 1 with a payment in it. */
function oldDatabase(file: string): { paymentId: string } {
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  migrate(db, Date.parse("2026-11-01T00:00:00Z"), 1);
  const food = db.prepare(`SELECT id FROM categories WHERE name = 'Food'`).get() as { id: string };
  const paymentId = "5c1d2a55-0b55-4a39-8f0b-3f6c7f0f9a10";
  db.prepare(
    `INSERT INTO payments (id, amount_minor, category_id, note, paid_at, created_at, updated_at)
     VALUES (?, 48000, ?, 'Lunch', ?, ?, ?)`,
  ).run(paymentId, food.id, Date.parse("2026-12-24T07:40:00Z"), Date.now(), Date.now());
  db.prepare(`UPDATE categories SET name = 'Eating out', name_key = 'eating out' WHERE id = ?`).run(food.id);
  db.close();
  return { paymentId };
}

describe("upgrading a database from before sign-in", () => {
  it("keeps payments and categories and asks for setup with a currency", async () => {
    const file = path.join(dir, "fudd.db");
    const { paymentId } = oldDatabase(file);

    const db = openDatabase(file);
    try {
      expect(db.pragma("user_version", { simple: true })).toBe(2);
      const services = createServices(db, { timezone: "Asia/Kolkata", now: () => Date.parse("2026-12-24T08:00:00Z") });
      const app = createApp({ services, version: "test", log: null });
      const req = (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) =>
        app.request(
          url,
          {
            method,
            headers: body === undefined ? headers : { "Content-Type": "application/json", ...headers },
            body: body === undefined ? undefined : JSON.stringify(body),
          },
          nodeEnv("127.0.0.1"),
        );

      expect(await (await req("GET", "/api/session")).json()).toEqual({
        setup: false,
        signedIn: false,
        currency: null,
        version: "test",
      });
      const code = services.auth.pendingSetupCode()!;
      // The old data has no currency, so setup asks for one.
      const missing = await req("POST", "/api/setup", { code, password: PASSWORD, app: "test" });
      expect(missing.status).toBe(400);
      expect(((await missing.json()) as any).error.message).toBe("Currency is required.");

      const done = await req("POST", "/api/setup", { code, password: PASSWORD, currency: "INR", app: "test" });
      expect(done.status).toBe(201);
      const auth = { Authorization: `Bearer ${((await done.json()) as any).token}` };
      const payments = (await (await req("GET", "/api/payments?month=2026-12", undefined, auth)).json()) as any;
      expect(payments.payments).toEqual([
        expect.objectContaining({ id: paymentId, amountMinor: 48000, note: "Lunch" }),
      ]);
      const categories = (await (await req("GET", "/api/categories", undefined, auth)).json()) as any;
      expect(categories.categories.map((c: any) => c.name)).toContain("Eating out");
      expect(categories.categories).toHaveLength(8);
    } finally {
      db.close();
    }
  });

  it("opening it again changes nothing", () => {
    const file = path.join(dir, "fudd.db");
    oldDatabase(file);
    openDatabase(file).close();
    const db = openDatabase(file);
    expect(db.pragma("user_version", { simple: true })).toBe(2);
    expect(db.prepare(`SELECT COUNT(*) AS n FROM payments`).get()).toEqual({ n: 1 });
    db.close();
  });
});
