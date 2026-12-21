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
    findOpenPcountsInPeriod: jest.fn(),
    countApprovedByRequester: jest.fn(),
    create: jest.fn(),
  },
}));
jest.mock("@/features/monthly-sir/services/monthly-sir-policy.service", () => ({
  monthlySirPolicyService: {
    getPolicy: jest.fn(),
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
  buildMonthlySirBlankTemplate: jest.fn(),
  buildMonthlySirTemplate: jest.fn(),
  buildMonthlySirVarianceWorkbook: jest.fn(),
  parseMonthlySirUpload: jest.fn(),
}));

import { aorService } from "@/features/aors/services/aor.service";
import { auditService } from "@/features/audit/services/audit.service";
import { monthlySirRepository } from "@/features/monthly-sir/repositories/monthly-sir.repository";
import { monthlySirPolicyService } from "@/features/monthly-sir/services/monthly-sir-policy.service";
import { monthlySirService } from "@/features/monthly-sir/services/monthly-sir.service";
import { stockAuditService } from "@/features/stock-audit/services/stock-audit.service";
import { prisma } from "@/lib/database/client";

describe("monthlySirService createRequest & startDirectUpload open P-Count validation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (prisma.branch.findFirst as jest.Mock).mockResolvedValue({ id: "branch-1" });
    (monthlySirPolicyService.getPolicy as jest.Mock).mockResolvedValue({
      tlMonthlyFreeSlots: 1,
      psMonthlyFreeSlots: 2,
    });
    (monthlySirRepository.countApprovedByRequester as jest.Mock).mockResolvedValue(1);
    (monthlySirRepository.findOpenPcountsInPeriod as jest.Mock).mockResolvedValue({
      pendingRequests: 0,
      incompleteSessions: [],
    });
    (monthlySirRepository.create as jest.Mock).mockResolvedValue({
      id: "req-new",
      branchId: "branch-1",
      status: "pending",
      stockCountSessionId: null,
    });
    (auditService.log as jest.Mock).mockResolvedValue(undefined);
  });

  it("blocks creating a new request when incomplete P-Counts remain in the period", async () => {
    (monthlySirRepository.findOpenPcountsInPeriod as jest.Mock).mockResolvedValue({
      pendingRequests: 0,
      incompleteSessions: [
        { sessionNo: "CNT-MX8CFS8A", status: "in_progress" },
      ],
    });

    await expect(
      monthlySirService.createRequest({
        tenantId: "tenant-1",
        userId: "user-1",
        branchId: "branch-1",
        purpose: "Follow up count",
        unrestricted: true,
        permissions: ["inventory.monthly_sir.upload_slots"],
        mode: "request",
        month: "2026-12",
      }),
    ).rejects.toThrow(/CNT-MX8CFS8A.*unfreeze serial numbers/i);

    expect(monthlySirRepository.create).not.toHaveBeenCalled();
  });

  it("blocks creating a new request when a pending Monthly SIR request exists in the period", async () => {
    (monthlySirRepository.findOpenPcountsInPeriod as jest.Mock).mockResolvedValue({
      pendingRequests: 2,
      incompleteSessions: [],
    });

    await expect(
      monthlySirService.createRequest({
        tenantId: "tenant-1",
        userId: "user-1",
        branchId: "branch-1",
        purpose: "Another request",
        unrestricted: true,
        permissions: ["inventory.monthly_sir.upload_slots"],
        mode: "request",
        month: "2026-12",
      }),
    ).rejects.toThrow(/2 pending Monthly SIR requests/i);

    expect(monthlySirRepository.create).not.toHaveBeenCalled();
  });

  it("blocks direct upload starts when open P-Counts remain in the period", async () => {
    (monthlySirRepository.countApprovedByRequester as jest.Mock).mockResolvedValue(0);
    (monthlySirRepository.findOpenPcountsInPeriod as jest.Mock).mockResolvedValue({
      pendingRequests: 1,
      incompleteSessions: [{ sessionNo: "CNT-OPEN1", status: "counting_complete" }],
    });

    await expect(
      monthlySirService.createRequest({
        tenantId: "tenant-1",
        userId: "user-1",
        branchId: "branch-1",
        purpose: "Direct upload count",
        unrestricted: true,
        permissions: ["inventory.monthly_sir.upload_slots"],
        mode: "direct",
        month: "2026-12",
      }),
    ).rejects.toThrow(/1 pending Monthly SIR request and 1 incomplete P-Count \(CNT-OPEN1\)/i);

    expect(stockAuditService.createSession).not.toHaveBeenCalled();
    expect(monthlySirRepository.create).not.toHaveBeenCalled();
  });

  it("lets a role with both upload checkboxes start on a closed day, but not Scheduled alone", async () => {
    (monthlySirRepository.countApprovedByRequester as jest.Mock).mockResolvedValue(0);
    const base = {
      tenantId: "tenant-1",
      userId: "user-1",
      branchId: "branch-1",
      unrestricted: false,
      at: new Date("2026-12-21T04:00:00Z"),
    };
    (aorService.getBranchIdsForUser as jest.Mock).mockResolvedValue(["branch-1"]);

    const both = await monthlySirService.getUploadAllowance({
      ...base,
      permissions: [
        "inventory.monthly_sir.upload_scheduled",
        "inventory.monthly_sir.upload_slots",
      ],
    });
    expect(both.canDirectUpload).toBe(true);

    const scheduledOnly = await monthlySirService.getUploadAllowance({
      ...base,
      permissions: ["inventory.monthly_sir.upload_scheduled"],
    });
    expect(scheduledOnly.canDirectUpload).toBe(false);
  });

  it("allows creating a request when all P-Counts in the period are closed", async () => {
    const created = await monthlySirService.createRequest({
      tenantId: "tenant-1",
      userId: "user-1",
      branchId: "branch-1",
      purpose: "Follow up count after closing",
      unrestricted: true,
      permissions: ["inventory.monthly_sir.upload_slots"],
      mode: "request",
      month: "2026-12",
    });

    expect(created.id).toBe("req-new");
    expect(monthlySirRepository.create).toHaveBeenCalledWith({
      tenantId: "tenant-1",
      branchId: "branch-1",
      requestedById: "user-1",
      purpose: "Follow up count after closing",
    });
  });

  it("checks both the selected filter month and the current month when a prior month is selected", async () => {
    (monthlySirRepository.findOpenPcountsInPeriod as jest.Mock)
      .mockResolvedValueOnce({ pendingRequests: 0, incompleteSessions: [] })
      .mockResolvedValueOnce({
        pendingRequests: 0,
        incompleteSessions: [{ sessionNo: "CNT-CURR", status: "in_progress" }],
      });

    await expect(
      monthlySirService.createRequest({
        tenantId: "tenant-1",
        userId: "user-1",
        branchId: "branch-1",
        purpose: "Try bypassing with old month filter",
        unrestricted: true,
        permissions: ["inventory.monthly_sir.upload_slots"],
        mode: "request",
        month: "2026-11",
      }),
    ).rejects.toThrow(/CNT-CURR/);

    expect(monthlySirRepository.findOpenPcountsInPeriod).toHaveBeenCalledTimes(2);
    expect(monthlySirRepository.create).not.toHaveBeenCalled();
  });
});
