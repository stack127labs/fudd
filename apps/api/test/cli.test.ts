import Database from "better-sqlite3";
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCli } from "../src/cli.js";
import { loadConfig } from "../src/config.js";
import { PASSWORD, setup, type TestCtx } from "./helpers.js";

// The test context plays the running server: its database stays open while the commands run.
let t: TestCtx;
beforeEach(() => {
  t = setup();
});
afterEach(() => t.close());

async function cli(...args: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const config = loadConfig({ FUDD_DB_PATH: path.join(t.dir, "test.db") }, null);
  const code = await runCli(args, config, { out: (l) => out.push(l), err: (l) => err.push(l) });
  return { code, out, err };
}

describe("reset-key", () => {
  it("goes back to setup while the server runs, keeping data, currency and keys", async () => {
    const key = t.services.auth.createKey("Claude").key;
    const categoryId = t.services.categories.list()[0]!.id;
    expect((await t.json("POST", "/api/payments", { amountMinor: 999, categoryId })).status).toBe(201);
    t.services.settings.update({ currency: "JPY" });

    const { code, out } = await cli("reset-key");
    expect(code).toBe(0);
    const line = out.find((l) => l.startsWith("fudd: setup code "))!;
    expect(line).toMatch(/^fudd: setup code [A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    const setupCode = line.slice("fudd: setup code ".length);

    // The server notices at once: no session works, and keys wait for setup.
    expect((await t.req("GET", "/api/categories")).status).toBe(401);
    expect((await t.req("GET", "/api/categories", undefined, { Authorization: `Bearer ${key}` })).status).toBe(401);
    const state = (await (await t.req("GET", "/api/session")).json()) as any;
    expect(state).toMatchObject({ setup: false, signedIn: false, currency: "JPY" });
    expect(t.services.auth.pendingSetupCode()).toBe(setupCode);

    // The currency is kept, so setup needs none, and one sent is ignored.
    const done = await t.req("POST", "/api/setup", { code: setupCode, password: PASSWORD, currency: "XYZ", app: "x" }, {});
    expect(done.status).toBe(201);
    const auth = { Authorization: `Bearer ${((await done.json()) as any).token}` };
    expect(((await (await t.req("GET", "/api/settings", undefined, auth)).json()) as any).currency).toBe("JPY");
    const payments = (await (await t.req("GET", "/api/payments", undefined, auth)).json()) as any;
    expect(payments.payments).toHaveLength(1);
    expect((await t.req("GET", "/api/categories", undefined, { Authorization: `Bearer ${key}` })).status).toBe(200);
  });

  it("makes a new code each time", async () => {
    const one = (await cli("reset-key")).out.at(-1);
    const two = (await cli("reset-key")).out.at(-1);
    expect(one).not.toBe(two);
  });
});

describe("backup", () => {
  it("writes a consistent copy while the server writes", async () => {
    const categoryId = t.services.categories.list()[0]!.id;
    for (let i = 1; i <= 25; i++) {
      expect((await t.json("POST", "/api/payments", { amountMinor: i * 100, categoryId })).status).toBe(201);
    }
    // The writes are still in the WAL file, not yet in the main file.
    expect(existsSync(path.join(t.dir, "test.db-wal"))).toBe(true);

    const target = path.join(t.dir, "copy.db");
    const { code, out } = await cli("backup", target);
    expect(code).toBe(0);
    expect(out[0]).toContain(target);

    const copy = new Database(target, { readonly: true });
    try {
      expect(copy.prepare(`SELECT COUNT(*) AS n, SUM(amount_minor) AS total FROM payments`).get()).toEqual({
        n: 25,
        total: 32_500,
      });
      expect(copy.pragma("user_version", { simple: true })).toBe(2);
      expect(copy.pragma("integrity_check", { simple: true })).toBe("ok");
    } finally {
      copy.close();
    }
    // The server carries on.
    expect((await t.json("POST", "/api/payments", { amountMinor: 1, categoryId })).status).toBe(201);
  });

  it("refuses to overwrite a file", async () => {
    const target = path.join(t.dir, "taken.db");
    writeFileSync(target, "keep me");
    const { code, err } = await cli("backup", target);
    expect(code).toBe(1);
    expect(err[0]).toContain("already exists");
  });

  it("says so when there is no database", async () => {
    const config = loadConfig({ FUDD_DB_PATH: path.join(t.dir, "none", "fudd.db") }, null);
    const err: string[] = [];
    const code = await runCli(["backup", path.join(t.dir, "x.db")], config, { out: () => {}, err: (l) => err.push(l) });
    expect(code).toBe(1);
    expect(err[0]).toContain("no database");
    expect(existsSync(path.join(t.dir, "none"))).toBe(false);
  });
});

describe("usage", () => {
  it("prints usage for anything else", async () => {
    for (const args of [[], ["nope"], ["backup"], ["backup", "a", "b"], ["reset-key", "extra"]]) {
      const { code, err } = await cli(...args);
      expect(code, args.join(" ")).toBe(2);
      expect(err[0]).toContain("Usage:");
    }
  });
});
