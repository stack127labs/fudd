import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openDatabase, type DB } from "../src/db.js";
import { createApp } from "../src/http/app.js";
import { createServices, type Services } from "../src/services/index.js";

export const TOKEN = "test-token-123";
export const BEARER = { Authorization: `Bearer ${TOKEN}` };

export interface TestCtx {
  db: DB;
  dir: string;
  services: Services;
  app: ReturnType<typeof createApp>;
  clock: { now: number };
  close: () => void;
  req: (method: string, url: string, body?: unknown, headers?: Record<string, string>) => Promise<Response>;
  json: <T = any>(method: string, url: string, body?: unknown) => Promise<{ status: number; body: T }>;
  mcp: (method: string, params?: unknown, id?: number) => Promise<any>;
  callTool: (name: string, args?: Record<string, unknown>) => Promise<{ isError: boolean; text: string; data: any }>;
}

export function setup(opts: { now?: string; timezone?: string; webDist?: string; appDir?: string } = {}): TestCtx {
  const dir = mkdtempSync(path.join(tmpdir(), "fudd-test-"));
  const db = openDatabase(path.join(dir, "test.db"));
  const clock = { now: Date.parse(opts.now ?? "2026-12-24T08:00:00.000Z") };
  const services = createServices(db, { timezone: opts.timezone ?? "Asia/Kolkata", now: () => clock.now });
  const errors: unknown[] = [];
  const app = createApp({
    services,
    token: TOKEN,
    webDist: opts.webDist,
    appDir: opts.appDir,
    log: null,
    logError: (e) => errors.push(e),
  });

  const req = (method: string, url: string, body?: unknown, headers: Record<string, string> = BEARER) =>
    Promise.resolve(
      app.request(url, {
        method,
        headers: body !== undefined ? { "Content-Type": "application/json", ...headers } : headers,
        body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
      }),
    );

  const json = async (method: string, url: string, body?: unknown) => {
    const res = await req(method, url, body);
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };

  let rpcId = 1;
  const mcp = async (method: string, params?: unknown, id = rpcId++) => {
    const res = await app.request("/mcp", {
      method: "POST",
      headers: {
        ...BEARER,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    });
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

export function basic(password: string, user = "me"): Record<string, string> {
  return { Authorization: `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}` };
}
