import type { Changes } from "../services/changes.js";

/** A `ping` event this often keeps the connection open and lets an app notice a dead one. */
export const KEEP_ALIVE_MS = 25_000;
/** More open streams than this is not a person using the app. */
export const MAX_STREAMS = 32;
/** A reader this far behind has stopped reading; drop it instead of queueing for ever. */
const MAX_QUEUED = 100;

/**
 * The live change stream (Server-Sent Events) behind `GET /api/events`.
 * Sends `ready` once, then `changed` after every write and `ping` while nothing changes.
 * It carries no data about the change: the app reloads what it shows. Null when too many streams are open
 * or the server is shutting down.
 * `allowed` is asked before every message: a stream whose sign-in ended (sign-out, a key change,
 * `reset-key`, a deleted key) is closed instead, at the latest with the next ping.
 */
export function eventsResponse(
  changes: Changes,
  allowed: () => boolean = () => true,
  keepAliveMs: number = KEEP_ALIVE_MS,
): Response | null {
  if (changes.closed || changes.size >= MAX_STREAMS) return null;
  const encoder = new TextEncoder();
  let stop = () => {};

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      let open = true;
      let count = 0;
      let unsubscribe = () => {};
      // A named event, not a comment: a browser only shows its page real events.
      const timer = setInterval(() => send("event: ping\ndata: 1\n\n"), keepAliveMs);
      timer.unref();

      stop = () => {
        if (!open) return;
        open = false;
        clearInterval(timer);
        unsubscribe();
      };
      const end = () => {
        if (!open) return;
        stop();
        try {
          controller.close();
        } catch {
          // The reader already left.
        }
      };
      function send(text: string): void {
        if (!open) return;
        if (!allowed()) return end();
        if ((controller.desiredSize ?? 0) < -MAX_QUEUED) return end();
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop();
        }
      }

      unsubscribe = changes.subscribe(() => send(`event: changed\ndata: ${++count}\n\n`), end);
      // `retry` is how long a browser waits before it reconnects by itself.
      send("retry: 3000\nevent: ready\ndata: 0\n\n");
    },
    cancel() {
      stop();
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      // Proxies must pass each message on at once.
      "X-Accel-Buffering": "no",
    },
  });
}
