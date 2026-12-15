const mockTx = {
  branchInventory: {
    findMany: jest.fn(),
    deleteMany: jest.fn(),
    updateMany: jest.fn(),
    update: jest.fn(),
    create: jest.fn(),
  },
  serialNumberHistory: { create: jest.fn() },
  stockCountLine: { update: jest.fn() },
};
const mockLog = jest.fn();
const mockLogMany = jest.fn();
const mockFindCodeId = jest.fn();
const missingVariance = {
  id: "v1",
  varianceType: "missing",
  line: {
    id: "l1",
    serialNumberId: "sn1",
    countedStatusCode: null as string | null,
    serialNumber: { id: "sn1", serialNo: "43STW101L022504396" },
  },
};
const mockFindVariances = jest.fn();

jest.mock("@/lib/database/client", () => ({
  prisma: {
    $transaction: jest.fn(async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx)),
    stockVariance: { updateMany: jest.fn(async () => ({ count: 1 })) },
  },
}));
jest.mock("@/features/audit/services/audit.service", () => ({
  auditService: {
    log: (...args: unknown[]) => mockLog(...args),
    logMany: (...args: unknown[]) => mockLogMany(...args),
  },
}));
jest.mock("@/features/inventory/services/serial-placement", () => ({
  assertExclusivePlacement: jest.fn(),
  loadCurrentPlacements: jest.fn(async () => []),
  lockSerialNumbers: jest.fn(async () => undefined),
}));
jest.mock("@/features/aors/services/aor.service", () => ({ aorService: {} }));
jest.mock("@/features/reason-status/repositories/reason-status.repository", () => ({
  reasonStatusRepository: {
    findCodeId: (...args: unknown[]) => mockFindCodeId(...args),
  },
}));
jest.mock("@/features/stock-audit/repositories/stock-audit.repository", () => ({
  stockAuditRepository: {
    findSessionById: jest.fn(async () => ({
      id: "s1",
      sessionNo: "CNT-1",
      status: "variances_under_investigation",
      branchId: "main",
      branch: { name: "Main Branch" },
    })),
    findVariancesForPosting: (...args: unknown[]) => mockFindVariances(...args),
    updateSessionStatus: jest.fn(async () => ({})),
  },
}));

import { stockAuditService } from "@/features/stock-audit/services/stock-audit.service";

describe("Post differences on a Missing variance", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFindCodeId.mockImplementation(
      async (_tenantId: string, _category: string, code: string) => ({
        id: `${code.toLowerCase()}-id`,
      }),
    );
    mockFindVariances.mockResolvedValue([missingVariance]);
    mockTx.branchInventory.findMany.mockResolvedValue([{ id: "inv1" }]);
    mockTx.branchInventory.updateMany.mockResolvedValue({ count: 1 });
  });

  it("keeps the unit at the branch and changes STK to MIS", async () => {
    await stockAuditService.postDifferences("t1", "u1", "s1");

    expect(mockTx.branchInventory.deleteMany).not.toHaveBeenCalled();
    expect(mockTx.branchInventory.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["inv1"] }, tenantId: "t1" },
      data: expect.objectContaining({ statusCodeId: "mis-id", updatedById: "u1" }),
    });
  });

  it("leaves a serial history row and an audit entry for the flagged unit", async () => {
    await stockAuditService.postDifferences("t1", "u1", "s1");

    expect(mockTx.serialNumberHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        serialNumberId: "sn1",
        txnType: "pcount",
        status: "MIS",
        createdById: "u1",
      }),
    });
    expect(mockLogMany).toHaveBeenCalledWith([
      expect.objectContaining({
        action: "stock_count.missing_unit_flagged",
        entityType: "SerialNumber",
        entityId: "sn1",
        metadata: expect.objectContaining({
          serialNo: "43STW101L022504396",
          branchId: "main",
          previousStatus: "STK",
          newStatus: "MIS",
        }),
      }),
    ]);
  });

  it("changes nothing when the unit is no longer STK at the branch", async () => {
    mockTx.branchInventory.findMany.mockResolvedValue([]);
    await stockAuditService.postDifferences("t1", "u1", "s1");

    expect(mockTx.branchInventory.updateMany).not.toHaveBeenCalled();
    expect(mockTx.serialNumberHistory.create).not.toHaveBeenCalled();
    expect(mockLogMany).not.toHaveBeenCalled();
  });

  it("refuses to post when the MIS status is not set up", async () => {
    mockFindCodeId.mockImplementation(
      async (_tenantId: string, _category: string, code: string) =>
        code === "STK" ? { id: "stk-id" } : null,
    );

    await expect(stockAuditService.postDifferences("t1", "u1", "s1")).rejects.toThrow(
      "MIS inventory status code is not configured",
    );
    expect(mockTx.branchInventory.updateMany).not.toHaveBeenCalled();
  });

  it("puts a MIS unit back to STK when a later count finds it as STK", async () => {
    mockFindVariances.mockResolvedValue([
      {
        ...missingVariance,
        id: "v2",
        varianceType: "status_mismatch",
        line: { ...missingVariance.line, countedStatusCode: "STK" },
      },
    ]);

    await stockAuditService.postDifferences("t1", "u1", "s1");

    expect(mockTx.branchInventory.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ statusCodeId: "mis-id" }),
      }),
    );
    expect(mockTx.branchInventory.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["inv1"] }, tenantId: "t1" },
      data: expect.objectContaining({ statusCodeId: "stk-id" }),
    });
    expect(mockLogMany).toHaveBeenCalledWith([
      expect.objectContaining({
        action: "stock_count.missing_unit_restored",
        metadata: expect.objectContaining({ previousStatus: "MIS", newStatus: "STK" }),
      }),
    ]);
  });
});
