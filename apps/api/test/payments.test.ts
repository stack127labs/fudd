import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setup, type TestCtx } from "./helpers.js";

let t: TestCtx;
let cat: Record<string, string>;
beforeEach(async () => {
  t = setup({ now: "2026-12-24T08:00:00.000Z" });
  const { body } = await t.json("GET", "/api/categories");
  cat = Object.fromEntries(body.categories.map((c: any) => [c.name, c.id]));
});
afterEach(() => t.close());

const add = async (body: Record<string, unknown>) => {
  const r = await t.json("POST", "/api/payments", body);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body;
};

describe("payments", () => {
  it("creates with defaults (note empty, paidAt now) and UTC ms times", async () => {
    const p = await add({ amountMinor: 48000, categoryId: cat.Food });
    expect(p).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      amountMinor: 48000,
      categoryId: cat.Food,
      note: "",
      paidAt: "2026-12-24T08:00:00.000Z",
      createdAt: "2026-12-24T08:00:00.000Z",
      updatedAt: "2026-12-24T08:00:00.000Z",
    });
  });

  it("accepts any offset and returns UTC; trims note", async () => {
    const p = await add({ amountMinor: 1, categoryId: cat.Food, note: "  Lunch  ", paidAt: "2026-12-24T13:10:00+05:30" });
    expect(p.paidAt).toBe("2026-12-24T07:40:00.000Z");
    expect(p.note).toBe("Lunch");
  });

  it("validates create bodies", async () => {
    const cases: [Record<string, unknown> | string, string][] = [
      [{ amountMinor: 0, categoryId: cat.Food }, "Amount must be more than zero."],
      [{ amountMinor: -100, categoryId: cat.Food }, "Amount must be more than zero."],
      [{ amountMinor: 10.5, categoryId: cat.Food }, "Amount must be a whole number of paise."],
      [{ amountMinor: 100_000_000_000, categoryId: cat.Food }, "Amount is too large."],
      [{ amountMinor: "100", categoryId: cat.Food }, "Amount must be a number."],
      [{ categoryId: cat.Food }, "Amount is required."],
      [{ amountMinor: 100 }, "Category is required."],
      [{ amountMinor: 100, categoryId: "00000000-0000-4000-8000-000000000000" }, "Category not found."],
      [{ amountMinor: 100, categoryId: "food" }, "Category not found."],
      [{ amountMinor: 100, categoryId: cat.Food, note: "x".repeat(141) }, "Note can be at most 140 characters."],
      [{ amountMinor: 100, categoryId: cat.Food, paidAt: "yesterday" }, expect.stringContaining("ISO 8601")],
      [{ amountMinor: 100, categoryId: cat.Food, paidAt: "2026-12-24T10:00:00" }, expect.stringContaining("ISO 8601")],
      [{ amountMinor: 100, categoryId: cat.Food, id: "abc" }, 'Unknown field "id".'],
    ];
    for (const [body, message] of cases) {
      const r = await t.json("POST", "/api/payments", body);
      expect(r.status, JSON.stringify(body)).toBe(400);
      expect(r.body.error.code).toBe("validation_error");
      expect(r.body.error.message).toEqual(message);
    }
    expect((await t.json("POST", "/api/payments", { amountMinor: 99_999_999_999, categoryId: cat.Food })).status).toBe(201);
    expect((await t.json("POST", "/api/payments", { amountMinor: 1, categoryId: cat.Food, note: "x".repeat(140) })).status).toBe(201);
  });

  it("lists a month newest first, then createdAt desc", async () => {
    const a = await add({ amountMinor: 1, categoryId: cat.Food, paidAt: "2026-12-10T10:00:00+05:30" });
    t.clock.now += 1000;
    const b = await add({ amountMinor: 2, categoryId: cat.Food, paidAt: "2026-12-10T10:00:00+05:30" });
    const c = await add({ amountMinor: 3, categoryId: cat.Rent, paidAt: "2026-12-20T10:00:00+05:30" });
    await add({ amountMinor: 4, categoryId: cat.Rent, paidAt: "2026-11-20T10:00:00+05:30" });
    const r = await t.json("GET", "/api/payments?month=2026-12&tz=Asia/Kolkata");
    expect(r.status).toBe(200);
    expect(r.body.month).toBe("2026-12");
    expect(r.body.tz).toBe("Asia/Kolkata");
    expect(r.body.payments.map((p: any) => p.id)).toEqual([c.id, b.id, a.id]);
  });

  it("defaults month to the current month in the zone, tz to FUDD_TIMEZONE", async () => {
    // 2026-12-31T19:00Z is already January 2027 in Kolkata, still December in New York.
    t.clock.now = Date.parse("2026-12-31T19:00:00Z");
    let r = await t.json("GET", "/api/payments");
    expect(r.body).toMatchObject({ month: "2027-01", tz: "Asia/Kolkata" });
    r = await t.json("GET", "/api/payments?tz=America/New_York");
    expect(r.body).toMatchObject({ month: "2026-12", tz: "America/New_York" });
  });

  it("month boundaries follow tz", async () => {
    // 2026-11-30T19:00Z is 1 Dec 00:30 in Kolkata, 30 Nov 14:00 in New York.
    const p = await add({ amountMinor: 1, categoryId: cat.Food, paidAt: "2026-11-30T19:00:00Z" });
    const ids = async (q: string) => (await t.json("GET", `/api/payments?${q}`)).body.payments.map((x: any) => x.id);
    expect(await ids("month=2026-12&tz=Asia/Kolkata")).toEqual([p.id]);
    expect(await ids("month=2026-11&tz=Asia/Kolkata")).toEqual([]);
    expect(await ids("month=2026-11&tz=America/New_York")).toEqual([p.id]);
    expect(await ids("month=2026-12&tz=America/New_York")).toEqual([]);
    // Exactly at the boundary belongs to the new month.
    const q = await add({ amountMinor: 1, categoryId: cat.Food, paidAt: "2026-11-30T18:30:00Z" });
    expect(await ids("month=2026-12&tz=Asia/Kolkata")).toContain(q.id);
    const r = await add({ amountMinor: 1, categoryId: cat.Food, paidAt: "2026-11-30T18:29:59.999Z" });
    expect(await ids("month=2026-11&tz=Asia/Kolkata")).toEqual([r.id]);
  });

  it("filters by categoryId", async () => {
    await add({ amountMinor: 1, categoryId: cat.Food });
    const rent = await add({ amountMinor: 2, categoryId: cat.Rent });
    const r = await t.json("GET", `/api/payments?categoryId=${cat.Rent}`);
    expect(r.body.payments.map((p: any) => p.id)).toEqual([rent.id]);
  });

  it("list query errors", async () => {
    for (const q of [
      "month=2026-13",
      "month=2026-1",
      "month=december",
      "tz=Mars/Base",
      "categoryId=nope",
      "categoryId=00000000-0000-4000-8000-000000000000",
    ]) {
      const r = await t.json("GET", `/api/payments?${q}`);
      expect(r.status, q).toBe(400);
      expect(r.body.error.code).toBe("validation_error");
    }
  });

  it("updates fields and updatedAt", async () => {
    const p = await add({ amountMinor: 100, categoryId: cat.Food, note: "x" });
    t.clock.now += 60_000;
    const r = await t.json("PATCH", `/api/payments/${p.id}`, {
      amountMinor: 250,
      categoryId: cat.Rent,
      note: "",
      paidAt: "2026-12-01T00:00:00Z",
    });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      ...p,
      amountMinor: 250,
      categoryId: cat.Rent,
      note: "",
      paidAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-24T08:01:00.000Z",
    });
    const one = await t.json("PATCH", `/api/payments/${p.id}`, { note: "only note" });
    expect(one.body).toMatchObject({ amountMinor: 250, note: "only note" });
  });

  it("update errors", async () => {
    const p = await add({ amountMinor: 100, categoryId: cat.Food });
    const missing = "00000000-0000-4000-8000-000000000000";
    const cases: [string, unknown, number][] = [
      [p.id, {}, 400],
      [p.id, { amountMinor: 0 }, 400],
      [p.id, { categoryId: missing }, 400],
      [p.id, { createdAt: "x" }, 400],
      [p.id, { paidAt: "nope" }, 400],
      ["bad-id", { note: "x" }, 400],
      [missing, { note: "x" }, 404],
    ];
    for (const [id, body, status] of cases) {
      const r = await t.json("PATCH", `/api/payments/${id}`, body);
      expect(r.status, JSON.stringify(body)).toBe(status);
      expect(r.body.error.code).toBe(status === 404 ? "not_found" : "validation_error");
    }
  });

  it("deletes", async () => {
    const p = await add({ amountMinor: 100, categoryId: cat.Food });
    const res = await t.req("DELETE", `/api/payments/${p.id}`);
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    const again = await t.json("DELETE", `/api/payments/${p.id}`);
    expect(again.status).toBe(404);
    expect(again.body.error.code).toBe("not_found");
    expect((await t.json("DELETE", `/api/payments/bad`)).status).toBe(400);
  });

  it("500 internal_error hides details", async () => {
    // Break the database underneath the app.
    const errors: unknown[] = [];
    const { createApp } = await import("../src/http/app.js");
    const app = createApp({ services: t.services, token: "x", log: null, logError: (e) => errors.push(e) });
    t.db.exec("DROP TABLE payments");
    const res = await app.request("/api/payments", { headers: { Authorization: "Bearer x" } });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: { code: "internal_error", message: "Something went wrong." } });
    expect(errors).toHaveLength(1);
  });
});
