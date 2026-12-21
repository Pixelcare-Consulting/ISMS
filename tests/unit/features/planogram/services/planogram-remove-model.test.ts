const mockListOpenOrders = jest.fn();
const mockDeleteEntry = jest.fn();

jest.mock("@/features/planogram/repositories/planogram.repository", () => ({
  planogramRepository: {
    findPlanogramEntryById: jest.fn(async () => ({ id: "p1", branchId: "b1", modelId: "m1" })),
    listOpenOrdersForModel: (...args: unknown[]) => mockListOpenOrders(...args),
    deleteMil: jest.fn(),
    deleteEntry: (...args: unknown[]) => mockDeleteEntry(...args),
  },
}));
jest.mock("@/features/master-data/repositories/master-data.repository", () => ({
  masterDataRepository: {},
}));
jest.mock("@/features/reason-status/repositories/reason-status.repository", () => ({
  reasonStatusRepository: {},
}));
jest.mock("@/features/audit/services/audit.service", () => ({
  auditService: { log: jest.fn() },
}));

import { planogramService } from "@/features/planogram/services/planogram.service";

const order = (orderNumber: string) => ({
  orderNumber,
  orderType: "auto_replenish",
  status: "pending_tl",
});

describe("planogramService remove with open orders", () => {
  beforeEach(() => jest.clearAllMocks());

  it("names the blocking order", async () => {
    mockListOpenOrders.mockResolvedValue([order("ORD-1")]);
    await expect(
      planogramService.removeModel({ tenantId: "t1", actorUserId: "u1", planogramId: "p1" }),
    ).rejects.toThrow(
      "Cannot remove model with open pending orders: ORD-1 (Auto replenish, Pending TL)",
    );
    expect(mockDeleteEntry).not.toHaveBeenCalled();
  });

  it("shortens a long list in bulk remove", async () => {
    mockListOpenOrders.mockResolvedValue(["A", "B", "C", "D", "E"].map(order));
    const result = await planogramService.removeModels({
      tenantId: "t1",
      actorUserId: "u1",
      branchId: "b1",
      planogramIds: ["p1"],
    });
    expect(result.removed).toBe(0);
    expect(result.errors[0]?.message).toMatch(/C \(Auto replenish, Pending TL\) and 2 more$/);
  });

  it("removes the model when nothing is open", async () => {
    mockListOpenOrders.mockResolvedValue([]);
    await planogramService.removeModel({ tenantId: "t1", actorUserId: "u1", planogramId: "p1" });
    expect(mockDeleteEntry).toHaveBeenCalledWith("t1", "p1");
  });
});
