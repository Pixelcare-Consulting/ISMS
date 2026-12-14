import { isServiceDocumentTypeName } from "@/features/sales/constants/process-return";
import { reasonStatusRepository } from "@/features/reason-status/repositories/reason-status.repository";
import {
  isReturnHistoryStatus,
  isScServiceOpenReturnStatus,
  lineReturnRequest,
  RESERVE_ODRF_STATUS,
  requestCoversLine,
  returnHistoryStatusRef,
  type ReturnHistoryAction,
} from "@/features/sales/constants/return-history-status";

export type SaleStatusCodeRef = {
  code: string;
  name: string;
  color: string | null;
};

const TO_FOLLOW_STATUS_FALLBACK: SaleStatusCodeRef = {
  code: "FW",
  name: "TO FOLLOW",
  color: "orange",
};

/** Open return-request steps. A finished return uses RETURNED / REPLACED instead. */
const OPEN_RETURN_REQUEST_CODES = new Set([
  "pending_cs",
  "pending_tl",
  "approved",
]);

/** Tiny fallbacks when sales_atr Settings codes are missing (unseeded tenant). */
const SALES_ATR_STATUS_FALLBACK: Record<string, SaleStatusCodeRef> = {
  pending_cs: { code: "pending_cs", name: "Pending CS", color: "amber" },
  pending_tl: { code: "pending_tl", name: "Pending TL", color: "amber" },
  approved: { code: "approved", name: "Approved", color: "emerald" },
  rejected: { code: "rejected", name: "Rejected", color: "rose" },
  cancelled: { code: "cancelled", name: "Cancelled", color: "rose" },
  completed: { code: "completed", name: "Completed", color: "emerald" },
  pending_sc: { code: "pending_sc", name: "Pending SC", color: "amber" },
  awaiting_stock: { code: "awaiting_stock", name: "Awaiting Stock", color: "sky" },
  open: { code: "open", name: "Open", color: "sky" },
  reserve: { code: "reserve", name: "Reserve", color: "amber" },
  closed: { code: "closed", name: "Closed", color: "slate" },
  RETURNED: { code: "RETURNED", name: "Returned", color: "violet" },
  REPLACED: { code: "REPLACED", name: "Replaced", color: "violet" },
};

export async function resolveToFollowStatusCode(
  tenantId: string,
): Promise<SaleStatusCodeRef> {
  const fw = await reasonStatusRepository.findCodeId(
    tenantId,
    "inventory_system",
    "FW",
  );
  if (!fw) return TO_FOLLOW_STATUS_FALLBACK;
  return { code: fw.code, name: fw.name, color: fw.color };
}

export async function loadSalesAtrCodesByCode(
  tenantId: string,
): Promise<Map<string, SaleStatusCodeRef>> {
  const codes = await reasonStatusRepository.listActiveCodesByCategory(
    tenantId,
    "sales_atr",
  );
  return new Map(
    codes.map((row) => [
      row.code,
      { code: row.code, name: row.name, color: row.color },
    ]),
  );
}

function findSalesAtrCode(
  code: string,
  codesByCode: Map<string, SaleStatusCodeRef>,
): SaleStatusCodeRef | undefined {
  const exact = codesByCode.get(code);
  if (exact) return exact;
  const folded = code.toLowerCase();
  for (const [key, value] of codesByCode) {
    if (key.toLowerCase() === folded) return value;
  }
  return undefined;
}

export function resolveSalesAtrStatusCode(
  code: string,
  codesByCode: Map<string, SaleStatusCodeRef>,
): SaleStatusCodeRef {
  return (
    findSalesAtrCode(code, codesByCode) ??
    SALES_ATR_STATUS_FALLBACK[code] ??
    SALES_ATR_STATUS_FALLBACK[code.toUpperCase()] ??
    SALES_ATR_STATUS_FALLBACK[code.toLowerCase()] ?? {
      code,
      name: code.replaceAll("_", " "),
      color: "amber",
    }
  );
}

function finishedReturnSettingsCode(
  actionType: ReturnHistoryAction | null | undefined,
): "RETURNED" | "REPLACED" {
  return actionType === "replacement" ? "REPLACED" : "RETURNED";
}

export interface ListedLineStatusDetail {
  id: string;
  serialNumberId: string | null;
  statusCode?: { code: string; name: string; color: string | null } | null;
}

export interface ListedLineReturnRequest {
  status: string;
  saleDetailId: string | null;
  /** Unit the line held when the request was made; another unit on the line is not covered. */
  returnedSerialNumberId?: string | null;
  actionType?: ReturnHistoryAction | null;
  documentType?: { name: string } | null;
}

