import type { Prisma } from "@prisma/client";

import {
  ENDED_WITHOUT_RETURN_STATUSES,
  RETURN_HISTORY_STATUSES,
} from "@/features/sales/constants/return-history-status";
import { manilaDayWindow } from "@/features/orders/utils/manila-calendar";

/** Inclusive Manila calendar days (YYYY-MM-DD) for the sales list date filter. */
export interface SaleDateRange {
  from?: string;
  to?: string;
}

/**
 * Sale header date filter: the transaction date, or the day the sale was recorded when
 * the transaction date is blank (same date the cards use for peso). Null = no filter.
 */
function saleDateRangeWhere(range: SaleDateRange | undefined) {
  const start = range?.from ? manilaDayWindow(range.from)?.start : undefined;
  const end = range?.to ? manilaDayWindow(range.to)?.end : undefined;
  if (!start && !end) return null;
  const within = { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) };
  return {
    OR: [{ transactionDate: within }, { transactionDate: null, createdAt: within }],
  };
}

/**
 * Inventory statuses always shown on the Sales list / KPI cards.
 * Sales & ATR steps are added only when a row actually resolves to them.
 */
export const SALES_LIST_STATUS_CODES = ["SLD", "OFS", "FW"] as const;

/**
 * Older sales-list links. `returned` and `replaced` canonicalize to the
 * Sales & ATR codes RETURNED and REPLACED. Service labels stay so an old
 * link still filters. Combined `returned_replaced` links are not in this
 * list, so they open the sales list with no status filter.
 */
export const SALES_RETURN_HISTORY_LIST_CODES = [
  "returned",
  "replaced",
  "service_returned",
  "service_replaced",
] as const;

/**
 * Sales & ATR codes the sales cards can filter with `?status=`.
 * Returned and Replaced use the settings codes, not the older lowercase links.
 */
export const SALES_ATR_LIST_CODES = [
  "pending_cs",
  "pending_tl",
  "approved",
  // Reserve ODRF: a service return the service center is still working on.
  "ODRF",
  "RETURNED",
  "REPLACED",
  "closed",
  "reserve",
  "open",
] as const;

export type SalesListStatusFilter =
  | (typeof SALES_LIST_STATUS_CODES)[number]
  | (typeof SALES_RETURN_HISTORY_LIST_CODES)[number]
  | (typeof SALES_ATR_LIST_CODES)[number];

/** Map a stored or query status onto the code the sales cards use. */
export function canonicalSalesListStatusCode(code: string): string {
  const trimmed = code.trim();
  const upper = trimmed.toUpperCase();
  if ((SALES_LIST_STATUS_CODES as readonly string[]).includes(upper)) {
    return upper;
  }
  const lower = trimmed.toLowerCase();
  if (lower === "returned") return "RETURNED";
  if (lower === "replaced") return "REPLACED";
  const atrCode = SALES_ATR_LIST_CODES.find(
    (item) => item.toLowerCase() === lower,
  );
  if (atrCode) return atrCode;
  if ((SALES_RETURN_HISTORY_LIST_CODES as readonly string[]).includes(lower)) {
    return lower;
  }
  return trimmed;
}

function isSalesListStatusFilter(code: string): code is SalesListStatusFilter {
  return (
    (SALES_LIST_STATUS_CODES as readonly string[]).includes(code) ||
    (SALES_RETURN_HISTORY_LIST_CODES as readonly string[]).includes(code) ||
    (SALES_ATR_LIST_CODES as readonly string[]).includes(code)
  );
}

export function parseSalesListStatusFilter(
  value: string | undefined,
): SalesListStatusFilter | undefined {
  if (!value?.trim()) return undefined;
  const canonical = canonicalSalesListStatusCode(value);
  if (isSalesListStatusFilter(canonical)) return canonical;
  return undefined;
}

export function salesListStatusCodesMatch(
  resolvedCode: string,
  filter: SalesListStatusFilter,
): boolean {
  return canonicalSalesListStatusCode(resolvedCode) === filter;
}

/**
 * Sale-line filter shared by branch and service center sale lines (both tables have the
 * same columns). Typed per table by the wrappers below.
 *
 * Default (KPIs, order analytics): open sales only. Closed ATR headers and
 * in-progress returns stay off those counts, and so does a line already returned or
 * replaced on a sale whose other lines are still open.
 *
 * Sales list (`includeReturnHistory`): also keeps open and finished returns,
 * including a closed ATR, so the line can show its Sales & ATR step or
 * Returned / Replaced. A rejected return comes back as a normal open sale.
 */
function saleLineListFilter(
  saleScope: {
    tenantId: string;
    serviceCenterId?: { in: string[] };
    branchId?: { in: string[] };
  },
  options?: { includeReturnHistory?: boolean; saleDate?: SaleDateRange },
) {
  const openSale = {
    ...saleScope,
    atrStatus: { not: "closed" as const },
    OR: [
      { returnRequest: { is: null } },
      { returnRequest: { is: { status: "completed" as const } } },
    ],
  };

  const sale = options?.includeReturnHistory
    ? {
        ...saleScope,
        OR: [
          {
            atrStatus: { not: "closed" as const },
            OR: [
              { returnRequest: { is: null } },
              { returnRequest: { is: { status: { in: [...ENDED_WITHOUT_RETURN_STATUSES] } } } },
            ],
          },
          {
            returnRequest: {
              is: { status: { in: [...RETURN_HISTORY_STATUSES] } },
            },
          },
        ],
      }
    : openSale;

  const saleDate = saleDateRangeWhere(options?.saleDate);
  return {
    AND: [
      { sale },
      ...(saleDate ? [{ sale: saleDate }] : []),
      ...(options?.includeReturnHistory
        ? []
        : [{ returnRequests: { none: { status: "completed" as const } } }]),
      {
        OR: [
          { statusCode: { code: { in: [...SALES_LIST_STATUS_CODES] } } },
          // Legacy TO FOLLOW rows before statusCode was frozen on details.
          {
            statusCodeId: null,
            serialNumberId: null,
            sale: { atrStatus: { not: "reserve" as const } },
          },
        ],
      },
    ],
  };
}

/**
 * Prisma filter: branch sale lines whose frozen inventory status is Sold / Official Sold /
 * TO FOLLOW. See `saleLineListFilter` for the two modes.
 */
export function salesListDetailWhere(
  tenantId: string,
  options?: {
    includeReturnHistory?: boolean;
    /** Sold-branch AOR scope; null / omitted = every branch. */
    branchIds?: string[] | null;
    saleDate?: SaleDateRange;
  },
): Prisma.BranchSalesTransactionDetailWhereInput {
  const branchIds = options?.branchIds;
  return saleLineListFilter(
    branchIds ? { tenantId, branchId: { in: branchIds } } : { tenantId },
    options,
  );
}

/** Service center sale lines, limited to the user's service centers when scoped. */
export function serviceCenterSalesListDetailWhere(
  tenantId: string,
  serviceCenterIds: string[] | null,
  options?: { includeReturnHistory?: boolean; saleDate?: SaleDateRange },
): Prisma.ServiceCenterSalesTransactionDetailWhereInput {
  return saleLineListFilter(
    serviceCenterIds
      ? { tenantId, serviceCenterId: { in: serviceCenterIds } }
      : { tenantId },
    options,
  );
}
