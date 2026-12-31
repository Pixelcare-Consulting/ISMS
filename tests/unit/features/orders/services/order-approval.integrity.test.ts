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
    findById: jest.fn(),
    addApproval: jest.fn(),
    updateStatus: jest.fn(),
    finalizeApproved: jest.fn(),
    revertSupplyPlanningApproval: jest.fn(),
    findSapRoutingContext: jest.fn(),
    findOrderableModels: jest.fn(),
    listSourceWarehouses: jest.fn(),
    findApprovedCancelContext: jest.fn(),
    cancelApproved: jest.fn(),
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
  sapService: {
    emitApprovedOrder: jest.fn(),
    processPendingJobs: jest.fn(),
  },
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
  aorRepository: { listExistingBranchIds: jest.fn() },
}));
jest.mock("@/lib/auth/permissions", () => ({
  hasPermission: (permissions: string[] | undefined, slug: string) =>
    Boolean(permissions?.includes(slug)),
}));

import type { BranchOrderStatus, BranchOrderType } from "@prisma/client";

import { auditService } from "@/features/audit/services/audit.service";
import { notificationService } from "@/features/notifications/services/notification.service";
import { MIXED_ORDER_BRAND_MESSAGE } from "@/features/orders/lib/open-branch-brand-order";
import { orderRepository } from "@/features/orders/repositories/order.repository";
import { closeOrderSapDocument } from "@/features/orders/services/order-sap-close";
import { orderService } from "@/features/orders/services/order.service";
import { assertApprovalInStock } from "@/features/orders/services/order-warehouse-stock.service";
import { orderingPolicyService } from "@/features/ordering/services/ordering-policy.service";
import { sapService } from "@/features/sap/services/sap.service";
import { sendWorkflowEmail } from "@/lib/notifications/workflow-email";

/** Supply Planning approval on every order type. */
const SP_STEPS = [
  "orders.manual.approve_sp",
  "orders.special.approve_sp",
  "orders.auto_replenish.approve_sp",
];
const TL_STEPS = ["orders.auto_replenish.approve_tl"];

const findById = orderRepository.findById as jest.Mock;
const addApproval = orderRepository.addApproval as jest.Mock;
const updateStatus = orderRepository.updateStatus as jest.Mock;
const finalizeApproved = orderRepository.finalizeApproved as jest.Mock;
const revertSupplyPlanningApproval = orderRepository.revertSupplyPlanningApproval as jest.Mock;
const findSapRoutingContext = orderRepository.findSapRoutingContext as jest.Mock;
const findOrderableModels = orderRepository.findOrderableModels as jest.Mock;

const ROUTING_CONTEXT = {
  branch: {
    name: "North Branch",
    sapCode: "WH-N",
    primaryWarehouse: { id: "w1", code: "WP" },
    dealer: {
      name: "Dealer X",
      sapCode: "C001",
      modeOfPayment: { name: "Consignment", kind: "CONSIGNMENT" },
    },
  },
  mainWarehouse: { id: "w-main", code: "WM" },
};
const emitApprovedOrder = sapService.emitApprovedOrder as jest.Mock;
const processPendingJobs = sapService.processPendingJobs as jest.Mock;

function completeSapPost() {
  processPendingJobs.mockResolvedValue([
    { jobId: "job-1", status: "completed", sapDocRef: "ITR-100" },
  ]);
}

const LOADED_AT = new Date("2026-10-19T02:00:00.000Z");

