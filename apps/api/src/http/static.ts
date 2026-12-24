import { readFile, stat } from "node:fs/promises";
import path from "node:path";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".wasm": "application/wasm",
};

const LONG_CACHE = "public, max-age=31536000, immutable";
const NO_CACHE = "no-cache";

/** Vite-style hashed names: `index-B9xQ2k_a.js`, `logo.3f9a1c2e.svg`. */
export function isHashedAsset(relPath: string): boolean {
  const base = path.posix.basename(relPath);
  if (base === "index.html") return false;
  if (relPath.startsWith("assets/")) return true;
  const m = /[.-]([A-Za-z0-9_-]{8,})\.[A-Za-z0-9]+$/.exec(base);
  // Hashes mix in digits or capitals; plain words like "touch-icon" do not.
  return m !== null && /[0-9A-Z]/.test(m[1]!);
}

async function isDirectory(p: string): Promise<boolean> {
  try {
    return (await stat(p)).isDirectory();
  } catch {
    return false;
  }
}

async function isFile(p: string): Promise<boolean> {
  try {
    return (await stat(p)).isFile();
  } catch {
    return false;
  }
}

async function fileResponse(file: string, cacheControl: string, head: boolean): Promise<Response> {
  const body = await readFile(file);
  const type = TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream";
  return new Response(head ? null : body, {
    status: 200,
    headers: {
      "Content-Type": type,
      "Content-Length": String(body.byteLength),
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * Serve a file from the built web app, or `index.html` for any path that is not
 * a file. Returns null when the web app folder (or its index.html) is missing.
 */
export async function serveWebApp(distDir: string, pathname: string, head: boolean): Promise<Response | null> {
  if (!(await isDirectory(distDir))) return null;
  let rel: string;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    rel = "";
  }
  if (rel.includes("\0")) rel = "";
  const root = path.resolve(distDir);
  const target = path.resolve(root, "." + path.posix.normalize("/" + rel));
  const inside = target === root || target.startsWith(root + path.sep);
  if (inside && target !== root && (await isFile(target))) {
    const relative = path.relative(root, target).split(path.sep).join("/");
    const cache = relative === "index.html" ? NO_CACHE : isHashedAsset(relative) ? LONG_CACHE : NO_CACHE;
    return fileResponse(target, cache, head);
  }
  const index = path.join(root, "index.html");
  if (!(await isFile(index))) return null;
  return fileResponse(index, NO_CACHE, head);
}
