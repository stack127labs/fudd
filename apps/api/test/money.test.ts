import { describe, expect, it } from "vitest";
import { assertAmountMinor, rupeesToPaise } from "../src/money.js";

describe("rupeesToPaise", () => {
  it("converts without float errors", () => {
    expect(rupeesToPaise(59.5)).toBe(5950);
    expect(rupeesToPaise(480)).toBe(48000);
    expect(rupeesToPaise(0.29)).toBe(29); // 0.29 * 100 = 28.999999999999996
    expect(rupeesToPaise(1.15)).toBe(115); // 1.15 * 100 = 114.99999999999999
    expect(rupeesToPaise(19.99)).toBe(1999);
    expect(rupeesToPaise(0.01)).toBe(1);
    expect(rupeesToPaise(999999999.99)).toBe(99999999999);
  });

  it("rejects more than 2 decimals, zero, negatives and too large", () => {
    expect(() => rupeesToPaise(1.234)).toThrow("at most 2 decimals");
    expect(() => rupeesToPaise(1e-7)).toThrow("at most 2 decimals");
    expect(() => rupeesToPaise(0)).toThrow("more than zero");
    expect(() => rupeesToPaise(-5)).toThrow("more than zero");
    expect(() => rupeesToPaise(1000000000)).toThrow("too large");
    expect(() => rupeesToPaise(1e25)).toThrow("too large");
    expect(() => rupeesToPaise(Number.NaN)).toThrow();
  });
});

describe("assertAmountMinor", () => {
  it("accepts whole positive paise up to the limit", () => {
    expect(assertAmountMinor(1)).toBe(1);
    expect(assertAmountMinor(99_999_999_999)).toBe(99_999_999_999);
  });
  it("rejects the rest", () => {
    expect(() => assertAmountMinor(1.5)).toThrow("whole number");
    expect(() => assertAmountMinor(0)).toThrow("Amount must be more than zero.");
    expect(() => assertAmountMinor(-1)).toThrow("more than zero");
    expect(() => assertAmountMinor(100_000_000_000)).toThrow("too large");
    expect(() => assertAmountMinor("100")).toThrow("number");
  });
});
