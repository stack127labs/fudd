import { describe, expect, it } from "vitest";
import { assertAmountMinor, toMinor } from "../src/money.js";

describe("toMinor", () => {
  it("converts without float errors", () => {
    expect(toMinor(59.5)).toBe(5950);
    expect(toMinor(480)).toBe(48000);
    expect(toMinor(0.29)).toBe(29); // 0.29 * 100 = 28.999999999999996
    expect(toMinor(1.15)).toBe(115); // 1.15 * 100 = 114.99999999999999
    expect(toMinor(19.99)).toBe(1999);
    expect(toMinor(0.01)).toBe(1);
    expect(toMinor(999999999.99)).toBe(99999999999);
  });

  it("rejects more than 2 decimals, zero, negatives and too large", () => {
    expect(() => toMinor(1.234)).toThrow("at most 2 decimals");
    expect(() => toMinor(1e-7)).toThrow("at most 2 decimals");
    expect(() => toMinor(0)).toThrow("more than zero");
    expect(() => toMinor(-5)).toThrow("more than zero");
    expect(() => toMinor(1000000000)).toThrow("too large");
    expect(() => toMinor(1e25)).toThrow("too large");
    expect(() => toMinor(Number.NaN)).toThrow();
  });
});

describe("assertAmountMinor", () => {
  it("accepts whole positive hundredths up to the limit", () => {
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
