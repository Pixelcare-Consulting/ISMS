import {
  closedCountAtFilter,
  sessionClosedInRange,
  varianceDateInputs,
  varianceDealerOptions,
  varianceExportBranchIds,
  type VarianceBranchRef,
} from "@/features/reports/lib/variance-report-filters";

const branches: VarianceBranchRef[] = [
  { id: "b1", dealerId: "d1", dealerName: "North Dealer" },
  { id: "b2", dealerId: "d1", dealerName: "North Dealer" },
  { id: "b3", dealerId: "d2", dealerName: "South Dealer" },
  { id: "b4", dealerId: null, dealerName: null },
];

const from = new Date("2026-12-01T00:00:00.000Z");
const to = new Date("2026-12-10T15:59:59.999Z");

describe("variance dealer filter", () => {
  it("lists dealers that own a branch inside the viewer's area", () => {
    expect(varianceDealerOptions(branches, ["b1", "b4"])).toEqual([{ id: "d1", name: "North Dealer" }]);
    expect(varianceDealerOptions(branches, undefined).map((dealer) => dealer.id)).toEqual(["d1", "d2"]);
  });

  it("keeps every branch in scope when all dealers are chosen", () => {
    expect(varianceExportBranchIds(branches, ["b1", "b3"], undefined)).toEqual({
      branchIds: ["b1", "b3"],
      dealerLabel: "All dealers",
    });
    expect(varianceExportBranchIds(branches, undefined, undefined)).toEqual({
      branchIds: undefined,
      dealerLabel: "All dealers",
    });
  });

  it("limits one dealer to that dealer's branches inside the viewer's area", () => {
    expect(varianceExportBranchIds(branches, ["b1", "b3"], "d1")).toEqual({
      branchIds: ["b1"],
      dealerLabel: "North Dealer",
    });
    expect(varianceExportBranchIds(branches, undefined, "d1")).toEqual({
      branchIds: ["b1", "b2"],
      dealerLabel: "North Dealer",
    });
  });

  it("refuses a dealer the viewer cannot see", () => {
    expect(varianceExportBranchIds(branches, ["b1"], "d2")).toEqual({
      error: "That dealer is outside your area.",
    });
    expect(varianceExportBranchIds(branches, ["b1"], "missing")).toEqual({
      error: "That dealer is outside your area.",
    });
  });
});

describe("variance date window", () => {
  const range = { from, to };

  it("keeps a close instant inside the window, including the ends", () => {
    expect(sessionClosedInRange(from, range)).toBe(true);
    expect(sessionClosedInRange(to, range)).toBe(true);
    expect(sessionClosedInRange(new Date("2026-12-05T08:00:00.000Z"), range)).toBe(true);
  });

  it("drops counts closed outside the window, and counts that are not closed", () => {
    expect(sessionClosedInRange(new Date("2026-11-30T23:59:59.999Z"), range)).toBe(false);
    expect(sessionClosedInRange(new Date("2026-12-10T16:00:00.000Z"), range)).toBe(false);
    expect(sessionClosedInRange(null, range)).toBe(false);
  });

  it("treats a missing bound as open, and no bounds as every closed count", () => {
    expect(sessionClosedInRange(new Date("2020-01-01T00:00:00.000Z"), { to })).toBe(true);
    expect(sessionClosedInRange(new Date("2030-01-01T00:00:00.000Z"), { from })).toBe(true);
    expect(sessionClosedInRange(new Date("2020-01-01T00:00:00.000Z"), {})).toBe(true);
    expect(sessionClosedInRange(null, {})).toBe(false);
  });

  it("builds the same closed-at bounds the window uses", () => {
    expect(closedCountAtFilter(range)).toEqual({ gte: from, lte: to });
    expect(closedCountAtFilter({ from })).toEqual({ gte: from });
    expect(closedCountAtFilter({})).toEqual({ not: null });
  });

  it("turns a preset into dates and leaves a blank custom range open", () => {
    const now = new Date("2026-11-03T17:30:00.000Z");
    expect(varianceDateInputs("THIS_MONTH", "", "", now)).toEqual({
      from: "2026-11-01",
      to: "2026-11-04",
    });
    expect(varianceDateInputs("CUSTOM", "", "")).toEqual({});
    expect(varianceDateInputs("CUSTOM", "2026-12-01", "")).toEqual({ from: "2026-12-01" });
    expect(varianceDateInputs("CUSTOM", "2026-12-10", "2026-12-01")).toEqual({
      error: "From date is after the to date.",
    });
  });
});
