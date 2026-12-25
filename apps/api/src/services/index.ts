import type { DB } from "../db.js";
import { AuthService } from "./auth.js";
import { CategoryService } from "./categories.js";
import { Changes } from "./changes.js";
import { MonthResolver } from "./month.js";
import { PaymentService } from "./payments.js";
import { SettingsService } from "./settings.js";
import { SummaryService } from "./summary.js";

export interface Services {
  timezone: string;
  now: () => number;
  months: MonthResolver;
  categories: CategoryService;
  payments: PaymentService;
  summary: SummaryService;
  settings: SettingsService;
  auth: AuthService;
  /** Fires after every successful write. */
  changes: Changes;
}

export function createServices(db: DB, opts: { timezone: string; now?: () => number }): Services {
  const now = opts.now ?? Date.now;
  const months = new MonthResolver(opts.timezone, now);
  const changes = new Changes();
  const changed = () => changes.emit();
  const categories = new CategoryService(db, now, changed);
  const payments = new PaymentService(db, now, categories, months, changed);
  const summary = new SummaryService(db, now, months);
  const settings = new SettingsService(db, changed);
  const auth = new AuthService(db, now);
  return { timezone: opts.timezone, now, months, categories, payments, summary, settings, auth, changes };
}
