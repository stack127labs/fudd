import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { bearerToken } from "../src/http/auth.js";
import { FAILS_PER_VISITOR, FAILS_TOTAL } from "../src/http/limits.js";
import { secretsEqual, sha256 } from "../src/secrets.js";
import { MAX_KEYS, MAX_SESSIONS, SESSION_IDLE_MS } from "../src/services/auth.js";
import { readSetting } from "../src/services/settings.js";
import { ADDRESS, PASSWORD, PASSWORD_HASH, sessionCookie, setup, VERSION, type TestCtx } from "./helpers.js";

const DAY = 24 * 60 * 60 * 1000;
const NEW_PASSWORD = "a brand new key";
const CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;

let t: TestCtx;
afterEach(() => t.close());

const errorCode = async (res: Response) => ((await res.json()) as any).error.code as string;
const cookieHeader = (token: string) => ({ Cookie: `fudd_session=${token}` });
const signIn = (body: unknown, opts: { url?: string; headers?: Record<string, string>; address?: string } = {}) =>
  t.req("POST", opts.url ?? "/api/sign-in", body, opts.headers ?? {}, opts.address);

describe("a new install", () => {
  beforeEach(() => {
    t = setup({ fresh: true });
  });

  it("reports setup not done, no currency, and the version", async () => {
    const res = await t.req("GET", "/api/session", undefined, {});
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ setup: false, signedIn: false, currency: null, version: VERSION });
  });

  it("makes one setup code and keeps it until it is used", () => {
    const code = t.services.auth.pendingSetupCode()!;
    expect(code).toMatch(CODE_RE);
    expect(t.services.auth.pendingSetupCode()).toBe(code);
    expect(readSetting(t.db, "setup_code")).toBe(code.replace("-", ""));
  });

  it("answers 401 on every route that needs sign-in", async () => {
    for (const [method, url] of [
      ["GET", "/api/categories"],
      ["GET", "/api/payments"],
      ["GET", "/api/summary"],
      ["GET", "/api/settings"],
      ["GET", "/api/keys"],
      ["GET", "/api/events"],
      ["POST", "/api/password"],
      ["POST", "/mcp"],
    ] as const) {
      const res = await t.req(method, url, method === "POST" ? {} : undefined, {});
      expect(res.status, url).toBe(401);
      expect(res.headers.get("www-authenticate")).toBeNull();
      expect(await res.json()).toEqual({ error: { code: "unauthorized", message: "Sign in first." } });
    }
  });

  it("refuses sign-in before setup", async () => {
    const res = await signIn({ password: PASSWORD });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: { code: "not_set_up", message: "Finish setup in the browser first." },
    });
  });

  it("refuses a wrong setup code", async () => {
    const res = await t.req("POST", "/api/setup", { code: "AAAA-AAAA", password: PASSWORD, currency: "INR" }, {});
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: { code: "wrong_setup_code", message: "That setup code is wrong." } });
    expect(t.services.auth.isSetUp()).toBe(false);
  });

  it("checks the body", async () => {
    const code = t.services.auth.pendingSetupCode()!;
    for (const body of [
      { code, password: "short", currency: "INR" },
      { code, password: "x".repeat(201), currency: "INR" },
      { code, password: PASSWORD },
      { code, password: PASSWORD, currency: "XYZ" },
      { code, password: PASSWORD, currency: "INR", extra: 1 },
      { code, password: PASSWORD, currency: "INR", app: "" },
      { code, password: PASSWORD, currency: "INR", app: "x".repeat(41) },
      { password: PASSWORD, currency: "INR" },
    ]) {
      const res = await t.req("POST", "/api/setup", body, {});
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(await errorCode(res)).toBe("validation_error");
    }
    expect(t.services.auth.isSetUp()).toBe(false);
  });

  it("finishes setup from a browser: cookie, currency, code used up", async () => {
    const code = t.services.auth.pendingSetupCode()!;
    // Case and the dash do not matter.
    const res = await t.req("POST", "/api/setup", { code: code.replace("-", "").toLowerCase(), password: PASSWORD, currency: "usd" }, {});
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ signedIn: true });
    const cookie = sessionCookie(res)!;
    expect(cookie).toMatch(/^fudd_s_/);
    expect(readSetting(t.db, "setup_code")).toBeNull();
    expect(t.services.auth.pendingSetupCode()).toBeNull();
    // The password is stored only as a salted scrypt hash.
    const hash = readSetting(t.db, "password_hash")!;
    expect(hash).toMatch(/^scrypt\$\d+\$\d+\$\d+\$[^$]+\$[^$]+$/);
    expect(hash).not.toContain(PASSWORD);

    const state = await t.req("GET", "/api/session", undefined, cookieHeader(cookie));
    expect(await state.json()).toEqual({ setup: true, signedIn: true, currency: "USD", version: VERSION });
    expect((await t.req("GET", "/api/categories", undefined, cookieHeader(cookie))).status).toBe(200);

    const again = await t.req("POST", "/api/setup", { code, password: PASSWORD, currency: "INR" }, {});
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: { code: "already_set_up", message: "This fudd is already set up." } });
  });

  it("finishes setup from an app: a token and no cookie", async () => {
    const code = t.services.auth.pendingSetupCode()!;
    const res = await t.req("POST", "/api/setup", { code, password: PASSWORD, currency: "EUR", app: "android" }, {});
    expect(res.status).toBe(201);
    expect(res.headers.get("set-cookie")).toBeNull();
    const { token } = (await res.json()) as any;
    expect(token).toMatch(/^fudd_s_[A-Za-z0-9_-]{43}$/);
    expect((await t.req("GET", "/api/settings", undefined, { Authorization: `Bearer ${token}` })).status).toBe(200);
  });

  it("lets only one of two setups at the same time win", async () => {
    const code = t.services.auth.pendingSetupCode()!;
    const results = await Promise.all(
      [1, 2].map(() => t.req("POST", "/api/setup", { code, password: PASSWORD, currency: "INR" }, {})),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });
});

