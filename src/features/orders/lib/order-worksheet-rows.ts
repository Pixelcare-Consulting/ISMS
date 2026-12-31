import type { BranchOrderType, SkuStatus } from "@prisma/client";

import { linePoNumberDraft } from "@/features/orders/lib/line-po-number";
import type { OrderWorksheetLine } from "@/features/orders/types/order-analytics";

export interface WorksheetDraftInput {
  requestedQty: number;
  remarks: string;
  approvedQty: number | null;
  spRemarks: string;
  /** Purchase order number for this model. Empty when there is none. */
  poNumber: string;
  /** Supply Planning text for the SAP row Special Instructions. Empty when there is none. */
  specialInstructions: string;
  additionalItem: boolean;
}

export const EMPTY_WORKSHEET_DRAFT: WorksheetDraftInput = {
  requestedQty: 0,
  remarks: "",
  approvedQty: null,
  spRemarks: "",
  poNumber: "",
  specialInstructions: "",
  additionalItem: false,
};

export interface ProjectedWorksheetLine extends OrderWorksheetLine {
  requestedQty: number;
  remarks: string;
  approvedQty: number | null;
  spRemarks: string;
  poNumber: string;
  specialInstructions: string;
  additionalItem: boolean;
  /** Create mode may block a row. Review and view keep the saved quantity. */
  requestable: boolean;
  /**
   * 1-based position in the unfiltered sheet.
   * Models and planogram lines do not store their own index.
   */
  sheetIndex: number;
}

export interface OrderLineDraftSource {
  modelId: string;
  quantity: number;
  remarks?: string | null;
  spRemarks?: string | null;
  poNumber?: string | null;
  specialInstructions?: string | null;
  approvedQty?: number | null;
}

function wholeQty(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

function blockedStatus(status: SkuStatus): boolean {
  return status === "hold" || status === "retired";
}

export function canRequestWorksheetLine(
  orderType: BranchOrderType,
  line: Pick<OrderWorksheetLine, "newlyOrderable" | "modelStatus" | "sugQty">,
  additionalItem: boolean,
): boolean {
  if (blockedStatus(line.modelStatus)) return false;
  switch (orderType) {
    case "special":
      return line.newlyOrderable || additionalItem;
    case "auto_replenish":
      return line.newlyOrderable;
    case "manual":
      return line.newlyOrderable && line.sugQty != null && line.sugQty > 0;
    default: {
      const _exhaustive: never = orderType;
      return _exhaustive;
    }
  }
}

function capCreateQty(
  orderType: BranchOrderType,
  line: Pick<OrderWorksheetLine, "sugQty">,
  requestedQty: number,
): number {
  const qty = wholeQty(requestedQty);
  if (orderType === "manual" && line.sugQty != null) return Math.min(qty, line.sugQty);
  return qty;
}

/**
 * No. shown on the sheet.
 * A real index wins when the line carries one. Otherwise the number is the
 * 1-based position in the unfiltered sheet, so filtering does not renumber it.
 */
export function worksheetIndexNo(line: {
  indexNo?: number | null;
  sheetIndex: number;
}): number {
  const indexNo = line.indexNo;
  if (typeof indexNo === "number" && Number.isInteger(indexNo) && indexNo > 0) {
    return indexNo;
  }
  return line.sheetIndex;
}

export function projectWorksheetLines(
  lines: readonly OrderWorksheetLine[],
  drafts: Readonly<Record<string, WorksheetDraftInput | undefined>>,
  orderType: BranchOrderType,
  mode: "create" | "readonly",
): ProjectedWorksheetLine[] {
  return lines.map((line, index) => {
    const draft = drafts[line.modelId] ?? EMPTY_WORKSHEET_DRAFT;
    const orderable =
      mode === "create"
        ? canRequestWorksheetLine(orderType, line, draft.additionalItem)
        : true;
    const outOfStock = line.outOfStock === true;
    const requestedQty =
      mode === "create"
        ? orderable
          ? capCreateQty(orderType, line, outOfStock ? (line.lockedQty ?? 0) : draft.requestedQty)
          : 0
        : wholeQty(draft.requestedQty);
    return {
      ...line,
      requestedQty,
      remarks: draft.remarks,
      // Never more than the warehouse has; a locked row approves nothing. The draft is kept, so
      // the typed quantity comes back with a better stocked warehouse.
      approvedQty: outOfStock
        ? lockedApprovedQty(requestedQty)
        : capApprovedQty(
            approvedQtyForRow(requestedQty, draft.approvedQty),
            line.warehouseQty,
          ),
      spRemarks: draft.spRemarks,
      poNumber: draft.poNumber ?? "",
      specialInstructions: draft.specialInstructions ?? "",
      additionalItem: draft.additionalItem,
      requestable: orderable && !(mode === "create" && outOfStock),
      sheetIndex: index + 1,
    };
  });
}

/**
 * Approved quantity shown for a row. Supply Planning may approve 0, less or more than the
 * request, and may approve a model that was not requested. Untouched rows approve what was
 * requested; a row with no request and no approval has none.
 */
export function approvedQtyForRow(
  requestedQty: number,
  approvedQty: number | null,
): number | null {
  const fallback = requestedQty >= 1 ? requestedQty : null;
  if (approvedQty == null || !Number.isInteger(approvedQty) || approvedQty < 0) return fallback;
  return approvedQty;
}

/** Limits an approval to the picked warehouse's stock. Unset when stock is not known. */
function capApprovedQty(approvedQty: number | null, warehouseQty?: number): number | null {
  if (approvedQty == null || warehouseQty == null) return approvedQty;
  return Math.min(approvedQty, warehouseQty);
}

/** The source warehouse has none: a requested row approves 0, any other row has no approval. */
function lockedApprovedQty(requestedQty: number): number | null {
  return requestedQty >= 1 ? 0 : null;
}

export function draftsForOrderLines(
  worksheetLines: readonly OrderWorksheetLine[],
  orderLines: readonly OrderLineDraftSource[],
): Record<string, WorksheetDraftInput> {
  const byModel = new Map(orderLines.map((line) => [line.modelId, line]));
  const drafts: Record<string, WorksheetDraftInput> = {};
  for (const line of worksheetLines) {
    const orderLine = byModel.get(line.modelId);
    const requestedQty = wholeQty(orderLine?.quantity ?? 0);
    drafts[line.modelId] = {
      requestedQty,
      remarks: orderLine?.remarks ?? "",
      spRemarks: orderLine?.spRemarks ?? "",
      poNumber: linePoNumberDraft(orderLine?.poNumber),
      specialInstructions: orderLine?.specialInstructions ?? "",
      approvedQty: orderLine?.approvedQty ?? (requestedQty >= 1 ? requestedQty : null),
      additionalItem: false,
    };
  }
  return drafts;
}
