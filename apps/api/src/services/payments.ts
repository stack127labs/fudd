import { randomUUID } from "node:crypto";
import type { DB } from "../db.js";
import { notFound, validation } from "../errors.js";
import { assertAmountMinor } from "../money.js";
import { parseIsoDateTime, toIso } from "../time.js";
import { isUuid, type CategoryService } from "./categories.js";
import type { MonthResolver } from "./month.js";

export interface Payment {
  id: string;
  amountMinor: number;
  categoryId: string;
  note: string;
  paidAt: string;
  createdAt: string;
  updatedAt: string;
}

interface PaymentRow {
  id: string;
  amount_minor: number;
  category_id: string;
  note: string;
  paid_at: number;
  created_at: number;
  updated_at: number;
}

export interface PaymentInput {
  amountMinor: number;
  categoryId: string;
  note?: string;
  /** Epoch ms. Defaults to now. */
  paidAt?: number;
}

export type PaymentPatch = Partial<Omit<PaymentInput, "paidAt">> & { paidAt?: number };

function toPayment(row: PaymentRow): Payment {
  return {
    id: row.id,
    amountMinor: row.amount_minor,
    categoryId: row.category_id,
    note: row.note,
    paidAt: toIso(row.paid_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function cleanNote(value: string): string {
  const note = value.trim();
  if ([...note].length > 140) throw validation("Note can be at most 140 characters.");
  return note;
}

export const PAID_AT_MESSAGE = "Paid at must be an ISO 8601 date and time, for example 2026-12-24T13:10:00+05:30.";

/**
 * Parse a `paidAt` string. Without `defaultTz` an offset (or Z) is required;
 * with it, a value without an offset is read as wall time in that zone.
 */
export function parsePaidAt(value: string, defaultTz?: string): number {
  const epoch = parseIsoDateTime(value, defaultTz ? { defaultTz, allowDateOnly: true } : {});
  if (epoch === null || !Number.isFinite(epoch)) throw validation(PAID_AT_MESSAGE);
  return epoch;
}

export interface ListOptions {
  month?: string;
  tz?: string;
  categoryId?: string;
  limit?: number;
}

export class PaymentService {
  constructor(
    private readonly db: DB,
    private readonly now: () => number,
    private readonly categories: CategoryService,
    private readonly months: MonthResolver,
    /** Called after every successful write. */
    private readonly changed: () => void = () => {},
  ) {}

  private assertCategory(categoryId: string): string {
    const category = this.categories.find(categoryId);
    if (!category) throw validation("Category not found.");
    return category.id;
  }

  private row(id: string): PaymentRow | undefined {
    if (!isUuid(id)) return undefined;
    return this.db.prepare(`SELECT * FROM payments WHERE id = ?`).get(id.toLowerCase()) as PaymentRow | undefined;
  }

  get(id: string): Payment {
    const row = this.row(id);
    if (!row) throw notFound("Payment not found.");
    return toPayment(row);
  }

  list(opts: ListOptions = {}): { month: string; tz: string; payments: Payment[] } {
    const range = this.months.resolve(opts.month, opts.tz);
    const params: unknown[] = [range.start, range.end];
    let sql = `SELECT * FROM payments WHERE paid_at >= ? AND paid_at < ?`;
    if (opts.categoryId !== undefined) {
      params.push(this.assertCategory(opts.categoryId));
      sql += ` AND category_id = ?`;
    }
    sql += ` ORDER BY paid_at DESC, created_at DESC, id DESC`;
    if (opts.limit !== undefined) {
      sql += ` LIMIT ?`;
      params.push(opts.limit);
    }
    const rows = this.db.prepare(sql).all(...params) as PaymentRow[];
    return { month: range.month, tz: range.tz, payments: rows.map(toPayment) };
  }

  create(input: PaymentInput): Payment {
    const amount = assertAmountMinor(input.amountMinor);
    const categoryId = this.assertCategory(input.categoryId);
    const note = cleanNote(input.note ?? "");
    const now = this.now();
    const paidAt = input.paidAt ?? now;
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO payments (id, amount_minor, category_id, note, paid_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, amount, categoryId, note, paidAt, now, now);
    this.changed();
    return this.get(id);
  }

  update(id: string, patch: PaymentPatch): Payment {
    const existing = this.row(id);
    if (!existing) throw notFound("Payment not found.");
    const amount = patch.amountMinor !== undefined ? assertAmountMinor(patch.amountMinor) : existing.amount_minor;
    const categoryId = patch.categoryId !== undefined ? this.assertCategory(patch.categoryId) : existing.category_id;
    const note = patch.note !== undefined ? cleanNote(patch.note) : existing.note;
    const paidAt = patch.paidAt ?? existing.paid_at;
    if (
      patch.amountMinor === undefined &&
      patch.categoryId === undefined &&
      patch.note === undefined &&
      patch.paidAt === undefined
    ) {
      throw validation("Send at least one field to change.");
    }
    this.db
      .prepare(
        `UPDATE payments SET amount_minor = ?, category_id = ?, note = ?, paid_at = ?, updated_at = ? WHERE id = ?`,
      )
      .run(amount, categoryId, note, paidAt, this.now(), existing.id);
    this.changed();
    return this.get(existing.id);
  }

  remove(id: string): Payment {
    const payment = this.get(id);
    this.db.prepare(`DELETE FROM payments WHERE id = ?`).run(payment.id);
    this.changed();
    return payment;
  }
}