describe("sign in", () => {
  beforeEach(() => {
    t = setup();
  });

  it("refuses a wrong sign-in key", async () => {
    const res = await signIn({ password: "not it at all" });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: { code: "wrong_password", message: "That sign-in key is wrong." } });
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("gives a browser an HttpOnly cookie for 90 days and never the token", async () => {
    const res = await signIn({ password: PASSWORD });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ signedIn: true });
    const header = res.headers.get("set-cookie")!;
    expect(header).toMatch(/^fudd_session=fudd_s_[A-Za-z0-9_-]{43}; /);
    expect(header).toContain("Max-Age=7776000");
    expect(header).toContain("Path=/");
    expect(header).toContain("HttpOnly");
    expect(header).toContain("SameSite=Lax");
    expect(header).not.toContain("Secure");
    expect((await t.req("GET", "/api/payments", undefined, cookieHeader(sessionCookie(res)!))).status).toBe(200);
  });

  it("gives an app a token and no cookie", async () => {
    const res = await signIn({ password: PASSWORD, app: "android" });
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toBeNull();
    const { token } = (await res.json()) as any;
    const state = await t.req("GET", "/api/session", undefined, { Authorization: `Bearer ${token}` });
    expect(((await state.json()) as any).signedIn).toBe(true);
    for (const app of ["", "  ", "x".repeat(41)]) {
      expect((await signIn({ password: PASSWORD, app })).status, app).toBe(400);
    }
    expect((await signIn({ password: PASSWORD, extra: true })).status).toBe(400);
    expect((await signIn({})).status).toBe(400);
  });

  it("stores only the SHA-256 of a session", async () => {
    const { token } = (await (await signIn({ password: PASSWORD, app: "android" })).json()) as any;
    const rows = t.db.prepare(`SELECT * FROM sessions`).all() as { token_hash: string }[];
    expect(rows.map((r) => r.token_hash)).toContain(sha256(token));
    expect(JSON.stringify(rows)).not.toContain(token.slice(7));
  });

  describe("the cookie's Secure flag", () => {
    const secure = async (url: string, headers: Record<string, string> = {}) => {
      const res = await signIn({ password: PASSWORD }, { url, headers });
      expect(res.status).toBe(200);
      return /;\s*Secure/i.test(res.headers.get("set-cookie")!);
    };

    it("follows the connection when there is no trusted proxy", async () => {
      expect(await secure("http://fudd.test/api/sign-in")).toBe(false);
      expect(await secure("https://fudd.test/api/sign-in")).toBe(true);
      // Anyone could send these headers, so they are ignored.
      expect(await secure("http://fudd.test/api/sign-in", { "X-Forwarded-Proto": "https" })).toBe(false);
      expect(await secure("https://fudd.test/api/sign-in", { "X-Forwarded-Proto": "http" })).toBe(true);
    });

    it("follows X-Forwarded-Proto behind a trusted proxy", async () => {
      t.close();
      t = setup({ trustProxy: true });
      expect(await secure("http://fudd.test/api/sign-in", { "X-Forwarded-Proto": "https" })).toBe(true);
      expect(await secure("https://fudd.test/api/sign-in", { "X-Forwarded-Proto": "http" })).toBe(false);
      expect(await secure("http://fudd.test/api/sign-in", { "X-Forwarded-Proto": "http, https" })).toBe(true);
      // No header: the connection decides.
      expect(await secure("http://fudd.test/api/sign-in")).toBe(false);
      expect(await secure("https://fudd.test/api/sign-in")).toBe(true);
    });
  });

  it("refuses a sign-in that a browser sends from another site", async () => {
    const res = await signIn({ password: PASSWORD }, { headers: { "Sec-Fetch-Site": "cross-site" } });
    expect(res.status).toBe(403);
    expect(await errorCode(res)).toBe("forbidden");
  });
});

