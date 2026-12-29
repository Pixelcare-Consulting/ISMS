import { orderRepository } from "@/features/orders/repositories/order.repository";
import { orderSourceWarehouse } from "@/features/orders/services/order-sap-routing";
import { sapServiceLayerService } from "@/features/sap/services/sap-service-layer.service";
import { fetchSapWarehouseItemStock } from "@/features/sap/services/sap-warehouse-stock";
import { logger } from "@/lib/shared/logger";

/**
 * NOT_CONFIGURED: the company has no SAP connection. UNREADABLE: SAP or the warehouse could
 * not be read. Neither blocks an order, so a SAP outage does not stop ordering.
 */
export type OrderWarehouseStock =
  | {
      status: "READ";
      warehouseCode: string;
      /** Whole units in stock less committed. Only SKUs with at least 1. */
      availableBySku: Record<string, number>;
    }
  | { status: "NOT_CONFIGURED" }
  | { status: "UNREADABLE" };

/** Live SAP stock of one warehouse. ISMS does not mirror it. */
export async function readOrderWarehouseStock(
  tenantId: string,
  warehouseCode: string,
): Promise<OrderWarehouseStock> {
  try {
    const creds = await sapServiceLayerService.getCredentials(tenantId);
    if (!creds) return { status: "NOT_CONFIGURED" };
    const stock = await fetchSapWarehouseItemStock(creds, warehouseCode);
    const available = stock
      .map((item) => [item.itemCode, Math.floor(item.available)] as const)
      .filter(([, quantity]) => quantity >= 1);
    return { status: "READ", warehouseCode, availableBySku: Object.fromEntries(available) };
  } catch (error) {
    logger.warn({ err: error, tenantId, warehouseCode }, "Could not read SAP warehouse stock");
    return { status: "UNREADABLE" };
  }
}

/** Stock of the warehouse a request ships from until Supply Planning picks another one. */
export async function readRequestWarehouseStock(
  tenantId: string,
  branchId: string,
  orderId?: string,
): Promise<OrderWarehouseStock> {
  const context = await orderRepository.findSapRoutingContext(tenantId, branchId, orderId);
  const source = context.branch
    ? orderSourceWarehouse({
        branch: context.branch,
        mainWarehouse: context.mainWarehouse,
        orderSourceWarehouse: context.orderSourceWarehouse,
      })
    : null;
  if (!source) return { status: "UNREADABLE" };
  return readOrderWarehouseStock(tenantId, source.code);
}

function missingSkus(stock: OrderWarehouseStock, skuCodes: readonly string[]): string[] {
  if (stock.status !== "READ") return [];
  return [...new Set(skuCodes)].filter((sku) => !stock.availableBySku[sku]);
}

/** Refuses requested models the source warehouse has none of. */
export async function assertRequestInStock(
  tenantId: string,
  input: { branchId: string; orderId?: string; modelIds: readonly string[] },
): Promise<void> {
  if (input.modelIds.length === 0) return;
  const [stock, models] = await Promise.all([
    readRequestWarehouseStock(tenantId, input.branchId, input.orderId),
    orderRepository.findOrderableModels(tenantId, input.modelIds),
  ]);
  const missing = missingSkus(
    stock,
    models.map((model) => model.skuCode),
  );
  if (missing.length > 0) {
    throw new Error(`No warehouse stock for ${missing.join(", ")}. Remove it from the order.`);
  }
}

/** Refuses approved models the warehouse the order ships from has none of. */
export async function assertApprovalInStock(
  tenantId: string,
  warehouseCode: string,
  skuCodes: readonly string[],
): Promise<void> {
  const missing = missingSkus(await readOrderWarehouseStock(tenantId, warehouseCode), skuCodes);
  if (missing.length > 0) {
    throw new Error(
      `${warehouseCode} has no stock for ${missing.join(", ")}. Approve 0 or pick another source warehouse.`,
    );
  }
}
