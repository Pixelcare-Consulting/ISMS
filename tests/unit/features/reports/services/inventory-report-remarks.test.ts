import { prisma } from "@/lib/database/client";
import { inventoryRepository } from "@/features/inventory/repositories/inventory.repository";
import {
  buildInventoryWorkbookRows,
  isTeamLeadCounter,
} from "@/features/reports/services/inventory-report.service";

jest.mock("@/lib/database/client", () => ({
  prisma: {
    branchInventory: { findMany: jest.fn() },
    stockCountLine: { findMany: jest.fn() },
    branch: { findMany: jest.fn() },
    aor: { findMany: jest.fn() },
    reasonStatusCode: { findMany: jest.fn(async () => [{ id: "status-du", code: "DU" }]) },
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
  it("keeps the promodiser and TL counts in their own columns", async () => {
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
    expect(detailRows[0]).toHaveLength(28);
    expect(detailRows[0]?.[17]).toBe("SKU-1");
    // Promodiser count stays in P.COUNT/SIR; the later TL count fills only the TL columns.
    expect(detailRows.map((row) => [row[18], ...row.slice(22)])).toEqual([
      ["SN-1", "STK", "2026-09-01", "", "", "2026-10-01", ""],
      ["SN-2", "", "", "", "", "", ""],
    ]);
  });

  it("uses the upload button over the counter's role, and keeps the TL result after a later promodiser count", async () => {
    (prisma.branchInventory.findMany as jest.Mock).mockResolvedValue([
      inventoryRow("sn-1", "SN-1"),
    ]);
    (prisma.branch.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.aor.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.stockCountLine.findMany as jest.Mock).mockResolvedValue([
      {
        // Not Scheduled upload by someone with no TL role: still the TL column.
        serialNumberId: "sn-1",
        expectedInCount: true,
        status: "variance",
        notes: "P-COUNT: VAR",
        countedAt: new Date("2026-12-10T00:00:00.000Z"),
        countedBy: { userRoles: [] },
        session: {
          branchId: "branch-1",
          createdAt: new Date("2026-12-10T00:00:00.000Z"),
          closedAt: new Date("2026-12-10T00:00:00.000Z"),
          uploadKind: "non_scheduled",
        },
        variance: { varianceType: "missing" },
      },
      {
        // Later Scheduled upload: promodiser columns only.
        serialNumberId: "sn-1",
        expectedInCount: true,
        status: "counted",
        notes: "P-COUNT: STK",
        countedAt: new Date("2026-12-14T00:00:00.000Z"),
        countedBy: { userRoles: [{ role: { slug: "tl", deletedAt: null } }] },
        session: {
          branchId: "branch-1",
          createdAt: new Date("2026-12-14T00:00:00.000Z"),
          closedAt: new Date("2026-12-14T00:00:00.000Z"),
          uploadKind: "scheduled",
        },
        variance: null,
      },
    ]);

    const { detailRows } = await buildInventoryWorkbookRows("tenant-1");

    expect(detailRows[0]?.slice(22)).toEqual(["STK", "2026-12-14", "", "", "2026-12-10", ""]);
  });

  it("shows the counted status and who counted, and leaves unsettled or missing units blank", async () => {
    const serials = ["match", "open", "settled", "missing", "scanned"];
    (prisma.branchInventory.findMany as jest.Mock).mockResolvedValue(
      serials.map((id) => inventoryRow(id, id)),
    );
    (prisma.branch.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.aor.findMany as jest.Mock).mockResolvedValue([]);
    const date = new Date("2026-12-22T00:00:00.000Z");
    const line = (serialNumberId: string, over: object) => ({
      serialNumberId,
      expectedInCount: true,
      status: "counted",
      notes: null,
      countedAt: date,
      countedStatusCode: null,
      systemStatusCodeId: "status-du",
      countedBy: { name: "Tina Lead", email: "tl@example.com", userRoles: [] },
      session: {
        branchId: "branch-1",
        createdAt: date,
        closedAt: null,
        uploadKind: "non_scheduled",
        createdBy: { name: "Creator", email: "creator@example.com" },
        monthlySirRequest: { uploadedBy: { name: null, email: "uploader@example.com" } },
      },
      variance: null,
      ...over,
    });
    const mismatch = {
      countedStatusCode: "DU",
      notes: "IN FILE NOT IN DU",
      variance: { varianceType: "status_mismatch", description: "System STK; P-COUNT DU" },
    };
    (prisma.stockCountLine.findMany as jest.Mock).mockResolvedValue([
      line("match", { countedStatusCode: "DEF", notes: "IN FILE AND IN DEF" }),
      line("open", { ...mismatch, status: "variance" }),
      line("settled", { ...mismatch, status: "resolved" }),
      line("missing", {
        status: "resolved",
        notes: "STK NOT IN FILE",
        countedAt: null,
        countedBy: null,
        variance: { varianceType: "missing", description: null },
      }),
      line("scanned", {}),
    ]);

    const { detailRows } = await buildInventoryWorkbookRows("tenant-1");

    expect(detailRows.map((row) => [row[18], ...row.slice(22)])).toEqual([
      ["match", "", "", "", "DEF", "2026-12-22", "Tina Lead"],
      ["open", "", "", "", "", "2026-12-22", "Tina Lead"],
      ["settled", "", "", "", "DU", "2026-12-22", "Tina Lead"],
      ["missing", "", "", "", "", "2026-12-22", "uploader@example.com"],
      ["scanned", "", "", "", "DU", "2026-12-22", "Tina Lead"],
    ]);
  });
});

describe("isTeamLeadCounter", () => {
  const role = (slug: string, permissions: string[]) => ({
    role: {
      slug,
      deletedAt: null,
      rolePermissions: permissions.map((permission) => ({ permission: { slug: permission } })),
    },
  });

  it("treats free-slot uploaders as Team Leaders whatever the role is called", () => {
    expect(
      isTeamLeadCounter({ userRoles: [role("manager", ["inventory.monthly_sir.upload_slots"])] }),
    ).toBe(true);
  });

  it("treats scheduled-day uploaders as promodisers", () => {
    expect(
      isTeamLeadCounter({
        userRoles: [role("branch-staff", ["inventory.monthly_sir.upload_scheduled"])],
      }),
    ).toBe(false);
    expect(isTeamLeadCounter(null)).toBe(false);
  });
});
