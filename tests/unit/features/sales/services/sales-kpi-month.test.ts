jest.mock("@/lib/database/client", () => ({ prisma: {} }));

import { buildSalesKpiSnapshot } from "@/features/sales/services/sales-kpi.service";

const sold = { code: "SLD", name: "Sold", color: "emerald" };
const toFollow = { code: "FW", name: "TO FOLLOW", color: "orange" };

/** 15 Dec 2026, noon in Asia/Manila. */
const now = new Date("2026-12-15T04:00:00.000Z");

describe("sales card pesos for the Manila month", () => {
  it("sums only this month and keeps older lines in the count", () => {
    const snapshot = buildSalesKpiSnapshot(
      [],
      [
        {
          status: sold,
          modelPrice: 100,
          transactionDate: new Date("2026-12-02T00:00:00.000Z"),
          recordedAt: new Date("2026-01-01T00:00:00.000Z"),
        },
        {
          status: sold,
          modelPrice: { toString: () => "40" },
          transactionDate: new Date("2026-12-20T00:00:00.000Z"),
          recordedAt: new Date("2026-01-01T00:00:00.000Z"),
        },
        {
          status: sold,
          modelPrice: 999,
          // 30 Nov in Manila. The December recorded date must not replace it.
          transactionDate: new Date("2026-11-30T00:00:00.000Z"),
          recordedAt: new Date("2026-12-10T00:00:00.000Z"),
        },
        {
          status: toFollow,
          modelPrice: 15,
          transactionDate: null,
          // 1 Dec 00:00 Manila.
          recordedAt: new Date("2026-11-30T16:00:00.000Z"),
        },
        {
          status: toFollow,
          modelPrice: 70,
          transactionDate: null,
          // 30 Nov 23:59 Manila.
          recordedAt: new Date("2026-11-30T15:59:59.000Z"),
        },
      ],
      now,
    );

    expect(snapshot.totalLines).toBe(5);
    expect(snapshot.monthAmount).toBe(155);
    expect(snapshot.statuses.find((status) => status.code === "SLD")).toMatchObject({
      count: 3,
      monthAmount: 140,
    });
    expect(snapshot.statuses.find((status) => status.code === "FW")).toMatchObject({
      count: 2,
      monthAmount: 15,
    });
    expect(snapshot.statuses.find((status) => status.code === "OFS")).toMatchObject({
      count: 0,
      monthAmount: 0,
    });
  });

  it("sums every counted line when a date filter already narrowed them", () => {
    const snapshot = buildSalesKpiSnapshot(
      [],
      [
        {
          status: sold,
          modelPrice: 100,
          transactionDate: new Date("2026-11-02T00:00:00.000Z"),
          recordedAt: null,
        },
        {
          status: toFollow,
          modelPrice: 25,
          transactionDate: null,
          recordedAt: new Date("2026-11-20T00:00:00.000Z"),
        },
      ],
      now,
      "DATE_FILTER",
    );

    expect(snapshot.amountBasis).toBe("DATE_FILTER");
    expect(snapshot.monthAmount).toBe(125);
    expect(snapshot.statuses.find((status) => status.code === "SLD")?.monthAmount).toBe(100);
    expect(snapshot.statuses.find((status) => status.code === "FW")?.monthAmount).toBe(25);
  });
});
