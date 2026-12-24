import { stockAuditRepository } from "@/features/stock-audit/repositories/stock-audit.repository";
import { stockAuditService } from "@/features/stock-audit/services/stock-audit.service";
import { prisma } from "@/lib/database/client";

jest.mock("@/lib/database/client", () => ({
  prisma: { stockCountLine: { delete: jest.fn() } },
}));
jest.mock("@/features/audit/services/audit.service", () => ({
  auditService: { log: jest.fn() },
}));
jest.mock("@/features/reason-status/repositories/reason-status.repository", () => ({
  reasonStatusRepository: {
    findCodeId: jest.fn(async (_tenant: string, _group: string, code: string) => ({ id: code, code })),
  },
}));
jest.mock("@/features/stock-audit/repositories/stock-audit.repository", () => ({
  stockAuditRepository: {
    findSessionById: jest.fn(),
    findLine: jest.fn(),
    clearLineCounted: jest.fn(),
    findStatusCode: jest.fn(async () => "STK"),
    addRecountedSerial: jest.fn(),
    updateSessionStatus: jest.fn(),
    deleteVariance: jest.fn(),
  },
}));

const repo = stockAuditRepository as jest.Mocked<typeof stockAuditRepository>;

function setup(expectedInCount: boolean, recountedSerialNos: string[]) {
  repo.findSessionById.mockResolvedValue({
    id: "session-1",
    sessionNo: "PC-1",
    status: "in_progress",
    recountedSerialNos,
  } as never);
  repo.findLine.mockResolvedValue({
    id: "line-1",
    expectedInCount,
    status: "counted",
    countedStatusCode: "STK",
    variance: null,
    notes: null,
    systemStatusCodeId: "id-stk",
    recountedFromRemark: null,
    recountedFromStatus: null,
    serialNumber: { id: "s1", serialNo: "SN-1" },
  } as never);
}

describe("recountLine", () => {
  beforeEach(() => jest.clearAllMocks());

  it("remembers the recounted serial, even when a surplus line is deleted", async () => {
    setup(false, []);
    await stockAuditService.recountLine("tenant-1", "user-1", "session-1", "line-1");
    expect(prisma.stockCountLine.delete).toHaveBeenCalled();
    expect(repo.addRecountedSerial).toHaveBeenCalledWith("tenant-1", "session-1", "SN-1");
  });

  it("keeps the remark and system status from before the first recount only", async () => {
    setup(true, []);
    const line = {
      id: "line-1",
      expectedInCount: true,
      status: "variance",
      countedStatusCode: "DU",
      notes: "IN FILE NOT IN DU",
      systemStatusCodeId: "id-stk",
      recountedFromRemark: null,
      recountedFromStatus: null,
      variance: {
        id: "v1",
        varianceType: "status_mismatch",
        status: "open",
        description: "System STK; P-COUNT DU",
      },
      serialNumber: { id: "s1", serialNo: "SN-1" },
    };
    repo.findLine.mockResolvedValueOnce(line as never);
    await stockAuditService.recountLine("tenant-1", "user-1", "session-1", "line-1", "DU");
    expect(repo.clearLineCounted).toHaveBeenLastCalledWith("line-1", "DU", {
      recountedFromRemark: "IN FILE NOT IN DU",
      recountedFromStatus: "STK",
    });

    repo.findLine.mockResolvedValueOnce({ ...line, recountedFromRemark: "IN FILE NOT IN DU" } as never);
    await stockAuditService.recountLine("tenant-1", "user-1", "session-1", "line-1", "DU");
    expect(repo.clearLineCounted).toHaveBeenLastCalledWith("line-1", "DU", undefined);
  });

  it("moves investigation notes to the line, since the recount deletes the variance", async () => {
    setup(true, ["SN-1"]);
    const line = {
      id: "line-1",
      expectedInCount: true,
      status: "variance",
      countedStatusCode: "DU",
      notes: "IN FILE NOT IN DU",
      systemStatusCodeId: "id-stk",
      recountedFromRemark: null as string | null,
      recountedFromStatus: null as string | null,
      variance: {
        id: "v1",
        varianceType: "status_mismatch",
        status: "investigating",
        description: "System STK; P-COUNT DU",
        investigationNotes: "asked the promodiser",
      },
      serialNumber: { id: "s1", serialNo: "SN-1" },
    };
    repo.findLine.mockResolvedValueOnce(line as never);
    await stockAuditService.recountLine("tenant-1", "user-1", "session-1", "line-1", "DU");
    const first = "IN FILE NOT IN DU (notes: asked the promodiser)";
    expect(repo.clearLineCounted).toHaveBeenLastCalledWith("line-1", "DU", {
      recountedFromRemark: first,
      recountedFromStatus: "STK",
    });

    repo.findLine.mockResolvedValueOnce({
      ...line,
      recountedFromRemark: first,
      recountedFromStatus: "STK",
      variance: { ...line.variance, investigationNotes: "second check" },
    } as never);
    await stockAuditService.recountLine("tenant-1", "user-1", "session-1", "line-1", "DU");
    expect(repo.clearLineCounted).toHaveBeenLastCalledWith("line-1", "DU", {
      recountedFromRemark: `${first} (notes: second check)`,
      recountedFromStatus: "STK",
    });
  });

  it("saves a new P-Count status for a status mismatch, and asks for one when it is left out", async () => {
    setup(true, []);
    repo.findLine.mockResolvedValue({
      id: "line-1",
      expectedInCount: true,
      status: "variance",
      countedStatusCode: "DEF",
      notes: "IN FILE NOT IN DEF",
      systemStatusCodeId: "id-stk",
      recountedFromRemark: null,
      recountedFromStatus: null,
      variance: {
        id: "v1",
        varianceType: "status_mismatch",
        status: "open",
        description: "System STK; P-COUNT DEF",
      },
      serialNumber: { id: "s1", serialNo: "SN-1" },
    } as never);
    await expect(
      stockAuditService.recountLine("tenant-1", "user-1", "session-1", "line-1"),
    ).rejects.toThrow("Choose an inventory status");
    expect(repo.deleteVariance).not.toHaveBeenCalled();

    await stockAuditService.recountLine("tenant-1", "user-1", "session-1", "line-1", "STK");
    expect(repo.clearLineCounted).toHaveBeenCalledWith("line-1", "STK", {
      recountedFromRemark: "IN FILE NOT IN DEF",
      recountedFromStatus: "STK",
    });
  });

  it("does not store the same serial twice", async () => {
    setup(true, ["SN-1"]);
    await stockAuditService.recountLine("tenant-1", "user-1", "session-1", "line-1");
    expect(repo.clearLineCounted).toHaveBeenCalled();
    expect(repo.addRecountedSerial).not.toHaveBeenCalled();
  });
});