describe("sessions", () => {
  beforeEach(() => {
    t = setup();
  });

  const works = async (token: string) => (await t.req("GET", "/api/categories", undefined, { Authorization: `Bearer ${token}` })).status === 200;

  it("stop working after 90 days unused, and using one keeps it alive", async () => {
    t.clock.now += 89 * DAY;
    expect(await works(t.token)).toBe(true);
    t.clock.now += 89 * DAY;
    expect(await works(t.token)).toBe(true);
    t.clock.now += SESSION_IDLE_MS;
    expect(await works(t.token)).toBe(false);
    // An expired session is gone, not just refused.
    expect(t.db.prepare(`SELECT COUNT(*) AS n FROM sessions`).get()).toEqual({ n: 0 });
  });

  it("keep at most 20, dropping the oldest unused one", async () => {
    const tokens = [t.token];
    for (let i = 1; i < MAX_SESSIONS; i++) {
      t.clock.now += 60_000;
      tokens.push(t.services.auth.createSession(PASSWORD_HASH));
    }
    // The first one is used now, so the second becomes the oldest unused.
    t.clock.now += 60_000;
    expect(await works(tokens[0]!)).toBe(true);
    t.clock.now += 60_000;
    const newest = t.services.auth.createSession(PASSWORD_HASH);
    expect(t.db.prepare(`SELECT COUNT(*) AS n FROM sessions`).get()).toEqual({ n: MAX_SESSIONS });
    expect(await works(tokens[1]!)).toBe(false);
    expect(await works(tokens[0]!)).toBe(true);
    expect(await works(tokens[2]!)).toBe(true);
    expect(await works(newest)).toBe(true);
  });

  it("refuse anything that is not a known session or key", async () => {
    for (const headers of [
      { Authorization: "Bearer nope" },
      { Authorization: `Bearer ${t.token}x` },
      { Authorization: "Bearer fudd_s_" },
      { Authorization: `Basic ${Buffer.from(`me:${t.token}`).toString("base64")}` },
      { Authorization: `Token ${t.token}` },
      cookieHeader("fudd_s_nope"),
    ]) {
      const res = await t.req("GET", "/api/payments", undefined, headers);
      expect(res.status, JSON.stringify(headers)).toBe(401);
      expect(res.headers.get("www-authenticate")).toBeNull();
      expect(await errorCode(res)).toBe("unauthorized");
    }
  });

  it("a Bearer header wins over the cookie, and a cookie never holds a key", async () => {
    const both = { Authorization: "Bearer fudd_s_wrong", ...cookieHeader(t.token) };
    expect((await t.req("GET", "/api/payments", undefined, both)).status).toBe(401);
    expect((await t.req("GET", "/api/payments", undefined, cookieHeader(t.token))).status).toBe(200);
    const key = t.services.auth.createKey("script").key;
    expect((await t.req("GET", "/api/payments", undefined, cookieHeader(key))).status).toBe(401);
    // A browser still sending the Basic password of the old version keeps its cookie session.
    const basic = { Authorization: `Basic ${Buffer.from("me:old-token").toString("base64")}` };
    expect((await t.req("GET", "/api/payments", undefined, { ...basic, ...cookieHeader(t.token) })).status).toBe(200);
  });

  it("sign-out ends the session and clears the cookie", async () => {
    const res = await t.req("POST", "/api/sign-out", undefined, cookieHeader(t.token));
    expect(res.status).toBe(204);
    expect(res.headers.get("set-cookie")).toMatch(/^fudd_session=; Max-Age=0; .*Path=\/; HttpOnly; SameSite=Lax/);
    expect(await works(t.token)).toBe(false);
    // Signing out again, or when never signed in, is fine.
    expect((await t.req("POST", "/api/sign-out", undefined, cookieHeader(t.token))).status).toBe(204);
    expect((await t.req("POST", "/api/sign-out", undefined, {})).status).toBe(204);
  });

  it("sign-out with a Bearer session ends it; with a key it leaves the key alone", async () => {
    const key = t.services.auth.createKey("script").key;
    expect((await t.req("POST", "/api/sign-out", undefined, { Authorization: `Bearer ${key}` })).status).toBe(204);
    expect(await works(key)).toBe(true);
    expect((await t.req("POST", "/api/sign-out", undefined, t.bearer)).status).toBe(204);
    expect(await works(t.token)).toBe(false);
  });
});

