import {
  dateRangeBounds,
  datePeriodRange,
  matchDatePeriodPreset,
  parseDateRangeFilter,
} from "@/utils/date-range-filter";

/** 15 Jan 2026, noon in Asia/Manila. */
const january = new Date("2026-01-15T04:00:00.000Z");

describe("parseDateRangeFilter", () => {
  it("keeps real dates and drops blank or invalid ones", () => {
    expect(parseDateRangeFilter({ from: " 2026-12-01 ", to: "2026-02-30" })).toEqual({
      from: "2026-12-01",
    });
    expect(parseDateRangeFilter({ from: null, to: "" })).toEqual({});
  });
});

describe("dateRangeBounds", () => {
  it("is null without dates", () => {
    expect(dateRangeBounds(undefined)).toBeNull();
    expect(dateRangeBounds({})).toBeNull();
  });

  it("covers whole Manila days, inclusive", () => {
    expect(dateRangeBounds({ from: "2026-12-01", to: "2026-12-07" })).toEqual({
      gte: new Date("2026-11-30T16:00:00.000Z"),
      lte: new Date("2026-12-07T15:59:59.999Z"),
    });
  });

  it("leaves an open end open", () => {
    expect(dateRangeBounds({ to: "2026-12-07" })).toEqual({
      lte: new Date("2026-12-07T15:59:59.999Z"),
    });
  });
});

describe("datePeriodRange", () => {
  it("wraps last month into the previous year", () => {
    expect(datePeriodRange("LAST_MONTH", january)).toEqual({
      from: "2025-12-01",
      to: "2025-12-31",
    });
    expect(matchDatePeriodPreset({ from: "2026-01-01", to: "2026-01-31" }, january)).toBe(
      "THIS_MONTH",
    );
  });
});
