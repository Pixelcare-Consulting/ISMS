jest.mock("@/lib/database/client", () => ({
  prisma: { serviceCenterOrder: { findFirst: jest.fn() }, $transaction: jest.fn() },
}));
jest.mock("@/features/audit/services/audit.service", () => ({ auditService: { log: jest.fn() } }));
jest.mock("@/features/orders/services/order-sap-close", () => ({}));
jest.mock("@/features/orders/services/order-warehouse-stock.service", () => ({
  assertApprovalInStock: jest.fn(),
}));
jest.mock("@/features/sap/services/sap.service", () => ({
  sapService: { emitServiceCenterOrder: jest.fn() },
}));
jest.mock("@/features/service-center-ordering/services/sc-order-worksheet", () => ({}));
jest.mock("@/features/service-center-ordering/services/sc-ordering-sap", () => ({}));
jest.mock("@/features/service-center-ordering/services/sc-ordering-settings.service", () => ({}));

import { assertApprovalInStock } from "@/features/orders/services/order-warehouse-stock.service";
import { sapService } from "@/features/sap/services/sap.service";
import { scOrderService } from "@/features/service-center-ordering/services/sc-order.service";
import { prisma } from "@/lib/database/client";

it("refuses to approve a service center order above warehouse stock, before writing anything", async () => {
  (prisma.serviceCenterOrder.findFirst as jest.Mock).mockResolvedValue({
    sapWarehouseCode: "WP",
    details: [{ quantity: 5, approvedQty: null, model: { skuCode: "SKU-1" } }],
  });
  (assertApprovalInStock as jest.Mock).mockRejectedValue(new Error("not enough stock"));

  await expect(
    scOrderService.approve("t", "u", { id: "o1", orderNumber: "SCO-1", status: "pending_sp" }),
  ).rejects.toThrow("not enough stock");

  expect(assertApprovalInStock).toHaveBeenCalledWith(
    "t",
    expect.objectContaining({
      warehouseCode: "WP",
      orderNumber: "SCO-1",
      lines: [{ skuCode: "SKU-1", quantity: 5 }],
    }),
  );
  expect(prisma.$transaction).not.toHaveBeenCalled();
  expect(sapService.emitServiceCenterOrder).not.toHaveBeenCalled();
});
