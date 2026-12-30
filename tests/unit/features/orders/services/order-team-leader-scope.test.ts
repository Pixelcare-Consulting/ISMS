jest.mock("@/features/orders/services/order-warehouse-stock.service", () => ({
  assertApprovalInStock: jest.fn(),
  assertRequestInStock: jest.fn(),
}));
jest.mock("@/lib/auth/permission-holders", () => ({
  listUserIdsWithPermission: jest.fn().mockResolvedValue([]),
}));
jest.mock("@/features/orders/services/order-sap-close", () => ({
  closeOrderSapDocument: jest.fn(),
}));
jest.mock("@/features/orders/services/order-creation-snapshot.service", () => ({
  captureOrderCreationSnapshot: jest.fn(),
}));
jest.mock("@/features/orders/services/suggestion-apply.service", () => ({
  suggestionApplyService: {
    assertSubmittable: jest.fn(),
    allocationEditsForLineChange: jest.fn(),
    list: jest.fn(),
    apply: jest.fn(),
  },
}));
jest.mock("@/features/orders/repositories/order.repository", () => ({
  ORDER_CHANGED_MESSAGE: "This order changed. Refresh and review again.",
  orderRepository: {
    listForTenant: jest.fn(),
    listTeamLeaderOptions: jest.fn(),
    listTeamLeadersByBranch: jest.fn(),
  },
}));
jest.mock("@/features/audit/services/audit.service", () => ({
  auditService: { log: jest.fn() },
}));
jest.mock("@/lib/notifications/workflow-email", () => ({
  sendWorkflowEmail: jest.fn(),
}));
jest.mock("@/features/notifications/services/notification.service", () => ({
  notificationService: { createNotification: jest.fn() },
}));
jest.mock("@/features/sap/services/sap.service", () => ({
  sapService: { emitApprovedOrder: jest.fn(), processPendingJobs: jest.fn() },
}));
jest.mock("@/features/branch-quotas/services/branch-quota.service", () => ({
  branchQuotaService: { assertWithinQuota: jest.fn() },
}));
jest.mock("@/features/ordering/services/ordering-policy.service", () => ({
  orderingPolicyService: { getPolicy: jest.fn() },
}));
jest.mock("@/features/branches/repositories/branch.repository", () => ({
  branchRepository: { findScheduleContext: jest.fn() },
}));
jest.mock("@/features/master-data/repositories/master-data.repository", () => ({
  masterDataRepository: { findModel: jest.fn(), listModelsForOrderPricing: jest.fn() },
}));
jest.mock("@/features/planogram/repositories/planogram.repository", () => ({
  planogramRepository: { findPlanogramEntry: jest.fn(), countStockForModel: jest.fn() },
}));
jest.mock("@/lib/aor/scope", () => ({
  getUserBranchIds: jest.fn(),
}));
jest.mock("@/features/aors/repositories/aor.repository", () => ({
  aorRepository: { listOrderCoverageBranchIds: jest.fn() },
}));
jest.mock("@/lib/auth/permissions", () => ({
  hasPermission: (permissions: string[] | undefined, slug: string) =>
    Boolean(permissions?.includes(slug)),
}));

import { aorRepository } from "@/features/aors/repositories/aor.repository";
import { orderRepository } from "@/features/orders/repositories/order.repository";
import { orderService } from "@/features/orders/services/order.service";
import { getUserBranchIds } from "@/lib/aor/scope";

const listCoverage = aorRepository.listOrderCoverageBranchIds as jest.Mock;
const listForTenant = orderRepository.listForTenant as jest.Mock;
const listOptions = orderRepository.listTeamLeaderOptions as jest.Mock;
const leadersByBranch = orderRepository.listTeamLeadersByBranch as jest.Mock;
const viewerBranches = getUserBranchIds as jest.Mock;

const emptyPage = { items: [], total: 0, page: 1, limit: 10, totalPages: 1 };

describe("orderService Team Leader coverage", () => {
  beforeEach(() => {
    listCoverage.mockReset();
    listForTenant.mockReset();
    listOptions.mockReset();
    viewerBranches.mockReset();
    listForTenant.mockResolvedValue(emptyPage);
    leadersByBranch.mockReset();
    leadersByBranch.mockResolvedValue(new Map());
  });

  it("names only the picked Team Leader on each row when the TL filter is on", async () => {
    listCoverage.mockResolvedValue(["branch-1"]);
    listForTenant.mockResolvedValue({
      ...emptyPage,
      items: [{ id: "order-1", branchId: "branch-1" }],
      total: 1,
    });
    const maria = { id: "tl-maria", name: "Maria Santos" };
    const jose = { id: "tl-jose", name: "Jose Cruz" };
    leadersByBranch.mockResolvedValue(new Map([["branch-1", [jose, maria]]]));

    const filtered = await orderService.list("tenant-1", "viewer-1", true, {
      teamLeaderId: "tl-maria",
    });
    expect(filtered.items[0]?.teamLeaders).toEqual([maria]);

    const all = await orderService.list("tenant-1", "viewer-1", true, {});
    expect(all.items[0]?.teamLeaders).toEqual([jose, maria]);
    expect(leadersByBranch).toHaveBeenCalledWith("tenant-1", ["branch-1"]);
  });

  it("keeps the viewer's branches that the Team Leader covers directly or through a dealer", async () => {
    listCoverage.mockResolvedValue(["branch-direct", "branch-dealer", "branch-outside"]);
    viewerBranches.mockResolvedValue(["branch-dealer", "branch-viewer-only"]);

    await orderService.list("tenant-1", "viewer-1", false, {
      teamLeaderId: "tl-maria",
      orderType: "manual",
      statuses: ["pending_tl"],
    });

    expect(listCoverage).toHaveBeenCalledWith("tenant-1", "tl-maria");
    expect(listForTenant).toHaveBeenCalledWith(
      "tenant-1",
      ["branch-dealer"],
      expect.objectContaining({
        teamLeaderId: "tl-maria",
        orderType: "manual",
        statuses: ["pending_tl"],
      }),
      undefined,
    );
  });

  it("uses every covered branch when the viewer is unrestricted", async () => {
    listCoverage.mockResolvedValue(["branch-direct", "branch-dealer"]);

    await orderService.list("tenant-1", "viewer-1", true, { teamLeaderId: "tl-maria" });

    expect(viewerBranches).not.toHaveBeenCalled();
    expect(listForTenant).toHaveBeenCalledWith(
      "tenant-1",
      ["branch-direct", "branch-dealer"],
      expect.objectContaining({ teamLeaderId: "tl-maria" }),
      undefined,
    );
  });

  it("shows the email only when the Team Leader name is blank", async () => {
    listOptions.mockResolvedValue([
      { id: "tl-blank", name: "   ", email: "blank@example.com" },
      { id: "tl-maria", name: "Maria Santos", email: "maria@example.com" },
    ]);

    await expect(
      orderService.listTeamLeaderOptions("tenant-1", {
        orderType: "auto_replenish",
        statuses: ["pending_sp"],
      }),
    ).resolves.toEqual([
      { id: "tl-blank", name: "blank@example.com" },
      { id: "tl-maria", name: "Maria Santos" },
    ]);
    expect(listOptions).toHaveBeenCalledWith("tenant-1", {
      orderType: "auto_replenish",
      statuses: ["pending_sp"],
    });
  });
});
