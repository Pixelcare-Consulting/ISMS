jest.mock("@/lib/database/client", () => ({
  prisma: {
    branch: { findFirst: jest.fn() },
    stockCountLine: {
      findMany: jest.fn(),
      update: jest.fn(),
      create: jest.fn(),
      createMany: jest.fn(),
    },
    branchInventory: { findMany: jest.fn() },
    stockCountSession: { findFirst: jest.fn(), update: jest.fn() },
    serialNumber: { findMany: jest.fn() },
    stockVariance: { create: jest.fn() },
    $transaction: jest.fn(),
  },
}));
jest.mock("@/features/aors/services/aor.service", () => ({
  aorService: { getBranchIdsForUser: jest.fn() },
}));
jest.mock("@/features/audit/services/audit.service", () => ({
  auditService: { log: jest.fn() },
}));
jest.mock("@/features/monthly-sir/repositories/monthly-sir.repository", () => ({
  monthlySirRepository: { findById: jest.fn(), markUploaded: jest.fn() },
}));
jest.mock("@/features/stock-audit/services/stock-audit.service", () => ({
  stockAuditService: {
    recordCount: jest.fn(),
    scanSerial: jest.fn(),
    completeCounting: jest.fn(),
  },
}));
jest.mock("@/features/reason-status/services/reason-status.service", () => ({
  reasonStatusService: {
    listActiveCodes: jest.fn(),
  },
}));
jest.mock("@/features/monthly-sir/services/monthly-sir.workbook", () => ({
  buildMonthlySirBlankTemplate: jest.fn(),
  buildMonthlySirTemplate: jest.fn(),
  buildMonthlySirVarianceWorkbook: jest.fn(),
  parseMonthlySirUpload: jest.fn(),
}));

import { prisma } from "@/lib/database/client";
import { aorService } from "@/features/aors/services/aor.service";
import { auditService } from "@/features/audit/services/audit.service";
import { monthlySirRepository } from "@/features/monthly-sir/repositories/monthly-sir.repository";
import { monthlySirService } from "@/features/monthly-sir/services/monthly-sir.service";
import { parseMonthlySirUpload } from "@/features/monthly-sir/services/monthly-sir.workbook";
import { reasonStatusService } from "@/features/reason-status/services/reason-status.service";
import { stockAuditService } from "@/features/stock-audit/services/stock-audit.service";

describe("monthlySirService.previewUpload", () => {
  beforeEach(() => {
    (prisma.branch.findFirst as jest.Mock).mockResolvedValue({ id: "branch-1" });
    (monthlySirRepository.findById as jest.Mock).mockResolvedValue({
      id: "req-1",
      branchId: "branch-1",
      status: "approved",
      stockCountSessionId: "sess-1",
      stockCountSession: { status: "in_progress" },
    });
    (parseMonthlySirUpload as jest.Mock).mockResolvedValue([
      { rowNumber: 2, serialNo: "KNOWN", pcount: "STK" },
      { rowNumber: 3, serialNo: "NOT-IN-SYSTEM", pcount: "DU" },
      { rowNumber: 4, serialNo: "DEFECT", pcount: "DEF" },
      { rowNumber: 5, serialNo: "SOLD", pcount: "SLD" },
      { rowNumber: 6, serialNo: "MOVE", pcount: "For Transfer" },
      { rowNumber: 7, serialNo: "BAD", pcount: "VAR" },
    ]);
    (reasonStatusService.listActiveCodes as jest.Mock).mockResolvedValue(
      ["DIT", "STK", "DU", "SLD", "OFS", "RSV", "DEF", "FPO", "FW", "FTR", "PO", "ODRF"].map(
        (code) => ({ code }),
      ),
    );
  });

  it("accepts inventory statuses including sold and For Transfer, and rejects unknown codes", async () => {
    const preview = await monthlySirService.previewUpload({
      tenantId: "tenant-1",
      userId: "user-1",
      requestId: "req-1",
      kind: "non_scheduled",
      unrestricted: true,
      permissions: ["inventory.view", "inventory.monthly_sir.upload_slots"],
      file: Buffer.from("xlsx"),
    });

    expect(preview.invalidSerials).toEqual([]);
    expect(preview.invalidStatuses).toEqual(["VAR (row 7)"]);
    expect(preview.rowCount).toBe(6);
    expect(preview.counts).toEqual(
      expect.arrayContaining([
        { status: "SLD", count: 1 },
        { status: "FTR", count: 1 },
      ]),
    );
  });
});

