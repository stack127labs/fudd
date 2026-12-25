import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nodeEnv, setup, type TestCtx } from "./helpers.js";

let t: TestCtx;
beforeEach(() => {
  t = setup({ now: "2026-12-24T08:00:00.000Z" });
});
afterEach(() => t.close());

const TOOLS = [
  "add_payment",
  "create_category",
  "delete_category",
  "delete_payment",
  "get_month_summary",
  "list_categories",
  "list_payments",
  "update_category",
  "update_payment",
];

describe("MCP endpoint", () => {
  it("initialize", async () => {
    const r = await t.mcp("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toContain("application/json");
    expect(r.headers.get("mcp-session-id")).toBeNull();
    expect(r.body.result.serverInfo.name).toBe("fudd");
    expect(r.body.result.capabilities.tools).toBeDefined();
  });

  it("tools/list", async () => {
    const r = await t.mcp("tools/list", {});
    expect(r.status).toBe(200);
    expect(r.body.result.tools.map((x: any) => x.name).sort()).toEqual(TOOLS);
    const add = r.body.result.tools.find((x: any) => x.name === "add_payment");
    expect(add.inputSchema.required.sort()).toEqual(["amount", "category"]);
  });

  it("works without the full Accept header (plain JSON)", async () => {
    const res = await t.app.request(
      "/mcp",
      {
        method: "POST",
        headers: { ...t.bearer, "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      },
      nodeEnv("127.0.0.1"),
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as any).result.tools).toHaveLength(9);
  });

  it("GET and DELETE answer 405", async () => {
    for (const method of ["GET", "DELETE"]) {
      const res = await t.req(method, "/mcp");
      expect(res.status).toBe(405);
      expect(((await res.json()) as any).error.code).toBe("method_not_allowed");
    }
  });

  it("list_categories", async () => {
    const r = await t.callTool("list_categories");
    expect(r.isError).toBe(false);
    expect(r.data.categories).toHaveLength(8);
    expect(r.data.categories[0]).toEqual({
      id: expect.any(String),
      name: "Rent",
      emoji: "🏠",
      color: "#8E6BC1",
      is_default: false,
    });
    expect(r.data.categories[7]).toMatchObject({ name: "Other", is_default: true });
  });

  it("add_payment with an amount in the main unit and a category name, local paid_at", async () => {
    const r = await t.callTool("add_payment", { amount: 59.5, category: "food", note: "Chai", paid_at: "2026-12-24T13:10" });
    expect(r.isError).toBe(false);
    expect(r.data).toMatchObject({
      currency: "INR",
      amount: 59.5,
      category: "Food",
      note: "Chai",
      paid_at: "2026-12-24T07:40:00.000Z",
      paid_at_local: "2026-12-24 13:10",
    });
    const rest = (await t.json("GET", "/api/payments")).body.payments;
    expect(rest[0].amountMinor).toBe(5950);
  });

  it("add_payment defaults paid_at to now and accepts offsets and ids", async () => {
    const cats = (await t.callTool("list_categories")).data.categories;
    const rent = cats.find((c: any) => c.name === "Rent");
    let r = await t.callTool("add_payment", { amount: 480, category: rent.id });
    expect(r.data).toMatchObject({ amount: 480, category: "Rent", paid_at: "2026-12-24T08:00:00.000Z", note: "" });
    r = await t.callTool("add_payment", { amount: 1, category: "Rent", paid_at: "2026-12-24T00:00:00Z" });
    expect(r.data.paid_at_local).toBe("2026-12-24 05:30");
  });

  it("add_payment errors come back as tool errors", async () => {
    let r = await t.callTool("add_payment", { amount: 10.555, category: "Food" });
    expect(r).toMatchObject({ isError: true, text: "Amount can have at most 2 decimals." });
    r = await t.callTool("add_payment", { amount: 0, category: "Food" });
    expect(r).toMatchObject({ isError: true, text: "Amount must be more than zero." });
    r = await t.callTool("add_payment", { amount: 10, category: "Snacks" });
    expect(r.isError).toBe(true);
    expect(r.text).toBe(
      'No category called "Snacks". Valid categories: Rent, Groceries, Food, Bills, Shopping, Transport, Health, Other.',
    );
    r = await t.callTool("add_payment", { amount: 10, category: "Food", paid_at: "tomorrow" });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("ISO 8601");
    // Schema errors (wrong type) are tool errors too.
    r = await t.callTool("add_payment", { amount: "ten", category: "Food" });
    expect(r.isError).toBe(true);
  });

  it("list_payments with month, category and limit", async () => {
    await t.callTool("add_payment", { amount: 1, category: "Food", paid_at: "2026-12-01T10:00" });
    await t.callTool("add_payment", { amount: 2, category: "Rent", paid_at: "2026-12-02T10:00" });
    await t.callTool("add_payment", { amount: 3, category: "Food", paid_at: "2026-12-03T10:00" });
    await t.callTool("add_payment", { amount: 4, category: "Food", paid_at: "2026-11-03T10:00" });
    let r = await t.callTool("list_payments", {});
    expect(r.data.month).toBe("2026-12");
    expect(r.data.currency).toBe("INR");
    expect(r.data.payments.map((p: any) => p.amount)).toEqual([3, 2, 1]);
    expect(Object.keys(r.data.payments[0]).sort()).toEqual(
      ["amount", "category", "category_id", "id", "note", "paid_at", "paid_at_local"].sort(),
    );
    r = await t.callTool("list_payments", { category: "FOOD" });
    expect(r.data.payments.map((p: any) => p.amount)).toEqual([3, 1]);
    r = await t.callTool("list_payments", { limit: 1 });
    expect(r.data.payments.map((p: any) => p.amount)).toEqual([3]);
    r = await t.callTool("list_payments", { month: "2026-11" });
    expect(r.data.payments.map((p: any) => p.amount)).toEqual([4]);
    r = await t.callTool("list_payments", { limit: 501 });
    expect(r).toMatchObject({ isError: true, text: "Limit must be a whole number from 1 to 500." });
    r = await t.callTool("list_payments", { month: "Dec" });
    expect(r).toMatchObject({ isError: true, text: "Month must look like 2026-12." });
  });

  it("update_payment and delete_payment", async () => {
    const p = (await t.callTool("add_payment", { amount: 100, category: "Food" })).data;
    let r = await t.callTool("update_payment", { id: p.id, amount: 120.25, category: "Bills", note: "Fixed" });
    expect(r.data).toMatchObject({ id: p.id, amount: 120.25, category: "Bills", note: "Fixed" });
    r = await t.callTool("update_payment", { id: p.id });
    expect(r).toMatchObject({ isError: true, text: "Send at least one field to change." });
    r = await t.callTool("update_payment", { id: "00000000-0000-4000-8000-000000000000", amount: 1 });
    expect(r).toMatchObject({ isError: true, text: "Payment not found." });
    r = await t.callTool("delete_payment", { id: p.id });
    expect(r.data).toMatchObject({ deleted: true, payment: { id: p.id } });
    r = await t.callTool("delete_payment", { id: p.id });
    expect(r).toMatchObject({ isError: true, text: "Payment not found." });
  });

  it("create, update and delete categories", async () => {
    let r = await t.callTool("create_category", { name: "Travel" });
    expect(r.data).toMatchObject({ name: "Travel", emoji: "📦", color: "#9A8F8A", is_default: false });
    r = await t.callTool("create_category", { name: "travel" });
    expect(r).toMatchObject({ isError: true, text: "A category with this name already exists." });
    r = await t.callTool("update_category", { category: "TRAVEL", name: "Trips", color: "#123abc" });
    expect(r.data).toMatchObject({ name: "Trips", color: "#123ABC" });
    await t.callTool("add_payment", { amount: 5, category: "Trips" });
    await t.callTool("add_payment", { amount: 6, category: "Trips" });
    r = await t.callTool("delete_category", { category: "trips" });
    expect(r.data).toEqual({ deleted: true, category: "Trips", payments_moved: 2, moved_to: "Other" });
    r = await t.callTool("delete_category", { category: "Other" });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("can't be deleted");
    r = await t.callTool("update_category", { category: "Nope", name: "X" });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("Valid categories:");
  });

  it("get_month_summary", async () => {
    await t.callTool("add_payment", { amount: 300, category: "Food", paid_at: "2026-12-01T10:00" });
    await t.callTool("add_payment", { amount: 100, category: "Rent", paid_at: "2026-12-02T10:00" });
    let r = await t.callTool("get_month_summary", {});
    expect(r.data).toEqual({
      month: "2026-12",
      tz: "Asia/Kolkata",
      currency: "INR",
      total: 400,
      payment_count: 2,
      days_counted: 24,
      average_per_day: 16.67,
      by_category: [
        { category: "Food", category_id: expect.any(String), total: 300, count: 1, share: 0.75 },
        { category: "Rent", category_id: expect.any(String), total: 100, count: 1, share: 0.25 },
      ],
    });
    r = await t.callTool("get_month_summary", { month: "2026-13" });
    expect(r.isError).toBe(true);
  });
});

describe("MCP sign-in and currency", () => {
  const listTools = (headers: Record<string, string>) => t.mcp("tools/list", {}, 1, headers);

  it("needs a key or a session", async () => {
    const r = await listTools({});
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toBeNull();
    expect(r.body.error.code).toBe("unauthorized");
    expect((await listTools({ Authorization: "Bearer fudd_k_nope" })).status).toBe(401);
  });

  it("accepts a key for AI apps and a session token", async () => {
    const key = t.services.auth.createKey("Claude").key;
    expect((await listTools({ Authorization: `Bearer ${key}` })).status).toBe(200);
    expect((await listTools(t.bearer)).status).toBe(200);
    // The key's last use is recorded.
    expect(t.services.auth.listKeys()[0]!.lastUsedAt).toBe("2026-12-24T08:00:00.000Z");
  });

  it("names the install's currency and never rupees or paise", async () => {
    t.services.settings.update({ currency: "USD" });
    const r = await t.mcp("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    const tools = (await t.mcp("tools/list", {})).body.result.tools;
    const everything = JSON.stringify([r.body.result, tools]);
    expect(everything).not.toMatch(/rupee|paise/i);
    expect(r.body.result.instructions).toContain("USD");
    expect(tools.find((x: any) => x.name === "add_payment").inputSchema.properties.amount.description).toContain(
      "USD",
    );
    expect(r.body.result.serverInfo.version).toBe("1.9.0");
    const added = await t.callTool("add_payment", { amount: 12.5, category: "Food" });
    expect(added.data).toMatchObject({ currency: "USD", amount: 12.5 });
    const summary = await t.callTool("get_month_summary", {});
    expect(summary.data).toMatchObject({ currency: "USD", total: 12.5 });
    const deleted = await t.callTool("delete_payment", { id: added.data.id });
    expect(deleted.data).toMatchObject({ deleted: true, currency: "USD" });
  });
});
