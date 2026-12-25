import type { Context, Hono } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import { AppError, validation } from "../errors.js";
import { checkNewPassword, cleanLabel } from "../services/auth.js";
import type { Services } from "../services/index.js";
import { cleanCurrency } from "../services/settings.js";
import {
  cookieOptions,
  SESSION_COOKIE,
  sessionCookieOptions,
  visitorOf,
  type AppEnv,
  type Visitor,
} from "./auth.js";
import { GuessLimiter } from "./limits.js";
import {
  checkId,
  createKeyBody,
  parseBody,
  passwordBody,
  readJson,
  settingsBody,
  setupBody,
  signInBody,
} from "./validation.js";

export interface AccountOptions {
  services: Services;
  /** Throws unless the caller may still act. Call it after the last `await`, right before the write. */
  stillAllowed: (c: Context<AppEnv>) => void;
  trustProxy: boolean;
  version: string;
}

/** A key for AI apps may not manage sign-in, keys or settings. Returns the session's id. */
function sessionOnly(c: Context<AppEnv>): string {
  const caller = c.get("caller")!;
  if (caller.kind === "key") throw new AppError("key_not_allowed", "Use the app for this.");
  return caller.id;
}

/** Setup, sign-in and sign-out, the sign-in key, keys for AI apps and settings. */
export function registerAccountRoutes(app: Hono<AppEnv>, opts: AccountOptions): void {
  const { auth, settings } = opts.services;
  const { stillAllowed } = opts;
  const limiter = new GuessLimiter(opts.services.now);

  /** Throws 429 when this visitor, or everyone together, failed too often in the last minute. */
  const guard = (c: Context<AppEnv>): Visitor => {
    const visitor = visitorOf(c, opts.trustProxy);
    const wait = limiter.wait(visitor.address);
    if (wait > 0) {
      throw new AppError("too_many_tries", "Too many tries. Wait a minute.", { "Retry-After": String(wait) });
    }
    return visitor;
  };

  /** Browsers get an HttpOnly cookie and never see the token; apps (`app` sent) get the token. */
  const signIn = (
    c: Context<AppEnv>,
    visitor: Visitor,
    appName: string | undefined,
    proof: string,
    status: 200 | 201,
  ) => {
    const token = auth.createSession(proof);
    if (appName !== undefined) return c.json({ token }, status);
    setCookie(c, SESSION_COOKIE, token, sessionCookieOptions(visitor));
    return c.json({ signedIn: true }, status);
  };

  app.get("/api/session", (c) =>
    c.json(
      {
        setup: auth.isSetUp(),
        signedIn: c.get("caller") !== undefined,
        currency: settings.get().currency,
        version: opts.version,
      },
      200,
      { "Cache-Control": "no-store" },
    ),
  );

  app.post("/api/setup", async (c) => {
    if (auth.isSetUp()) throw new AppError("already_set_up", "This fudd is already set up.");
    const body = parseBody(setupBody, await readJson(c.req.raw));
    if (body.app !== undefined) cleanLabel(body.app);
    const visitor = guard(c);
    const succeeded = limiter.begin(visitor.address);
    if (!auth.checkSetupCode(body.code)) throw new AppError("wrong_setup_code", "That setup code is wrong.");
    succeeded();
    checkNewPassword(body.password);
    // After `reset-key` the install keeps its currency, and setup does not ask again.
    let currency: string | null = null;
    if (settings.get().currency === null) {
      if (body.currency === undefined) throw validation("Currency is required.");
      currency = cleanCurrency(body.currency);
    }
    const proof = await auth.finishSetup(body.code, body.password, currency);
    return signIn(c, visitor, body.app, proof, 201);
  });

  app.post("/api/sign-in", async (c) => {
    if (!auth.isSetUp()) throw new AppError("not_set_up", "Finish setup in the browser first.");
    const body = parseBody(signInBody, await readJson(c.req.raw));
    if (body.app !== undefined) cleanLabel(body.app);
    const visitor = guard(c);
    const succeeded = limiter.begin(visitor.address);
    const proof = await auth.matchPassword(body.password);
    if (proof === null) throw new AppError("wrong_password", "That sign-in key is wrong.");
    succeeded();
    return signIn(c, visitor, body.app, proof, 200);
  });

  app.post("/api/sign-out", (c) => {
    const caller = c.get("caller");
    if (caller?.kind === "session") auth.endSession(caller.id);
    deleteCookie(c, SESSION_COOKIE, cookieOptions(visitorOf(c, opts.trustProxy)));
    return c.body(null, 204);
  });

  app.post("/api/password", async (c) => {
    const sessionId = sessionOnly(c);
    const raw = await readJson(c.req.raw);
    stillAllowed(c);
    const body = parseBody(passwordBody, raw);
    checkNewPassword(body.new);
    const visitor = guard(c);
    const succeeded = limiter.begin(visitor.address);
    const proof = await auth.matchPassword(body.current);
    if (proof === null) throw new AppError("wrong_password", "That sign-in key is wrong.");
    succeeded();
    await auth.changePassword(body.new, sessionId, proof);
    return c.body(null, 204);
  });

  app.get("/api/keys", (c) => {
    sessionOnly(c);
    return c.json({ keys: auth.listKeys() });
  });

  app.post("/api/keys", async (c) => {
    sessionOnly(c);
    const raw = await readJson(c.req.raw);
    stillAllowed(c);
    const body = parseBody(createKeyBody, raw);
    return c.json(auth.createKey(body.name), 201);
  });

  app.delete("/api/keys/:id", (c) => {
    sessionOnly(c);
    stillAllowed(c);
    auth.deleteKey(checkId(c.req.param("id")));
    return c.body(null, 204);
  });

  app.get("/api/settings", (c) => c.json(settings.get()));

  app.patch("/api/settings", async (c) => {
    sessionOnly(c);
    const raw = await readJson(c.req.raw);
    stillAllowed(c);
    const body = parseBody(settingsBody, raw);
    return c.json(settings.update(body));
  });
}
