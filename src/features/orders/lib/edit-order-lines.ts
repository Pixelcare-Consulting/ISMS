import type { BranchOrderStatus, BranchOrderType } from "@prisma/client";

import { buildOrderCreateDetails } from "@/features/orders/lib/order-create-details";
import {
  canRequestWorksheetLine,
  EMPTY_WORKSHEET_DRAFT,
  type WorksheetDraftInput,
} from "@/features/orders/lib/order-worksheet-rows";
import { isClosedOrderStatus } from "@/features/orders/lib/special-order-classification";
import type { OrderWorksheetLine } from "@/features/orders/types/order-analytics";

/**
 * Worksheet drafts for the Edit Order page. A model already on the order starts at its
 * saved quantity and note. A saved line the sheet would not let a new order request (off
 * the planogram, or no suggestion) is kept editable as an extra item, so editing never
 * drops it. Drafts the person already changed are kept when the sheet reloads.
 */
export function editOrderDrafts(input: {
  worksheetLines: readonly OrderWorksheetLine[];
  orderLines: readonly { modelId: string; quantity: number; note: string | null }[];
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
 * Lines the edit saves: models with a quantity of at least 1, with a trimmed note or null.
 * `additionalItem` is true only for a model added (or put back) through Additional item on
 * this page, so the server saves the order as Special and skips Max Qty for it.
 */
export function editOrderLines(
  lines: readonly {
    modelId: string;
    requestedQty: number;
    remarks: string;
    additionalItem?: boolean;
  }[],
  removedIds: ReadonlySet<string>,
  extraIds: ReadonlySet<string> = new Set(),
): { modelId: string; quantity: number; remarks: string | null; additionalItem: boolean }[] {
  return buildOrderCreateDetails(lines, removedIds).map((line) => ({
    modelId: line.modelId,
    quantity: line.quantity,
    remarks: line.remarks,
    additionalItem: extraIds.has(line.modelId),
  }));
}

/**
 * True while a model added through Additional item on this page (a new one, or one put
 * back after it was removed) is still on the order with a quantity of at least 1.
 */
export function editOrderHasNewExtraItem(input: {
  extraIds: ReadonlySet<string>;
  removedIds: ReadonlySet<string>;
  drafts: Readonly<Record<string, { requestedQty: number } | undefined>>;
}): boolean {
  for (const modelId of input.extraIds) {
    if (input.removedIds.has(modelId)) continue;
    const qty = input.drafts[modelId]?.requestedQty ?? 0;
    if (Number.isFinite(qty) && qty >= 1) return true;
  }
  return false;
}

/**
 * Type the Edit Order sheet lists and caps quantities with. A new extra item makes the
 * order Special, so Manual's suggestion cap no longer applies, the same as Create Order.
 */
export function editSheetOrderType(
  sheetType: BranchOrderType,
  hasNewExtraItem: boolean,
): BranchOrderType {
  return hasNewExtraItem && sheetType === "manual" ? "special" : sheetType;
}

/**
 * Type shown before saving. The server decides on save with `resolveSavedOrderType`:
 * changed lines at Pending SP, or a new extra item, make the order Special.
 */
export function editedOrderType(input: {
  orderType: BranchOrderType;
  status: BranchOrderStatus;
  linesChanged: boolean;
  hasNewExtraItem: boolean;
}): BranchOrderType {
  if (input.orderType === "auto_replenish" || isClosedOrderStatus(input.status)) {
    return input.orderType;
  }
  if (input.status === "pending_sp" && input.linesChanged) return "special";
  if (input.hasNewExtraItem) return "special";
  return input.orderType;
}
