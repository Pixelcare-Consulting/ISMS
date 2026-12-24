import {
  dashboardSalesMonthBounds,
  dashboardSalesMonthLabel,
  parseDashboardSalesPeriod,
} from "@/features/dashboard/lib/dashboard-sales-period";

// Day 1 of January in Manila: the dashboard has just turned to the new month.
const NEW_YEAR_DAY_1 = new Date("2027-01-01T01:00:00+08:00");

describe("Sales dashboard month toggle", () => {
  it("reads ?month=previous and treats anything else as the current month", () => {
    expect(parseDashboardSalesPeriod("previous")).toBe("previous");
    expect(parseDashboardSalesPeriod("current")).toBe("current");
    expect(parseDashboardSalesPeriod(undefined)).toBe("current");
    expect(parseDashboardSalesPeriod(["previous"])).toBe("current");
  });

  it("covers whole Manila calendar months, across the new year", () => {
    expect(dashboardSalesMonthBounds("current", NEW_YEAR_DAY_1).gte?.toISOString()).toBe(
      "2026-12-31T16:00:00.000Z",
    );
    const previous = dashboardSalesMonthBounds("previous", NEW_YEAR_DAY_1);
    expect(previous.gte?.toISOString()).toBe("2026-11-30T16:00:00.000Z");
    expect(previous.lte?.toISOString()).toBe("2026-12-31T15:59:59.999Z");
  });

  it("names the month shown", () => {
    expect(dashboardSalesMonthLabel("previous", NEW_YEAR_DAY_1)).toBe("December 2026");
    expect(dashboardSalesMonthLabel("current", NEW_YEAR_DAY_1)).toBe("January 2027");
  });
});
