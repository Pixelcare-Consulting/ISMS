jest.mock("@/features/orders/repositories/order.repository", () => ({
  orderRepository: { findSapRoutingContext: jest.fn(), findOrderableModels: jest.fn() },
}));
jest.mock("@/features/sap/services/sap-service-layer.service", () => ({
  sapServiceLayerService: { getCredentials: jest.fn() },
}));
jest.mock("@/features/sap/services/sap-warehouse-stock", () => ({
  fetchSapWarehouseItemStock: jest.fn(),
}));
jest.mock("@/lib/shared/logger", () => ({ logger: { warn: jest.fn() } }));

import { orderRepository } from "@/features/orders/repositories/order.repository";
import {
  assertApprovalInStock,
  assertRequestInStock,
  readOrderWarehouseStock,
} from "@/features/orders/services/order-warehouse-stock.service";
import { sapServiceLayerService } from "@/features/sap/services/sap-service-layer.service";
import { fetchSapWarehouseItemStock } from "@/features/sap/services/sap-warehouse-stock";

const getCredentials = sapServiceLayerService.getCredentials as jest.Mock;
const fetchStock = fetchSapWarehouseItemStock as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  getCredentials.mockResolvedValue({ id: "sl-1" });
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

  it("refuses a request with no stock in the branch's warehouse, without naming a quantity", async () => {
    await expect(
      assertRequestInStock("t", { branchId: "b", modelIds: ["m1", "m2"] }),
    ).rejects.toThrow("No warehouse stock for SKU-2. Remove it from the order.");
    expect(fetchStock).toHaveBeenCalledWith({ id: "sl-1" }, "WP");
  });

  it("refuses an approval with no stock and names the warehouse", async () => {
    await expect(assertApprovalInStock("t", "WP", ["SKU-1", "SKU-9"])).rejects.toThrow(
      "WP has no stock for SKU-9.",
    );
    await expect(assertApprovalInStock("t", "WP", ["SKU-1"])).resolves.toBeUndefined();
  });

  it("does not block when SAP is down or not configured", async () => {
    fetchStock.mockRejectedValueOnce(new Error("timeout"));
    await expect(assertApprovalInStock("t", "WP", ["SKU-9"])).resolves.toBeUndefined();
    getCredentials.mockResolvedValueOnce(null);
    await expect(assertApprovalInStock("t", "WP", ["SKU-9"])).resolves.toBeUndefined();
  });
});
