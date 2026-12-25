import { serve } from "@hono/node-server";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eventsResponse, MAX_STREAMS } from "../src/http/events.js";
import { Changes } from "../src/services/changes.js";
import { setup, type TestCtx } from "./helpers.js";

let t: TestCtx;
beforeEach(() => {
  t = setup();
});
afterEach(() => {
  t.services.changes.close();
  t.close();
});

/** Reads a stream and hands out its events one at a time. */
function listen(res: Response) {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let ended = false;

  /** The next block of the stream (text up to a blank line), or null when it has ended. */
  const block = async (): Promise<string | null> => {
    for (;;) {
      const at = buffer.indexOf("\n\n");
      if (at >= 0) {
        const text = buffer.slice(0, at);
        buffer = buffer.slice(at + 2);
        return text;
      }
      if (ended) return null;
      const { done, value } = await reader.read();
      if (done) ended = true;
      else buffer += decoder.decode(value, { stream: true });
    }
  };

  /** The name of the next event, or null when the stream has ended. */
  const next = async (): Promise<string | null> => {
    for (;;) {
      const text = await block();
      if (text === null) return null;
      const name = text.split("\n").find((line) => line.startsWith("event: "));
      if (name) return name.slice("event: ".length);
    }
  };

  /** True when nothing arrives within `ms`. */
  const quiet = async (ms = 60): Promise<boolean> => {
    const pending = next();
    const timeout = new Promise<"quiet">((resolve) => setTimeout(() => resolve("quiet"), ms));
    const first = await Promise.race([pending, timeout]);
    if (first !== "quiet") return false;
    // Leave no read hanging: the next event belongs to this call.
    void pending.then((name) => {
      if (name !== null) buffer = `event: ${name}\n\n${buffer}`;
    });
    return true;
  };

  return { next, block, quiet, leave: () => reader.cancel() };
}

const open = async () => {
  const res = await t.req("GET", "/api/events");
  expect(res.status).toBe(200);
  const stream = listen(res);
  expect(await stream.next()).toBe("ready");
  return stream;
};

const defaultCategory = async () =>
  (await t.json("GET", "/api/categories")).body.categories.find((c: any) => c.isDefault).id as string;