function reviewOrder(opts?: { status?: BranchOrderStatus; orderType?: BranchOrderType }) {
  return {
    id: "order-1",
    status: opts?.status ?? "pending_sp",
    orderType: opts?.orderType ?? "manual",
    orderNumber: "SO#2026-10-00001",
    branchId: "branch-1",
    updatedAt: LOADED_AT,
    branch: { name: "Branch", sapCode: "SAP1", deliverySchedule: null },
    details: [
      {
        id: "detail-1",
        modelId: "model-1",
        quantity: 4,
        remarks: "Requester note",
        model: { skuCode: "SKU-1", brandId: "brand-1" },
      },
    ],
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  (orderingPolicyService.getPolicy as jest.Mock).mockResolvedValue({
    globalLockedWeekdays: [],
    lockAppliesToOrderTypes: ["manual", "special", "auto_replenish"],
    dailyLockEnabled: false,
  });
  (auditService.log as jest.Mock).mockResolvedValue(undefined);
  (sendWorkflowEmail as jest.Mock).mockResolvedValue(undefined);
  emitApprovedOrder.mockResolvedValue(undefined);
  findSapRoutingContext.mockResolvedValue(ROUTING_CONTEXT);
  processPendingJobs.mockResolvedValue(undefined);
  revertSupplyPlanningApproval.mockResolvedValue({
    updatedAt: new Date("2026-10-19T03:01:00.000Z"),
  });
  addApproval.mockResolvedValue({});
  updateStatus.mockResolvedValue({});
});

