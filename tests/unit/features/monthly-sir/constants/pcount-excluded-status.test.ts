import {
  isPcountExcludedStatus,
  isUncountedExcludedUnit,
} from "@/features/monthly-sir/constants/pcount-excluded-status";

describe("P-Count excluded system statuses", () => {
  it.each(["OFS", "SLD", "PO", "FPO", " sld "])("treats %s as no longer countable", (code) => {
    expect(isPcountExcludedStatus(code)).toBe(true);
  });

  it.each(["STK", "DU", "DEF", "DIT", "", null, undefined])("keeps %s countable", (code) => {
    expect(isPcountExcludedStatus(code)).toBe(false);
  });

  it("leaves out a sold or pulled-out unit only when nobody counted it", () => {
    expect(isUncountedExcludedUnit({ systemStatus: "FPO", counted: false })).toBe(true);
    expect(isUncountedExcludedUnit({ systemStatus: "SLD", counted: true })).toBe(false);
    expect(isUncountedExcludedUnit({ systemStatus: "STK", counted: false })).toBe(false);
  });
});
