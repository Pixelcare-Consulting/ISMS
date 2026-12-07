import { manilaMonthWindow, type ManilaMonthWindow } from "@/features/orders/utils/manila-calendar";
import { reasonStatusRepository } from "@/features/reason-status/repositories/reason-status.repository";
import {
  canonicalSalesListStatusCode,
  SALES_ATR_LIST_CODES,
  SALES_LIST_STATUS_CODES,
  type SaleDateRange,
} from "@/features/sales/constants/sales-list-status";
import { salesRepository } from "@/features/sales/repositories/sales.repository";
import type { SalesLineStatusSource } from "@/features/sales/services/sales-list.service";
import { matchesSalesListSearch } from "@/features/sales/utils/sales-list-search";
import {
  loadSalesAtrCodesByCode,
  resolveListedLineStatus,
  resolveToFollowStatusCode,
  type SaleStatusCodeRef,
} from "@/features/sales/utils/resolve-line-status";
import type { KpiStatusCount } from "@/lib/kpi-cards";

const SALE_STATUS_FALLBACK: Record<string, string> = {
  SLD: "Sold",
  OFS: "Official Sold",
  FW: "TO FOLLOW",
};

/** Card order for Sales & ATR steps that have at least one row. */
const SALES_ATR_CARD_ORDER = [
  ...SALES_ATR_LIST_CODES,
  "service_returned",
  "service_replaced",
] as const;

/**
 * What the peso under each card covers. CURRENT_MONTH: lines dated this Manila month.
 * DATE_FILTER: every counted line, since the list date filter already narrowed them.
 */
export type SalesKpiAmountBasis = "CURRENT_MONTH" | "DATE_FILTER";

export interface SalesKpiStatusCount extends KpiStatusCount {
  /** Peso of this status's lines, per `SalesKpis.amountBasis`. */
  monthAmount: number;
}

export interface SalesKpis {
  totalLines: number;
  /** Peso of the counted lines, per `amountBasis`. */
  monthAmount: number;
  amountBasis: SalesKpiAmountBasis;
  statuses: SalesKpiStatusCount[];
}

type StoredMoney = { toString(): string } | number | null;

/** A counted sale line, after search, with the amount and date the cards need. */
export interface SalesKpiAmountLine {
  status: SaleStatusCodeRef | null;
  saleAmount: StoredMoney;
  amount: StoredMoney;
  transactionDate: Date | null;
  /** Date the sale was recorded. Used when the transaction date is blank. */
  recordedAt: Date | null;
}

