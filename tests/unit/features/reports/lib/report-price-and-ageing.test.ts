import { daysUntilAgeing, reportAgeingAnchor, reportAgeingDays } from "@/features/reports/lib/report-ageing";
import { activeReportPriceAmount } from "@/features/reports/lib/report-price-list";

describe("activeReportPriceAmount", () => {
  const rows = [
    {
      amount: 100,
      periodStart: "2026-01-01",
      periodEnd: "2026-06-30",
      packageTypeId: null,
    },
    {
      amount: 250,
      periodStart: "2026-07-01",
      periodEnd: "2026-12-31",
      packageTypeId: "solo",
    },
    {
      amount: 200,
      periodStart: "2026-07-01",
      periodEnd: "2026-12-31",
      packageTypeId: null,
    },
  ];

  it("returns the general row that covers the report date", () => {
    expect(activeReportPriceAmount(rows, "2026-08-15")).toBe(200);
  });

  it("returns null when no row covers the report date", () => {
    expect(activeReportPriceAmount(rows, "2025-12-01")).toBeNull();
  });
});

describe("report ageing days", () => {
  const reportDate = new Date("2026-07-01T00:00:00.000Z");

  it("counts whole days from the delivery date", () => {
    const anchor = new Date("2026-06-01T00:00:00.000Z");
    expect(reportAgeingDays(anchor, reportDate)).toBe(30);
    expect(daysUntilAgeing(30)).toBe(150);
  });

  it("uses inventory createdAt when there is no receipt date", () => {
    const createdAt = new Date("2025-12-01T00:00:00.000Z");
    expect(reportAgeingAnchor(null, createdAt)).toBe(createdAt);
    expect(reportAgeingAnchor(undefined, createdAt)).toBe(createdAt);
    const age = reportAgeingDays(reportAgeingAnchor(null, createdAt), reportDate);
    expect(daysUntilAgeing(age)).toBe(180 - age);
    expect(daysUntilAgeing(200)).toBe(-20);
  });
});
