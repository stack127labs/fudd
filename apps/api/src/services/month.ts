import { validation } from "../errors.js";
import { currentMonth, isValidTimeZone, MONTH_RE, monthRange, type MonthRange } from "../time.js";

export interface ResolvedMonth extends MonthRange {
  tz: string;
}

/** Turns optional `month` and `tz` inputs into a checked UTC range. */
export class MonthResolver {
  constructor(
    private readonly defaultTz: string,
    private readonly now: () => number,
  ) {}

  resolveTz(tz: string | undefined): string {
    if (tz === undefined || tz === "") return this.defaultTz;
    if (!isValidTimeZone(tz)) throw validation(`Unknown time zone "${tz}".`);
    return tz;
  }

  resolve(month: string | undefined, tz: string | undefined): ResolvedMonth {
    const zone = this.resolveTz(tz);
    let m = month;
    if (m === undefined || m === "") m = currentMonth(this.now(), zone);
    // Years before 1970 are refused, the same limit as for payment times.
    if (!MONTH_RE.test(m) || Number(m.slice(0, 4)) < 1970) throw validation("Month must look like 2026-12.");
    return { ...monthRange(m, zone), tz: zone };
  }
}