describe("order approval integrity", () => {
  it("rejects a detail that is not on the order", async () => {
    findById.mockResolvedValue(reviewOrder());

    await expect(
      orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS, {
        lineAdjustments: [{ detailId: "foreign-detail", approvedQty: 0 }],
      }),
    ).rejects.toThrow("One or more lines do not belong to this order.");

    expect(finalizeApproved).not.toHaveBeenCalled();
    expect(addApproval).not.toHaveBeenCalled();
    expect(emitApprovedOrder).not.toHaveBeenCalled();
  });

  it.each([2.5, -1, 100_001])("rejects approved quantity %s", async (approvedQty) => {
    findById.mockResolvedValue(reviewOrder());

    await expect(
      orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS, {
        lineAdjustments: [{ detailId: "detail-1", approvedQty }],
      }),
    ).rejects.toThrow("Approved quantity must be a whole number from 0 through 100,000.");

    expect(finalizeApproved).not.toHaveBeenCalled();
    expect(emitApprovedOrder).not.toHaveBeenCalled();
  });

  it("refuses a final approval that approves nothing", async () => {
    findById.mockResolvedValue(reviewOrder());

    await expect(
      orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS, {
        lineAdjustments: [{ detailId: "detail-1", approvedQty: 0 }],
      }),
    ).rejects.toThrow("Approve at least one unit, or cancel the request instead.");

    expect(finalizeApproved).not.toHaveBeenCalled();
  });

  it("refuses a model from another brand added at approval", async () => {
    findById.mockResolvedValue(reviewOrder());
    findOrderableModels.mockResolvedValue([{ id: "model-2", brandId: "brand-2" }]);

    await expect(
      orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS, {
        lineAdjustments: [{ modelId: "model-2", approvedQty: 3 }],
      }),
    ).rejects.toThrow(MIXED_ORDER_BRAND_MESSAGE);
    expect(finalizeApproved).not.toHaveBeenCalled();
  });

  it("approves more than requested and adds a model that was not requested", async () => {
    findById.mockResolvedValue(reviewOrder());
    findOrderableModels.mockResolvedValue([{ id: "model-2", brandId: "brand-1" }]);
    completeSapPost();

    await orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS, {
      lineAdjustments: [
        { detailId: "detail-1", approvedQty: 6 },
        { modelId: "model-2", approvedQty: 3, spRemarks: "Added by SP" },
        { modelId: "model-3", approvedQty: 0 },
      ],
    });

    expect(findOrderableModels).toHaveBeenCalledWith("tenant-1", ["model-2"]);
    expect(finalizeApproved).toHaveBeenCalledWith(
      "tenant-1",
      "order-1",
      expect.objectContaining({
        brandId: "brand-1",
        lines: [{ detailId: "detail-1", approvedQty: 6 }],
        addedLines: [{ modelId: "model-2", approvedQty: 3, spRemarks: "Added by SP" }],
      }),
    );
  });

  it("keeps a trimmed PO number on an existing line and on a model added at approval", async () => {
    findById.mockResolvedValue(reviewOrder());
    findOrderableModels.mockResolvedValue([{ id: "model-2", brandId: "brand-1" }]);
    completeSapPost();

    await orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS, {
      lineAdjustments: [
        { detailId: "detail-1", approvedQty: 4, poNumber: "  PO-100  " },
        { modelId: "model-2", approvedQty: 2, poNumber: "  NEW-PO  " },
      ],
    });

    expect(finalizeApproved).toHaveBeenCalledWith(
      "tenant-1",
      "order-1",
      expect.objectContaining({
        lines: [{ detailId: "detail-1", approvedQty: 4, poNumber: "PO-100" }],
        addedLines: [{ modelId: "model-2", approvedQty: 2, poNumber: "NEW-PO" }],
      }),
    );
  });

  it("approves when the PO number is blank and stores it as empty", async () => {
    findById.mockResolvedValue(reviewOrder());
    completeSapPost();

    await orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS, {
      lineAdjustments: [{ detailId: "detail-1", approvedQty: 4, poNumber: "   " }],
    });

    expect(finalizeApproved).toHaveBeenCalledWith(
      "tenant-1",
      "order-1",
      expect.objectContaining({
        lines: [{ detailId: "detail-1", approvedQty: 4, poNumber: null }],
      }),
    );
  });

  it("rejects a PO number longer than 20 characters", async () => {
    findById.mockResolvedValue(reviewOrder());

    await expect(
      orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS, {
        lineAdjustments: [{ detailId: "detail-1", approvedQty: 4, poNumber: "P".repeat(21) }],
      }),
    ).rejects.toThrow("PO number must be 20 characters or fewer.");

    expect(finalizeApproved).not.toHaveBeenCalled();
  });

  it("saves the trimmed customer ref. no. and special instructions", async () => {
    findById.mockResolvedValue(reviewOrder());
    completeSapPost();

    await orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS, {
      customerRefNo: "  REF-7  ",
      lineAdjustments: [
        { detailId: "detail-1", approvedQty: 4, specialInstructions: "  Call first  " },
      ],
    });

    expect(finalizeApproved).toHaveBeenCalledWith(
      "tenant-1",
      "order-1",
      expect.objectContaining({
        customerRefNo: "REF-7",
        lines: [{ detailId: "detail-1", approvedQty: 4, specialInstructions: "Call first" }],
      }),
    );
  });

  it.each([
    [{ customerRefNo: "R".repeat(101) }, "Customer ref. no. must be 100 characters or fewer."],
    [
      { lineAdjustments: [{ detailId: "detail-1", approvedQty: 4, specialInstructions: "S".repeat(51) }] },
      "Special instructions must be 50 characters or fewer.",
    ],
  ])("rejects SAP text over its limit", async (input, message) => {
    findById.mockResolvedValue(reviewOrder());
    await expect(
      orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS, input),
    ).rejects.toThrow(message);
    expect(finalizeApproved).not.toHaveBeenCalled();
  });

  it("refuses to add a model that is already on the order", async () => {
    findById.mockResolvedValue(reviewOrder());

    await expect(
      orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS, {
        lineAdjustments: [{ modelId: "model-1", approvedQty: 2 }],
      }),
    ).rejects.toThrow("A model was approved twice. Refresh the order and try again.");

    expect(finalizeApproved).not.toHaveBeenCalled();
  });

  it("rejects a stale updatedAt before approving", async () => {
    findById.mockResolvedValue(reviewOrder());

    await expect(
      orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS, {
        expectedUpdatedAt: "2026-10-18T02:00:00.000Z",
        lineAdjustments: [{ detailId: "detail-1", approvedQty: 2, spRemarks: "Align to shelf" }],
      }),
    ).rejects.toThrow("This order changed. Refresh and review again.");

    expect(finalizeApproved).not.toHaveBeenCalled();
    expect(addApproval).not.toHaveBeenCalled();
    expect(updateStatus).not.toHaveBeenCalled();
    expect(emitApprovedOrder).not.toHaveBeenCalled();
  });

  it("rejects SP remarks from a role that is not approving pending SP", async () => {
    findById.mockResolvedValue(
      reviewOrder({ status: "pending_tl", orderType: "auto_replenish" }),
    );

    await expect(
      orderService.approve("tenant-1", "user-1", "order-1", TL_STEPS, {
        lineAdjustments: [{ detailId: "detail-1", approvedQty: 4, spRemarks: "Not yet" }],
      }),
    ).rejects.toThrow(
      "Only Supply Planning can save line remarks while the order is pending Supply Planning.",
    );

    expect(addApproval).not.toHaveBeenCalled();
    expect(updateStatus).not.toHaveBeenCalled();
    expect(finalizeApproved).not.toHaveBeenCalled();
    expect(emitApprovedOrder).not.toHaveBeenCalled();
  });

  it("keeps auto-replenish team leader approval on the step before final SP", async () => {
    findById.mockResolvedValue(
      reviewOrder({ status: "pending_tl", orderType: "auto_replenish" }),
    );

    await orderService.approve("tenant-1", "user-1", "order-1", TL_STEPS, {
      comment: "Looks good",
    });

    expect(addApproval).toHaveBeenCalledWith(
      "order-1",
      expect.objectContaining({ level: 1, roleSlug: "tl", approvedById: "user-1" }),
    );
    expect(updateStatus).toHaveBeenCalledWith("tenant-1", "order-1", "pending_sp");
    expect(finalizeApproved).not.toHaveBeenCalled();
    expect(emitApprovedOrder).not.toHaveBeenCalled();
  });

  it("blocks final approval with the routing message and writes nothing", async () => {
    findById.mockResolvedValue(reviewOrder());
    findSapRoutingContext.mockResolvedValue({
      ...ROUTING_CONTEXT,
      branch: { ...ROUTING_CONTEXT.branch, dealer: null },
    });

    await expect(
      orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS, {
        expectedUpdatedAt: LOADED_AT.toISOString(),
      }),
    ).rejects.toThrow("North Branch has no dealer. Set the dealer before final approval.");
    expect(finalizeApproved).not.toHaveBeenCalled();
  });

  it("stores the routed SAP document type on final approval", async () => {
    findById.mockResolvedValue(reviewOrder());
    completeSapPost();
    await orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS, {
      expectedUpdatedAt: LOADED_AT.toISOString(),
    });
    expect(finalizeApproved).toHaveBeenCalledWith(
      "tenant-1",
      "order-1",
      expect.objectContaining({ sapDocType: "ITR" }),
    );
  });

  it("writes SP remarks in the final transaction and emits SAP only after it", async () => {
    const order = reviewOrder();
    const calls: string[] = [];
    findById
      .mockResolvedValueOnce(order)
      .mockResolvedValueOnce({
        ...order,
        status: "approved",
        processedAt: new Date("2026-10-19T03:00:00.000Z"),
        details: [{ ...order.details[0], approvedQty: 2 }],
      });
    finalizeApproved.mockImplementation(async () => {
      calls.push("transaction");
      expect(emitApprovedOrder).not.toHaveBeenCalled();
    });
    emitApprovedOrder.mockImplementation(async () => {
      calls.push("sap");
    });
    completeSapPost();

    await orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS, {
      comment: "Approved for the window",
      expectedUpdatedAt: LOADED_AT.toISOString(),
      reviewSnapshot: { onHand: 4, sales: "N/A" },
      lineAdjustments: [{ detailId: "detail-1", approvedQty: 2, spRemarks: "Align to shelf" }],
    });

    expect(calls).toEqual(["transaction", "sap"]);
    expect(addApproval).not.toHaveBeenCalled();
    expect(finalizeApproved).toHaveBeenCalledTimes(1);
    expect(finalizeApproved).toHaveBeenCalledWith(
      "tenant-1",
      "order-1",
      expect.objectContaining({
        fromStatus: "pending_sp",
        spaRemarks: "Approved for the window",
        reviewSnapshot: { onHand: 4, sales: "N/A" },
        lines: [
          {
            detailId: "detail-1",
            approvedQty: 2,
            spRemarks: "Align to shelf",
          },
        ],
      }),
    );
    expect(emitApprovedOrder).toHaveBeenCalledTimes(1);
    // Only this order's job runs inline, never the tenant's whole backlog.
    expect(processPendingJobs).toHaveBeenCalledWith("tenant-1", "user-1", 1, {
      referenceType: "BranchOrder",
      referenceId: "order-1",
    });
    expect(revertSupplyPlanningApproval).not.toHaveBeenCalled();
    expect(sendWorkflowEmail).toHaveBeenCalled();
  });

  it("rolls final approval back when SAP does not complete", async () => {
    const order = reviewOrder();
    findById.mockResolvedValueOnce(order).mockResolvedValueOnce({
      ...order,
      status: "approved",
      orderNumber: "SO#2026-10-00001",
      processedAt: new Date("2026-10-19T03:00:00.000Z"),
      details: [{ ...order.details[0], approvedQty: 2, spRemarks: "Align to shelf" }],
    });
    processPendingJobs.mockResolvedValue([
      {
        jobId: "job-1",
        status: "failed",
        error: "SAP returned 400: Actualice el tipo de cambio , 'USD'",
      },
    ]);

    await expect(
      orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS, {
        comment: "Approved for the window",
        expectedUpdatedAt: LOADED_AT.toISOString(),
        lineAdjustments: [{ detailId: "detail-1", approvedQty: 2, spRemarks: "Align to shelf" }],
      }),
    ).rejects.toThrow(
      "Today's US dollar rate is missing. The order cannot go through until that rate is set.",
    );

    expect(finalizeApproved).toHaveBeenCalledTimes(1);  
    expect(revertSupplyPlanningApproval).toHaveBeenCalledWith("tenant-1", "order-1", 1);
    expect(sendWorkflowEmail).not.toHaveBeenCalled();
    expect(notificationService.createNotification).not.toHaveBeenCalled();
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "order.sap_emit_failed",
        metadata: { error: "SAP returned 400: Actualice el tipo de cambio , 'USD'" },
      }),
    );
    expect(auditService.log).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: "order.approved" }),
    );
  });

  it("rejects final approval when the SAP result is not a completed document", async () => {
    findById.mockResolvedValue(reviewOrder());
    processPendingJobs.mockResolvedValue([{ jobId: "job-1", status: "completed" }]);

    await expect(
      orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS, {
        expectedUpdatedAt: LOADED_AT.toISOString(),
      }),
    ).rejects.toThrow("SAP could not finish this order.");

    expect(finalizeApproved).toHaveBeenCalledTimes(1);
    expect(revertSupplyPlanningApproval).toHaveBeenCalledWith("tenant-1", "order-1", 1);
    expect(sendWorkflowEmail).not.toHaveBeenCalled();
  });
});

