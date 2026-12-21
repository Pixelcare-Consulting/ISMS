import { stockCountProgress } from "@/features/stock-audit/lib/stock-count-progress";

describe("stockCountProgress", () => {
  it("is zero for an empty session", () => {
    expect(
      stockCountProgress([
        { expectedInCount: true, status: "counted", notes: null },
        { expectedInCount: true, status: "pending", notes: "DIT" },
      ]),
    ).toMatchObject({ expectedCount: 1, countedCount: 1, pendingCount: 0, percent: 100 });
    expect(stockCountProgress([])).toEqual({
      expectedCount: 0,
      countedCount: 0,
      percent: 0,
      surplusCount: 0,
      pendingCount: 0,
    });
  });

  it("stays at 0% when every line is surplus", () => {
    expect(
      stockCountProgress([
        { expectedInCount: false, status: "counted" },
        { expectedInCount: false, status: "variance" },
      ]),
    ).toEqual({
      expectedCount: 0,
      countedCount: 0,
      percent: 0,
      surplusCount: 2,
      pendingCount: 0,
    });
  });

  it("excludes surplus from the expected percentage", () => {
    expect(
      stockCountProgress([
        { expectedInCount: true, status: "counted" },
        { expectedInCount: true, status: "pending" },
        { expectedInCount: false, status: "counted" },
        { expectedInCount: false, status: "pending" },
      ]),
    ).toEqual({
      expectedCount: 2,
      countedCount: 1,
      percent: 50,
      surplusCount: 1,
      pendingCount: 1,
    });
  });

  it("is 100% when every expected line is counted, variance, or resolved", () => {
    expect(
      stockCountProgress([
        { expectedInCount: true, status: "counted" },
        { expectedInCount: true, status: "variance" },
        { expectedInCount: true, status: "resolved" },
      ]),
    ).toEqual({
      expectedCount: 3,
      countedCount: 3,
      percent: 100,
      surplusCount: 0,
      pendingCount: 0,
    });
  });
});
