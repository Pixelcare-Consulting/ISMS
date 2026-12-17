jest.mock("@/lib/auth/permissions", () => ({
  hasPermission: (permissions: string[] | undefined, permission: string) => permissions?.includes(permission) ?? false,
}));
jest.mock("@/lib/aor/scope", () => ({ getUserBranchIds: jest.fn() }));
jest.mock("@/features/branches/services/branch.service", () => ({
  branchService: { listBranches: jest.fn() },
}));
jest.mock("@/features/reports/services/sales-report.service", () => ({
  salesReportService: { listRows: jest.fn() },
}));
jest.mock("@/features/reports/services/transfer-report.service", () => ({
  transferReportService: { listRows: jest.fn() },
}));
jest.mock("@/features/reports/services/processed-orders-report.service", () => ({
  processedOrdersReportService: { listRows: jest.fn() },
}));
jest.mock("@/features/reports/services/order-summary-report.service", () => ({
  orderSummaryReportService: { listRows: jest.fn() },
}));
jest.mock("@/features/reports/services/pullout-report.service", () => ({
  pulloutReportService: { listRows: jest.fn() },
}));
jest.mock("@/features/reports/services/daily-stock-report.service", () => ({
  dailyStockReportService: { listRows: jest.fn() },
}));
jest.mock("@/features/reports/services/inventory-report.service", () => ({ buildInventoryReportRows: jest.fn() }));
jest.mock("@/features/dashboard/services/dashboard-kpi.service", () => ({
  getDashboardKpis: jest.fn(),
  getDashboardAnalytics: jest.fn(),
}));
jest.mock("@/features/stock-audit/services/stock-audit.service", () => ({
  stockAuditService: { listClosedForReport: jest.fn() },
}));
jest.mock("@/features/dashboard/services/dashboard-sales.service", () => ({ getDashboardSalesAnalytics: jest.fn() }));

import { buildInventoryReportRows } from "@/features/reports/services/inventory-report.service";
import { orderSummaryReportService } from "@/features/reports/services/order-summary-report.service";
import { pulloutReportService } from "@/features/reports/services/pullout-report.service";
import { transferReportService } from "@/features/reports/services/transfer-report.service";
import {
  DatasetAccessError,
  MAX_DATASET_ROWS,
  canAccessDataset,
  listAccessibleDatasetKeys,
  loadDataset,
} from "@/features/reporting/services/dataset-registry";
import { stockAuditService } from "@/features/stock-audit/services/stock-audit.service";
import { getUserBranchIds } from "@/lib/aor/scope";
import { branchService } from "@/features/branches/services/branch.service";

const branchIds = getUserBranchIds as jest.Mock;
const listTransfers = transferReportService.listRows as jest.Mock;
const inventoryRows = buildInventoryReportRows as jest.Mock;
const listClosed = stockAuditService.listClosedForReport as jest.Mock;

const ctx = (permissions: string[]) => ({ tenantId: "t1", userId: "u1", permissions });

describe("dataset access", () => {
  it("follows the report export permissions", () => {
    expect(canAccessDataset("transfers", ["logistics.view"])).toBe(true);
    expect(canAccessDataset("transfers", ["sales.create"])).toBe(false);
    expect(canAccessDataset("sales_lines", ["sales.create"])).toBe(true);
    expect(canAccessDataset("inventory_detail", ["inventory.view"])).toBe(true);
    expect(canAccessDataset("inventory_detail", ["logistics.view"])).toBe(false);
  });

  it("lists nothing for a user without report or dashboard permissions", () => {
    expect(listAccessibleDatasetKeys(["policies.view"])).toEqual([]);
  });

  it("refuses to load a dataset the caller cannot open", async () => {
    await expect(loadDataset("transfers", ctx(["policies.view"]), {})).rejects.toBeInstanceOf(DatasetAccessError);
    expect(listTransfers).not.toHaveBeenCalled();
  });
});

