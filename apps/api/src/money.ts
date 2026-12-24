import { validation } from "./errors.js";

export const MAX_AMOUNT_MINOR = 99_999_999_999;

/** Check an amount in paise. Throws a validation error with a readable message. */
export function assertAmountMinor(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw validation("Amount must be a number.");
  }
  if (!Number.isInteger(value)) throw validation("Amount must be a whole number of paise.");
  if (value <= 0) throw validation("Amount must be more than zero.");
  if (value > MAX_AMOUNT_MINOR) throw validation("Amount is too large.");
  return value;
}

/**
 * Rupees (a JS number with at most 2 decimals) to paise, with no float maths:
 * the number's shortest decimal form is split into whole and fraction digits.
 */
export function rupeesToPaise(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw validation("Amount must be a number of rupees.");
  }
  if (value <= 0) throw validation("Amount must be more than zero.");
  const text = String(value);
  if (/e/i.test(text)) {
    // Exponent form: either tiny (too many decimals) or huge.
    throw validation(value < 1 ? "Amount can have at most 2 decimals." : "Amount is too large.");
  }
  const m = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!m) throw validation("Amount must be a number of rupees.");
  const whole = m[1]!;
  const frac = m[2] ?? "";
  if (frac.length > 2) throw validation("Amount can have at most 2 decimals.");
  const paise = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return assertAmountMinor(paise);
}

/** Paise to rupees for display in MCP results (exact for 2-decimal values). */
export function paiseToRupees(paise: number): number {
  return paise / 100;
}
