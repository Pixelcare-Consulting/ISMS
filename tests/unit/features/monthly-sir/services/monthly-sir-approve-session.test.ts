jest.mock("@/lib/database/client", () => ({
  prisma: {
    branch: { findFirst: jest.fn() },
    stockCountLine: { findMany: jest.fn(), createMany: jest.fn() },
    branchInventory: { findMany: jest.fn() },
  },
}));
jest.mock("@/features/aors/services/aor.service", () => ({
  aorService: { getBranchIdsForUser: jest.fn() },
}));
jest.mock("@/features/audit/services/audit.service", () => ({
  auditService: { log: jest.fn() },
}));
jest.mock("@/features/monthly-sir/repositories/monthly-sir.repository", () => ({
  monthlySirRepository: {
    findById: jest.fn(),
    countApprovedByRequester: jest.fn(),
    claimForReview: jest.fn(),
    finishApproval: jest.fn(),
    finishRejection: jest.fn(),
    releaseReviewClaim: jest.fn(),
  },
}));
jest.mock("@/features/stock-audit/services/stock-audit.service", () => ({
  stockAuditService: {
    createSession: jest.fn(),
    startCounting: jest.fn(),
    ensureExpectedLinesFromStk: jest.fn(),
  },
}));
jest.mock("@/features/monthly-sir/services/monthly-sir.workbook", () => ({
  buildMonthlySirTemplate: jest.fn(),
  buildMonthlySirVarianceWorkbook: jest.fn(),
  parseMonthlySirUpload: jest.fn(),
}));

import { prisma } from "@/lib/database/client";
import { auditService } from "@/features/audit/services/audit.service";
import { monthlySirRepository } from "@/features/monthly-sir/repositories/monthly-sir.repository";
import { monthlySirService } from "@/features/monthly-sir/services/monthly-sir.service";
import { stockAuditService } from "@/features/stock-audit/services/stock-audit.service";

describe("monthlySirService.review approve → session link", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.branch.findFirst as jest.Mock).mockResolvedValue({ id: "branch-1" });
    (monthlySirRepository.findById as jest.Mock).mockResolvedValue({
      id: "req-1",
      branchId: "branch-1",
      requestedById: "requester-1",
      createdAt: new Date("2026-12-11T02:00:00.000Z"),
      status: "pending",
    });
    (monthlySirRepository.countApprovedByRequester as jest.Mock).mockResolvedValue(0);
    (monthlySirRepository.claimForReview as jest.Mock).mockResolvedValue({
      count: 1,
    });
    (stockAuditService.createSession as jest.Mock).mockResolvedValue({
      id: "sess-1",
    });
    (stockAuditService.startCounting as jest.Mock).mockResolvedValue(undefined);
    (stockAuditService.ensureExpectedLinesFromStk as jest.Mock).mockResolvedValue(
      { id: "sess-1" },
    );
    (prisma.stockCountLine.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.branchInventory.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.stockCountLine.createMany as jest.Mock).mockResolvedValue({ count: 0 });
    (monthlySirRepository.finishApproval as jest.Mock).mockResolvedValue({
      id: "req-1",
      status: "approved",
      stockCountSessionId: "sess-1",
      stockCountSession: { id: "sess-1", sessionNo: "CNT-1", status: "in_progress" },
    });
    (auditService.log as jest.Mock).mockResolvedValue(undefined);
  });

  it("links a stock count session id after approve", async () => {
    const approved = await monthlySirService.review({
      tenantId: "tenant-1",
      userId: "user-1",
      requestId: "req-1",
      decision: "approve",
      unrestricted: true,
    });

    expect(stockAuditService.createSession).toHaveBeenCalledWith({
      tenantId: "tenant-1",
      userId: "user-1",
      branchId: "branch-1",
    });
    expect(stockAuditService.startCounting).toHaveBeenCalledWith(
      "tenant-1",
      "user-1",
      "sess-1",
    );
    expect(prisma.branchInventory.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: "tenant-1",
          branchId: "branch-1",
          statusCode: { code: { notIn: ["OFS", "SLD", "PO", "FPO"] } },
        },
      }),
    );
    expect(monthlySirRepository.finishApproval).toHaveBeenCalledWith(
      "tenant-1",
      "req-1",
      expect.objectContaining({ stockCountSessionId: "sess-1" }),
    );
    expect(approved.stockCountSessionId).toBe("sess-1");
  });

  it("rejects a later count unless Approve extra monthly count is granted", async () => {
    (monthlySirRepository.countApprovedByRequester as jest.Mock).mockResolvedValue(1);

    await expect(
      monthlySirService.review({
        tenantId: "tenant-1",
        userId: "user-1",
        requestId: "req-1",
        decision: "approve",
        unrestricted: true,
        permissions: ["inventory.manage", "inventory.monthly_sir.approve"],
      }),
    ).rejects.toThrow(/Approve extra monthly count/);

    expect(monthlySirRepository.claimForReview).not.toHaveBeenCalled();
    expect(stockAuditService.createSession).not.toHaveBeenCalled();
  });

  it("approves a later count when Approve extra monthly count is granted", async () => {
    (monthlySirRepository.countApprovedByRequester as jest.Mock).mockResolvedValue(1);

    await monthlySirService.review({
      tenantId: "tenant-1",
      userId: "user-1",
      requestId: "req-1",
      decision: "approve",
      unrestricted: true,
      permissions: ["inventory.monthly_sir.approve_extra"],
    });

    expect(stockAuditService.createSession).toHaveBeenCalled();
    expect(monthlySirRepository.finishApproval).toHaveBeenCalled();
  });

  it("releases the review claim when session create fails", async () => {
    (stockAuditService.createSession as jest.Mock).mockResolvedValue(null);

    await expect(
      monthlySirService.review({
        tenantId: "tenant-1",
        userId: "user-1",
        requestId: "req-1",
        decision: "approve",
        unrestricted: true,
      }),
    ).rejects.toThrow("Count session could not be created");

    expect(monthlySirRepository.releaseReviewClaim).toHaveBeenCalledWith(
      "tenant-1",
      "req-1",
    );
    expect(monthlySirRepository.finishApproval).not.toHaveBeenCalled();
  });
});
