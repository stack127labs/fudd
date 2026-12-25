import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { getCookie, setCookie } from "hono/cookie";
import { AppError, errorBody, INTERNAL_MESSAGE, notFound, type ErrorCode } from "../errors.js";
import { handleMcpRequest } from "../mcp.js";
import { SESSION_PREFIX, signInFirst, type Caller } from "../services/auth.js";
import type { Services } from "../services/index.js";
import { parsePaidAt } from "../services/payments.js";
import { registerAccountRoutes } from "./account.js";
import { androidApkResponse, readAndroidBuild } from "./appBuild.js";
import {
  bearerToken,
  isApiPath,
  isCrossSite,
  SESSION_COOKIE,
  sessionCookieOptions,
  visitorOf,
  type AppEnv,
} from "./auth.js";
import { eventsResponse } from "./events.js";
import { serveWebApp } from "./static.js";
import {
  checkId,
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
  /** `FUDD_TRUST_PROXY`: read the visitor's address and https from the proxy's headers. */
  trustProxy?: boolean;
  /** Reported by `GET /api/session`. */
  version: string;
  /** Built web app folder. Missing or undefined: API only. */
  webDist?: string;
  /** Folder with the published Android build. Missing or undefined: no build to offer. */
  appDir?: string;
  /** One line per request. Pass null to disable (tests). */
  log?: ((line: string) => void) | null;
  /** Unexpected errors. Never given request headers or bodies. */
  logError?: (err: unknown) => void;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const API_BODY_LIMIT = 64 * 1024;
const MCP_BODY_LIMIT = 1024 * 1024;

/** Routes that need no sign-in. The web app's own pages and files need none either. */
const PUBLIC_ROUTES = new Set([
  "GET /api/health",
  "GET /api/session",
  "POST /api/setup",
  "POST /api/sign-in",
  "POST /api/sign-out",
]);

function jsonError(
  c: Context<AppEnv>,
  code: ErrorCode,
  message: string,
  status: number,
  headers?: Record<string, string>,
) {
  return c.json(errorBody(code, message), status as 400, headers);
}

export function createApp(opts: AppOptions): Hono<AppEnv> {
  const { services } = opts;
  const log = opts.log === undefined ? (line: string) => console.log(line) : opts.log;
  const logError = opts.logError ?? ((err: unknown) => console.error(err));
  const app = new Hono<AppEnv>();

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
    if (err instanceof AppError) return jsonError(c, err.code, err.message, err.status, err.headers);
    logError(err);
    return jsonError(c, "internal_error", INTERNAL_MESSAGE, 500);
  });

  app.notFound((c) => jsonError(c, "not_found", "Not found.", 404));

  // Writes must not come from another site, where the browser could attach the session cookie.
  app.use(async (c, next) => {
    if (SAFE_METHODS.has(c.req.method)) return next();
    if (isCrossSite(c.req.raw.headers, new URL(c.req.url).host)) {
      return jsonError(c, "forbidden", "Cross-site requests are not allowed.", 403);
    }
    return next();
  });

  const tooLarge = (c: Context<AppEnv>) => jsonError(c, "payload_too_large", "Request body is too large.", 413);
  app.use("/api/*", bodyLimit({ maxSize: API_BODY_LIMIT, onError: tooLarge }));
  app.use("/mcp", bodyLimit({ maxSize: MCP_BODY_LIMIT, onError: tooLarge }));

  /**
   * A Bearer token wins over the cookie; a cookie only ever holds a session. Other
   * Authorization schemes are ignored: a browser that saved the old Basic password keeps
   * sending it, and that must not hide its session cookie.
   */
  const callerOf = (c: Context<AppEnv>): Caller | null => {
    const token = bearerToken(c.req.header("authorization"));
    if (token) return services.auth.identify(token);
    const cookie = getCookie(c, SESSION_COOKIE);
    if (!cookie?.startsWith(SESSION_PREFIX)) return null;
    const caller = services.auth.identify(cookie);
    // A browser in use keeps its cookie: the 90 days count from the last use, like the session's.
    if (caller?.kind === "session" && caller.touched && `${c.req.method} ${c.req.path}` !== "POST /api/sign-out") {
      setCookie(c, SESSION_COOKIE, cookie, sessionCookieOptions(visitorOf(c, opts.trustProxy ?? false)));
    }
    return caller;
  };

  /**
   * The sign-in check runs before the body arrives, and a sender can take its time over the
   * body. Whoever signed out, changed the key or deleted the key meanwhile must not see the
   * request carried out, so the caller is checked again once the body is here.
   *
   * A route calls this itself, after its last `await` and with no `await` before its write:
   * then nothing else can run between this check and the write. (Called from inside a helper
   * that is awaited, another request could run in between.) Routes without sign-in have no caller.
   */
  const stillAllowed = (c: Context<AppEnv>): void => {
    const caller = c.get("caller");
    if (caller && !services.auth.stillAllowed(caller)) throw signInFirst();
  };

  // Sign-in for /api and /mcp. The web app's pages and files hold no data and are served to anyone.
  app.use(async (c, next) => {
    if (!isApiPath(c.req.path)) return next();
    const caller = callerOf(c);
    if (caller) c.set("caller", caller);
    if (caller || PUBLIC_ROUTES.has(`${c.req.method} ${c.req.path}`)) return next();
    return jsonError(c, "unauthorized", "Sign in first.", 401);
  });

  app.get("/api/health", (c) => c.json({ ok: true }));

  registerAccountRoutes(app, { services, stillAllowed, trustProxy: opts.trustProxy ?? false, version: opts.version });

  // Categories
  app.get("/api/categories", (c) => c.json({ categories: services.categories.list() }));

  app.post("/api/categories", async (c) => {
    const raw = await readJson(c.req.raw);
    stillAllowed(c);
    const body = parseBody(createCategoryBody, raw);
    return c.json(services.categories.create(body), 201);
  });

  app.patch("/api/categories/:id", async (c) => {
    const id = checkId(c.req.param("id"));
    const raw = await readJson(c.req.raw);
    stillAllowed(c);
    const body = parseBody(updateCategoryBody, raw);
    requireSome(body);
    return c.json(services.categories.update(id, body));
  });

  app.delete("/api/categories/:id", (c) => {
    stillAllowed(c);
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
    const raw = await readJson(c.req.raw);
    stillAllowed(c);
    const body = parseBody(createPaymentBody, raw);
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
    const raw = await readJson(c.req.raw);
    stillAllowed(c);
    const body = parseBody(updatePaymentBody, raw);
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
    stillAllowed(c);
    services.payments.remove(checkId(c.req.param("id")));
    return c.body(null, 204);
  });

  // Summary
  app.get("/api/summary", (c) => c.json(services.summary.month(c.req.query("month"), c.req.query("tz"))));

  // Live updates: one open connection per app; a message after every write.
  app.get("/api/events", (c) => {
    const caller = c.get("caller")!;
    const res = eventsResponse(services.changes, () => services.auth.stillAllowed(caller));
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
  // The whole body is read first; each tool then checks the caller again before it runs.
  app.post("/mcp", async (c) => {
    const raw = c.req.raw;
    const body = await raw.arrayBuffer();
    stillAllowed(c);
    const caller = c.get("caller")!;
    const req = new Request(raw.url, { method: raw.method, headers: raw.headers, body });
    return handleMcpRequest(req, services, logError, () => services.auth.stillAllowed(caller));
  });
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
