export const FAILS_PER_VISITOR = 5;
export const FAILS_TOTAL = 30;
export const WINDOW_MS = 60_000;

/**
 * Failed setup, sign-in and change-key tries in the last minute: 5 per visitor address and
 * 30 in total. A try is recorded only while under the limit, so it never holds much more
 * than FAILS_TOTAL entries.
 */
export class GuessLimiter {
  private readonly byVisitor = new Map<string, number[]>();
  private all: number[] = [];

  constructor(private readonly now: () => number) {}

  private prune(): void {
    const since = this.now() - WINDOW_MS;
    this.all = this.all.filter((t) => t > since);
    for (const [visitor, times] of this.byVisitor) {
      const kept = times.filter((t) => t > since);
      if (kept.length === 0) this.byVisitor.delete(visitor);
      else this.byVisitor.set(visitor, kept);
    }
  }

  /** Whole seconds until this visitor may try again, or 0 when a try is allowed now. */
  wait(visitor: string): number {
    this.prune();
    const now = this.now();
    const mine = this.byVisitor.get(visitor) ?? [];
    let until = 0;
    // The entry whose expiry brings the count back under the limit.
    if (mine.length >= FAILS_PER_VISITOR) until = mine[mine.length - FAILS_PER_VISITOR]! + WINDOW_MS;
    if (this.all.length >= FAILS_TOTAL) until = Math.max(until, this.all[this.all.length - FAILS_TOTAL]! + WINDOW_MS);
    return until === 0 ? 0 : Math.max(1, Math.ceil((until - now) / 1000));
  }

  /**
   * Counts a try as failed before its secret is checked, so tries that run at the same time
   * (a password check waits for scrypt) count too. Call the returned function when it succeeds.
   */
  begin(visitor: string): () => void {
    this.prune();
    const t = this.now();
    this.all.push(t);
    const mine = [...(this.byVisitor.get(visitor) ?? []), t];
    this.byVisitor.set(visitor, mine);
    return () => {
      const remove = (list: number[]) => {
        const at = list.indexOf(t);
        if (at >= 0) list.splice(at, 1);
      };
      remove(this.all);
      remove(this.byVisitor.get(visitor) ?? []);
    };
  }
}