describe("monthlySirService.applyUpload", () => {
  const caller = {
    tenantId: "tenant-1",
    userId: "user-1",
    requestId: "req-1",
    kind: "non_scheduled" as const,
    unrestricted: true,
    permissions: ["inventory.view", "inventory.monthly_sir.upload_slots"],
    file: Buffer.from("xlsx"),
  };

  beforeEach(() => {
    (prisma.branch.findFirst as jest.Mock).mockResolvedValue({ id: "branch-1" });
    (monthlySirRepository.findById as jest.Mock).mockResolvedValue({
      id: "req-1",
      branchId: "branch-1",
      status: "approved",
      stockCountSessionId: "sess-1",
      stockCountSession: { status: "in_progress" },
    });
    (monthlySirRepository.markUploaded as jest.Mock).mockResolvedValue(undefined);
    (reasonStatusService.listActiveCodes as jest.Mock).mockResolvedValue(
      ["DIT", "STK", "DU", "SLD", "OFS", "RSV", "DEF"].map((code) => ({ code })),
    );
    (parseMonthlySirUpload as jest.Mock).mockResolvedValue([
      { rowNumber: 4, serialNo: "MATCH", pcount: "STK" },
      { rowNumber: 5, serialNo: "DIFF", pcount: "DEF" },
      { rowNumber: 6, serialNo: "ATBRANCH", pcount: "RSV" },
      { rowNumber: 7, serialNo: "MOVE", pcount: "DU" },
      { rowNumber: 8, serialNo: "GHOST", pcount: "SLD" },
    ]);
    (prisma.stockCountLine.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.stockCountLine.update as jest.Mock).mockResolvedValue({});
    (prisma.stockCountLine.create as jest.Mock).mockResolvedValue({ id: "line-at" });
    (prisma.stockVariance.create as jest.Mock).mockResolvedValue({ id: "variance-1" });
    (prisma.$transaction as jest.Mock).mockImplementation((ops: Promise<unknown>[]) =>
      Promise.all(ops),
    );
    (prisma.stockCountSession.findFirst as jest.Mock).mockResolvedValue({
      id: "sess-1",
      branchId: "branch-1",
      lines: [
        {
          id: "line-match",
          status: "pending",
          expectedInCount: true,
          serialNumber: { serialNo: "MATCH" },
          branchInventory: { branchId: "branch-1", statusCode: { code: "STK" } },
        },
        {
          id: "line-diff",
          status: "pending",
          expectedInCount: true,
          serialNumber: { serialNo: "DIFF" },
          branchInventory: { branchId: "branch-1", statusCode: { code: "STK" } },
        },
        {
          id: "line-missing",
          status: "pending",
          expectedInCount: true,
          serialNumber: { serialNo: "ABSENT" },
          branchInventory: { branchId: "branch-1", statusCode: { code: "RSV" } },
        },
      ],
    });
    (prisma.serialNumber.findMany as jest.Mock).mockResolvedValue([
      { id: "sn-match", serialNo: "MATCH", modelId: "model-1" },
      { id: "sn-diff", serialNo: "DIFF", modelId: "model-1" },
      { id: "sn-at", serialNo: "ATBRANCH", modelId: "model-2" },
      { id: "sn-move", serialNo: "MOVE", modelId: "model-3" },
    ]);
    (prisma.branchInventory.findMany as jest.Mock).mockImplementation(
      async (args: { where?: { serialNumberId?: unknown } }) => {
        if (!args.where?.serialNumberId) return [];
        return [
          {
            id: "inv-at",
            branchId: "branch-1",
            serialNumberId: "sn-at",
            statusCodeId: "status-stk",
            statusCode: { code: "STK" },
          },
        ];
      },
    );
    (stockAuditService.recordCount as jest.Mock).mockResolvedValue(undefined);
    (stockAuditService.scanSerial as jest.Mock).mockResolvedValue({
      kind: "surplus",
      lineId: "line-move",
      serialNo: "MOVE",
    });
    (stockAuditService.completeCounting as jest.Mock).mockResolvedValue(undefined);
    (auditService.log as jest.Mock).mockResolvedValue(undefined);
  });

  it("stores the uploaded status on matched, mismatch, surplus, and unknown serials", async () => {
    await monthlySirService.applyUpload(caller);

    expect(prisma.stockCountLine.update).toHaveBeenCalledWith({
      where: { id: "line-match" },
      data: { notes: "IN FILE AND IN STK", countedStatusCode: "STK" },
    });
    expect(prisma.stockCountLine.update).toHaveBeenCalledWith({
      where: { id: "line-diff" },
      data: { notes: "IN FILE NOT IN DEF", countedStatusCode: "DEF" },
    });
    expect(prisma.stockCountLine.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        serialNumberId: "sn-at",
        status: "variance",
        countedStatusCode: "RSV",
      }),
    });
    expect(prisma.stockCountLine.update).toHaveBeenCalledWith({
      where: { id: "line-move" },
      data: { notes: "IN FILE NOT IN DU", countedStatusCode: "DU" },
    });
    expect(prisma.stockVariance.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        varianceType: "surplus",
        description: "Unexpected serial found during physical count (GHOST) P-COUNT: SLD",
      }),
    });
    expect(prisma.stockCountLine.update).toHaveBeenCalledWith({
      where: { id: "line-missing" },
      data: { notes: "RSV NOT IN FILE" },
    });
  });

  it("keeps a reserved unit RSV, with no variance, when the file lists another status", async () => {
    (prisma.stockVariance.create as jest.Mock).mockClear();
    (parseMonthlySirUpload as jest.Mock).mockResolvedValue([
      { rowNumber: 4, serialNo: "ABSENT", pcount: "DEF" },
    ]);
    const result = await monthlySirService.applyUpload(caller);

    expect(prisma.stockCountLine.update).toHaveBeenCalledWith({
      where: { id: "line-missing" },
      data: { notes: "RSV", countedStatusCode: "DEF" },
    });
    expect(prisma.stockVariance.create).not.toHaveBeenCalled();
    expect(result.statusMismatch).toBe(0);
  });

  it("does not list sold or pulled-out units in the count", async () => {
    await monthlySirService.applyUpload(caller);
    expect(prisma.branchInventory.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: "tenant-1",
          branchId: "branch-1",
          statusCode: { code: { notIn: ["OFS", "SLD", "PO", "FPO"] } },
        },
      }),
    );
  });

  it("saves which upload button filled the session", async () => {
    await monthlySirService.applyUpload(caller);

    expect(prisma.stockCountSession.update).toHaveBeenCalledWith({
      where: { id: "sess-1" },
      data: { uploadKind: "non_scheduled" },
    });
  });

  it("refuses the Scheduled upload for a Team Leader without scheduled days", async () => {
    (aorService.getBranchIdsForUser as jest.Mock).mockResolvedValue(["branch-1"]);
    await expect(
      monthlySirService.applyUpload({
        ...caller,
        kind: "scheduled",
        unrestricted: false,
      }),
    ).rejects.toThrow("You cannot use the Scheduled P-COUNT upload");
    expect(prisma.stockCountSession.update).not.toHaveBeenCalled();
  });
});
