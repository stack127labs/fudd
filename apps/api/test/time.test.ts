import { describe, expect, it } from "vitest";
import {
  currentMonth,
  daysCounted,
  daysInMonth,
  formatLocal,
  isValidTimeZone,
  monthRange,
  parseIsoDateTime,
  startOfDay,
  zonedToEpoch,
} from "../src/time.js";

const iso = (ms: number) => new Date(ms).toISOString();

describe("month ranges", () => {
  it("Asia/Kolkata (UTC+5:30, no DST)", () => {
    const r = monthRange("2026-12", "Asia/Kolkata");
    expect(iso(r.start)).toBe("2026-11-30T18:30:00.000Z");
    expect(iso(r.end)).toBe("2026-12-31T18:30:00.000Z");
  });

  it("UTC", () => {
    const r = monthRange("2026-02", "UTC");
    expect(iso(r.start)).toBe("2026-02-01T00:00:00.000Z");
    expect(iso(r.end)).toBe("2026-03-01T00:00:00.000Z");
  });

  it("America/New_York across the March DST change", () => {
    // March 2026 starts in EST (UTC-5); April starts in EDT (UTC-4).
    const r = monthRange("2026-03", "America/New_York");
    expect(iso(r.start)).toBe("2026-03-01T05:00:00.000Z");
    expect(iso(r.end)).toBe("2026-04-01T04:00:00.000Z");
  });

  it("America/New_York across the November DST change", () => {
    const r = monthRange("2026-11", "America/New_York");
    expect(iso(r.start)).toBe("2026-11-01T04:00:00.000Z"); // EDT
    expect(iso(r.end)).toBe("2026-12-01T05:00:00.000Z"); // EST
  });

  it("December rolls into the next year", () => {
    const r = monthRange("2026-12", "America/New_York");
    expect(iso(r.end)).toBe("2027-01-01T05:00:00.000Z");
  });

  it("leap February", () => {
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2000, 2)).toBe(29);
    expect(daysInMonth(2100, 2)).toBe(28);
    const r = monthRange("2028-02", "Asia/Kolkata");
    expect(iso(r.start)).toBe("2028-01-31T18:30:00.000Z");
    expect(iso(r.end)).toBe("2028-02-29T18:30:00.000Z");
  });

  it("zones whose midnight falls in a DST gap start the day when clocks jump", () => {
    // America/Santiago: 2026-09-06 00:00 does not exist; clocks go 00:00 -> 01:00 (UTC-4 -> UTC-3).
    const start = startOfDay(2026, 9, 6, "America/Santiago");
    expect(iso(start)).toBe("2026-09-06T04:00:00.000Z");
  });

  it("Australia/Lord_Howe half-hour DST and Asia/Kathmandu +5:45", () => {
    expect(iso(monthRange("2026-01", "Asia/Kathmandu").start)).toBe("2025-12-31T18:15:00.000Z");
    expect(iso(monthRange("2026-01", "Australia/Lord_Howe").start)).toBe("2025-12-31T13:00:00.000Z");
  });
});

describe("wall time conversion", () => {
  it("DST gap maps to the jump instant (New York 02:30 on 2026-03-08)", () => {
    const t = zonedToEpoch({ year: 2026, month: 3, day: 8, hour: 2, minute: 30, second: 0 }, "America/New_York");
    expect(iso(t)).toBe("2026-03-08T07:00:00.000Z"); // 03:00 EDT
  });

  it("DST overlap takes the first occurrence (New York 01:30 on 2026-11-01)", () => {
    const t = zonedToEpoch({ year: 2026, month: 11, day: 1, hour: 1, minute: 30, second: 0 }, "America/New_York");
    expect(iso(t)).toBe("2026-11-01T05:30:00.000Z"); // 01:30 EDT
  });

  it("formatLocal", () => {
    expect(formatLocal(Date.parse("2026-12-24T07:40:00Z"), "Asia/Kolkata")).toBe("2026-12-24 13:10");
    expect(formatLocal(Date.parse("2026-12-31T18:30:00Z"), "Asia/Kolkata")).toBe("2027-01-01 00:00");
  });
});

describe("current month and days counted", () => {
  const now = Date.parse("2026-12-31T19:00:00Z"); // 1 Jan 2027 00:30 in Kolkata, 31 Dec 14:00 in New York

  it("current month depends on the zone", () => {
    expect(currentMonth(now, "Asia/Kolkata")).toBe("2027-01");
    expect(currentMonth(now, "America/New_York")).toBe("2026-12");
  });

  it("past, current and future months", () => {
    expect(daysCounted("2026-12", now, "America/New_York")).toBe(31);
    expect(daysCounted("2026-12", now, "Asia/Kolkata")).toBe(31);
    expect(daysCounted("2027-01", now, "Asia/Kolkata")).toBe(1);
    expect(daysCounted("2027-01", now, "America/New_York")).toBe(0);
    expect(daysCounted("2026-02", now, "UTC")).toBe(28);
    expect(daysCounted("2028-02", Date.parse("2028-03-10T00:00:00Z"), "UTC")).toBe(29);
  });
});

describe("parseIsoDateTime", () => {
  it("accepts offsets and Z, returns the instant", () => {
    expect(parseIsoDateTime("2026-12-24T13:10:00+05:30")).toBe(Date.parse("2026-12-24T07:40:00Z"));
    expect(parseIsoDateTime("2026-12-24T07:40:00Z")).toBe(Date.parse("2026-12-24T07:40:00Z"));
    expect(parseIsoDateTime("2026-12-24T07:40:00.123456Z")).toBe(Date.parse("2026-12-24T07:40:00.123Z"));
    expect(parseIsoDateTime("2026-12-24T02:40-0500")).toBe(Date.parse("2026-12-24T07:40:00Z"));
  });

  it("without offset: rejected unless a default zone is given", () => {
    expect(parseIsoDateTime("2026-12-24T13:10")).toBeNull();
    expect(parseIsoDateTime("2026-12-24T13:10", { defaultTz: "Asia/Kolkata" })).toBe(
      Date.parse("2026-12-24T07:40:00Z"),
    );
    expect(parseIsoDateTime("2026-12-24 13:10", { defaultTz: "Asia/Kolkata" })).toBe(
      Date.parse("2026-12-24T07:40:00Z"),
    );
  });

  it("rejects impossible dates and junk", () => {
    expect(parseIsoDateTime("2026-02-29T10:00:00Z")).toBeNull();
    expect(parseIsoDateTime("2028-02-29T10:00:00Z")).not.toBeNull();
    expect(parseIsoDateTime("2026-13-01T10:00:00Z")).toBeNull();
    expect(parseIsoDateTime("2026-12-24T24:00:00Z")).toBeNull();
    expect(parseIsoDateTime("yesterday")).toBeNull();
    expect(parseIsoDateTime("2026-12-24")).toBeNull();
    expect(parseIsoDateTime("1969-12-31T00:00:00Z")).toBeNull();
  });

  it("time zone validation", () => {
    expect(isValidTimeZone("Asia/Kolkata")).toBe(true);
    expect(isValidTimeZone("America/New_York")).toBe(true);
    expect(isValidTimeZone("Mars/Base")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
  });
});