describe("changing the sign-in key", () => {
  beforeEach(() => {
    t = setup();
  });

  it("ends every other session, keeps this one and the keys", async () => {
    const other = t.services.auth.createSession(PASSWORD_HASH);
    const key = t.services.auth.createKey("Claude").key;
    const res = await t.req("POST", "/api/password", { current: PASSWORD, new: NEW_PASSWORD });
    expect(res.status).toBe(204);
    const status = async (token: string) =>
      (await t.req("GET", "/api/categories", undefined, { Authorization: `Bearer ${token}` })).status;
    expect(await status(t.token)).toBe(200);
    expect(await status(other)).toBe(401);
    expect(await status(key)).toBe(200);
    expect((await signIn({ password: PASSWORD })).status).toBe(401);
    expect((await signIn({ password: NEW_PASSWORD })).status).toBe(200);
  });

  it("refuses a wrong current key and a bad new one", async () => {
    let res = await t.req("POST", "/api/password", { current: "not the key", new: NEW_PASSWORD });
    expect(res.status).toBe(401);
    expect(await errorCode(res)).toBe("wrong_password");
    res = await t.req("POST", "/api/password", { current: PASSWORD, new: "short" });
    expect(res.status).toBe(400);
    res = await t.req("POST", "/api/password", { current: PASSWORD });
    expect(res.status).toBe(400);
    expect((await signIn({ password: PASSWORD })).status).toBe(200);
  });

  it("is session only", async () => {
    const key = t.services.auth.createKey("Claude").key;
    const res = await t.req("POST", "/api/password", { current: PASSWORD, new: NEW_PASSWORD }, { Authorization: `Bearer ${key}` });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: { code: "key_not_allowed", message: "Use the app for this." } });
  });
});

describe("a key that changes while it is being checked", () => {
  // Checking and hashing a key take a while. `reset-key` runs in another process, and a
  // second request can change the key, in that time.
  beforeEach(() => {
    t = setup();
  });

  const sessions = () => (t.db.prepare(`SELECT COUNT(*) AS n FROM sessions`).get() as { n: number }).n;

  it("gives no session when reset-key ran during the check", async () => {
    const { auth } = t.services;
    const checking = auth.matchPassword(PASSWORD);
    auth.resetKey();
    const proof = await checking;
    expect(proof).toBe(PASSWORD_HASH);
    expect(() => auth.createSession(proof!)).toThrow("That sign-in key is wrong.");
    expect(sessions()).toBe(0);
  });

  it("gives no session for the old key when the key changed during the check", async () => {
    const { auth } = t.services;
    const proof = (await auth.matchPassword(PASSWORD))!;
    const sessionId = (t.db.prepare(`SELECT id FROM sessions`).get() as { id: string }).id;
    await auth.changePassword(NEW_PASSWORD, sessionId, proof);
    expect(() => auth.createSession(proof)).toThrow("That sign-in key is wrong.");
    expect(sessions()).toBe(1);
  });

  it("does not bring the key back when reset-key ran during a key change", async () => {
    const { auth } = t.services;
    const proof = (await auth.matchPassword(PASSWORD))!;
    const sessionId = (t.db.prepare(`SELECT id FROM sessions`).get() as { id: string }).id;
    const changing = auth.changePassword(NEW_PASSWORD, sessionId, proof);
    auth.resetKey();
    await expect(changing).rejects.toThrow("That sign-in key is wrong.");
    expect(auth.isSetUp()).toBe(false);
    expect(sessions()).toBe(0);
  });

  it("does not change the key for a session that was ended meanwhile", async () => {
    const { auth } = t.services;
    const proof = (await auth.matchPassword(PASSWORD))!;
    const sessionId = (t.db.prepare(`SELECT id FROM sessions`).get() as { id: string }).id;
    const changing = auth.changePassword(NEW_PASSWORD, sessionId, proof);
    auth.endSession(sessionId);
    await expect(changing).rejects.toThrow("Sign in first.");
    expect(await auth.matchPassword(PASSWORD)).toBe(PASSWORD_HASH);
  });

  it("does not finish setup with a code that reset-key replaced meanwhile", async () => {
    const { auth } = t.services;
    const first = auth.resetKey();
    const finishing = auth.finishSetup(first, NEW_PASSWORD, null);
    const second = auth.resetKey();
    expect(second).not.toBe(first);
    await expect(finishing).rejects.toThrow("That setup code is wrong.");
    expect(auth.isSetUp()).toBe(false);
    const proof = await auth.finishSetup(second, NEW_PASSWORD, null);
    expect(auth.createSession(proof)).toMatch(/^fudd_s_/);
  });
});

