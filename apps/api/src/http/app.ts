import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { AppError, errorBody, INTERNAL_MESSAGE, notFound, validation, type ErrorCode } from "../errors.js";
import { handleMcpRequest } from "../mcp.js";
import { isUuid } from "../services/categories.js";
import type { Services } from "../services/index.js";
import { parsePaidAt } from "../services/payments.js";
import { androidApkResponse, readAndroidBuild } from "./appBuild.js";
import { isApiPath, isAuthorized, isCrossSite } from "./auth.js";
import { eventsResponse } from "./events.js";
import { serveWebApp } from "./static.js";
import {
  createCategoryBody,
  createPaymentBody,
  parseBody,
  readJson,
  requireSome,
  updateCategoryBody,
  updatePaymentBody,
} from "./validation.js";

export interface AppOptions {
  services: Services;
  token: string;
  /** Built web app folder. Missing or undefined: API only. */
  webDist?: string;
  /** Folder with the published Android build. Missing or undefined: no build to offer. */
  appDir?: string;
  /** One line per request. Pass null to disable (tests). */
  log?: ((line: string) => void) | null;
  /** Unexpected errors. Never given request headers or bodies. */
  logError?: (err: unknown) => void;
}

/** A path or query id; anything that is not a UUID is a validation error. */
function checkId(value: string): string {
  if (!isUuid(value)) throw validation("Invalid id.");
  return value;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const API_BODY_LIMIT = 64 * 1024;
const MCP_BODY_LIMIT = 1024 * 1024;

const BASIC_CHALLENGE = 'Basic realm="fudd", charset="UTF-8"';

function jsonError(c: Context, code: ErrorCode, message: string, status: number, headers?: Record<string, string>) {
  return c.json(errorBody(code, message), status as 400, headers);
}

export function createApp(opts: AppOptions): Hono {
  const { services, token } = opts;
  const log = opts.log === undefined ? (line: string) => console.log(line) : opts.log;
  const logError = opts.logError ?? ((err: unknown) => console.error(err));
  const app = new Hono();

  // Request log: method, path, status, duration. No headers, no bodies, no query.
  if (log) {
    app.use(async (c, next) => {
      const started = performance.now();
      await next();
      const ms = (performance.now() - started).toFixed(1);
      log(`${c.req.method} ${c.req.path} ${c.res.status} ${ms}ms`);
    });
  }

  app.onError((err, c) => {
    if (err instanceof AppError) return jsonError(c, err.code, err.message, err.status);
    logError(err);
    return jsonError(c, "internal_error", INTERNAL_MESSAGE, 500);
  });

  app.notFound((c) => jsonError(c, "not_found", "Not found.", 404));

  // Writes must not come from another site (the browser would attach the saved
  // Basic credentials to them).
  app.use(async (c, next) => {
    if (SAFE_METHODS.has(c.req.method)) return next();
    if (isCrossSite(c.req.raw.headers, new URL(c.req.url).host)) {
      return jsonError(c, "forbidden", "Cross-site requests are not allowed.", 403);
    }
    return next();
  });

  const tooLarge = (c: Context) => jsonError(c, "payload_too_large", "Request body is too large.", 413);
  app.use("/api/*", bodyLimit({ maxSize: API_BODY_LIMIT, onError: tooLarge }));
  app.use("/mcp", bodyLimit({ maxSize: MCP_BODY_LIMIT, onError: tooLarge }));

  // Auth for everything except the health check.
  app.use(async (c, next) => {
    if (c.req.method === "GET" && c.req.path === "/api/health") return next();
    if (isAuthorized(c.req.header("authorization"), token)) return next();
    if (isApiPath(c.req.path)) {
      return jsonError(c, "unauthorized", "Missing or wrong token.", 401);
    }
    return jsonError(c, "unauthorized", "Missing or wrong token.", 401, { "WWW-Authenticate": BASIC_CHALLENGE });
  });

  app.get("/api/health", (c) => c.json({ ok: true }));

  // Categories
  app.get("/api/categories", (c) => c.json({ categories: services.categories.list() }));

  app.post("/api/categories", async (c) => {
    const body = parseBody(createCategoryBody, await readJson(c.req.raw));
    return c.json(services.categories.create(body), 201);
  });

  app.patch("/api/categories/:id", async (c) => {
    const id = checkId(c.req.param("id"));
    const body = parseBody(updateCategoryBody, await readJson(c.req.raw));
    requireSome(body);
    return c.json(services.categories.update(id, body));
  });

  app.delete("/api/categories/:id", (c) => {
    services.categories.remove(checkId(c.req.param("id")));
    return c.body(null, 204);
  });

  // Payments
  app.get("/api/payments", (c) => {
    const result = services.payments.list({
      month: c.req.query("month"),
      tz: c.req.query("tz"),
      categoryId: c.req.query("categoryId") ? checkId(c.req.query("categoryId")!) : undefined,
    });
    return c.json(result);
  });

  app.post("/api/payments", async (c) => {
    const body = parseBody(createPaymentBody, await readJson(c.req.raw));
    const payment = services.payments.create({
      amountMinor: body.amountMinor,
      categoryId: body.categoryId,
      note: body.note,
      paidAt: body.paidAt !== undefined ? parsePaidAt(body.paidAt) : undefined,
    });
    return c.json(payment, 201);
  });

  app.patch("/api/payments/:id", async (c) => {
    const id = checkId(c.req.param("id"));
    const body = parseBody(updatePaymentBody, await readJson(c.req.raw));
    requireSome(body);
    const payment = services.payments.update(id, {
      amountMinor: body.amountMinor,
      categoryId: body.categoryId,
      note: body.note,
      paidAt: body.paidAt !== undefined ? parsePaidAt(body.paidAt) : undefined,
    });
    return c.json(payment);
  });

  app.delete("/api/payments/:id", (c) => {
    services.payments.remove(checkId(c.req.param("id")));
    return c.body(null, 204);
  });

  // Summary
  app.get("/api/summary", (c) => c.json(services.summary.month(c.req.query("month"), c.req.query("tz"))));

  // Live updates: one open connection per app; a message after every write.
  app.get("/api/events", (c) => {
    const res = eventsResponse(services.changes);
    if (!res) return jsonError(c, "too_many_streams", "Too many open connections.", 503, { "Retry-After": "30" });
    return res;
  });

  // The Android app updates itself from these two.
  app.get("/api/app/android", (c) => {
    const build = opts.appDir ? readAndroidBuild(opts.appDir) : null;
    if (!build) throw notFound("No Android build is published.");
    return c.json(build, 200, { "Cache-Control": "no-store" });
  });

  app.on(["GET", "HEAD"], "/api/app/android/apk", (c) => {
    const res = opts.appDir ? androidApkResponse(opts.appDir, c.req.method === "HEAD") : null;
    if (!res) throw notFound("No Android build is published.");
    return res;
  });

  // Any other /api path, whatever the method, is not found.
  app.all("/api/*", () => {
    throw notFound("Not found.");
  });

  // MCP
  app.post("/mcp", (c) => handleMcpRequest(c.req.raw, services, logError));
  app.all("/mcp", (c) => jsonError(c, "method_not_allowed", "Use POST for MCP requests.", 405, { Allow: "POST" }));

  // Built web app
  app.on(["GET", "HEAD"], "*", async (c) => {
    if (!opts.webDist || isApiPath(c.req.path)) throw notFound("Not found.");
    const res = await serveWebApp(opts.webDist, c.req.path, c.req.method === "HEAD");
    if (!res) throw notFound("Not found.");
    return res;
  });

  return app;
}