describe("GET /api/events", () => {
  it("needs sign-in", async () => {
    const res = await t.req("GET", "/api/events", undefined, {});
    expect(res.status).toBe(401);
    expect(t.services.changes.size).toBe(0);
  });

  it("opens with the cookie or a key for AI apps", async () => {
    const ways: Record<string, string>[] = [
      { Cookie: `fudd_session=${t.token}` },
      { Authorization: `Bearer ${t.services.auth.createKey("Claude").key}` },
    ];
    for (const headers of ways) {
      const res = await t.req("GET", "/api/events", undefined, headers);
      expect(res.status).toBe(200);
      const stream = listen(res);
      expect(await stream.next()).toBe("ready");
      await stream.leave();
    }
  });

  it("says changed when the currency changes", async () => {
    const stream = await open();
    expect((await t.json("PATCH", "/api/settings", { currency: "GBP" })).status).toBe(200);
    expect(await stream.next()).toBe("changed");
    expect((await t.json("PATCH", "/api/settings", { currency: "nope" })).status).toBe(400);
    expect(await stream.quiet()).toBe(true);
    await stream.leave();
  });

  it("is an event stream that proxies must not hold back", async () => {
    const res = await t.req("GET", "/api/events");
    expect(res.headers.get("content-type")).toBe("text/event-stream; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const stream = listen(res);
    // The first block also tells a browser how long to wait before it reconnects.
    expect(await stream.block()).toBe("retry: 3000\nevent: ready\ndata: 0");
    await stream.leave();
  });

  it("says changed after every payment write", async () => {
    const stream = await open();
    const categoryId = await defaultCategory();

    const made = await t.json("POST", "/api/payments", { amountMinor: 12_300, categoryId });
    expect(made.status).toBe(201);
    expect(await stream.next()).toBe("changed");

    expect((await t.json("PATCH", `/api/payments/${made.body.id}`, { note: "tea" })).status).toBe(200);
    expect(await stream.next()).toBe("changed");

    expect((await t.req("DELETE", `/api/payments/${made.body.id}`)).status).toBe(204);
    expect(await stream.next()).toBe("changed");
    await stream.leave();
  });

  it("says changed after every category write", async () => {
    const stream = await open();

    const made = await t.json("POST", "/api/categories", { name: "Books", emoji: "📚", color: "#3B82F6" });
    expect(made.status).toBe(201);
    expect(await stream.next()).toBe("changed");

    expect((await t.json("PATCH", `/api/categories/${made.body.id}`, { name: "Reading" })).status).toBe(200);
    expect(await stream.next()).toBe("changed");

    expect((await t.req("DELETE", `/api/categories/${made.body.id}`)).status).toBe(204);
    expect(await stream.next()).toBe("changed");
    await stream.leave();
  });

  it("says changed after a write made through MCP", async () => {
    const stream = await open();
    const result = await t.callTool("add_payment", { amount: 45, category: await defaultCategory() });
    expect(result.isError, result.text).toBe(false);
    expect(await stream.next()).toBe("changed");
    await stream.leave();
  });

  it("stays quiet for reads and for writes that fail", async () => {
    const stream = await open();
    await t.json("GET", "/api/categories");
    await t.json("GET", "/api/payments");
    await t.json("GET", "/api/summary");
    expect((await t.json("POST", "/api/payments", { amountMinor: -5, categoryId: await defaultCategory() })).status).toBe(400);
    expect((await t.json("PATCH", "/api/payments/5b2f3c1e-8a47-4d0b-9c1e-2f6a7b8c9d0e", { note: "x" })).status).toBe(404);
    expect((await t.req("DELETE", `/api/categories/${await defaultCategory()}`)).status).toBe(409);
    expect(await stream.quiet()).toBe(true);
    await stream.leave();
  });

  it("tells every open app", async () => {
    const one = await open();
    const two = await open();
    expect(t.services.changes.size).toBe(2);
    await t.json("POST", "/api/payments", { amountMinor: 100, categoryId: await defaultCategory() });
    expect(await one.next()).toBe("changed");
    expect(await two.next()).toBe("changed");
    await one.leave();
    await two.leave();
  });

  it("forgets an app that leaves", async () => {
    const stream = await open();
    expect(t.services.changes.size).toBe(1);
    await stream.leave();
    expect(t.services.changes.size).toBe(0);
    // A write with nobody listening is fine.
    expect((await t.json("POST", "/api/payments", { amountMinor: 100, categoryId: await defaultCategory() })).status).toBe(201);
  });

  it("ends every stream when the server shuts down", async () => {
    const stream = await open();
    t.services.changes.close();
    expect(await stream.next()).toBe(null);
    expect(t.services.changes.size).toBe(0);
    // An app that reconnects to the closing server is turned away.
    expect((await t.req("GET", "/api/events")).status).toBe(503);
    expect(t.services.changes.size).toBe(0);
  });

  it("refuses more streams than a person could open", async () => {
    const streams = [];
    for (let i = 0; i < MAX_STREAMS; i++) streams.push(await open());
    const res = await t.req("GET", "/api/events");
    expect(res.status).toBe(503);
    expect(((await res.json()) as any).error.code).toBe("too_many_streams");
    await streams[0]!.leave();
    const again = await open();
    await again.leave();
    for (const s of streams.slice(1)) await s.leave();
    expect(t.services.changes.size).toBe(0);
  });

  it("does not accept other methods", async () => {
    expect((await t.req("POST", "/api/events", {})).status).toBe(404);
  });
});

describe("a stream whose sign-in ended", () => {
  const sessionId = () => (t.db.prepare(`SELECT id FROM sessions`).get() as { id: string }).id;

  it("is closed by the next change instead of hearing about it", async () => {
    const stream = await open();
    t.services.auth.endSession(sessionId());
    t.services.changes.emit();
    expect(await stream.next()).toBeNull();
    expect(t.services.changes.size).toBe(0);
  });

  it("is closed after reset-key and after its key is deleted", async () => {
    const key = t.services.auth.createKey("Claude");
    const res = await t.req("GET", "/api/events", undefined, { Authorization: `Bearer ${key.key}` });
    const withKey = listen(res);
    expect(await withKey.next()).toBe("ready");
    const withSession = await open();
    expect(t.services.changes.size).toBe(2);

    t.services.auth.deleteKey(key.id);
    t.services.changes.emit();
    expect(await withKey.next()).toBeNull();
    expect(await withSession.next()).toBe("changed");
    expect(t.services.changes.size).toBe(1);

    t.services.auth.resetKey();
    t.services.changes.emit();
    expect(await withSession.next()).toBeNull();
    expect(t.services.changes.size).toBe(0);
  });

  it("is closed by the next ping when nothing changes", async () => {
    const changes = new Changes();
    let allowed = true;
    const stream = listen(eventsResponse(changes, () => allowed, 10)!);
    expect(await stream.next()).toBe("ready");
    expect(await stream.next()).toBe("ping");
    allowed = false;
    expect(await stream.next()).toBeNull();
    expect(changes.size).toBe(0);
  });
});

describe("the stream itself", () => {
  it("sends a ping event while nothing changes", async () => {
    const changes = new Changes();
    const stream = listen(eventsResponse(changes, () => true, 10)!);
    expect(await stream.block()).toContain("event: ready");
    expect(await stream.block()).toBe("event: ping\ndata: 1");
    expect(await stream.next()).toBe("ping");
    await stream.leave();
    expect(changes.size).toBe(0);
  });

  it("drops a reader that stopped reading instead of queueing for ever", () => {
    const changes = new Changes();
    const res = eventsResponse(changes)!;
    expect(changes.size).toBe(1);
    // Nobody reads `res.body`, so every message stays queued.
    for (let i = 0; i < 500; i++) changes.emit();
    expect(changes.size).toBe(0);
    void res.body!.cancel();
  });

  it("a listener that throws does not break the write", () => {
    const changes = new Changes();
    changes.subscribe(() => {
      throw new Error("boom");
    });
    let told = 0;
    changes.subscribe(() => told++);
    expect(() => changes.emit()).not.toThrow();
    changes.emit();
    expect(told).toBe(2);
    expect(changes.size).toBe(1);
  });
});

describe("over a real connection", () => {
  it("delivers a change and notices when the app disconnects", async () => {
    const server = serve({ fetch: t.app.fetch, port: 0, hostname: "127.0.0.1" });
    await new Promise<void>((resolve) => server.once("listening", () => resolve()));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const abort = new AbortController();
      const res = await fetch(`${base}/api/events`, { headers: t.bearer, signal: abort.signal });
      expect(res.status).toBe(200);
      const stream = listen(res);
      expect(await stream.next()).toBe("ready");

      const categoryId = await defaultCategory();
      const made = await fetch(`${base}/api/payments`, {
        method: "POST",
        headers: { ...t.bearer, "Content-Type": "application/json" },
        body: JSON.stringify({ amountMinor: 500, categoryId }),
      });
      expect(made.status).toBe(201);
      expect(await stream.next()).toBe("changed");

      abort.abort();
      for (let i = 0; i < 100 && t.services.changes.size > 0; i++) await new Promise((r) => setTimeout(r, 10));
      expect(t.services.changes.size).toBe(0);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