describe("a request whose body arrives late", () => {
  // The sign-in check runs when the headers arrive. The body can come much later, and the
  // session or key may be gone by then.
  beforeEach(() => {
    t = setup();
  });

  /**
   * Sends the headers now and the body when `finish` is called. With a Content-Length, as a
   * real client sends: without one the body limit reads the whole body before the sign-in check.
   */
  const slow = (url: string, body: unknown, headers: Record<string, string> = t.bearer, method = "POST") => {
    let finish!: () => void;
    const bytes = new TextEncoder().encode(JSON.stringify(body));
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        finish = () => {
          controller.enqueue(bytes);
          controller.close();
        };
      },
    });
    const res = Promise.resolve(
      t.app.request(url, {
        method,
        headers: {
          ...headers,
          "Content-Type": "application/json",
          "Content-Length": String(bytes.length),
          Accept: "application/json, text/event-stream",
        },
        body: stream,
        duplex: "half",
      } as RequestInit),
    );
    return { res, finish: () => finish() };
  };
  const waitForTheHeaders = () => new Promise((r) => setTimeout(r, 20));
  const count = (table: string) => (t.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  const sessionId = () => (t.db.prepare(`SELECT id FROM sessions`).get() as { id: string }).id;

  it("is carried out when nothing changed meanwhile", async () => {
    const pending = slow("/api/keys", { name: "Claude" });
    await waitForTheHeaders();
    pending.finish();
    expect((await pending.res).status).toBe(201);
    expect(count("api_keys")).toBe(1);
  });

  it("makes no key for a session that ended meanwhile", async () => {
    const pending = slow("/api/keys", { name: "Claude" });
    await waitForTheHeaders();
    t.services.auth.endSession(sessionId());
    pending.finish();
    const res = await pending.res;
    expect(res.status).toBe(401);
    expect(await errorCode(res)).toBe("unauthorized");
    expect(count("api_keys")).toBe(0);
  });

  it("says sign in first, not bad input, when the late body is also wrong", async () => {
    const pending = slow("/api/keys", {});
    await waitForTheHeaders();
    t.services.auth.endSession(sessionId());
    pending.finish();
    const res = await pending.res;
    expect(res.status).toBe(401);
    expect(await errorCode(res)).toBe("unauthorized");
  });

  it("adds no payment for a key that was deleted meanwhile", async () => {
    const key = t.services.auth.createKey("Claude");
    const categoryId = (await t.json("GET", "/api/categories")).body.categories[0].id as string;
    const pending = slow("/api/payments", { amountMinor: 100, categoryId }, { Authorization: `Bearer ${key.key}` });
    await waitForTheHeaders();
    t.services.auth.deleteKey(key.id);
    pending.finish();
    expect((await pending.res).status).toBe(401);
    expect(count("payments")).toBe(0);
  });

  it("changes nothing after reset-key", async () => {
    const pending = slow("/api/settings", { currency: "USD" }, t.bearer, "PATCH");
    await waitForTheHeaders();
    t.services.auth.resetKey();
    pending.finish();
    expect((await pending.res).status).toBe(401);
    expect(t.services.settings.get().currency).toBe("INR");
  });

  it("lets nothing run between the second check and the write", async () => {
    // Whatever is waiting to run when the check passes (here: something that ends the
    // session) must find the write already done.
    const { auth } = t.services;
    const id = sessionId();
    const check = auth.stillAllowed.bind(auth);
    auth.stillAllowed = (caller) => {
      const ok = check(caller);
      queueMicrotask(() => auth.endSession(id));
      return ok;
    };
    const writes: boolean[] = [];
    const createKey = auth.createKey.bind(auth);
    auth.createKey = (name) => {
      writes.push(check({ kind: "session", id }));
      return createKey(name);
    };
    const { payments } = t.services;
    const createPayment = payments.create.bind(payments);
    payments.create = (input) => {
      writes.push(check({ kind: "session", id }));
      return createPayment(input);
    };

    const categoryId = (t.db.prepare(`SELECT id FROM categories LIMIT 1`).get() as { id: string }).id;
    expect((await t.req("POST", "/api/keys", { name: "Claude" })).status).toBe(201);
    expect(writes).toEqual([true]);

    // The session is gone now; a new one for the second route.
    const again = auth.createSession(PASSWORD_HASH);
    const other = (t.db.prepare(`SELECT id FROM sessions`).get() as { id: string }).id;
    auth.stillAllowed = (caller) => {
      const ok = check(caller);
      queueMicrotask(() => auth.endSession(other));
      return ok;
    };
    payments.create = (input) => {
      writes.push(check({ kind: "session", id: other }));
      return createPayment(input);
    };
    const res = await t.req("POST", "/api/payments", { amountMinor: 100, categoryId }, { Authorization: `Bearer ${again}` });
    expect(res.status).toBe(201);
    expect(writes).toEqual([true, true]);
  });

  it("runs no MCP tool for a key that was deleted meanwhile", async () => {
    const key = t.services.auth.createKey("Claude");
    const pending = slow(
      "/mcp",
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "add_payment", arguments: { amount: 5, category: "Food" } } },
      { Authorization: `Bearer ${key.key}` },
    );
    await waitForTheHeaders();
    t.services.auth.deleteKey(key.id);
    pending.finish();
    expect((await pending.res).status).toBe(401);
    expect(count("payments")).toBe(0);
  });
});

