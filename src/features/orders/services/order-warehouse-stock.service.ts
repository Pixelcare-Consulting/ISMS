import { orderRepository } from "@/features/orders/repositories/order.repository";
import { orderSourceWarehouse } from "@/features/orders/services/order-sap-routing";
import { findOwnCommittedUnits } from "@/features/sap/services/sap-order-documents";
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

/**
 * Live SAP stock of one warehouse. ISMS does not mirror it. Pass `orderNumber` when
 * approving, so units the order already holds from a failed attempt stay available to it.
 */
export async function readOrderWarehouseStock(
  tenantId: string,
  warehouseCode: string,
  orderNumber?: string,
): Promise<OrderWarehouseStock> {
  try {
    const creds = await sapServiceLayerService.getCredentials(tenantId);
    if (!creds) return { status: "NOT_CONFIGURED" };
    const [stock, ownUnits] = await Promise.all([
      fetchSapWarehouseItemStock(creds, warehouseCode),
      orderNumber ? findOwnCommittedUnits(creds, orderNumber, warehouseCode) : null,
    ]);
    const available = stock
      .map((item) => {
        const own = ownUnits?.get(item.itemCode) ?? 0;
        return [item.itemCode, Math.floor(item.inStock - item.committed + own)] as const;
      })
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

function sumBy<T>(
  lines: readonly T[],
  key: (line: T) => string,
  quantity: (line: T) => number,
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const line of lines) totals.set(key(line), (totals.get(key(line)) ?? 0) + quantity(line));
  return totals;
}

/** SKUs asking for more than is available. Empty when stock is unknown. */
function shortSkus(
  stock: OrderWarehouseStock,
  quantityBySku: ReadonlyMap<string, number>,
): { skuCode: string; quantity: number; available: number }[] {
  if (stock.status !== "READ") return [];
  return [...quantityBySku]
    .map(([skuCode, quantity]) => ({
      skuCode,
      quantity,
      available: stock.availableBySku[skuCode] ?? 0,
    }))
    .filter((line) => line.quantity > line.available);
}

/**
 * Refuses a request for more than the source warehouse has. The message names no quantity:
 * requesters must not see warehouse stock. `askedQty` is what the order already asked for
 * per model; a line that is not raised is kept even if stock has since run out.
 */
export async function assertRequestInStock(
  tenantId: string,
  input: {
    branchId: string;
    orderId?: string;
    lines: readonly { modelId: string; quantity: number }[];
    askedQty?: ReadonlyMap<string, number>;
  },
): Promise<void> {
  const requested = [
    ...sumBy(
      input.lines,
      (line) => line.modelId,
      (line) => line.quantity,
    ),
  ].filter(([modelId, quantity]) => quantity > (input.askedQty?.get(modelId) ?? 0));
  if (requested.length === 0) return;
  const [stock, models] = await Promise.all([
    readRequestWarehouseStock(tenantId, input.branchId, input.orderId),
    orderRepository.findOrderableModels(
      tenantId,
      requested.map(([modelId]) => modelId),
    ),
  ]);
  const skuByModel = new Map(models.map((model) => [model.id, model.skuCode]));
  const short = shortSkus(
    stock,
    new Map(
      requested.flatMap(([modelId, quantity]) => {
        const skuCode = skuByModel.get(modelId);
        return skuCode ? [[skuCode, quantity] as const] : [];
      }),
    ),
  );
  if (short.length > 0) {
    throw new Error(
      `Not enough warehouse stock for ${short.map((line) => line.skuCode).join(", ")}. Lower the quantity or remove it from the order.`,
    );
  }
}

/** Refuses an approval for more than the warehouse the order ships from has. */
export async function assertApprovalInStock(
  tenantId: string,
  input: {
    warehouseCode: string;
    orderNumber: string;
    lines: readonly { skuCode: string; quantity: number }[];
    /** What the approver can do about it. Closes the message. */
    hint: string;
  },
): Promise<void> {
  const quantityBySku = sumBy(
    input.lines,
    (line) => line.skuCode,
    (line) => line.quantity,
  );
  const stock = await readOrderWarehouseStock(tenantId, input.warehouseCode, input.orderNumber);
  const short = shortSkus(stock, quantityBySku);
  if (short.length > 0) {
    const detail = short
      .map((line) => `${line.skuCode} (${line.available} available, ${line.quantity} to approve)`)
      .join(", ");
    throw new Error(`${input.warehouseCode} does not have enough stock for ${detail}. ${input.hint}`);
  }
}
