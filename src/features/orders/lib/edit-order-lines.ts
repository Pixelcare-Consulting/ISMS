import type { BranchOrderStatus, BranchOrderType } from "@prisma/client";

import { linePoNumberDraft } from "@/features/orders/lib/line-po-number";
import { buildOrderCreateDetails, type OrderCreateDetail } from "@/features/orders/lib/order-create-details";
import {
  canRequestWorksheetLine,
  EMPTY_WORKSHEET_DRAFT,
  type WorksheetDraftInput,
} from "@/features/orders/lib/order-worksheet-rows";
import { isClosedOrderStatus } from "@/features/orders/lib/special-order-classification";
import type { OrderWorksheetLine } from "@/features/orders/types/order-analytics";

/**
 * Worksheet drafts for the Edit Order page. A model already on the order starts at its
 * saved quantity, note and PO number. A saved line the sheet would not let a new order request (off
 * the planogram, or no suggestion) is kept editable as an extra item, so editing never
 * drops it. Drafts the person already changed are kept when the sheet reloads.
 */
export function editOrderDrafts(input: {
  worksheetLines: readonly OrderWorksheetLine[];
  orderLines: readonly {
    modelId: string;
    quantity: number;
    note: string | null;
    poNumber?: string | null;
  }[];
  sheetType: BranchOrderType;
  previous: Readonly<Record<string, WorksheetDraftInput | undefined>>;
  /** Models added through Additional item on this page. */
  additionalIds: ReadonlySet<string>;
}): Record<string, WorksheetDraftInput> {
  const saved = new Map(input.orderLines.map((line) => [line.modelId, line]));
  const drafts: Record<string, WorksheetDraftInput> = {};
  for (const line of input.worksheetLines) {
    const previous = input.previous[line.modelId];
    if (previous) {
      drafts[line.modelId] = previous;
      continue;
    }
    const orderLine = saved.get(line.modelId);
    if (orderLine) {
      drafts[line.modelId] = {
        ...EMPTY_WORKSHEET_DRAFT,
        requestedQty: Math.max(0, Math.floor(orderLine.quantity)),
        remarks: orderLine.note ?? "",
        poNumber: linePoNumberDraft(orderLine.poNumber),
        additionalItem: !canRequestWorksheetLine(input.sheetType, line, false),
      };
      continue;
    }
    drafts[line.modelId] = input.additionalIds.has(line.modelId)
      ? { ...EMPTY_WORKSHEET_DRAFT, requestedQty: 1, additionalItem: true }
      : { ...EMPTY_WORKSHEET_DRAFT };
  }
  return drafts;
}

/**
 * Lines the edit saves: models with a quantity of at least 1, with a trimmed note and PO number or null.
 * `additionalItem` is true only for a model added (or put back) through Additional item on
 * this page, so the server saves the order as Special and skips Max Qty for it.
 */
export function editOrderLines(
  lines: readonly {
    modelId: string;
    requestedQty: number;
    remarks: string;
    poNumber?: string | null;
    additionalItem?: boolean;
  }[],
  removedIds: ReadonlySet<string>,
  extraIds: ReadonlySet<string> = new Set(),
): OrderCreateDetail[] {
  return buildOrderCreateDetails(lines, removedIds).map((line) => ({
    ...line,
    additionalItem: extraIds.has(line.modelId),
  }));
}

/**
 * True while a model added through Additional item on this page (a new one, or one put
 * back after it was removed) is still on the sheet, whatever its quantity. Removing it
 * again ends it.
 */
export function editOrderHasNewExtraItem(input: {
  extraIds: ReadonlySet<string>;
  removedIds: ReadonlySet<string>;
}): boolean {
  for (const modelId of input.extraIds) {
    if (!input.removedIds.has(modelId)) return true;
  }
  return false;
}

/**
 * Whether Edit Order may take a planogram line past Max Qty − STK (the order then saves as
 * Special): a Pending SP edit, which already needs the type's "Edit while Pending SP", or
 * someone who can create Special. A draft edit without Special create keeps the cap.
 */
export function canEditPastMaxQty(input: {
  status: BranchOrderStatus;
  canCreateSpecial: boolean;
}): boolean {
  return input.status === "pending_sp" || input.canCreateSpecial;
}

/**
 * Type the Edit Order sheet lists and caps quantities with. A new extra item makes the
 * order Special, so Manual's suggestion cap no longer applies, the same as Create Order.
 * An editor who may go past Max Qty gets the same uncapped sheet, so planogram rows at
 * Max Qty (suggestion 0) take a quantity too.
 */
export function editSheetOrderType(
  sheetType: BranchOrderType,
  hasNewExtraItem: boolean,
  canExceedMaxQty = false,
): BranchOrderType {
  return (hasNewExtraItem || canExceedMaxQty) && sheetType === "manual" ? "special" : sheetType;
}

/**
 * True when a planogram row asks for more than its Max Qty − STK (the Sug column).
 * Off-planogram rows have no suggestion and are left to the off-planogram rule.
 */
export function editOrderOverMaxQty(
  lines: readonly { requestedQty: number; onPlanogram: boolean; sugQty: number | null }[],
): boolean {
  return lines.some(
    (line) => line.onPlanogram && line.sugQty != null && line.requestedQty > line.sugQty,
  );
}

/**
 * Type shown before saving. The server decides on save with `resolveSavedOrderType`:
 * a new extra item, or a quantity past Max Qty, makes the order Special. Quantity changes
 * within Max Qty do not, including a Team Leader's edit at Pending SP.
 */
export function editedOrderType(input: {
  orderType: BranchOrderType;
  status: BranchOrderStatus;
  hasNewExtraItem: boolean;
  overMaxQty?: boolean;
}): BranchOrderType {
  if (input.orderType === "auto_replenish" || isClosedOrderStatus(input.status)) {
    return input.orderType;
  }
  if (input.hasNewExtraItem || input.overMaxQty) return "special";
  return input.orderType;
}
