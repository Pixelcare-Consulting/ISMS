jest.mock("@/features/orders/services/order-warehouse-stock.service", () => ({
  assertApprovalInStock: jest.fn(),
  assertRequestInStock: jest.fn(),
}));
jest.mock("@/features/orders/services/order-creation-snapshot.service", () => ({
  captureOrderCreationSnapshot: jest.fn(),
}));
jest.mock("@/lib/auth/permission-holders", () => ({
  listUserIdsWithPermission: jest.fn().mockResolvedValue([]),
}));
jest.mock("@/features/orders/services/order-sap-close", () => ({
  closeOrderSapDocument: jest.fn(),
}));
jest.mock("@/features/orders/services/suggestion-apply.service", () => ({
  suggestionApplyService: {
    assertSubmittable: jest.fn(),
    allocationEditsForLineChange: jest.fn().mockResolvedValue({}),
    list: jest.fn(),
    apply: jest.fn(),
  },
}));
jest.mock("@/features/orders/services/order-line-validation", () => ({
  validateOrderLines: jest.fn().mockResolvedValue(undefined),
  anyLineOverMaxQty: jest.fn().mockResolvedValue(false),
}));
jest.mock("@/features/orders/repositories/order.repository", () => ({
  ORDER_CHANGED_MESSAGE: "This order changed. Refresh and review again.",
  orderRepository: {
    findOpenOrderForBranchBrand: jest.fn(),
    findModeOfPaymentChoice: jest.fn(),
    findById: jest.fn(),
    create: jest.fn(),
    updateLines: jest.fn(),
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
  masterDataRepository: {
    findModel: jest.fn(),
    listModelsForOrderPricing: jest.fn(),
  },
}));
jest.mock("@/features/planogram/repositories/planogram.repository", () => ({
  planogramRepository: { findOnPlanogramPairs: jest.fn() },
}));
jest.mock("@/lib/aor/scope", () => ({
  getUserBranchIds: jest.fn(),
}));
jest.mock("@/lib/auth/permissions", () => ({
  hasPermission: (permissions: string[] | undefined, slug: string) =>
    Boolean(permissions?.includes(slug)),
}));
jest.mock("@/features/aors/repositories/aor.repository", () => ({
  aorRepository: { listExistingBranchIds: jest.fn() },
}));

import { MIXED_ORDER_BRAND_MESSAGE } from "@/features/orders/lib/open-branch-brand-order";
import { masterDataRepository } from "@/features/master-data/repositories/master-data.repository";
import { orderRepository } from "@/features/orders/repositories/order.repository";
import {
  anyLineOverMaxQty,
  validateOrderLines,
} from "@/features/orders/services/order-line-validation";
import { orderService } from "@/features/orders/services/order.service";
import { orderingPolicyService } from "@/features/ordering/services/ordering-policy.service";
import { planogramRepository } from "@/features/planogram/repositories/planogram.repository";
import { branchRepository } from "@/features/branches/repositories/branch.repository";

const findModel = masterDataRepository.findModel as jest.Mock;
const listModelsForOrderPricing = masterDataRepository.listModelsForOrderPricing as jest.Mock;
const findOnPlanogramPairs = planogramRepository.findOnPlanogramPairs as jest.Mock;
const findOpenOrder = orderRepository.findOpenOrderForBranchBrand as jest.Mock;
const findModeOfPaymentChoice = orderRepository.findModeOfPaymentChoice as jest.Mock;
const findById = orderRepository.findById as jest.Mock;
const createOrder = orderRepository.create as jest.Mock;
const updateLines = orderRepository.updateLines as jest.Mock;
const getPolicy = orderingPolicyService.getPolicy as jest.Mock;
const findScheduleContext = branchRepository.findScheduleContext as jest.Mock;

const skus: Record<string, string> = {
  "model-on": "SKU-ON",
  "model-off": "SKU-OFF",
  "model-off-2": "SKU-OFF-2",
};

let onShelf = new Set<string>(["model-on"]);

function savedLines(...modelIds: string[]) {
  return modelIds.map((modelId) => ({ modelId, quantity: 1 }));
}

describe("order type follows the lines that are saved", () => {
  beforeEach(() => {
    onShelf = new Set(["model-on"]);
    findModel.mockImplementation(async (_tenant: string, modelId: string) => ({
      id: modelId,
      brandId: "brand-1",
      skuCode: skus[modelId] ?? "SKU",
      status: "active",
    }));
    listModelsForOrderPricing.mockResolvedValue([]);
    findOnPlanogramPairs.mockImplementation(
      async (_tenant: string, pairs: { branchId: string; modelId: string }[]) => {
        const found = new Set<string>();
        for (const pair of pairs) {
          if (onShelf.has(pair.modelId)) found.add(`${pair.branchId}:${pair.modelId}`);
        }
        return found;
      },
    );
    findOpenOrder.mockResolvedValue(null);
    findModeOfPaymentChoice.mockResolvedValue({
      modeOfPayment: null,
      dealerModeOfPaymentId: null,
      dealerModeOfPaymentKind: null,
      branch: { name: "Makati", sapCode: "MKT", bpCode: "BP" },
    });
    getPolicy.mockResolvedValue({
      globalLockedWeekdays: [],
      lockAppliesToOrderTypes: [],
    });
    findScheduleContext.mockResolvedValue(null);
    createOrder.mockImplementation(async (_tenantId: string, data: { orderType: string; details: { quantity: number }[] }) => ({
      id: "order-1",
      orderNumber: "SO-1",
      orderType: data.orderType,
      status: "pending_sp",
      branch: { name: "Makati" },
      details: data.details.map((line) => ({
        quantity: line.quantity,
        model: { skuCode: "SKU" },
      })),
    }));
    updateLines.mockImplementation(
      async (
        _tenantId: string,
        _orderId: string,
        data: { orderType: string; fromStatus: string; details: { quantity: number }[] },
      ) => ({
        id: "order-1",
        orderNumber: "SO-9",
        orderType: data.orderType,
        status: data.fromStatus === "draft" ? "pending_sp" : data.fromStatus,
        branch: { name: "Makati" },
        details: data.details.map((line) => ({
          quantity: line.quantity,
          model: { skuCode: "SKU" },
        })),
      }),
    );
  });

  it("saves the trimmed PO number of each line and rejects one over the SAP limit", async () => {
    const createWithPo = (poNumber: string) =>
      orderService.create("tenant-1", "user-1", {
        branchId: "branch-1",
        orderType: "manual",
        brandId: "brand-1",
        hasFullAccess: true,
        canCreateManual: true,
        details: [{ modelId: "model-on", quantity: 1, poNumber }],
      });

    await createWithPo(" PO-77 ");
    expect(createOrder).toHaveBeenCalledWith(
      "tenant-1",
      expect.objectContaining({ details: [expect.objectContaining({ poNumber: "PO-77" })] }),
    );

    createOrder.mockClear();
    await expect(createWithPo("X".repeat(21))).rejects.toThrow("PO number must be 20 characters");
    expect(createOrder).not.toHaveBeenCalled();
  });

  it("saves Special and names only the off-planogram SKUs still on the order", async () => {
    await orderService.create("tenant-1", "user-1", {
      branchId: "branch-1",
      orderType: "special",
      brandId: "brand-1",
      hasFullAccess: true,
      canCreateManual: true,
      notes: "Please rush",
      details: savedLines("model-on", "model-off", "model-off-2"),
    });

    expect(createOrder).toHaveBeenCalledWith(
      "tenant-1",
      expect.objectContaining({
        orderType: "special",
        notes: "Please rush\n[Special order — off-planogram: SKU-OFF, SKU-OFF-2]",
      }),
    );
    expect(validateOrderLines).toHaveBeenCalledWith(
      "tenant-1",
      "branch-1",
      "special",
      savedLines("model-on", "model-off", "model-off-2"),
    );
  });

  it("saves Manual and drops the generated note when every saved line is on the shelf plan", async () => {
    await orderService.create("tenant-1", "user-1", {
      branchId: "branch-1",
      orderType: "special",
      brandId: "brand-1",
      hasFullAccess: true,
      canCreateManual: true,
      notes: "Please rush\n[Special order — off-planogram: SKU-OLD]",
      details: savedLines("model-on"),
    });

    expect(createOrder).toHaveBeenCalledWith(
      "tenant-1",
      expect.objectContaining({
        orderType: "manual",
        notes: "Please rush",
      }),
    );
  });

  it("saves Special without a Max Qty check when an Additional item at quantity 0 is on the sheet", async () => {
    await orderService.create("tenant-1", "user-1", {
      branchId: "branch-1",
      orderType: "special",
      brandId: "brand-1",
      hasFullAccess: true,
      canCreateManual: true,
      additionalItemOnSheet: true,
      details: savedLines("model-on"),
    });

    expect(createOrder).toHaveBeenCalledWith(
      "tenant-1",
      expect.objectContaining({ orderType: "special" }),
    );
    expect(validateOrderLines).toHaveBeenCalledWith(
      "tenant-1",
      "branch-1",
      "special",
      savedLines("model-on"),
    );
  });

  it("keeps Special on edit when an extra item at quantity 0 is on the sheet", async () => {
    findById.mockResolvedValue({
      id: "order-1",
      orderNumber: "SO-9",
      orderType: "manual",
      status: "pending_sp",
      branchId: "branch-1",
      notes: null,
      branch: { name: "Makati" },
      details: [],
    });

    await orderService.updateLines("tenant-1", "user-1", "order-1", {
      hasFullAccess: true,
      canCreateManual: true,
      additionalItemOnSheet: true,
      details: savedLines("model-on"),
    });

    expect(validateOrderLines).toHaveBeenCalledWith(
      "tenant-1",
      "branch-1",
      "special",
      savedLines("model-on"),
    );
  });

  it("stays Special without the generated note when a special-only creator saves shelf-plan lines", async () => {
    await orderService.create("tenant-1", "user-1", {
      branchId: "branch-1",
      orderType: "special",
      brandId: "brand-1",
      hasFullAccess: true,
      canCreateManual: false,
      notes: "Please rush\n[Special order — off-planogram: SKU-OLD]",
      details: savedLines("model-on"),
    });

    expect(createOrder).toHaveBeenCalledWith(
      "tenant-1",
      expect.objectContaining({
        orderType: "special",
        notes: "Please rush",
      }),
    );
  });

  it("does not reclassify an auto replenish order", async () => {
    await orderService.create("tenant-1", "user-1", {
      branchId: "branch-1",
      orderType: "auto_replenish",
      hasFullAccess: true,
      canCreateManual: true,
      notes: "Auto note",
      details: savedLines("model-off"),
    });

    expect(findOnPlanogramPairs).not.toHaveBeenCalled();
    expect(createOrder).toHaveBeenCalledWith(
      "tenant-1",
      expect.objectContaining({
        orderType: "auto_replenish",
        notes: "Auto note",
      }),
    );
  });

  it("refreshes the generated note to the off-planogram SKUs kept on edit", async () => {
    findById.mockResolvedValue({
      id: "order-1",
      orderNumber: "SO-9",
      orderType: "special",
      status: "draft",
      branchId: "branch-1",
      notes: "Please rush\n[Special order — off-planogram: SKU-OLD, SKU-OFF-2]",
      branch: { name: "Makati" },
      details: [],
    });

    await orderService.updateLines("tenant-1", "user-1", "order-1", {
      hasFullAccess: true,
      canCreateManual: true,
      details: savedLines("model-on", "model-off"),
    });

    expect(updateLines).toHaveBeenCalledWith(
      "tenant-1",
      "order-1",
      expect.objectContaining({
        orderType: "special",
        fromStatus: "draft",
        notes: "Please rush\n[Special order — off-planogram: SKU-OFF]",
      }),
      expect.anything(),
    );
  });

  it("saves an edited PO number, clears a blank one, and leaves an omitted one alone", async () => {
    findById.mockResolvedValue({
      id: "order-1",
      orderNumber: "SO-9",
      orderType: "manual",
      status: "draft",
      branchId: "branch-1",
      notes: null,
      branch: { name: "Makati" },
      details: [],
    });
    const edit = async (line: { poNumber?: string | null }) => {
      updateLines.mockClear();
      await orderService.updateLines("tenant-1", "user-1", "order-1", {
        hasFullAccess: true,
        canCreateManual: true,
        details: [{ modelId: "model-on", quantity: 1, ...line }],
      });
      return updateLines.mock.calls[0][2].details[0];
    };

    expect(await edit({ poNumber: " PO-78 " })).toMatchObject({ poNumber: "PO-78" });
    expect(await edit({ poNumber: " " })).toMatchObject({ poNumber: null });
    expect(await edit({})).not.toHaveProperty("poNumber");
    await expect(edit({ poNumber: "X".repeat(21) })).rejects.toThrow("20 characters");
    expect(updateLines).not.toHaveBeenCalled();
  });

  it("becomes Manual and removes the generated note when the off-planogram lines are gone", async () => {
    findById.mockResolvedValue({
      id: "order-1",
      orderNumber: "SO-9",
      orderType: "special",
      status: "draft",
      branchId: "branch-1",
      notes: "Please rush\n[Special order — off-planogram: SKU-OFF]",
      branch: { name: "Makati" },
      details: [],
    });

    await orderService.updateLines("tenant-1", "user-1", "order-1", {
      hasFullAccess: true,
      canCreateManual: true,
      details: savedLines("model-on"),
    });

    expect(updateLines).toHaveBeenCalledWith(
      "tenant-1",
      "order-1",
      expect.objectContaining({
        orderType: "manual",
        fromStatus: "draft",
        notes: "Please rush",
      }),
      expect.anything(),
    );
  });

  it("keeps a Manual order Manual when a Team Leader changes planogram quantities at Pending SP", async () => {
    findById.mockResolvedValue({
      id: "order-1",
      orderNumber: "SO-9",
      orderType: "manual",
      status: "pending_sp",
      branchId: "branch-1",
      notes: null,
      branch: { name: "Makati" },
      brandId: "brand-1",
      details: [
        { modelId: "model-on", quantity: 1, additionalItem: false, model: { brandId: "brand-1" } },
      ],
    });

    await orderService.updateLines("tenant-1", "user-1", "order-1", {
      hasFullAccess: true,
      canCreateManual: false,
      details: [{ modelId: "model-on", quantity: 2 }],
    });

    const saved = updateLines.mock.calls[0][2];
    expect(saved).toEqual(
      expect.objectContaining({ orderType: "manual", fromStatus: "pending_sp" }),
    );
    expect(saved).not.toHaveProperty("convertedFromType");
  });

  it("makes a Manual order Special when a Team Leader takes a planogram line past Max Qty", async () => {
    (anyLineOverMaxQty as jest.Mock).mockResolvedValueOnce(true);
    findById.mockResolvedValue({
      id: "order-1",
      orderNumber: "SO-9",
      orderType: "manual",
      status: "pending_sp",
      branchId: "branch-1",
      notes: null,
      branch: { name: "Makati" },
      brandId: "brand-1",
      details: [
        { modelId: "model-on", quantity: 1, additionalItem: false, model: { brandId: "brand-1" } },
      ],
    });

    await orderService.updateLines("tenant-1", "user-1", "order-1", {
      hasFullAccess: true,
      canCreateManual: false,
      allowOverMaxQty: true,
      details: [{ modelId: "model-on", quantity: 9 }],
    });

    expect(anyLineOverMaxQty).toHaveBeenCalledWith("tenant-1", "branch-1", [
      { modelId: "model-on", quantity: 9 },
    ]);
    expect(validateOrderLines).toHaveBeenLastCalledWith("tenant-1", "branch-1", "special", [
      { modelId: "model-on", quantity: 9 },
    ]);
    expect(updateLines.mock.calls[0][2]).toEqual(
      expect.objectContaining({ orderType: "special", convertedFromType: "manual" }),
    );
  });

  it("keeps Manual and its Max Qty check when the editor may not go past Max Qty", async () => {
    findById.mockResolvedValue({
      id: "order-1",
      orderNumber: "SO-9",
      orderType: "manual",
      status: "draft",
      branchId: "branch-1",
      notes: null,
      branch: { name: "Makati" },
      brandId: "brand-1",
      details: [
        { modelId: "model-on", quantity: 1, additionalItem: false, model: { brandId: "brand-1" } },
      ],
    });

    await orderService.updateLines("tenant-1", "user-1", "order-1", {
      hasFullAccess: true,
      canCreateManual: true,
      details: [{ modelId: "model-on", quantity: 9 }],
    });

    expect(anyLineOverMaxQty).not.toHaveBeenCalled();
    expect(validateOrderLines).toHaveBeenLastCalledWith("tenant-1", "branch-1", "manual", [
      { modelId: "model-on", quantity: 9 },
    ]);
  });

  it("passes each line's note through to the save", async () => {
    findById.mockResolvedValue({
      id: "order-1",
      orderNumber: "SO-9",
      orderType: "manual",
      status: "pending_sp",
      branchId: "branch-1",
      notes: null,
      brandId: "brand-1",
      branch: { name: "Makati" },
      details: [
        { modelId: "model-on", quantity: 1, additionalItem: false, model: { brandId: "brand-1" } },
      ],
    });

    await orderService.updateLines("tenant-1", "user-1", "order-1", {
      hasFullAccess: true,
      canCreateManual: true,
      details: [{ modelId: "model-on", quantity: 1, remarks: "Display unit" }],
    });

    expect(updateLines.mock.calls[0][2].details).toEqual([
      expect.objectContaining({ modelId: "model-on", quantity: 1, remarks: "Display unit" }),
    ]);
    // A note alone is not a line change, so the order stays Manual.
    expect(updateLines.mock.calls[0][2].orderType).toBe("manual");
  });

  it("keeps the first type when an order saved as Special is edited again", async () => {
    findById.mockResolvedValue({
      id: "order-1",
      orderNumber: "SO-9",
      orderType: "special",
      convertedFromType: "manual",
      status: "pending_sp",
      branchId: "branch-1",
      notes: null,
      brandId: "brand-1",
      branch: { name: "Makati" },
      details: [
        { modelId: "model-on", quantity: 2, additionalItem: false, model: { brandId: "brand-1" } },
      ],
    });

    await orderService.updateLines("tenant-1", "user-1", "order-1", {
      hasFullAccess: true,
      canCreateManual: true,
      details: [
        { modelId: "model-on", quantity: 3 },
        { modelId: "model-off", quantity: 1 },
      ],
    });

    const saved = updateLines.mock.calls[0][2];
    expect(saved.orderType).toBe("special");
    expect(saved).not.toHaveProperty("convertedFromType");
  });

  it("refuses an added SKU from another brand when a Team Leader edits a Manual order", async () => {
    findById.mockResolvedValue({
      id: "order-1",
      orderNumber: "SO-9",
      orderType: "manual",
      status: "pending_sp",
      branchId: "branch-1",
      notes: null,
      brandId: "brand-sonique",
      branch: { name: "Makati" },
      details: [
        {
          modelId: "model-on",
          quantity: 1,
          additionalItem: false,
          model: { brandId: "brand-sonique" },
        },
      ],
    });
    findModel.mockImplementation(async (_tenant: string, modelId: string) => ({
      id: modelId,
      brandId: modelId === "model-devant" ? "brand-devant" : "brand-sonique",
      skuCode: modelId,
      status: "active",
    }));

    await expect(
      orderService.updateLines("tenant-1", "user-1", "order-1", {
        hasFullAccess: true,
        canCreateManual: true,
        details: [
          { modelId: "model-on", quantity: 1 },
          { modelId: "model-devant", quantity: 1 },
        ],
      }),
    ).rejects.toThrow(MIXED_ORDER_BRAND_MESSAGE);
    expect(updateLines).not.toHaveBeenCalled();
  });

  it("takes the brand from the lines when the order has no saved brand", async () => {
    findById.mockResolvedValue({
      id: "order-1",
      orderNumber: "SO-9",
      orderType: "manual",
      status: "pending_sp",
      branchId: "branch-1",
      notes: null,
      brandId: null,
      branch: { name: "Makati" },
      details: [
        {
          modelId: "model-on",
          quantity: 1,
          additionalItem: false,
          model: { brandId: "brand-sonique" },
        },
      ],
    });
    findModel.mockImplementation(async (_tenant: string, modelId: string) => ({
      id: modelId,
      brandId: modelId === "model-devant" ? "brand-devant" : "brand-sonique",
      skuCode: modelId,
      status: "active",
    }));

    await expect(
      orderService.updateLines("tenant-1", "user-1", "order-1", {
        hasFullAccess: true,
        canCreateManual: true,
        details: [
          { modelId: "model-on", quantity: 1 },
          { modelId: "model-devant", quantity: 1 },
        ],
      }),
    ).rejects.toThrow(MIXED_ORDER_BRAND_MESSAGE);
  });

  it("accepts an added SKU of the order's brand", async () => {
    findById.mockResolvedValue({
      id: "order-1",
      orderNumber: "SO-9",
      orderType: "manual",
      status: "pending_sp",
      branchId: "branch-1",
      notes: null,
      brandId: "brand-1",
      branch: { name: "Makati" },
      details: [
        { modelId: "model-on", quantity: 1, additionalItem: false, model: { brandId: "brand-1" } },
      ],
    });

    await orderService.updateLines("tenant-1", "user-1", "order-1", {
      hasFullAccess: true,
      canCreateManual: true,
      details: [
        { modelId: "model-on", quantity: 1 },
        { modelId: "model-off", quantity: 1 },
      ],
    });

    expect(findModel).toHaveBeenCalledWith("tenant-1", "model-off");
    expect(findModel).not.toHaveBeenCalledWith("tenant-1", "model-on");
    expect(updateLines).toHaveBeenCalledWith(
      "tenant-1",
      "order-1",
      expect.objectContaining({ orderType: "special", convertedFromType: "manual" }),
      expect.anything(),
    );
  });

  it("keeps a Manual order Manual when a Pending SP save changes nothing", async () => {
    findById.mockResolvedValue({
      id: "order-1",
      orderNumber: "SO-9",
      orderType: "manual",
      status: "pending_sp",
      branchId: "branch-1",
      notes: null,
      branch: { name: "Makati" },
      brandId: "brand-1",
      details: [
        { modelId: "model-on", quantity: 1, additionalItem: false, model: { brandId: "brand-1" } },
      ],
    });

    await orderService.updateLines("tenant-1", "user-1", "order-1", {
      hasFullAccess: true,
      canCreateManual: true,
      details: savedLines("model-on"),
    });

    expect(updateLines).toHaveBeenCalledWith(
      "tenant-1",
      "order-1",
      expect.objectContaining({ orderType: "manual", fromStatus: "pending_sp" }),
      expect.anything(),
    );
  });

  it("stays Special on edit for a special-only creator and still removes a stale generated note", async () => {
    findById.mockResolvedValue({
      id: "order-1",
      orderNumber: "SO-9",
      orderType: "special",
      status: "draft",
      branchId: "branch-1",
      notes: "[Special order — off-planogram: SKU-OFF]",
      branch: { name: "Makati" },
      details: [],
    });

    await orderService.updateLines("tenant-1", "user-1", "order-1", {
      hasFullAccess: true,
      canCreateManual: false,
      details: savedLines("model-on"),
    });

    expect(updateLines).toHaveBeenCalledWith(
      "tenant-1",
      "order-1",
      expect.objectContaining({
        orderType: "special",
        notes: null,
      }),
      expect.anything(),
    );
  });

  it("saves Special and skips Max Qty when a planogram model is re-added through Additional item on create", async () => {
    await orderService.create("tenant-1", "user-1", {
      branchId: "branch-1",
      orderType: "special",
      brandId: "brand-1",
      hasFullAccess: true,
      canCreateManual: true,
      details: [{ modelId: "model-on", quantity: 50, additionalItem: true }],
    });

    expect(validateOrderLines).toHaveBeenCalledWith("tenant-1", "branch-1", "special", [
      { modelId: "model-on", quantity: 50, additionalItem: true },
    ]);
    expect(createOrder).toHaveBeenCalledWith(
      "tenant-1",
      expect.objectContaining({
        orderType: "special",
        details: [expect.objectContaining({ modelId: "model-on", additionalItem: true })],
      }),
    );
  });

  it("saves Special and skips Max Qty when Edit Order puts a planogram model back through Additional item", async () => {
    findById.mockResolvedValue({
      id: "order-1",
      orderNumber: "SO-9",
      orderType: "manual",
      status: "draft",
      branchId: "branch-1",
      notes: null,
      brandId: "brand-1",
      branch: { name: "Makati" },
      details: [
        { modelId: "model-on", quantity: 1, additionalItem: false, model: { brandId: "brand-1" } },
      ],
    });

    await orderService.updateLines("tenant-1", "user-1", "order-1", {
      hasFullAccess: true,
      canCreateManual: true,
      details: [{ modelId: "model-on", quantity: 50, additionalItem: true }],
    });

    expect(validateOrderLines).toHaveBeenLastCalledWith("tenant-1", "branch-1", "special", [
      { modelId: "model-on", quantity: 50, additionalItem: true },
    ]);
    expect(updateLines).toHaveBeenCalledWith(
      "tenant-1",
      "order-1",
      expect.objectContaining({
        orderType: "special",
        convertedFromType: "manual",
        details: [expect.objectContaining({ modelId: "model-on", additionalItem: true })],
      }),
      expect.anything(),
    );
  });

  it("keeps Manual and its Max Qty check on edit when no line came from Additional item", async () => {
    findById.mockResolvedValue({
      id: "order-1",
      orderNumber: "SO-9",
      orderType: "manual",
      status: "draft",
      branchId: "branch-1",
      notes: null,
      brandId: "brand-1",
      branch: { name: "Makati" },
      details: [
        { modelId: "model-on", quantity: 1, additionalItem: false, model: { brandId: "brand-1" } },
      ],
    });

    await orderService.updateLines("tenant-1", "user-1", "order-1", {
      hasFullAccess: true,
      canCreateManual: true,
      details: [{ modelId: "model-on", quantity: 50 }],
    });

    expect(validateOrderLines).toHaveBeenLastCalledWith("tenant-1", "branch-1", "manual", [
      { modelId: "model-on", quantity: 50 },
    ]);
  });

  it("does not reclassify an approved order", async () => {
    findById.mockResolvedValue({
      id: "order-1",
      orderNumber: "SO-9",
      orderType: "special",
      status: "approved",
      branchId: "branch-1",
      notes: "[Special order — off-planogram: SKU-OFF]",
      branch: { name: "Makati" },
      details: [],
    });

    await expect(
      orderService.updateLines("tenant-1", "user-1", "order-1", {
        hasFullAccess: true,
        canCreateManual: true,
        details: savedLines("model-on"),
      }),
    ).rejects.toThrow("This order can no longer be edited.");

    expect(updateLines).not.toHaveBeenCalled();
    expect(findOnPlanogramPairs).not.toHaveBeenCalled();
  });
});