describe("orderService.cancelApproved", () => {
  const findApprovedCancelContext = orderRepository.findApprovedCancelContext as jest.Mock;
  const cancelApproved = orderRepository.cancelApproved as jest.Mock;
  const closeSap = closeOrderSapDocument as jest.Mock;

  function approvedOrder(delivery?: { lines?: number; sapDocuments?: number; code?: string } | null) {
    return {
      id: "order-1",
      orderNumber: "SO#2026-11-00001",
      orderType: "manual",
      status: "approved",
      source: "ISMS",
      sapDocType: "ITR",
      sapDocEntry: 9001,
      sapDocNum: 372656,
      branchId: "branch-1",
      createdById: "creator-1",
      branch: { name: "North Branch" },
      deliveries:
        delivery === null
          ? []
          : [
              {
                id: "delivery-1",
                deliveryNo: "DLV-1",
                statusCode: { code: delivery?.code ?? "approved" },
                _count: { lines: delivery?.lines ?? 0, sapDocuments: delivery?.sapDocuments ?? 0 },
              },
            ],
    };
  }

  beforeEach(() => {
    closeSap.mockResolvedValue({ docNums: [372656], closedNow: true });
    cancelApproved.mockResolvedValue(undefined);
  });

  it("closes the ITR in SAP, then cancels the order and its empty delivery", async () => {
    findApprovedCancelContext.mockResolvedValue(approvedOrder());

    const result = await orderService.cancelApproved("tenant-1", "sp-1", "order-1", SP_STEPS);

    expect(closeSap).toHaveBeenCalledWith("tenant-1", {
      type: "ITR",
      docEntries: [9001],
      orderNumber: "SO#2026-11-00001",
    });
    expect(cancelApproved).toHaveBeenCalledWith(
      "tenant-1",
      "order-1",
      expect.objectContaining({ deliveryId: "delivery-1", userId: "sp-1" }),
    );
    expect(closeSap.mock.invocationCallOrder[0]).toBeLessThan(cancelApproved.mock.invocationCallOrder[0]);
    expect(result).toEqual({ sapDocument: { type: "ITR", docNums: [372656] } });
    expect(notificationService.createNotification).toHaveBeenCalled();
  });

  it("refuses a role that is not Supply Planning, before touching SAP", async () => {
    findApprovedCancelContext.mockResolvedValue(approvedOrder());

    await expect(orderService.cancelApproved("tenant-1", "tl-1", "order-1", TL_STEPS)).rejects.toThrow(
      "Only Supply Planning",
    );
    expect(closeSap).not.toHaveBeenCalled();
  });

  it("refuses once the delivery has units or followed SAP documents", async () => {
    findApprovedCancelContext.mockResolvedValue(approvedOrder({ sapDocuments: 1 }));

    await expect(orderService.cancelApproved("tenant-1", "sp-1", "order-1", SP_STEPS)).rejects.toThrow(
      "already received SAP documents or units",
    );
    expect(closeSap).not.toHaveBeenCalled();
  });

  it("says SAP is closed when ISMS could not save, so the user retries", async () => {
    findApprovedCancelContext.mockResolvedValue(approvedOrder(null));
    cancelApproved.mockRejectedValue(new Error("This order changed. Refresh and review again."));

    await expect(orderService.cancelApproved("tenant-1", "sp-1", "order-1", SP_STEPS)).rejects.toThrow(
      "ITR 372656 is closed in SAP, but the order could not be cancelled in ISMS",
    );
  });
});

