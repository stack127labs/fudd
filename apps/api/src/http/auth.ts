import { createHash, timingSafeEqual } from "node:crypto";

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/** Constant-time comparison (hashing first makes the lengths equal). */
export function tokensEqual(given: string, expected: string): boolean {
  return timingSafeEqual(digest(given), digest(expected));
}

/** The token from a Bearer or Basic Authorization header, or null. */
export function tokenFromHeader(header: string | undefined | null): string | null {
  if (!header) return null;
  const m = /^\s*(\S+)\s+(.+?)\s*$/.exec(header);
  if (!m) return null;
  const scheme = m[1]!.toLowerCase();
  const value = m[2]!;
  if (scheme === "bearer") return value;
  if (scheme === "basic") {
    if (!/^[A-Za-z0-9+/]+=*$/.test(value)) return null;
    const decoded = Buffer.from(value, "base64").toString("utf8");
    const colon = decoded.indexOf(":");
    if (colon < 0) return null;
    return decoded.slice(colon + 1);
  }
  return null;
}

export function isAuthorized(header: string | undefined | null, expected: string): boolean {
  const token = tokenFromHeader(header);
  // Still run a comparison when there is no token, so timing does not reveal it.
  return tokensEqual(token ?? "", expected) && token !== null;
}

/**
 * True when a browser says the request comes from another site. Browsers attach
 * saved Basic credentials to cross-site requests, so writes from other sites
 * must be refused. Clients that are not browsers send neither header.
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

/** Paths that answer with JSON errors and never a Basic challenge. */
export function isApiPath(pathname: string): boolean {
  return (
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname === "/mcp" ||
    pathname.startsWith("/mcp/")
  );
}
