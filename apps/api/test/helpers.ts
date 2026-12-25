import { mkdtempSync, rmSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { openDatabase, type DB } from "../src/db.js";
import { createApp } from "../src/http/app.js";
import { hashPassword } from "../src/secrets.js";
import { createServices, type Services } from "../src/services/index.js";
import { deleteSetting, writeSetting } from "../src/services/settings.js";

export const PASSWORD = "correct horse battery";
/** Made once: scrypt is slow on purpose, and most tests only need an install that is set up. */
export const PASSWORD_HASH = await hashPassword(PASSWORD);

export const VERSION = "9.9.9-test";
/** The visitor address requests come from unless a test says otherwise. */
export const ADDRESS = "203.0.113.7";

type Headers = Record<string, string>;

export interface TestCtx {
  db: DB;
  dir: string;
  services: Services;
  app: ReturnType<typeof createApp>;
  clock: { now: number };
  /** A session token for a set-up install; empty when `fresh`. */
  token: string;
  /** `Authorization` header with `token`: the default headers of `req` and `json`. */
  bearer: Headers;
  close: () => void;
  req: (method: string, url: string, body?: unknown, headers?: Headers, address?: string) => Promise<Response>;
  json: <T = any>(method: string, url: string, body?: unknown, headers?: Headers) => Promise<{ status: number; body: T }>;
  mcp: (method: string, params?: unknown, id?: number, headers?: Headers) => Promise<any>;
  callTool: (name: string, args?: Record<string, unknown>) => Promise<{ isError: boolean; text: string; data: any }>;
}

/** What @hono/node-server hands the app: the Node request, here just its socket address. */
export function nodeEnv(address: string) {
  return { incoming: { socket: { remoteAddress: address } } as unknown as IncomingMessage };
}

export interface SetupOptions {
  now?: string;
  timezone?: string;
  webDist?: string;
  appDir?: string;
  trustProxy?: boolean;
  /** A new install: no sign-in key, no currency, no session. */
  fresh?: boolean;
  currency?: string;
}

/** Marks the install as set up, as `POST /api/setup` would, without hashing again. */
export function finishSetupDirectly(db: DB, currency = "INR"): void {
  writeSetting(db, "password_hash", PASSWORD_HASH);
  writeSetting(db, "currency", currency);
  deleteSetting(db, "setup_code");
}

export function setup(opts: SetupOptions = {}): TestCtx {
  const dir = mkdtempSync(path.join(tmpdir(), "fudd-test-"));
  const db = openDatabase(path.join(dir, "test.db"));
  const clock = { now: Date.parse(opts.now ?? "2026-12-24T08:00:00.000Z") };
  const services = createServices(db, { timezone: opts.timezone ?? "Asia/Kolkata", now: () => clock.now });
  const errors: unknown[] = [];
  const app = createApp({
    services,
    version: VERSION,
    trustProxy: opts.trustProxy,
    webDist: opts.webDist,
    appDir: opts.appDir,
    log: null,
    logError: (e) => errors.push(e),
  });

  let token = "";
  if (opts.fresh) services.auth.pendingSetupCode();
  else {
    finishSetupDirectly(db, opts.currency);
    token = services.auth.createSession(PASSWORD_HASH);
  }
  const bearer: Headers = token ? { Authorization: `Bearer ${token}` } : {};

  const req = (method: string, url: string, body?: unknown, headers: Headers = bearer, address = ADDRESS) =>
    Promise.resolve(
      app.request(
        url,
        {
          method,
          headers: body !== undefined ? { "Content-Type": "application/json", ...headers } : headers,
          body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
        },
        nodeEnv(address),
      ),
    );

  const json = async (method: string, url: string, body?: unknown, headers: Headers = bearer) => {
    const res = await req(method, url, body, headers);
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };

  let rpcId = 1;
  const mcp = async (method: string, params?: unknown, id = rpcId++, headers: Headers = bearer) => {
    const res = await app.request(
      "/mcp",
      {
        method: "POST",
        headers: {
          ...headers,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
      },
      nodeEnv(ADDRESS),
    );
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
  };

  const callTool = async (name: string, args: Record<string, unknown> = {}) => {
    const res = await mcp("tools/call", { name, arguments: args });
    if (res.status !== 200) throw new Error(`MCP status ${res.status}: ${JSON.stringify(res.body)}`);
    if (res.body.error) throw new Error(`MCP error: ${JSON.stringify(res.body.error)}`);
    const result = res.body.result;
    const text = result.content?.[0]?.text ?? "";
    let data: any = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    return { isError: result.isError === true, text, data };
  };

  return {
    db,
    dir,
    services,
    app,
    clock,
    token,
    bearer,
    req,
    json,
    mcp,
    callTool,
    close: () => {
      db.close();
      rmSync(dir, { recursive: true, force: true });
      if (errors.length) throw new Error(`Unexpected errors: ${errors.map(String).join("; ")}`);
    },
  };
}

/** The `fudd_session` value from a response's Set-Cookie, or null. */
export function sessionCookie(res: Response): string | null {
  const header = res.headers.get("set-cookie") ?? "";
  const m = /(?:^|,\s*)fudd_session=([^;]*)/.exec(header);
  return m ? m[1]! : null;
}