describe("the browser's cookie while it is in use", () => {
  beforeEach(() => {
    t = setup();
  });

  it("is sent again with a new 90 days, at most once a minute", async () => {
    const first = await t.req("GET", "/api/categories", undefined, cookieHeader(t.token));
    expect(first.headers.get("set-cookie")).toBeNull();

    t.clock.now += 61_000;
    const later = await t.req("GET", "/api/categories", undefined, cookieHeader(t.token));
    const header = later.headers.get("set-cookie")!;
    expect(sessionCookie(later)).toBe(t.token);
    expect(header).toMatch(/Max-Age=7776000/);
    expect(header).toMatch(/HttpOnly/);
    expect(header).toMatch(/SameSite=Lax/);

    const again = await t.req("GET", "/api/categories", undefined, cookieHeader(t.token));
    expect(again.headers.get("set-cookie")).toBeNull();
  });

  it("is not sent to an app that uses a Bearer token, and not renewed by sign-out", async () => {
    t.clock.now += 61_000;
    expect((await t.req("GET", "/api/categories")).headers.get("set-cookie")).toBeNull();
    t.clock.now += 61_000;
    const out = await t.req("POST", "/api/sign-out", undefined, cookieHeader(t.token));
    expect(out.status).toBe(204);
    expect(sessionCookie(out)).toBe("");
  });
});

describe("limits on guessing", () => {
  beforeEach(() => {
    t = setup();
  });

  const wrong = (address: string, headers: Record<string, string> = {}) =>
    signIn({ password: "a wrong guess" }, { address, headers });

  it("allows 5 failed tries a minute per visitor, then 429 with Retry-After", async () => {
    for (let i = 0; i < FAILS_PER_VISITOR; i++) expect((await wrong("198.51.100.1")).status).toBe(401);
    let res = await wrong("198.51.100.1");
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(await res.json()).toEqual({ error: { code: "too_many_tries", message: "Too many tries. Wait a minute." } });
    // Even the right key waits.
    expect((await signIn({ password: PASSWORD }, { address: "198.51.100.1" })).status).toBe(429);
    // Someone else is not blocked.
    expect((await signIn({ password: PASSWORD }, { address: "198.51.100.2" })).status).toBe(200);
    t.clock.now += 30_000;
    res = await wrong("198.51.100.1");
    expect(res.headers.get("retry-after")).toBe("30");
    t.clock.now += 30_000;
    expect((await wrong("198.51.100.1")).status).toBe(401);
  });

  it("does not count successful tries", async () => {
    for (let i = 0; i < 8; i++) {
      expect((await signIn({ password: PASSWORD }, { address: "198.51.100.3" })).status).toBe(200);
    }
    for (let i = 0; i < FAILS_PER_VISITOR - 1; i++) expect((await wrong("198.51.100.3")).status).toBe(401);
    expect((await signIn({ password: PASSWORD }, { address: "198.51.100.3" })).status).toBe(200);
    expect((await wrong("198.51.100.3")).status).toBe(401);
    expect((await wrong("198.51.100.3")).status).toBe(429);
  });

  it("allows 30 failed tries a minute in total", async () => {
    const tries = Array.from({ length: FAILS_TOTAL }, (_, i) => wrong(`192.0.2.${Math.floor(i / FAILS_PER_VISITOR)}`));
    expect((await Promise.all(tries)).map((r) => r.status)).toEqual(Array(FAILS_TOTAL).fill(401));
    expect((await wrong("192.0.2.100")).status).toBe(429);
    t.clock.now += 60_000;
    expect((await wrong("192.0.2.100")).status).toBe(401);
  });

  it("counts tries that run at the same time", async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => wrong("198.51.100.4")));
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 401)).toHaveLength(FAILS_PER_VISITOR);
    expect(statuses.filter((s) => s === 429)).toHaveLength(10 - FAILS_PER_VISITOR);
  });

  it("shares one count between sign-in, setup and changing the key", async () => {
    await wrong(ADDRESS);
    await wrong(ADDRESS);
    for (let i = 0; i < 3; i++) {
      const res = await t.req("POST", "/api/password", { current: "nope nope", new: NEW_PASSWORD });
      expect(res.status).toBe(401);
    }
    const res = await t.req("POST", "/api/password", { current: PASSWORD, new: NEW_PASSWORD });
    expect(res.status).toBe(429);
  });

  it("counts wrong setup codes", async () => {
    t.close();
    t = setup({ fresh: true });
    for (let i = 0; i < FAILS_PER_VISITOR; i++) {
      const res = await t.req("POST", "/api/setup", { code: "AAAA-AAAA", password: PASSWORD, currency: "INR" }, {});
      expect(res.status).toBe(403);
    }
    const code = t.services.auth.pendingSetupCode()!;
    const res = await t.req("POST", "/api/setup", { code, password: PASSWORD, currency: "INR" }, {});
    expect(res.status).toBe(429);
  });

  it("ignores X-Forwarded-For unless the proxy is trusted", async () => {
    for (let i = 0; i < FAILS_PER_VISITOR; i++) {
      expect((await wrong("198.51.100.5", { "X-Forwarded-For": `10.0.0.${i}` })).status).toBe(401);
    }
    expect((await wrong("198.51.100.5", { "X-Forwarded-For": "10.0.0.99" })).status).toBe(429);
  });

  it("reads the last X-Forwarded-For entry behind a trusted proxy", async () => {
    t.close();
    t = setup({ trustProxy: true });
    // The proxy's socket address is the same for everyone; the forwarded address decides.
    for (let i = 0; i < FAILS_PER_VISITOR; i++) {
      expect((await wrong("127.0.0.1", { "X-Forwarded-For": `10.9.9.${i}, 198.51.100.6` })).status).toBe(401);
    }
    expect((await wrong("127.0.0.1", { "X-Forwarded-For": "1.2.3.4, 198.51.100.6" })).status).toBe(429);
    expect((await wrong("127.0.0.1", { "X-Forwarded-For": "198.51.100.7" })).status).toBe(401);
  });
});

