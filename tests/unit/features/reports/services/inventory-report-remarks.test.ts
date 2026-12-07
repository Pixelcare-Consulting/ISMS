import { prisma } from "@/lib/database/client";
import { inventoryRepository } from "@/features/inventory/repositories/inventory.repository";
import { buildInventoryWorkbookRows } from "@/features/reports/services/inventory-report.service";

jest.mock("@/lib/database/client", () => ({
  prisma: {
    branchInventory: { findMany: jest.fn() },
    stockCountLine: { findMany: jest.fn() },
    branch: { findMany: jest.fn() },
    aor: { findMany: jest.fn() },
  },
}));

jest.mock("@/features/inventory/repositories/inventory.repository", () => ({
  inventoryRepository: {
    findLatestDeliveryReceipts: jest.fn(async () => []),
  },
}));

function inventoryRow(serialNumberId: string, serialNo: string) {
  return {
    branchId: "branch-1",
    serialNumberId,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-10-01T00:00:00.000Z"),
    statusUpdatedAt: null,
    statusCode: { code: "STK", name: "Stock" },
    serialNumber: {
      serialNo,
      model: { skuCode: "SKU-1", name: "Widget", brand: null },
    },
    branch: {
      name: "Branch A",
      area: null,
      branchArea: null,
      dealer: null,
    },
  };
}

describe("inventory report count remarks", () => {
  it("uses the latest completed count on the workbook columns, and TL columns only for a TL", async () => {
    (prisma.branchInventory.findMany as jest.Mock).mockResolvedValue([
      inventoryRow("sn-1", "SN-1"),
      inventoryRow("sn-2", "SN-2"),
    ]);
    (prisma.branch.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.aor.findMany as jest.Mock).mockResolvedValue([]);
    (inventoryRepository.findLatestDeliveryReceipts as jest.Mock).mockResolvedValue(
      [],
    );
    (prisma.stockCountLine.findMany as jest.Mock).mockResolvedValue([
      {
        serialNumberId: "sn-1",
        expectedInCount: true,
        status: "counted",
        notes: "P-COUNT: STK",
        countedAt: null,
        countedBy: null,
        session: {
          branchId: "branch-1",
          createdAt: new Date("2026-09-01T00:00:00.000Z"),
          closedAt: null,
        },
        variance: null,
      },
      {
        serialNumberId: "sn-1",
        expectedInCount: true,
        status: "variance",
        notes: "P-COUNT: VAR",
        countedAt: new Date("2026-10-01T00:00:00.000Z"),
        countedBy: {
          userRoles: [{ role: { slug: "tl", deletedAt: null } }],
        },
        session: {
          branchId: "branch-1",
          createdAt: new Date("2026-10-01T00:00:00.000Z"),
          closedAt: new Date("2026-10-02T00:00:00.000Z"),
        },
        variance: { varianceType: "missing" },
      },
      {
        serialNumberId: "sn-1",
        expectedInCount: true,
        status: "counted",
        notes: "P-COUNT: STK",
        countedAt: null,
        countedBy: {
          userRoles: [{ role: { slug: "tl", deletedAt: null } }],
        },
        session: {
          branchId: "other-branch",
          createdAt: new Date("2026-10-15T00:00:00.000Z"),
          closedAt: null,
        },
        variance: null,
      },
    ]);

    const { detailRows, summaryRows } = await buildInventoryWorkbookRows("tenant-1");

    expect(summaryRows[0]).toEqual(["Branch A", "SKU-1", "Stock", 2]);
    expect(detailRows[0]).toHaveLength(26);
    expect(detailRows[0]?.[17]).toBe("SKU-1");
    expect(detailRows.map((row) => [row[18], row[22], row[23], row[24], row[25]])).toEqual([
      ["SN-1", "STK NOT IN FILE", "2026-10-01", "STK NOT IN FILE", "2026-10-01"],
      ["SN-2", "", "", "", ""],
    ]);
  });
});
