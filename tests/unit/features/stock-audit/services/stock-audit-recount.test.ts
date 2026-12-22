import { stockAuditRepository } from "@/features/stock-audit/repositories/stock-audit.repository";
import { stockAuditService } from "@/features/stock-audit/services/stock-audit.service";
import { prisma } from "@/lib/database/client";

jest.mock("@/lib/database/client", () => ({
  prisma: { stockCountLine: { delete: jest.fn() } },
}));
jest.mock("@/features/audit/services/audit.service", () => ({
  auditService: { log: jest.fn() },
}));
jest.mock("@/features/stock-audit/repositories/stock-audit.repository", () => ({
  stockAuditRepository: {
    findSessionById: jest.fn(),
    findLine: jest.fn(),
    clearLineCounted: jest.fn(),
    addRecountedSerial: jest.fn(),
    updateSessionStatus: jest.fn(),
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

  it("does not store the same serial twice", async () => {
    setup(true, ["SN-1"]);
    await stockAuditService.recountLine("tenant-1", "user-1", "session-1", "line-1");
    expect(repo.clearLineCounted).toHaveBeenCalled();
    expect(repo.addRecountedSerial).not.toHaveBeenCalled();
  });
});
