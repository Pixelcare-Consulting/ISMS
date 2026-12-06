import type { BranchOrderStatus, BranchOrderType } from "@prisma/client";

/** Generated line appended when a saved order still has off-planogram SKUs. */
export function specialOffPlanogramNote(skus: readonly string[]): string {
  return `[Special order — off-planogram: ${skus.join(", ")}]`;
}

const GENERATED_SPECIAL_NOTE = /^\[Special order — off-planogram: .*\]$/;

/**
 * Approved, rejected, and cancelled orders keep the type they already have.
 * Editing those rows is refused separately.
 */
export function isClosedOrderStatus(status: BranchOrderStatus): boolean {
  switch (status) {
    case "approved":
    case "rejected":
    case "cancelled":
      return true;
    case "draft":
    case "pending_ps":
    case "pending_tl":
    case "pending_sp":
    case "pending_logistics":
      return false;
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}

/**
 * Type for the lines about to be saved.
 * Auto replenish is left alone. A closed order is left alone.
 * Lines changed while Pending SP (the Team Leader's edit), or any off-planogram or
 * Additional item line, make it Special. Otherwise someone who can create Manual
 * orders gets Manual. A special-only creator stays Special.
 */
export function resolveSavedOrderType(input: {
  orderType: BranchOrderType;
  status?: BranchOrderStatus;
  /** An off-planogram line or a line added through Additional item. */
  hasSpecialLine: boolean;
  /** Lines differ from the saved ones and the order is Pending SP. */
  editedWhilePending?: boolean;
  canCreateManual: boolean;
}): BranchOrderType {
  if (input.orderType === "auto_replenish") return "auto_replenish";
  if (input.status && isClosedOrderStatus(input.status)) return input.orderType;
  if (input.editedWhilePending || input.hasSpecialLine) return "special";
  if (input.canCreateManual) return "manual";
  if (input.orderType === "special") return "special";
  return "manual";
}

/**
 * Type the edit dialog lists SKUs and checks the ordering window for. A Manual order
 * changed while Pending SP is saved as Special, so it gets Special's SKUs and no Max Qty.
 */
export function lineEditOrderType(
  orderType: BranchOrderType,
  status: BranchOrderStatus,
): BranchOrderType {
  return orderType === "manual" && status === "pending_sp" ? "special" : orderType;
}

/** Whether the lines being saved differ (model or quantity) from the order's lines. */
export function orderLinesChanged(
  saved: readonly { modelId: string; quantity: number }[],
  next: readonly { modelId: string; quantity: number }[],
): boolean {
  if (saved.length !== next.length) return true;
  const savedQty = new Map(saved.map((line) => [line.modelId, line.quantity]));
  return next.some((line) => savedQty.get(line.modelId) !== line.quantity);
}

/**
 * Replace the generated off-planogram line with the SKUs still being saved.
 * An empty list removes that line and leaves the person's own note.
 */
export function refreshSpecialOrderNote(
  notes: string | null | undefined,
  offPlanogramSkus: readonly string[],
): string | null {
  const kept = (notes ?? "")
    .split(/\r?\n/)
    .filter((line) => !GENERATED_SPECIAL_NOTE.test(line.trim()));
  if (offPlanogramSkus.length > 0) {
    kept.push(specialOffPlanogramNote(offPlanogramSkus));
  }
  const text = kept.join("\n").trim();
  return text.length > 0 ? text : null;
}