describe("approval against warehouse stock", () => {
  const assertStock = assertApprovalInStock as jest.Mock;

  it("checks the picked warehouse against approved and added quantities", async () => {
    findById.mockResolvedValue(reviewOrder());
    (orderRepository.listSourceWarehouses as jest.Mock).mockResolvedValue([
      { id: "w-2", code: "FWH2", name: "Second", isMain: false },
    ]);
    findOrderableModels.mockResolvedValue([
      { id: "model-2", brandId: "brand-1", skuCode: "SKU-2" },
    ]);
    completeSapPost();

    await orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS, {
      sourceWarehouseId: "w-2",
      lineAdjustments: [
        { detailId: "detail-1", approvedQty: 0 },
        { modelId: "model-2", approvedQty: 3 },
      ],
    });

    const [, check] = assertStock.mock.calls.at(-1)!;
    expect(check).toMatchObject({ warehouseCode: "FWH2" });
    expect(check.lines.filter((line: { quantity: number }) => line.quantity > 0)).toEqual([
      { skuCode: "SKU-2", quantity: 3 },
    ]);
  });

  it("writes nothing when the warehouse has none", async () => {
    findById.mockResolvedValue(reviewOrder());
    assertStock.mockRejectedValueOnce(new Error("WP has no stock for SKU-1."));

    await expect(
      orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS),
    ).rejects.toThrow("WP has no stock for SKU-1.");
    expect(finalizeApproved).not.toHaveBeenCalled();
    expect(emitApprovedOrder).not.toHaveBeenCalled();
  });

  it("does not check auto-replenish", async () => {
    findById.mockResolvedValue(reviewOrder({ orderType: "auto_replenish" }));
    completeSapPost();
    await orderService.approve("tenant-1", "user-1", "order-1", SP_STEPS);
    expect(assertStock).not.toHaveBeenCalled();
  });
});
