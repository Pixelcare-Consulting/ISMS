jest.mock("@/features/orders/repositories/order.repository", () => ({
  orderRepository: { findSapRoutingContext: jest.fn(), findOrderableModels: jest.fn() },
}));
jest.mock("@/features/sap/services/sap-service-layer.service", () => ({
  sapServiceLayerService: { getCredentials: jest.fn() },
}));
jest.mock("@/features/sap/services/sap-warehouse-stock", () => ({
  fetchSapWarehouseItemStock: jest.fn(),
}));
jest.mock("@/features/sap/services/sap-order-documents", () => ({
  findOwnCommittedUnits: jest.fn(),
}));
jest.mock("@/lib/shared/logger", () => ({ logger: { warn: jest.fn() } }));

import { orderRepository } from "@/features/orders/repositories/order.repository";
import {
  assertApprovalInStock,
  assertRequestInStock,
  readOrderWarehouseStock,
} from "@/features/orders/services/order-warehouse-stock.service";
import { findOwnCommittedUnits } from "@/features/sap/services/sap-order-documents";
import { sapServiceLayerService } from "@/features/sap/services/sap-service-layer.service";
import { fetchSapWarehouseItemStock } from "@/features/sap/services/sap-warehouse-stock";

const getCredentials = sapServiceLayerService.getCredentials as jest.Mock;
const ownUnits = findOwnCommittedUnits as jest.Mock;
const fetchStock = fetchSapWarehouseItemStock as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  getCredentials.mockResolvedValue({ id: "sl-1" });
  ownUnits.mockResolvedValue(new Map());
  fetchStock.mockResolvedValue([
    { itemCode: "SKU-1", inStock: 9, committed: 2, available: 7 },
    { itemCode: "SKU-2", inStock: 3, committed: 3, available: 0 },
  ]);
  (orderRepository.findSapRoutingContext as jest.Mock).mockResolvedValue({
    branch: { primaryWarehouse: { id: "w1", code: "WP" } },
    mainWarehouse: { id: "wm", code: "WM" },
    orderSourceWarehouse: null,
  });
  (orderRepository.findOrderableModels as jest.Mock).mockResolvedValue([
    { id: "m1", skuCode: "SKU-1" },
    { id: "m2", skuCode: "SKU-2" },
  ]);
});

describe("order warehouse stock", () => {
  it("lists only SKUs with something available after committed", async () => {
    await expect(readOrderWarehouseStock("t", "WP")).resolves.toEqual({
      status: "READ",
      warehouseCode: "WP",
      availableBySku: { "SKU-1": 7 },
    });
  });

  const request = (lines: { modelId: string; quantity: number }[], askedQty?: Map<string, number>) =>
    assertRequestInStock("t", { branchId: "b", lines, askedQty });
  const approve = (...lines: [string, number][]) =>
    assertApprovalInStock("t", {
      warehouseCode: "WP",
      orderNumber: "ORD-1",
      lines: lines.map(([skuCode, quantity]) => ({ skuCode, quantity })),
      hint: "Lower it.",
    });

  it("refuses a request above the branch warehouse's stock, without naming a quantity", async () => {
    await expect(request([{ modelId: "m1", quantity: 7 }])).resolves.toBeUndefined();
    await expect(
      request([
        { modelId: "m1", quantity: 8 },
        { modelId: "m2", quantity: 1 },
      ]),
    ).rejects.toThrow(
      "Not enough warehouse stock for SKU-1, SKU-2. Lower the quantity or remove it from the order.",
    );
    expect(fetchStock).toHaveBeenCalledWith({ id: "sl-1" }, "WP");
  });

  it("adds up a model listed twice", async () => {
    await expect(
      request([
        { modelId: "m1", quantity: 4 },
        { modelId: "m1", quantity: 4 },
      ]),
    ).rejects.toThrow("Not enough warehouse stock for SKU-1.");
  });

  it("keeps what a pending order already asked for, but not a raise", async () => {
    const asked = new Map([["m1", 9]]);
    await expect(request([{ modelId: "m1", quantity: 9 }], asked)).resolves.toBeUndefined();
    await expect(request([{ modelId: "m1", quantity: 8 }], asked)).resolves.toBeUndefined();
    await expect(request([{ modelId: "m1", quantity: 10 }], asked)).rejects.toThrow("SKU-1");
  });

  it("refuses an approval above the warehouse's stock and says what is available", async () => {
    await expect(approve(["SKU-1", 8], ["SKU-9", 1])).rejects.toThrow(
      "WP does not have enough stock for SKU-1 (7 available, 8 to approve), SKU-9 (0 available, 1 to approve). Lower it.",
    );
    await expect(approve(["SKU-1", 7], ["SKU-9", 0])).resolves.toBeUndefined();
  });

  it("does not count units the order already holds from a failed attempt", async () => {
    ownUnits.mockResolvedValue(new Map([["SKU-1", 2]]));
    await expect(approve(["SKU-1", 9])).resolves.toBeUndefined();
    expect(ownUnits).toHaveBeenCalledWith({ id: "sl-1" }, "ORD-1", "WP");
  });

  it("does not block when SAP is down or not configured", async () => {
    fetchStock.mockRejectedValueOnce(new Error("timeout"));
    await expect(approve(["SKU-9", 1])).resolves.toBeUndefined();
    getCredentials.mockResolvedValueOnce(null);
    await expect(approve(["SKU-9", 1])).resolves.toBeUndefined();
  });
});
