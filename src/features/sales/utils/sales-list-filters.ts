import {
  DATE_PERIOD_PRESETS,
  datePeriodRange,
  hasDateRangeFilter,
  matchDatePeriodPreset,
  parseDateRangeFilter,
  type DateRangeFilter,
  type DatePeriodPreset,
} from "@/utils/date-range-filter";

/**
 * Sales list filters from the address bar (`?branch=&from=&to=`). They narrow the
 * table and the status cards together. Dates are Manila calendar days, inclusive.
 */
export interface SalesListFilters extends DateRangeFilter {
  /** Sold branch id. Branch tab only; the server checks it against the viewer's AOR. */
  branch?: string;
}

export const SALES_PERIOD_PRESETS = DATE_PERIOD_PRESETS;

export type SalesPeriodPreset = DatePeriodPreset;

/** Keeps only a non-empty branch id and real YYYY-MM-DD dates; anything else is dropped. */
export function parseSalesListFilters(input: {
  branch?: string | null;
  from?: string | null;
  to?: string | null;
}): SalesListFilters {
  const branch = input.branch?.trim() || undefined;
  return { ...(branch ? { branch } : {}), ...parseDateRangeFilter(input) };
}

export function hasSalesDateFilter(filters: SalesListFilters): boolean {
  return hasDateRangeFilter(filters);
}

/** First and last Manila calendar day of this month or last month. */
export const salesPeriodRange = datePeriodRange;

/** The preset whose exact range is selected, if any. */
export const matchSalesPeriodPreset = matchDatePeriodPreset;
