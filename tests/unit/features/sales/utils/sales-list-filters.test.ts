import {
  hasSalesDateFilter,
  matchSalesPeriodPreset,
  parseSalesListFilters,
  salesPeriodRange,
} from "@/features/sales/utils/sales-list-filters";

/** 15 Dec 2026, noon in Asia/Manila. */
const december = new Date("2026-12-15T04:00:00.000Z");

describe("parseSalesListFilters", () => {
  it("keeps a branch id and real dates", () => {
    expect(
      parseSalesListFilters({ branch: " b1 ", from: "2026-12-01", to: "2026-12-31" }),
    ).toEqual({ branch: "b1", from: "2026-12-01", to: "2026-12-31" });
  });

  it.each([
    ["not a date", "abc"],
    ["impossible day", "2026-02-30"],
    ["wrong shape", "12/01/2026"],
  ])("drops a %s", (_label, value) => {
    expect(parseSalesListFilters({ from: value, to: value })).toEqual({});
  });

  it("drops blanks and nulls", () => {
    expect(parseSalesListFilters({ branch: "  ", from: null, to: "" })).toEqual({});
  });
});

describe("salesPeriodRange", () => {
  it("covers this Manila month", () => {
    expect(salesPeriodRange("THIS_MONTH", december)).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
    });
  });

  it("covers last month", () => {
    expect(salesPeriodRange("LAST_MONTH", december)).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
    });
  });

  it("rolls January back to December of the year before", () => {
    expect(salesPeriodRange("LAST_MONTH", new Date("2027-01-10T04:00:00.000Z"))).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
    });
  });

  it("ends a leap February on the 29th", () => {
    expect(salesPeriodRange("LAST_MONTH", new Date("2028-03-05T04:00:00.000Z"))).toEqual({
      from: "2028-02-01",
      to: "2028-02-29",
    });
  });

  it("uses the Manila month, not UTC, near midnight", () => {
    // 1 Jan 2027 07:00 Manila is still 31 Dec in UTC.
    expect(salesPeriodRange("THIS_MONTH", new Date("2026-12-31T23:00:00.000Z"))).toEqual({
      from: "2027-01-01",
      to: "2027-01-31",
    });
  });
});

describe("matchSalesPeriodPreset", () => {
  it("names an exact preset range", () => {
    expect(matchSalesPeriodPreset({ from: "2026-11-01", to: "2026-11-30" }, december)).toBe(
      "LAST_MONTH",
    );
  });

  it("is null for a custom or open range", () => {
    expect(matchSalesPeriodPreset({ from: "2026-11-02", to: "2026-11-30" }, december)).toBeNull();
    expect(matchSalesPeriodPreset({ from: "2026-12-01" }, december)).toBeNull();
  });
});

describe("hasSalesDateFilter", () => {
  it("is true with either side of the range", () => {
    expect(hasSalesDateFilter({ to: "2026-12-01" })).toBe(true);
    expect(hasSalesDateFilter({ branch: "b1" })).toBe(false);
  });
});