describe("dataset branch scope", () => {
  it("passes the caller's AOR, with no AOR meaning an empty list like the exports", async () => {
    branchIds.mockResolvedValue(null);
    listTransfers.mockResolvedValue([]);
    await loadDataset("transfers", ctx(["reports.view"]), { from: "2026-10-01", to: "2026-10-19" });
    expect(listTransfers).toHaveBeenCalledWith("t1", {
      from: new Date("2026-10-01T00:00:00.000Z"),
      to: new Date("2026-10-19T23:59:59.999Z"),
      branchIds: [],
    });
  });

  it("lifts the branch limit for branch managers and approvers", async () => {
    branchIds.mockResolvedValue(["b1"]);
    listTransfers.mockResolvedValue([]);
    await loadDataset("transfers", ctx(["reports.view", "branches.manage"]), {});
    expect(listTransfers).toHaveBeenCalledWith("t1", expect.objectContaining({ branchIds: undefined }));
  });

  it("keeps the inventory report's all-branches fallback when there's no AOR", async () => {
    branchIds.mockResolvedValue(null);
    inventoryRows.mockResolvedValue({ summaryRows: [], detailRows: [] });
    await loadDataset("inventory_summary", ctx(["inventory.view"]), {});
    expect(inventoryRows).toHaveBeenCalledWith("t1", expect.objectContaining({ branchIds: undefined }));
  });

  it("rejects a branch outside the caller's AOR", async () => {
    branchIds.mockResolvedValue(["b1"]);
    await expect(loadDataset("transfers", ctx(["reports.view"]), { branchId: "b2" })).rejects.toThrow(
      "Dealer or branch is outside your assigned area",
    );
  });

  it("narrows to a dealer's branches inside the AOR, and refuses a dealer outside it", async () => {
    branchIds.mockResolvedValue(["b1", "b2"]);
    (branchService.listBranches as jest.Mock).mockResolvedValue([
      { id: "b1", dealer: { id: "d1" } },
      { id: "b2", dealer: { id: "d2" } },
      { id: "b3", dealer: { id: "d1" } },
    ]);
    listTransfers.mockResolvedValue([]);
    await loadDataset("transfers", ctx(["reports.view"]), { dealerId: "d1" });
    expect(listTransfers).toHaveBeenCalledWith("t1", expect.objectContaining({ branchIds: ["b1"] }));
    await expect(loadDataset("transfers", ctx(["reports.view"]), { dealerId: "d9" })).rejects.toBeInstanceOf(
      DatasetAccessError,
    );
  });

  it("narrows to a branch inside the AOR", async () => {
    branchIds.mockResolvedValue(["b1", "b2"]);
    listTransfers.mockResolvedValue([]);
    await loadDataset("transfers", ctx(["reports.view"]), { branchId: "b2" });
    expect(listTransfers).toHaveBeenCalledWith("t1", expect.objectContaining({ branchIds: ["b2"] }));
  });
});

describe("Order summary dataset", () => {
  const listOrderSummary = orderSummaryReportService.listRows as jest.Mock;

  it("reads whole Manila days and maps status groups to order statuses", async () => {
    branchIds.mockResolvedValue(["b1"]);
    listOrderSummary.mockResolvedValue([]);
    await loadDataset("order_summary", ctx(["reports.view"]), {
      from: "2026-10-30",
      to: "2026-10-31",
      orderStatuses: ["PENDING", "REJECTED"],
    });
    expect(listOrderSummary).toHaveBeenCalledWith("t1", {
      // 2026-10-30 00:00 to 2026-10-31 23:59:59.999 in Manila (UTC+8).
      from: new Date("2026-10-29T16:00:00.000Z"),
      to: new Date("2026-10-31T15:59:59.999Z"),
      statuses: ["pending_ps", "pending_tl", "pending_sp", "pending_logistics", "rejected"],
      branchIds: ["b1"],
    });
  });

  it("lists every non-draft status when none is picked", async () => {
    branchIds.mockResolvedValue(["b1"]);
    listOrderSummary.mockResolvedValue([]);
    await loadDataset("order_summary", ctx(["reports.view"]), { from: "2026-10-30" });
    expect(listOrderSummary).toHaveBeenCalledWith(
      "t1",
      expect.objectContaining({
        to: new Date("2026-10-30T15:59:59.999Z"),
        statuses: expect.not.arrayContaining(["draft"]),
      }),
    );
    expect(listOrderSummary.mock.calls[0][1].statuses).toHaveLength(7);
  });
});

