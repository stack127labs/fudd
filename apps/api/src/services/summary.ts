import type { DB } from "../db.js";
import { daysCounted } from "../time.js";
import type { MonthResolver } from "./month.js";

export interface CategoryTotal {
  categoryId: string;
  totalMinor: number;
  paymentCount: number;
  share: number;
}

export interface MonthSummary {
  month: string;
  tz: string;
  totalMinor: number;
  paymentCount: number;
  daysCounted: number;
  averagePerDayMinor: number;
  byCategory: CategoryTotal[];
}

export class SummaryService {
  constructor(
    private readonly db: DB,
    private readonly now: () => number,
    private readonly months: MonthResolver,
  ) {}

  month(month?: string, tz?: string): MonthSummary {
    const range = this.months.resolve(month, tz);
    const rows = this.db
      .prepare(
        `SELECT p.category_id AS categoryId, SUM(p.amount_minor) AS totalMinor, COUNT(*) AS paymentCount
         FROM payments p JOIN categories c ON c.id = p.category_id
         WHERE p.paid_at >= ? AND p.paid_at < ?
         GROUP BY p.category_id
         ORDER BY totalMinor DESC, MIN(c.position) ASC`,
      )
      .all(range.start, range.end) as Omit<CategoryTotal, "share">[];
    const totalMinor = rows.reduce((sum, r) => sum + r.totalMinor, 0);
    const paymentCount = rows.reduce((sum, r) => sum + r.paymentCount, 0);
    const days = daysCounted(range.month, this.now(), range.tz);
    return {
      month: range.month,
      tz: range.tz,
      totalMinor,
      paymentCount,
      daysCounted: days,
      averagePerDayMinor: days === 0 ? 0 : Math.round(totalMinor / days),
      byCategory: rows.map((r) => ({
        categoryId: r.categoryId,
        totalMinor: r.totalMinor,
        paymentCount: r.paymentCount,
        share: totalMinor === 0 ? 0 : Math.round((r.totalMinor / totalMinor) * 10000) / 10000,
      })),
    };
  }
}