function pesoFromStored(value: StoredMoney): number | null {
  if (value == null) return null;
  const raw = typeof value === "number" ? String(value) : value.toString();
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Line peso already stored on the sale: sale amount, otherwise amount. */
export function salesLineStoredPeso(line: {
  saleAmount: StoredMoney;
  amount: StoredMoney;
}): number {
  return pesoFromStored(line.saleAmount) ?? pesoFromStored(line.amount) ?? 0;
}

/** Transaction date when it is set; otherwise the date the sale was recorded. */
export function salesLineInManilaMonth(
  line: { transactionDate: Date | null; recordedAt: Date | null },
  window: ManilaMonthWindow,
): boolean {
  const dated = line.transactionDate ?? line.recordedAt;
  if (!dated) return false;
  const time = dated.getTime();
  return time >= window.start.getTime() && time < window.endExclusive.getTime();
}

/**
 * Card counts stay every matching line. Without a date filter the peso under each
 * card is only the current Asia/Manila month (a status with nothing this month is 0).
 * With a date filter the lines are already in range, so every line's peso counts.
 */
export function buildSalesKpiSnapshot(
  inventoryCodes: Array<{ code: string; name: string; color: string | null }>,
  lines: SalesKpiAmountLine[],
  at: Date = new Date(),
  amountBasis: SalesKpiAmountBasis = "CURRENT_MONTH",
): SalesKpis {
  const window = manilaMonthWindow(at);
  const monthByCode = new Map<string, number>();
  let monthAmount = 0;
  for (const line of lines) {
    if (amountBasis === "CURRENT_MONTH" && !salesLineInManilaMonth(line, window)) continue;
    const peso = salesLineStoredPeso(line);
    monthAmount += peso;
    if (!line.status) continue;
    const code = canonicalSalesListStatusCode(line.status.code);
    monthByCode.set(code, (monthByCode.get(code) ?? 0) + peso);
  }

  return {
    totalLines: lines.length,
    monthAmount,
    amountBasis,
    statuses: assembleSalesKpiStatuses(
      inventoryCodes,
      lines.map((line) => line.status),
    ).map((status) => ({
      ...status,
      monthAmount: monthByCode.get(status.code) ?? 0,
    })),
  };
}

function salesAtrCardRank(code: string): number {
  const index = SALES_ATR_CARD_ORDER.indexOf(
    code as (typeof SALES_ATR_CARD_ORDER)[number],
  );
  return index === -1 ? SALES_ATR_CARD_ORDER.length : index;
}

/**
 * Sold, Official Sold, and TO FOLLOW always have a card.
 * Other resolved statuses (the Sales & ATR step the table shows) are added
 * only when at least one line counts toward them.
 */
export function assembleSalesKpiStatuses(
  inventoryCodes: Array<{ code: string; name: string; color: string | null }>,
  lines: Array<SaleStatusCodeRef | null>,
): KpiStatusCount[] {
  const buckets = new Map<
    string,
    { name: string; color: string | null; count: number }
  >();
  for (const status of lines) {
    if (!status) continue;
    const code = canonicalSalesListStatusCode(status.code);
    const existing = buckets.get(code);
    if (existing) {
      existing.count += 1;
      continue;
    }
    buckets.set(code, {
      name: status.name,
      color: status.color,
      count: 1,
    });
  }

  const statuses: KpiStatusCount[] = SALES_LIST_STATUS_CODES.map((code) => {
    const bucket = buckets.get(code);
    const meta = inventoryCodes.find((row) => row.code.toUpperCase() === code);
    return {
      code,
      name: bucket?.name ?? meta?.name ?? SALE_STATUS_FALLBACK[code] ?? code,
      count: bucket?.count ?? 0,
      color: bucket?.color ?? meta?.color ?? null,
    };
  });

  const inventoryCodesShown = new Set<string>(SALES_LIST_STATUS_CODES);
  const extras = [...buckets.entries()]
    .filter(([code, bucket]) => bucket.count > 0 && !inventoryCodesShown.has(code))
    .sort(
      (left, right) =>
        salesAtrCardRank(left[0]) - salesAtrCardRank(right[0]) ||
        left[0].localeCompare(right[0]),
    );

  for (const [code, bucket] of extras) {
    statuses.push({
      code,
      name: bucket.name,
      count: bucket.count,
      color: bucket.color,
    });
  }

  return statuses;
}

type SalesKpiSource = SalesLineStatusSource & {
  sale: SalesLineStatusSource["sale"] & {
    transactionDate?: Date | null;
    createdAt?: Date | null;
  };
};

/**
 * Status cards for any set of sale-line status sources (branch or service center).
 * `dateFiltered`: the sources were already narrowed by the list date filter.
 */
export async function computeSalesKpis(
  tenantId: string,
  sources: SalesKpiSource[],
  q?: string,
  dateFiltered = false,
): Promise<SalesKpis> {
  const query = q?.trim() ?? "";
  const [inventoryCodes, toFollowStatus, salesAtrCodes] = await Promise.all([
    reasonStatusRepository.listActiveCodesByCategory(tenantId, "inventory_system"),
    resolveToFollowStatusCode(tenantId),
    loadSalesAtrCodesByCode(tenantId),
  ]);

  const counted: SalesKpiAmountLine[] = [];
  for (const source of sources) {
    const status = resolveListedLineStatus(
      source,
      source.sale,
      toFollowStatus,
      salesAtrCodes,
    );
    // Search limits the line count and this month's peso together.
    if (query && !matchesSalesListSearch(query, source, status)) continue;
    counted.push({
      status,
      saleAmount: source.saleAmount,
      amount: source.amount,
      transactionDate: source.sale.transactionDate ?? null,
      recordedAt: source.sale.createdAt ?? null,
    });
  }

  return buildSalesKpiSnapshot(
    inventoryCodes,
    counted,
    new Date(),
    dateFiltered ? "DATE_FILTER" : "CURRENT_MONTH",
  );
}

export const salesKpiService = {
  /** `branchIds`: sold-branch scope, same as the sales list; null = every branch. */
  async getKpis(
    tenantId: string,
    branchIds: string[] | null,
    filters: { q?: string; saleDate?: SaleDateRange } = {},
  ): Promise<SalesKpis> {
    const sources = await salesRepository.listDetailStatusSources(
      tenantId,
      branchIds,
      undefined,
      filters.saleDate,
    );
    const dateFiltered = Boolean(filters.saleDate?.from || filters.saleDate?.to);
    return computeSalesKpis(tenantId, sources, filters.q, dateFiltered);
  },
};