describe("pull-outs dataset", () => {
  const listPullouts = pulloutReportService.listRows as jest.Mock;

  it("opens with the reports or Pull-outs checkbox only", () => {
    expect(canAccessDataset("pullouts", ["reports.view"])).toBe(true);
    expect(canAccessDataset("pullouts", ["pullouts.view"])).toBe(true);
    expect(canAccessDataset("pullouts", ["logistics.view"])).toBe(false);
  });

  it("passes Manila days and every filter through", async () => {
    branchIds.mockResolvedValue(["b1", "b2"]);
    listPullouts.mockResolvedValue([]);
    await loadDataset("pullouts", ctx(["pullouts.view"]), {
      from: "2026-12-02",
      pulloutStatuses: ["IN_TRANSIT"],
      branchId: "b2",
      pulloutConditions: ["DEF"],
      pulloutReasonIds: ["r1"],
      pulloutSapStatus: "NOT_IN_SAP",
    });
    expect(listPullouts).toHaveBeenCalledWith("t1", {
      from: new Date("2026-12-01T16:00:00.000Z"),
      to: new Date("2026-12-02T15:59:59.999Z"),
      statusGroups: ["IN_TRANSIT"],
      branchIds: ["b2"],
      conditions: ["DEF"],
      reasonCodeIds: ["r1"],
      sapStatus: "NOT_IN_SAP",
    });
  });

  it("lists every status when none is picked", async () => {
    branchIds.mockResolvedValue(["b1"]);
    listPullouts.mockResolvedValue([]);
    await loadDataset("pullouts", ctx(["reports.view"]), { from: "2026-12-02", to: "2026-12-02" });
    expect(listPullouts.mock.calls[0][1].statusGroups).toEqual([
      "PENDING_TL",
      "FOR_PULLOUT",
      "IN_TRANSIT",
      "PULLED_OUT",
      "CANCELLED",
    ]);
  });
});

describe("P-Count sessions dataset", () => {
  it("uses the P-Count page's own unrestricted rule and fetches one large page", async () => {
    listClosed.mockResolvedValue({
      items: [
        {
          closedAt: new Date("2026-10-06T08:00:00Z"),
          sessionNo: "CNT-1",
          branch: { name: "Branch A", sapCode: "A001" },
          createdAt: new Date("2026-10-06T01:30:00Z"),
          createdBy: { name: null, email: "x@y.z" },
          createdByRole: "Promodiser",
          lineCount: 3,
          countedCount: 2,
          varianceCount: 1,
        },
      ],
    });
    const { rows } = await loadDataset("pcount_sessions", ctx(["inventory.view", "master_data.manage"]), {});
    expect(listClosed).toHaveBeenCalledWith("t1", "u1", true, expect.objectContaining({ page: 1, limit: MAX_DATASET_ROWS + 1 }));
    expect(rows[0]).toEqual({
      closedAt: "2026-10-06",
      sessionNo: "CNT-1",
      branch: "Branch A",
      branchSapCode: "A001",
      pcountDateTime: expect.stringContaining("2026-10-06"),
      createdBy: "x@y.z",
      createdByRole: "Promodiser",
      lineCount: 3,
      countedCount: 2,
      varianceCount: 1,
    });
  });
});

describe("dataset shaping", () => {
  it("caps rows and flags truncation", async () => {
    branchIds.mockResolvedValue(["b1"]);
    listTransfers.mockResolvedValue(
      Array.from({ length: MAX_DATASET_ROWS + 5 }, (_, i) => ({ transferNo: `T${i}`, date: "2026-10-01" })),
    );
    const result = await loadDataset("transfers", ctx(["reports.view"]), {});
    expect(result.rows).toHaveLength(MAX_DATASET_ROWS);
    expect(result.truncated).toBe(true);
  });

  it("maps positional inventory rows to named columns and blanks empty dates", async () => {
    branchIds.mockResolvedValue(["b1"]);
    inventoryRows.mockResolvedValue({
      summaryRows: [],
      detailRows: [["Dealer", "Branch", "", "", "", "", "", "SN1", "SKU1", "Model", "Stock", "", "", 4, ""]],
    });
    const { rows } = await loadDataset("inventory_detail", ctx(["inventory.view"]), {});
    expect(rows[0]).toMatchObject({ dealer: "Dealer", serialNo: "SN1", agingDays: 4, drDate: null });
    expect(inventoryRows).toHaveBeenCalledWith("t1", expect.objectContaining({ statusCodes: ["STK"] }));
  });
});
