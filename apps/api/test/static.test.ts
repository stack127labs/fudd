import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isHashedAsset } from "../src/http/static.js";
import { setup, type TestCtx } from "./helpers.js";

let dist: string;
let t: TestCtx;
beforeAll(() => {
  dist = mkdtempSync(path.join(tmpdir(), "fudd-dist-"));
  mkdirSync(path.join(dist, "assets"));
  writeFileSync(path.join(dist, "index.html"), "<!doctype html><title>fudd</title>");
  writeFileSync(path.join(dist, "assets", "index-B9xQ2k_a.js"), "console.log(1)");
  writeFileSync(path.join(dist, "favicon.svg"), "<svg/>");
});
afterAll(() => rmSync(dist, { recursive: true, force: true }));
beforeEach(() => {
  t = setup({ webDist: dist });
});
afterEach(() => t.close());

describe("static web app", () => {
  it("serves index.html with no-cache at / and as fallback", async () => {
    for (const p of ["/", "/history", "/categories/123", "/index.html", "/missing.js"]) {
      const res = await t.req("GET", p, undefined, {});
      expect(res.status, p).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/html");
      expect(res.headers.get("cache-control")).toBe("no-cache");
      expect(await res.text()).toContain("<title>fudd</title>");
    }
  });

  it("serves hashed assets with a long cache", async () => {
    const res = await t.req("GET", "/assets/index-B9xQ2k_a.js", undefined, {});
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("javascript");
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(await res.text()).toBe("console.log(1)");
    const icon = await t.req("GET", "/favicon.svg", undefined, {});
    expect(icon.headers.get("cache-control")).toBe("no-cache");
  });

  it("does not escape the dist folder", async () => {
    const res = await t.req("GET", "/..%2f..%2fetc%2fpasswd", undefined, {});
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("<title>fudd</title>");
  });

  it("serves the web app to anyone, also before setup, with no challenge", async () => {
    const fresh = setup({ webDist: dist, fresh: true });
    try {
      for (const p of ["/", "/history", "/assets/index-B9xQ2k_a.js"]) {
        const res = await fresh.req("GET", p, undefined, {});
        expect(res.status, p).toBe(200);
        expect(res.headers.get("www-authenticate")).toBeNull();
      }
    } finally {
      fresh.close();
    }
  });

  it("API and MCP paths never fall back to index.html", async () => {
    for (const p of ["/api/unknown", "/api", "/mcp/x", "/api/session/x"]) {
      const res = await t.req("GET", p);
      expect(res.status, p).toBe(404);
      expect(((await res.json()) as any).error.code).toBe("not_found");
      const anon = await t.req("GET", p, undefined, {});
      expect(anon.status, p).toBe(401);
      expect(((await anon.json()) as any).error.code).toBe("unauthorized");
    }
  });

  it("without a dist folder only the API is served", async () => {
    const t2 = setup({ webDist: path.join(dist, "nope") });
    try {
      const res = await t2.req("GET", "/");
      expect(res.status).toBe(404);
      expect((await t2.req("GET", "/api/health")).status).toBe(200);
    } finally {
      t2.close();
    }
  });

  it("isHashedAsset", () => {
    expect(isHashedAsset("assets/index-B9xQ2k_a.js")).toBe(true);
    expect(isHashedAsset("logo.3f9a1c2e.svg")).toBe(true);
    expect(isHashedAsset("favicon.svg")).toBe(false);
    expect(isHashedAsset("index.html")).toBe(false);
    expect(isHashedAsset("apple-touch-icon.png")).toBe(false);
  });
});
