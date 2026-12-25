/** The currencies an install can pick (`docs/api.md`, Currencies). Only the code is stored. */
export const CURRENCIES = [
  "INR", "USD", "EUR", "GBP", "JPY", "CNY", "AUD", "CAD",
  "NZD", "SGD", "HKD", "CHF", "SEK", "NOK", "DKK", "PLN",
  "AED", "SAR", "ILS", "TRY", "ZAR", "NGN", "KES", "EGP",
  "BRL", "MXN", "IDR", "MYR", "PHP", "THB", "VND", "KRW",
  "PKR", "BDT", "LKR", "NPR",
] as const;

export type Currency = (typeof CURRENCIES)[number];

const KNOWN = new Set<string>(CURRENCIES);

export function isCurrency(value: string): value is Currency {
  return KNOWN.has(value);
}
