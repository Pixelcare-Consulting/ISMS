import {
  buildLogisticsPageHref,
  LOGISTICS_DELIVERIES_PATH,
} from "@/app/(app)/logistics/_components/logistics-paths";

describe("buildLogisticsPageHref date range", () => {
  it("keeps the SP approval range with status and sort", () => {
    expect(
      buildLogisticsPageHref(LOGISTICS_DELIVERIES_PATH, 2, undefined, "spApprovedAt", "asc", undefined, "DIT", {
        from: "2026-12-01",
        to: "2026-12-31",
      }),
    ).toBe(
      "/logistics/deliveries?status=DIT&from=2026-12-01&to=2026-12-31&page=2&sort=spApprovedAt&dir=asc",
    );
  });

  it("omits an empty range", () => {
    expect(buildLogisticsPageHref(LOGISTICS_DELIVERIES_PATH, 1, undefined, undefined, undefined, undefined, null, {})).toBe(
      "/logistics/deliveries",
    );
  });
});