describe("keys for AI apps", () => {
  beforeEach(() => {
    t = setup();
  });

  it("are made once, listed newest first, and stored only as a hash", async () => {
    const made = await t.json("POST", "/api/keys", { name: "  Claude  " });
    expect(made.status).toBe(201);
    expect(made.body).toEqual({
      id: expect.any(String),
      name: "Claude",
      start: made.body.key.slice(0, 11),
      createdAt: "2026-12-24T08:00:00.000Z",
      lastUsedAt: null,
      key: expect.stringMatching(/^fudd_k_[A-Za-z0-9_-]{43}$/),
    });
    t.clock.now += 1000;
    const second = await t.json("POST", "/api/keys", { name: "Script" });
    const list = await t.json("GET", "/api/keys");
    expect(list.status).toBe(200);
    expect(list.body.keys.map((k: any) => k.name)).toEqual(["Script", "Claude"]);
    expect(list.body.keys[1]).toEqual({ ...made.body, key: undefined });
    expect(Object.keys(list.body.keys[0]).sort()).toEqual(["createdAt", "id", "lastUsedAt", "name", "start"]);
    const rows = JSON.stringify(t.db.prepare(`SELECT * FROM api_keys`).all());
    expect(rows).not.toContain(made.body.key.slice(11));
    expect(rows).toContain(sha256(second.body.key));
  });

  it("work on the API and report when they were last used", async () => {
    const { key } = (await t.json("POST", "/api/keys", { name: "Claude" })).body;
    const auth = { Authorization: `Bearer ${key}` };
    t.clock.now += 5000;
    expect((await t.req("GET", "/api/categories", undefined, auth)).status).toBe(200);
    expect((await t.req("GET", "/api/settings", undefined, auth)).status).toBe(200);
    const state = (await (await t.req("GET", "/api/session", undefined, auth)).json()) as any;
    expect(state.signedIn).toBe(true);
    const categoryId = t.services.categories.list()[0]!.id;
    expect((await t.req("POST", "/api/payments", { amountMinor: 100, categoryId }, auth)).status).toBe(201);
    expect((await t.json("GET", "/api/keys")).body.keys[0].lastUsedAt).toBe("2026-12-24T08:00:05.000Z");
  });

  it("stop working at once when deleted", async () => {
    const made = (await t.json("POST", "/api/keys", { name: "Claude" })).body;
    expect((await t.req("DELETE", `/api/keys/${made.id}`)).status).toBe(204);
    expect((await t.req("GET", "/api/categories", undefined, { Authorization: `Bearer ${made.key}` })).status).toBe(401);
    const again = await t.req("DELETE", `/api/keys/${made.id}`);
    expect(again.status).toBe(404);
    expect(await errorCode(again)).toBe("not_found");
    expect((await t.req("DELETE", "/api/keys/not-a-uuid")).status).toBe(400);
  });

  it("are at most 10", async () => {
    for (let i = 0; i < MAX_KEYS; i++) expect((await t.json("POST", "/api/keys", { name: `k${i}` })).status).toBe(201);
    const res = await t.json("POST", "/api/keys", { name: "one more" });
    expect(res).toEqual({ status: 409, body: { error: { code: "too_many_keys", message: "Delete a key first." } } });
  });

  it("need a name of 1 to 40 characters", async () => {
    for (const body of [{ name: "" }, { name: "   " }, { name: "x".repeat(41) }, {}, { name: "ok", extra: 1 }]) {
      expect((await t.json("POST", "/api/keys", body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await t.json("POST", "/api/keys", { name: "x".repeat(40) })).status).toBe(201);
  });

  it("cannot manage keys, settings or the sign-in key", async () => {
    const made = t.services.auth.createKey("Claude");
    const auth = { Authorization: `Bearer ${made.key}` };
    for (const [method, url, body] of [
      ["GET", "/api/keys", undefined],
      ["POST", "/api/keys", { name: "another" }],
      ["DELETE", `/api/keys/${made.id}`, undefined],
      ["PATCH", "/api/settings", { currency: "USD" }],
      ["POST", "/api/password", { current: PASSWORD, new: NEW_PASSWORD }],
    ] as const) {
      const res = await t.req(method, url, body, auth);
      expect(res.status, url).toBe(403);
      expect(await errorCode(res)).toBe("key_not_allowed");
    }
    expect(t.services.auth.listKeys()).toHaveLength(1);
    expect(t.services.settings.get().currency).toBe("INR");
  });
});

describe("settings", () => {
  beforeEach(() => {
    t = setup();
  });

  it("reads and changes the currency", async () => {
    expect(await t.json("GET", "/api/settings")).toEqual({ status: 200, body: { currency: "INR" } });
    expect(await t.json("PATCH", "/api/settings", { currency: "chf" })).toEqual({ status: 200, body: { currency: "CHF" } });
    const state = (await (await t.req("GET", "/api/session")).json()) as any;
    expect(state.currency).toBe("CHF");
  });

  it("refuses an unknown currency or field", async () => {
    for (const body of [{ currency: "XYZ" }, { currency: 5 }, {}, { currency: "USD", theme: "dark" }]) {
      const res = await t.json("PATCH", "/api/settings", body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe("validation_error");
    }
    expect(t.services.settings.get().currency).toBe("INR");
  });
});

describe("cross-site writes and body rules", () => {
  beforeEach(() => {
    t = setup();
  });

  const category = { name: "Travel", emoji: "✈️", color: "#A1B2C3" };

  it("refuses a write that a browser marks as cross-site or same-site", async () => {
    for (const site of ["cross-site", "same-site"]) {
      const res = await t.req("POST", "/api/categories", category, { ...t.bearer, "Sec-Fetch-Site": site });
      expect(res.status).toBe(403);
      expect(await errorCode(res)).toBe("forbidden");
    }
  });

  it("refuses a write whose Origin is another host", async () => {
    const res = await t.req("POST", "/api/categories", category, {
      ...t.bearer,
      Host: "fudd.local:8787",
      Origin: "https://evil.example",
    });
    expect(res.status).toBe(403);
  });

  it("allows same-origin writes and writes from non-browser clients", async () => {
    const same = await t.req("POST", "/api/categories", category, {
      ...t.bearer,
      Host: "fudd.local:8787",
      Origin: "http://fudd.local:8787",
    });
    expect(same.status).toBe(201);
    const fetchSite = await t.req(
      "POST",
      "/api/categories",
      { ...category, name: "Trips" },
      { ...t.bearer, "Sec-Fetch-Site": "same-origin", Origin: "http://localhost:5173" },
    );
    expect(fetchSite.status).toBe(201);
  });

  it("does not block cross-site reads", async () => {
    const res = await t.req("GET", "/api/categories", undefined, { ...t.bearer, "Sec-Fetch-Site": "cross-site" });
    expect(res.status).toBe(200);
  });

  it("rejects a write body that is not application/json", async () => {
    const res = await t.app.request("/api/categories", {
      method: "POST",
      headers: { ...t.bearer, "Content-Type": "text/plain" },
      body: JSON.stringify(category),
    });
    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe("validation_error");
  });

  it("rejects a body over the size limit", async () => {
    const res = await t.req("POST", "/api/categories", " ".repeat(70_000) + JSON.stringify(category));
    expect(res.status).toBe(413);
    expect(await errorCode(res)).toBe("payload_too_large");
  });

  it("exempts only the listed routes from sign-in", async () => {
    expect((await t.req("GET", "/api/health", undefined, {})).status).toBe(200);
    expect((await t.req("GET", "/api/session", undefined, {})).status).toBe(200);
    expect((await t.req("POST", "/api/health", undefined, {})).status).toBe(401);
    expect((await t.req("DELETE", "/api/health", undefined, {})).status).toBe(401);
    expect((await t.req("POST", "/api/session", undefined, {})).status).toBe(401);
    expect((await t.req("GET", "/api/nope", undefined, {})).status).toBe(401);
    expect((await t.req("GET", "/api/nope")).status).toBe(404);
  });
});

describe("helpers", () => {
  beforeEach(() => {
    t = setup();
  });

  it("bearerToken and secretsEqual", () => {
    expect(bearerToken("bearer abc")).toBe("abc");
    expect(bearerToken("Bearer  abc  ")).toBe("abc");
    expect(bearerToken("Basic abc")).toBeNull();
    expect(bearerToken("Bearer a b")).toBeNull();
    expect(bearerToken(undefined)).toBeNull();
    expect(secretsEqual("a", "a")).toBe(true);
    expect(secretsEqual("a", "b")).toBe(false);
    expect(secretsEqual("", "a")).toBe(false);
  });
});
