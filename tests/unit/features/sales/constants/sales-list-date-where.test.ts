import {
  salesListDetailWhere,
  serviceCenterSalesListDetailWhere,
} from "@/features/sales/constants/sales-list-status";

type AndWhere = { AND: Array<Record<string, unknown>> };

function saleDateClauses(where: unknown) {
  return (where as AndWhere).AND.filter(
    (clause) => JSON.stringify(clause).includes("transactionDate"),
  );
}

describe("sales list date filter", () => {
  it("adds nothing without dates", () => {
    expect(saleDateClauses(salesListDetailWhere("t1", { includeReturnHistory: true }))).toEqual([]);
  });

  it("matches the transaction date, or the recorded date when it is blank, in Manila days", () => {
    const where = salesListDetailWhere("t1", {
      includeReturnHistory: true,
      saleDate: { from: "2026-12-01", to: "2026-12-31" },
    });
    const within = {
      gte: new Date("2026-11-30T16:00:00.000Z"),
      lte: new Date("2026-12-31T15:59:59.999Z"),
    };
    expect(saleDateClauses(where)).toEqual([
      {
        sale: {
          OR: [{ transactionDate: within }, { transactionDate: null, createdAt: within }],
        },
      },
    ]);
  });

  it("supports an open-ended range on service center lines", () => {
    const where = serviceCenterSalesListDetailWhere("t1", null, {
      includeReturnHistory: true,
      saleDate: { from: "2026-12-01" },
    });
    const within = { gte: new Date("2026-11-30T16:00:00.000Z") };
    expect(saleDateClauses(where)).toEqual([
      {
        sale: {
          OR: [{ transactionDate: within }, { transactionDate: null, createdAt: within }],
        },
      },
    ]);
  });
});
