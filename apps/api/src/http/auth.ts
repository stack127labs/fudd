import type { HttpBindings } from "@hono/node-server";
import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context } from "hono";
import type { CookieOptions } from "hono/utils/cookie";
import { SESSION_IDLE_MS, type Caller } from "../services/auth.js";

export const SESSION_COOKIE = "fudd_session";

/** Hono's types for this app: the Node request (absent in tests) and who is calling. */
export type AppEnv = { Bindings: Partial<HttpBindings>; Variables: { caller?: Caller } };

/** The token from `Authorization: Bearer <token>`, or null. */
export function bearerToken(header: string | undefined | null): string | null {
  if (!header) return null;
  const m = /^\s*bearer\s+(\S+)\s*$/i.exec(header);
  return m ? m[1]! : null;
}

export interface Visitor {
  /** Network address, for the guessing limits. */
  address: string;
  /** Whether the visitor's browser used https, for the cookie's Secure flag. */
  https: boolean;
}

/** The last entry of a comma-separated header: the one our own proxy added. */
function lastEntry(value: string | undefined): string | undefined {
  const entry = value?.split(",").pop()?.trim();
  return entry ? entry : undefined;
}

/**
 * Where a request came from. Only behind a trusted proxy are the forwarded headers read;
 * otherwise anyone could send them to dodge the limits.
 */
export function visitorOf(c: Context<AppEnv>, trustProxy: boolean): Visitor {
  const socket = c.env?.incoming ? getConnInfo(c).remote.address : undefined;
  const direct = { address: socket ?? "unknown", https: new URL(c.req.url).protocol === "https:" };
  if (!trustProxy) return direct;
  const proto = lastEntry(c.req.header("x-forwarded-proto"))?.toLowerCase();
  return {
    address: lastEntry(c.req.header("x-forwarded-for")) ?? direct.address,
    https: proto === undefined ? direct.https : proto === "https",
  };
}

/** The session cookie's attributes. `Secure` only when the visitor's browser used https. */
export function cookieOptions(visitor: Visitor): CookieOptions {
  return { path: "/", httpOnly: true, sameSite: "Lax", secure: visitor.https };
}

/** The same, with the 90 days a session may stay unused. */
export function sessionCookieOptions(visitor: Visitor): CookieOptions {
  return { ...cookieOptions(visitor), maxAge: SESSION_IDLE_MS / 1000 };
}

/**
 * True when a browser says the request comes from another site. The session cookie is
 * SameSite=Lax, which already keeps it off cross-site writes; this also refuses writes from
 * sibling sites (another subdomain), which SameSite counts as the same site.
 * Clients that are not browsers send neither header.
 */
export function isCrossSite(headers: Headers, requestHost: string): boolean {
  const site = headers.get("sec-fetch-site");
  if (site) return site !== "same-origin" && site !== "none";
  const origin = headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== (headers.get("host") ?? requestHost);
  } catch {
    return true;
  }
}

/** Paths that need sign-in (with a few exceptions) and never fall back to the web app. */
export function isApiPath(pathname: string): boolean {
  return (
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname === "/mcp" ||
    pathname.startsWith("/mcp/")
  );
}
