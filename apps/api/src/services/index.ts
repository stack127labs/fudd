import type { DB } from "../db.js";
import { CategoryService } from "./categories.js";
import { MonthResolver } from "./month.js";
import { PaymentService } from "./payments.js";
import { SummaryService } from "./summary.js";

export interface Services {
  timezone: string;
  now: () => number;
  months: MonthResolver;
  categories: CategoryService;
  payments: PaymentService;
  summary: SummaryService;
}

export function createServices(db: DB, opts: { timezone: string; now?: () => number }): Services {
  const now = opts.now ?? Date.now;
  const months = new MonthResolver(opts.timezone, now);
  const categories = new CategoryService(db, now);
  const payments = new PaymentService(db, now, categories, months);
  const summary = new SummaryService(db, now, months);
  return { timezone: opts.timezone, now, months, categories, payments, summary };
}
