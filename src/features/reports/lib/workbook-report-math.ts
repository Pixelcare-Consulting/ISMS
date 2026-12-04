import { worksheetDii } from "@/features/orders/lib/order-worksheet";
import { manilaDayWindow } from "@/features/orders/utils/manila-calendar";
import { REPORT_AGEING_THRESHOLD_DAYS } from "@/features/reports/lib/report-ageing";

/** Branch stock that counts as ending inventory on the DII sheet. */
export const DII_END_INVENTORY_STATUS_CODES = ["STK", "DU", "DIT", "FPO", "FTR", "RSV"] as const;

/** Sale-line statuses that count as sales value on the DII sheet. */
export const DII_SALES_STATUS_CODES = ["SLD", "OFS"] as const;

/**
 * Concession dealers are those whose mode of payment name is CONCESS.
 * Mode of payment has no code column.
 */
export const CONCESSION_MODE_OF_PAYMENT_NAME = "CONCESS";

export type ReportInstantRange = {
  from?: Date;
  to?: Date;
};

export function isConcessionModeOfPayment(name: string | null | undefined): boolean {
  return (name ?? "").trim().toLowerCase() === CONCESSION_MODE_OF_PAYMENT_NAME.toLowerCase();
}

export function roundReportNumber(value: number, places: number): number {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

/** Blank when sales are zero. Same rule as the order worksheet. */
export function actualDii(
  inventoryAmount: number,
  salesAmount: number,
  daysElapsed: number,
): number | null {
  return worksheetDii({
    inventoryAmount,
    salesAmount,
    salesUnavailable: false,
    daysElapsed,
  }).computedDii;
}

/**
 * Positive gap over target, divided by target. At or under target is 0.
 * A blank target, or a target of 0 when the gap is positive, stays blank.
 */
export function diiVariance(actual: number | null, target: number | null): number | null {
  if (actual == null || target == null || !Number.isFinite(actual) || !Number.isFinite(target)) {
    return null;
  }
  if (actual - target <= 0) return 0;
  if (target === 0) return null;
  return (actual - target) / target;
}

/**
 * One shared target, rounded to the quota's one decimal place.
 * `requireAll` blanks the result when any value is missing.
 */
export function singleSharedTarget(
  targets: readonly (number | null | undefined)[],
  requireAll = false,
): number | null {
  if (targets.length === 0) return null;
  const distinct = new Set<number>();
  for (const target of targets) {
    if (target == null || !Number.isFinite(target)) {
      if (requireAll) return null;
      continue;
    }
    distinct.add(roundReportNumber(target, 1));
  }
  if (distinct.size !== 1) return null;
  return [...distinct][0] ?? null;
}

export function branchesAtOrUnderTarget(
  rows: readonly { actual: number | null; target: number | null }[],
): { count: number; withTarget: number } {
  let count = 0;
  let withTarget = 0;
  for (const row of rows) {
    if (row.target == null) continue;
    withTarget += 1;
    if (row.actual != null && row.actual <= row.target) count += 1;
  }
  return { count, withTarget };
}

/** `4 of 5 (80%)`. Blank when nothing has a target to compare. */
export function formatCountAndPercent(count: number, total: number): string {
  if (total <= 0) return "";
  const pct = (count / total) * 100;
  const text = Number.isInteger(pct) ? String(pct) : pct.toFixed(1);
  return `${count} of ${total} (${text}%)`;
}

/** Ratio 0.1234 → `12.34%`. Blank when the ratio itself is blank. */
export function formatPercent(ratio: number | null): string {
  if (ratio == null || !Number.isFinite(ratio)) return "";
  return `${(ratio * 100).toFixed(2)}%`;
}

export function formatDecimal(value: number | null, places: number): string {
  if (value == null || !Number.isFinite(value)) return "";
  return value.toFixed(places);
}

/** 0–30, 31–90, 91–180, then over 180. Matches {@link WORKBOOK_AGEING_BUCKETS} order. */
export function ageingBucketIndex(ageDays: number): 0 | 1 | 2 | 3 {
  if (ageDays <= 30) return 0;
  if (ageDays <= 90) return 1;
  if (ageDays <= REPORT_AGEING_THRESHOLD_DAYS) return 2;
  return 3;
}

export type AgeingUnitValue = {
  ageDays: number;
  /** Null prices count as zero value and still count as one unit. */
  price: number | null;
};

export type AgeingSummary = {
  qty: number;
  value: number;
  agingQty: number;
  agingValue: number;
  agingRatio: number | null;
  averageAge: number | null;
  buckets: { count: number; ratio: number | null }[];
};

export function summarizeAgeing(units: readonly AgeingUnitValue[]): AgeingSummary {
  const bucketCounts = [0, 0, 0, 0];
  let value = 0;
  let agingQty = 0;
  let agingValue = 0;
  let ageSum = 0;

  for (const unit of units) {
    const price = unit.price ?? 0;
    value += price;
    ageSum += unit.ageDays;
    const index = ageingBucketIndex(unit.ageDays);
    bucketCounts[index] += 1;
    if (index === 3) {
      agingQty += 1;
      agingValue += price;
    }
  }

  const qty = units.length;
  return {
    qty,
    value: roundReportNumber(value, 2),
    agingQty,
    agingValue: roundReportNumber(agingValue, 2),
    agingRatio: value > 0 ? agingValue / value : null,
    averageAge: qty > 0 ? roundReportNumber(ageSum / qty, 1) : null,
    buckets: bucketCounts.map((count) => ({
      count,
      ratio: qty > 0 ? count / qty : null,
    })),
  };
}

/** Inclusive Manila calendar days. Same start and end is 1. Reversed dates are blank. */
export function inclusiveManilaDays(fromIso: string, toIso: string): number | null {
  const start = manilaDayWindow(fromIso);
  const end = manilaDayWindow(toIso);
  if (!start || !end) return null;
  const days = Math.round((end.start.getTime() - start.start.getTime()) / 86_400_000) + 1;
  return days > 0 ? days : null;
}

export function parseReportDateRange(
  from?: string,
  to?: string,
): { ok: true; range: ReportInstantRange } | { ok: false; error: string } {
  const fromText = from?.trim() ?? "";
  const toText = to?.trim() ?? "";
  const start = fromText ? manilaDayWindow(fromText) : null;
  const end = toText ? manilaDayWindow(toText) : null;
  if (fromText && !start) return { ok: false, error: "From date is invalid." };
  if (toText && !end) return { ok: false, error: "To date is invalid." };
  if (start && end && start.start.getTime() > end.start.getTime()) {
    return { ok: false, error: "From date is after the to date." };
  }
  return {
    ok: true,
    range: { from: start?.start, to: end?.end },
  };
}

export function requireBoundedReportRange(
  from?: string,
  to?: string,
):
  | { ok: true; from: string; to: string; range: { from: Date; to: Date }; days: number }
  | { ok: false; error: string } {
  const fromText = from?.trim() ?? "";
  const toText = to?.trim() ?? "";
  if (!fromText || !toText) {
    return { ok: false, error: "From date and to date are required." };
  }
  const parsed = parseReportDateRange(fromText, toText);
  if (!parsed.ok) return parsed;
  if (!parsed.range.from || !parsed.range.to) {
    return { ok: false, error: "From date and to date are required." };
  }
  const days = inclusiveManilaDays(fromText, toText);
  if (days == null) return { ok: false, error: "From date is after the to date." };
  return {
    ok: true,
    from: fromText,
    to: toText,
    range: { from: parsed.range.from, to: parsed.range.to },
    days,
  };
}

/** Age is counted up to `to` (or the generation instant). Units received after that are left out. */
export function includeAgeingUnit(anchor: Date, range: ReportInstantRange, reportDate: Date): boolean {
  if (anchor.getTime() > reportDate.getTime()) return false;
  if (range.from && anchor.getTime() < range.from.getTime()) return false;
  return true;
}
