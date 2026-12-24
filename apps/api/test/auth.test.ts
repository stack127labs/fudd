import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { tokenFromHeader, tokensEqual } from "../src/http/auth.js";
import { basic, BEARER, setup, TOKEN, type TestCtx } from "./helpers.js";

let t: TestCtx;
beforeEach(() => {
  t = setup();
});
afterEach(() => t.close());

describe("auth", () => {
  it("health needs no token", async () => {
    const res = await t.req("GET", "/api/health", undefined, {});
    expect(res.status).toBe(200);
    expect((await res.json()) as any).toEqual({ ok: true });
  });

  it("accepts Bearer", async () => {
    const res = await t.req("GET", "/api/categories", undefined, { Authorization: `Bearer ${TOKEN}` });
    expect(res.status).toBe(200);
  });

  it("accepts Basic with any username", async () => {
    expect((await t.req("GET", "/api/categories", undefined, basic(TOKEN))).status).toBe(200);
    expect((await t.req("GET", "/api/categories", undefined, basic(TOKEN, ""))).status).toBe(200);
    expect((await t.req("GET", "/api/categories", undefined, basic(TOKEN, "anyone"))).status).toBe(200);
  });

  it("missing token on /api: 401 JSON without a challenge", async () => {
    const res = await t.req("GET", "/api/categories", undefined, {});
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBeNull();
    expect((await res.json()) as any).toEqual({ error: { code: "unauthorized", message: expect.any(String) } });
  });

  it("wrong token on /api: 401", async () => {
    for (const headers of [
      { Authorization: "Bearer nope" },
      { Authorization: `Bearer ${TOKEN}x` },
      basic("nope"),
      { Authorization: `Basic ${Buffer.from(TOKEN).toString("base64")}` }, // no colon
      { Authorization: `Token ${TOKEN}` },
      { Authorization: "Basic !!!" },
    ]) {
      const res = await t.req("GET", "/api/payments", undefined, headers);
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toBeNull();
      expect(((await res.json()) as any).error.code).toBe("unauthorized");
    }
  });

  it("missing token on /mcp: 401 JSON without a challenge", async () => {
    const res = await t.req("POST", "/mcp", { jsonrpc: "2.0", id: 1, method: "tools/list" }, {});
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBeNull();
    expect(((await res.json()) as any).error.code).toBe("unauthorized");
  });

  it("missing token on web paths: 401 with a Basic challenge", async () => {
    for (const p of ["/", "/history", "/assets/index-abc.js"]) {
      const res = await t.req("GET", p, undefined, {});
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toBe('Basic realm="fudd", charset="UTF-8"');
    }
  });

  it("unknown /api route with a token is 404 not_found", async () => {
    const res = await t.req("GET", "/api/nope");
    expect(res.status).toBe(404);
    expect(((await res.json()) as any).error.code).toBe("not_found");
  });

  it("unknown /api route without a token is 401", async () => {
    expect((await t.req("GET", "/api/nope", undefined, {})).status).toBe(401);
  });

  it("helpers", () => {
    expect(tokensEqual("a", "a")).toBe(true);
    expect(tokensEqual("a", "b")).toBe(false);
    expect(tokensEqual("", "a")).toBe(false);
    expect(tokenFromHeader("bearer abc")).toBe("abc");
    expect(tokenFromHeader(`Basic ${Buffer.from("u:p:q").toString("base64")}`)).toBe("p:q");
    expect(tokenFromHeader(undefined)).toBeNull();
  });
});

describe("review fixes: cross-site writes, body rules", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    t = setup();
  });
  afterEach(() => t.close());

  const category = { name: "Travel", emoji: "✈️", color: "#A1B2C3" };

  it("refuses a write that a browser marks as cross-site", async () => {
    const res = await t.req("POST", "/api/categories", category, { ...BEARER, "Sec-Fetch-Site": "cross-site" });
    expect(res.status).toBe(403);
    expect(((await res.json()) as any).error.code).toBe("forbidden");
  });

  it("refuses a write whose Origin is another host", async () => {
    const res = await t.req("POST", "/api/categories", category, {
      ...BEARER,
      Host: "fudd.local:8787",
      Origin: "https://evil.example",
    });
    expect(res.status).toBe(403);
  });

  it("allows same-origin writes and writes from non-browser clients", async () => {
    const same = await t.req("POST", "/api/categories", category, {
      ...BEARER,
      Host: "fudd.local:8787",
      Origin: "http://fudd.local:8787",
    });
    expect(same.status).toBe(201);
    const fetchSite = await t.req(
      "POST",
      "/api/categories",
      { ...category, name: "Trips" },
      { ...BEARER, "Sec-Fetch-Site": "same-origin", Origin: "http://localhost:5173" },
    );
    expect(fetchSite.status).toBe(201);
  });

  it("does not block cross-site reads", async () => {
    const res = await t.req("GET", "/api/categories", undefined, { ...BEARER, "Sec-Fetch-Site": "cross-site" });
    expect(res.status).toBe(200);
  });

  it("rejects a write body that is not application/json", async () => {
    const res = await t.app.request("/api/categories", {
      method: "POST",
      headers: { ...BEARER, "Content-Type": "text/plain" },
      body: JSON.stringify(category),
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as any).error.code).toBe("validation_error");
  });

  it("rejects a body over the size limit", async () => {
    const res = await t.req("POST", "/api/categories", " ".repeat(70_000) + JSON.stringify(category));
    expect(res.status).toBe(413);
    expect(((await res.json()) as any).error.code).toBe("payload_too_large");
  });

  it("exempts only GET /api/health from auth", async () => {
    expect((await t.req("GET", "/api/health", undefined, {})).status).toBe(200);
    expect((await t.req("POST", "/api/health", undefined, {})).status).toBe(401);
    expect((await t.req("DELETE", "/api/health", undefined, {})).status).toBe(401);
  });
});
