import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEMO_PAYMENTS } from "../src/demo-data.js";
import { seedDemo } from "../src/seed-demo.js";
import { setup, type TestCtx } from "./helpers.js";

let t: TestCtx;
beforeEach(() => {
  t = setup({ now: "2026-12-24T08:00:00.000Z" });
});
afterEach(() => t.close());

describe("demo data", () => {
  it("produces the mockup numbers for December 2026", async () => {
    expect(seedDemo(t.db)).toBe(DEMO_PAYMENTS.length);
    const cats = (await t.json("GET", "/api/categories")).body.categories;
    const name = (id: string) => cats.find((c: any) => c.id === id).name;

    const s = (await t.json("GET", "/api/summary?month=2026-12&tz=Asia/Kolkata")).body;
    expect(s.totalMinor).toBe(4_238_000);
    expect(s.paymentCount).toBe(46);
    expect(s.daysCounted).toBe(24);
    expect(s.averagePerDayMinor).toBe(176_583);
    expect(s.byCategory.map((c: any) => [name(c.categoryId), c.totalMinor / 100, c.paymentCount])).toEqual([
      ["Rent", 18000, 1],
      ["Groceries", 7240, 9],
      ["Food", 5860, 14],
      ["Bills", 4120, 4],
      ["Shopping", 3650, 5],
      ["Transport", 2310, 11],
      ["Health", 1200, 2],
    ]);
    expect(s.byCategory[0].share).toBe(0.4247);

    const payments = (await t.json("GET", "/api/payments?month=2026-12&tz=Asia/Kolkata")).body.payments;
    expect(payments).toHaveLength(46);
    const dayKey = (iso: string) =>
      new Date(Date.parse(iso) + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
    const dayTotal = (d: string) =>
      payments.filter((p: any) => dayKey(p.paidAt) === d).reduce((s: number, p: any) => s + p.amountMinor, 0) / 100;
    expect(dayTotal("2026-12-24")).toBe(1790);
    expect(dayTotal("2026-12-23")).toBe(1259);
    expect(dayTotal("2026-12-22")).toBe(2100);
    // Newest first: 24 Dec 13:10 Lunch.
    expect(payments[0]).toMatchObject({ note: "Lunch", amountMinor: 48000, paidAt: "2026-12-24T07:40:00.000Z" });

    const nov = (await t.json("GET", "/api/summary?month=2026-11")).body;
    expect(nov.paymentCount).toBe(12);
  });

  it("refuses to seed over existing payments unless forced", async () => {
    seedDemo(t.db);
    expect(() => seedDemo(t.db)).toThrow("--force");
    expect(seedDemo(t.db, { force: true })).toBe(DEMO_PAYMENTS.length);
    const s = (await t.json("GET", "/api/summary?month=2026-12")).body;
    expect(s.paymentCount).toBe(46);
  });
});
