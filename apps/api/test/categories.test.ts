import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setup, type TestCtx } from "./helpers.js";

let t: TestCtx;
beforeEach(() => {
  t = setup();
});
afterEach(() => t.close());

const byName = async (name: string) => {
  const { body } = await t.json("GET", "/api/categories");
  return body.categories.find((c: any) => c.name === name);
};

describe("categories", () => {
  it("seeds the 8 default categories in order", async () => {
    const { status, body } = await t.json("GET", "/api/categories");
    expect(status).toBe(200);
    expect(body.categories.map((c: any) => [c.position, c.name, c.emoji, c.color, c.isDefault])).toEqual([
      [0, "Rent", "🏠", "#8E6BC1", false],
      [1, "Groceries", "🛒", "#6FA644", false],
      [2, "Food", "🍔", "#F0803C", false],
      [3, "Bills", "🧾", "#D9A520", false],
      [4, "Shopping", "🛍️", "#D9588C", false],
      [5, "Transport", "🚌", "#4A86D9", false],
      [6, "Health", "💊", "#2FA39A", false],
      [7, "Other", "📦", "#9A8F8A", true],
    ]);
    for (const c of body.categories) {
      expect(c.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(c.recentCount).toBe(0);
      expect(Object.keys(c).sort()).toEqual(
        ["color", "emoji", "id", "isDefault", "name", "position", "recentCount"].sort(),
      );
    }
  });

  it("creates a category just before the default, trimmed and upper-cased colour", async () => {
    const { status, body } = await t.json("POST", "/api/categories", {
      name: "  Travel ",
      emoji: "✈️",
      color: "#a1b2c3",
    });
    expect(status).toBe(201);
    expect(body).toMatchObject({ name: "Travel", emoji: "✈️", color: "#A1B2C3", isDefault: false, position: 7, recentCount: 0 });
    const list = (await t.json("GET", "/api/categories")).body.categories;
    expect(list.map((c: any) => c.name)).toEqual([
      "Rent", "Groceries", "Food", "Bills", "Shopping", "Transport", "Health", "Travel", "Other",
    ]);
    expect(list.map((c: any) => c.position)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("name uniqueness ignores case, on create and on rename", async () => {
    let r = await t.json("POST", "/api/categories", { name: "food", emoji: "🍕", color: "#000000" });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("category_name_taken");

    const rent = await byName("Rent");
    r = await t.json("PATCH", `/api/categories/${rent.id}`, { name: "GROCERIES" });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("category_name_taken");

    // Renaming to itself with a different case is fine.
    r = await t.json("PATCH", `/api/categories/${rent.id}`, { name: "RENT" });
    expect(r.status).toBe(200);
    expect(r.body.name).toBe("RENT");
  });

  it("validates bodies", async () => {
    const bad: [unknown, string][] = [
      [{ name: "", emoji: "x", color: "#000000" }, "Enter a name."],
      [{ name: "   ", emoji: "x", color: "#000000" }, "Enter a name."],
      [{ name: "x".repeat(25), emoji: "x", color: "#000000" }, "Name can be at most 24 characters."],
      [{ name: "Ok", emoji: "", color: "#000000" }, "Pick an emoji."],
      [{ name: "Ok", emoji: "x".repeat(17), color: "#000000" }, "Emoji can be at most 16 characters."],
      [{ name: "Ok", emoji: "x", color: "red" }, "Colour must look like #RRGGBB."],
      [{ name: "Ok", emoji: "x", color: "#12345" }, "Colour must look like #RRGGBB."],
      [{ name: "Ok", emoji: "x" }, "Colour is required."],
      [{ name: 5, emoji: "x", color: "#000000" }, "Name must be text."],
      [{ name: "Ok", emoji: "x", color: "#000000", extra: 1 }, 'Unknown field "extra".'],
      [[], "Request body must be a JSON object."],
      ["not json", "Request body is not valid JSON."],
    ];
    for (const [body, message] of bad) {
      const r = await t.json("POST", "/api/categories", body);
      expect(r.status, JSON.stringify(body)).toBe(400);
      expect(r.body.error).toEqual({ code: "validation_error", message });
    }
    // 24 characters is fine, emoji counted by code point.
    const ok = await t.json("POST", "/api/categories", { name: "x".repeat(24), emoji: "🍔".repeat(16), color: "#000000" });
    expect(ok.status).toBe(201);
  });

  it("updates any of name, emoji, color", async () => {
    const food = await byName("Food");
    const r = await t.json("PATCH", `/api/categories/${food.id}`, { emoji: "🥗", color: "#00ff00" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id: food.id, name: "Food", emoji: "🥗", color: "#00FF00", position: 2 });
  });

  it("the default category can be edited", async () => {
    const other = await byName("Other");
    const r = await t.json("PATCH", `/api/categories/${other.id}`, { name: "Misc" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ name: "Misc", isDefault: true, position: 7 });
  });

  it("PATCH errors: empty body 400, unknown field 400, bad id 400, missing 404", async () => {
    const food = await byName("Food");
    let r = await t.json("PATCH", `/api/categories/${food.id}`, {});
    expect(r.status).toBe(400);
    expect(r.body.error.message).toBe("Send at least one field to change.");
    r = await t.json("PATCH", `/api/categories/${food.id}`, { isDefault: true });
    expect(r.status).toBe(400);
    r = await t.json("PATCH", `/api/categories/not-a-uuid`, { name: "X" });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe("validation_error");
    r = await t.json("PATCH", `/api/categories/00000000-0000-4000-8000-000000000000`, { name: "X" });
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe("not_found");
  });

  it("delete moves payments to the default category, in one go", async () => {
    const food = await byName("Food");
    const other = await byName("Other");
    const p1 = (await t.json("POST", "/api/payments", { amountMinor: 100, categoryId: food.id })).body;
    const p2 = (await t.json("POST", "/api/payments", { amountMinor: 200, categoryId: food.id })).body;
    const res = await t.req("DELETE", `/api/categories/${food.id}`);
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    for (const p of [p1, p2]) {
      const list = (await t.json("GET", "/api/payments")).body.payments;
      expect(list.find((x: any) => x.id === p.id).categoryId).toBe(other.id);
    }
    const cats = (await t.json("GET", "/api/categories")).body.categories;
    expect(cats.map((c: any) => c.name)).not.toContain("Food");
    expect(cats.map((c: any) => c.position)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(cats.at(-1)).toMatchObject({ name: "Other", isDefault: true, recentCount: 2 });
  });

  it("delete errors: default 409, missing 404, bad id 400", async () => {
    const other = await byName("Other");
    let r = await t.json("DELETE", `/api/categories/${other.id}`);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("default_category");
    r = await t.json("DELETE", `/api/categories/00000000-0000-4000-8000-000000000000`);
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe("not_found");
    r = await t.json("DELETE", `/api/categories/xyz`);
    expect(r.status).toBe(400);
  });

  it("recentCount counts payments in the last 90 days", async () => {
    const food = await byName("Food");
    const now = t.clock.now;
    const day = 24 * 3600 * 1000;
    const at = (ms: number) => new Date(ms).toISOString();
    for (const paidAt of [at(now - day), at(now - 89 * day), at(now - 91 * day), at(now - 400 * day)]) {
      expect((await t.json("POST", "/api/payments", { amountMinor: 100, categoryId: food.id, paidAt })).status).toBe(201);
    }
    expect((await byName("Food")).recentCount).toBe(2);
    expect((await byName("Rent")).recentCount).toBe(0);
    // Time passes: the 89-day-old payment drops out.
    t.clock.now += 2 * day;
    expect((await byName("Food")).recentCount).toBe(1);
  });
});

describe("review fixes: categories", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    t = setup();
  });
  afterEach(() => t.close());

  it("treats letters with several lower-case forms as the same name", async () => {
    expect((await t.json("POST", "/api/categories", { name: "Σ", emoji: "📦", color: "#112233" })).status).toBe(201);
    const again = await t.json("POST", "/api/categories", { name: "ς", emoji: "📦", color: "#112233" });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("category_name_taken");
  });

  it("recentCount ignores payments dated in the future", async () => {
    const food = (await t.json("GET", "/api/categories")).body.categories.find((c: any) => c.name === "Food");
    await t.json("POST", "/api/payments", { amountMinor: 100, categoryId: food.id, paidAt: "2026-12-20T08:00:00Z" });
    await t.json("POST", "/api/payments", { amountMinor: 100, categoryId: food.id, paidAt: "2099-01-01T00:00:00Z" });
    const after = (await t.json("GET", "/api/categories")).body.categories.find((c: any) => c.name === "Food");
    expect(after.recentCount).toBe(1);
  });

  it("rejects months before 1970", async () => {
    expect((await t.json("GET", "/api/payments?month=0099-01&tz=UTC")).status).toBe(400);
    expect((await t.json("GET", "/api/summary?month=1969-12")).status).toBe(400);
  });
});