export interface ListedLineStatusSale {
  atrStatus: string;
  /** Latest request. Used alone when `returnRequests` is not loaded (one-line SC copies). */
  returnRequest?: ListedLineReturnRequest | null;
  /** Every request on the sale: each line reads its own. */
  returnRequests?: readonly ListedLineReturnRequest[];
}

/**
 * List/details STATUS preference (never live inventory):
 * 1) Open return on this line: Pending CS, Pending TL, or Approved from Sales & ATR;
 *    Reserve ODRF while a service center has the unit (Pending SC, Awaiting Stock)
 * 2) Finished return on this line's unit: Returned or Replaced (settings codes RETURNED, REPLACED);
 *    Service Returned or Service Replaced for service document types. A same-invoice
 *    replacement put a new unit on the line: that unit is not covered and reads Sold.
 * 3) No return and a closed sale: Closed
 * 4) No return, no serial, and a reserve sale: Reserve
 * 5) Otherwise the frozen inventory status (Sold, Official Sold, TO FOLLOW)
 *
 * A rejected or cancelled request is not a lasting status. The line goes back to that sale status.
 * Another line's return does not retitle this line; `keepFrozenStatus` also stops a
 * closed header from covering a sibling that is still Sold or TO FOLLOW.
 */
export function resolveLineStatusCode(
  detail: {
    serialNumberId: string | null;
    statusCode?: { code: string; name: string; color: string | null } | null;
  },
  atrStatus: string,
  toFollowStatus: SaleStatusCodeRef,
  salesAtrCodes: Map<string, SaleStatusCodeRef>,
  returnStatus?: string | null,
  documentTypeName?: string | null,
  /**
   * Another line on this sale has the open or finished return. Keep this line's
   * own Sold / TO FOLLOW status instead of flipping it to Closed.
   */
  keepFrozenStatus?: boolean,
  actionType?: ReturnHistoryAction | null,
): SaleStatusCodeRef | null {
  const requestStep = returnStatus?.trim().toLowerCase() ?? "";
  if (isScServiceOpenReturnStatus(requestStep)) {
    return RESERVE_ODRF_STATUS;
  }
  if (OPEN_RETURN_REQUEST_CODES.has(requestStep)) {
    return resolveSalesAtrStatusCode(requestStep, salesAtrCodes);
  }
  if (requestStep === "completed") {
    // Service Return / Replacement (every SC sale) reads "Service Returned" / "Service Replaced".
    const serviceStatus = isServiceDocumentTypeName(documentTypeName)
      ? returnHistoryStatusRef("completed", documentTypeName, actionType)
      : null;
    if (serviceStatus) return serviceStatus;
    return resolveSalesAtrStatusCode(
      finishedReturnSettingsCode(actionType),
      salesAtrCodes,
    );
  }

  if (atrStatus === "closed" && !keepFrozenStatus) {
    return resolveSalesAtrStatusCode("closed", salesAtrCodes);
  }

  if (!detail.serialNumberId && atrStatus === "reserve") {
    return resolveSalesAtrStatusCode("reserve", salesAtrCodes);
  }

  if (detail.statusCode) {
    return {
      code: detail.statusCode.code,
      name: detail.statusCode.name,
      color: detail.statusCode.color,
    };
  }

  if (!detail.serialNumberId) return toFollowStatus;
  return resolveSalesAtrStatusCode(atrStatus, salesAtrCodes);
}

/** Same STATUS the sales table shows for one listed line. */
export function resolveListedLineStatus(
  detail: ListedLineStatusDetail,
  sale: ListedLineStatusSale,
  toFollowStatus: SaleStatusCodeRef,
  salesAtrCodes: Map<string, SaleStatusCodeRef>,
): SaleStatusCodeRef | null {
  const requests = sale.returnRequests ?? (sale.returnRequest ? [sale.returnRequest] : []);
  // A finished same-invoice replacement belongs to the unit it took back, so the new unit on
  // the line shows its own Sold / Official Sold status and can be returned again.
  const request = lineReturnRequest(requests, detail);
  // Another line's open or finished return (or this line's replaced unit) must not turn this line Closed.
  const siblingReturn = requests.some(
    (other) => isReturnHistoryStatus(other.status) && !requestCoversLine(other, detail),
  );

  return resolveLineStatusCode(
    detail,
    sale.atrStatus,
    toFollowStatus,
    salesAtrCodes,
    request?.status ?? null,
    request?.documentType?.name,
    !request && siblingReturn,
    request?.actionType ?? null,
  );
}
