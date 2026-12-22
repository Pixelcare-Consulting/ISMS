const mockBranchInventory = {
  findMany: jest.fn(),
  deleteMany: jest.fn(),
  updateMany: jest.fn(),
  update: jest.fn(),
  create: jest.fn(),
};
const mockSerialHistory = { create: jest.fn(), createMany: jest.fn() };
const mockLineUpdateMany = jest.fn((args: unknown) => ({ op: "lines", args }));
const mockVarianceUpdateMany = jest.fn((args: unknown) => ({ op: "variances", args }));
const mockTransaction = jest.fn(async (ops: unknown) => ops);
const mockLog = jest.fn();
const mockLogMany = jest.fn();
const mockUpdateSessionStatus = jest.fn(async () => ({}));
const mockFindVariances = jest.fn();

const line = {
  id: "l1",
  serialNumberId: "sn1",
  countedStatusCode: null as string | null,
  serialNumber: { id: "sn1", serialNo: "43STW101L022504396" },
};

jest.mock("@/lib/database/client", () => ({
  prisma: {
    $transaction: (ops: unknown) => mockTransaction(ops),
    get branchInventory() {
      return mockBranchInventory;
    },
    get serialNumberHistory() {
      return mockSerialHistory;
    },
    stockCountLine: { updateMany: (args: unknown) => mockLineUpdateMany(args) },
    stockVariance: { updateMany: (args: unknown) => mockVarianceUpdateMany(args) },
  },
}));
jest.mock("@/features/audit/services/audit.service", () => ({
  auditService: {
    log: (...args: unknown[]) => mockLog(...args),
    logMany: (...args: unknown[]) => mockLogMany(...args),
  },
}));
jest.mock("@/features/aors/services/aor.service", () => ({ aorService: {} }));
jest.mock("@/features/reason-status/repositories/reason-status.repository", () => ({
  reasonStatusRepository: { findCodeId: jest.fn() },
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
    updateSessionStatus: (...args: unknown[]) => mockUpdateSessionStatus(...(args as [])),
  },
}));

import { stockAuditService } from "@/features/stock-audit/services/stock-audit.service";

function expectInventoryUntouched() {
  for (const fn of Object.values(mockBranchInventory)) {
    expect(fn).not.toHaveBeenCalled();
  }
  expect(mockSerialHistory.create).not.toHaveBeenCalled();
  expect(mockSerialHistory.createMany).not.toHaveBeenCalled();
}

describe("Post differences never changes inventory", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each([
    ["missing", null],
    ["surplus", "STK"],
    ["status_mismatch", "STK"],
  ])("leaves the unit's status alone on a %s variance", async (varianceType, counted) => {
    mockFindVariances.mockResolvedValue([
      { id: "v1", varianceType, line: { ...line, countedStatusCode: counted } },
    ]);

    const result = await stockAuditService.postDifferences("t1", "u1", "s1");

    expectInventoryUntouched();
    expect(result.postedCount).toBe(1);
  });

  it("closes the variances and resolves their lines", async () => {
    mockFindVariances.mockResolvedValue([
      { id: "v1", varianceType: "missing", line },
      { id: "v2", varianceType: "surplus", line: { ...line, id: "l2" } },
    ]);

    await stockAuditService.postDifferences("t1", "u1", "s1");

    expect(mockLineUpdateMany).toHaveBeenCalledWith({
      where: { id: { in: ["l1", "l2"] } },
      data: { status: "resolved" },
    });
    expect(mockVarianceUpdateMany).toHaveBeenCalledWith({
      where: { id: { in: ["v1", "v2"] }, tenantId: "t1" },
      data: expect.objectContaining({ status: "closed", adjustmentRequestedById: "u1" }),
    });
    expect(mockUpdateSessionStatus).toHaveBeenLastCalledWith("t1", "s1", "counting_complete");
    expect(mockLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "stock_count.differences_posted",
        metadata: expect.objectContaining({ postedCount: 2, inventoryChanged: false }),
      }),
    );
    expect(mockLogMany).not.toHaveBeenCalled();
  });

  it("only marks the count ready to close when nothing is left to post", async () => {
    mockFindVariances.mockResolvedValue([]);

    const result = await stockAuditService.postDifferences("t1", "u1", "s1");

    expect(result.postedCount).toBe(0);
    expect(mockTransaction).not.toHaveBeenCalled();
    expectInventoryUntouched();
  });
});
