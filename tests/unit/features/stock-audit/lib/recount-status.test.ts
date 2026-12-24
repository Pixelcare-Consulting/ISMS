import { recountRequiresCountedStatus } from "@/features/stock-audit/lib/recount-status";

describe("recountRequiresCountedStatus", () => {
  it("requires a status for a missing expected line", () => {
    expect(
      recountRequiresCountedStatus({
        expectedInCount: true,
        status: "variance",
        countedStatusCode: null,
        varianceType: "missing",
      }),
    ).toBe(true);
  });

  it("requires a status when an expected line was not counted", () => {
    expect(
      recountRequiresCountedStatus({
        expectedInCount: true,
        status: "pending",
        countedStatusCode: null,
        varianceType: null,
      }),
    ).toBe(true);
  });

  it("requires a status when an expected line has no counted status", () => {
    expect(
      recountRequiresCountedStatus({
        expectedInCount: true,
        status: "variance",
        countedStatusCode: "  ",
        varianceType: "status_mismatch",
      }),
    ).toBe(true);
  });

  it("does not require a status for a surplus line", () => {
    expect(
      recountRequiresCountedStatus({
        expectedInCount: false,
        status: "variance",
        countedStatusCode: null,
        varianceType: "surplus",
      }),
    ).toBe(false);
  });

  it("requires a status for a mismatch, even when it already has a counted status", () => {
    expect(
      recountRequiresCountedStatus({
        expectedInCount: true,
        status: "variance",
        countedStatusCode: "DU",
        varianceType: "status_mismatch",
      }),
    ).toBe(true);
  });
});
