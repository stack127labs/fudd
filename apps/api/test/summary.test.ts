import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setup, type TestCtx } from "./helpers.js";

let t: TestCtx;
let cat: Record<string, string>;
beforeEach(async () => {
  t = setup({ now: "2026-12-24T08:00:00.000Z" }); // 24 Dec 13:30 in Kolkata
  const { body } = await t.json("GET", "/api/categories");
  cat = Object.fromEntries(body.categories.map((c: any) => [c.name, c.id]));
});
afterEach(() => t.close());

const add = async (amountMinor: number, name: string, paidAt: string) => {
  const r = await t.json("POST", "/api/payments", { amountMinor, categoryId: cat[name], paidAt });
  expect(r.status).toBe(201);
};

describe("summary", () => {
  it("empty month", async () => {
    const r = await t.json("GET", "/api/summary?month=2026-12");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      month: "2026-12",
      tz: "Asia/Kolkata",
      totalMinor: 0,
      paymentCount: 0,
      daysCounted: 24,
      averagePerDayMinor: 0,
      byCategory: [],
    });
  });

  it("totals, shares, ordering with ties by position", async () => {
    await add(1000, "Food", "2026-12-02T10:00:00+05:30");
    await add(500, "Food", "2026-12-03T10:00:00+05:30");
    await add(1500, "Groceries", "2026-12-04T10:00:00+05:30"); // ties Food at 1500; Groceries has lower position
    await add(3000, "Other", "2026-12-05T10:00:00+05:30");
    await add(999, "Rent", "2026-11-05T10:00:00+05:30"); // other month
    const r = await t.json("GET", "/api/summary?month=2026-12&tz=Asia/Kolkata");
    expect(r.body.totalMinor).toBe(6000);
    expect(r.body.paymentCount).toBe(4);
    expect(r.body.daysCounted).toBe(24);
    expect(r.body.averagePerDayMinor).toBe(250);
    expect(r.body.byCategory).toEqual([
      { categoryId: cat.Other, totalMinor: 3000, paymentCount: 1, share: 0.5 },
      { categoryId: cat.Groceries, totalMinor: 1500, paymentCount: 1, share: 0.25 },
      { categoryId: cat.Food, totalMinor: 1500, paymentCount: 2, share: 0.25 },
    ]);
  });

  it("share rounds to 4 decimals and average rounds to a whole number", async () => {
    await add(1, "Food", "2026-12-02T10:00:00+05:30");
    await add(2, "Rent", "2026-12-02T10:00:00+05:30");
    const r = await t.json("GET", "/api/summary?month=2026-12");
    expect(r.body.byCategory.map((c: any) => c.share)).toEqual([0.6667, 0.3333]);
    expect(r.body.averagePerDayMinor).toBe(0); // 3 / 24 = 0.125
    await add(10, "Rent", "2026-12-02T10:00:00+05:30"); // 13 / 24 = 0.54 -> 1
    expect((await t.json("GET", "/api/summary?month=2026-12")).body.averagePerDayMinor).toBe(1);
  });

  it("daysCounted for past, current and future months (fake clock)", async () => {
    const days = async (q: string) => (await t.json("GET", `/api/summary?${q}`)).body.daysCounted;
    expect(await days("month=2026-12")).toBe(24);
    expect(await days("month=2026-11")).toBe(30);
    expect(await days("month=2024-02")).toBe(29);
    expect(await days("month=2027-01")).toBe(0);
    expect(await days("")).toBe(24);
    t.clock.now = Date.parse("2026-12-31T19:00:00Z"); // 1 Jan 00:30 in Kolkata
    expect(await days("month=2026-12")).toBe(31);
    expect(await days("month=2027-01")).toBe(1);
    expect(await days("month=2027-01&tz=America/New_York")).toBe(0);
    expect(await days("month=2026-12&tz=America/New_York")).toBe(31);
  });

  it("future month has average 0", async () => {
    await add(500, "Food", "2027-01-05T10:00:00+05:30");
    const r = await t.json("GET", "/api/summary?month=2027-01");
    expect(r.body).toMatchObject({ totalMinor: 500, daysCounted: 0, averagePerDayMinor: 0 });
  });

  it("month and tz errors", async () => {
    for (const q of ["month=2026-00", "month=26-12", "tz=Nope/Nope"]) {
      const r = await t.json("GET", `/api/summary?${q}`);
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe("validation_error");
    }
  });
});
