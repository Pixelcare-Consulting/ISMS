import type { BranchOrderType } from "@prisma/client";

import { masterDataRepository } from "@/features/master-data/repositories/master-data.repository";
import { planogramRepository } from "@/features/planogram/repositories/planogram.repository";

/** Max Qty and what is left of it after STK, or null when the model is off the planogram. */
async function planogramCapacity(
  tenantId: string,
  branchId: string,
  modelId: string,
): Promise<{ maxQty: number; remaining: number } | null> {
  const planogram = await planogramRepository.findPlanogramEntry(tenantId, branchId, modelId);
  if (!planogram) return null;
  const stockCount = await planogramRepository.countStockForModel(tenantId, branchId, modelId);
  return { maxQty: planogram.maxQty, remaining: Math.max(0, planogram.maxQty - stockCount) };
}

/** Planogram, hold/retired, and Max Qty − STK checks used by typed orders. */
export async function validateOrderLines(
  tenantId: string,
  branchId: string,
  orderType: BranchOrderType,
  details: { modelId: string; quantity: number }[],
) {
  if (details.length === 0) throw new Error("Order must include at least one line");

  for (const line of details) {
    if (line.quantity < 1) throw new Error("Quantity must be at least 1");

    const model = await masterDataRepository.findModel(tenantId, line.modelId);
    if (!model) throw new Error(`Model not found: ${line.modelId}`);

    if (model.status === "hold" || model.status === "retired") {
      throw new Error(`SKU ${model.skuCode} is ${model.status} and cannot be ordered`);
    }

    if (orderType === "special") continue;

    const capacity = await planogramCapacity(tenantId, branchId, line.modelId);
    if (!capacity) {
      throw new Error(
        `SKU ${model.skuCode} is not on the branch planogram. Use a special order for off-planogram SKUs.`,
      );
    }
    if (line.quantity > capacity.remaining) {
      throw new Error(
        `Quantity for ${model.skuCode} exceeds Max Qty (${capacity.remaining} remaining of ${capacity.maxQty})`,
      );
    }
  }
}

/**
 * True when a planogram line asks for more than Max Qty − STK. Off-planogram lines are
 * left out: the off-planogram rule already covers them.
 */
export async function anyLineOverMaxQty(
  tenantId: string,
  branchId: string,
  details: readonly { modelId: string; quantity: number }[],
): Promise<boolean> {
  for (const line of details) {
    const capacity = await planogramCapacity(tenantId, branchId, line.modelId);
    if (capacity && line.quantity > capacity.remaining) return true;
  }
  return false;
}
