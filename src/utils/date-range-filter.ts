import {
  manilaDayWindow,
  manilaMonthWindow,
} from "@/features/orders/utils/manila-calendar";

/**
 * List date filter from the address bar (`?from=&to=`). Both ends are Manila calendar
 * days (YYYY-MM-DD), inclusive. Either end may be open.
 */
export interface DateRangeFilter {
  from?: string;
  to?: string;
}

export const DATE_PERIOD_PRESETS = ["THIS_MONTH", "LAST_MONTH"] as const;

export type DatePeriodPreset = (typeof DATE_PERIOD_PRESETS)[number];

/** A real YYYY-MM-DD date, or undefined for blank or invalid input. */
export function isoDateOrUndefined(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return undefined;
  return manilaDayWindow(trimmed)?.date;
}

/** Keeps only real YYYY-MM-DD dates; anything else is dropped. */
export function parseDateRangeFilter(input: {
  from?: string | null;
  to?: string | null;
}): DateRangeFilter {
  const from = isoDateOrUndefined(input.from);
  const to = isoDateOrUndefined(input.to);
  return { ...(from ? { from } : {}), ...(to ? { to } : {}) };
}

export function hasDateRangeFilter(range: DateRangeFilter): boolean {
  return Boolean(range.from || range.to);
}

/** Instants for a Prisma DateTime filter: from 00:00 of `from` to 23:59:59.999 of `to`, Manila. */
export function dateRangeBounds(
  range: DateRangeFilter | undefined,
): { gte?: Date; lte?: Date } | null {
  const start = range?.from ? manilaDayWindow(range.from)?.start : undefined;
  const end = range?.to ? manilaDayWindow(range.to)?.end : undefined;
  if (!start && !end) return null;
  return { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) };
}

function isoDay(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** First and last Manila calendar day of this month or last month. */
export function datePeriodRange(
  preset: DatePeriodPreset,
  now: Date = new Date(),
): { from: string; to: string } {
  const { year, month } = manilaMonthWindow(now);
  const target =
    preset === "THIS_MONTH"
      ? { year, month }
      : month === 1
        ? { year: year - 1, month: 12 }
        : { year, month: month - 1 };
  // Day 0 of the next month is the last day of the target month.
  const lastDay = new Date(Date.UTC(target.year, target.month, 0)).getUTCDate();
  return {
    from: isoDay(target.year, target.month, 1),
    to: isoDay(target.year, target.month, lastDay),
  };
}

/** The preset whose exact range is selected, if any. */
export function matchDatePeriodPreset(
  range: DateRangeFilter,
  now: Date = new Date(),
): DatePeriodPreset | null {
  for (const preset of DATE_PERIOD_PRESETS) {
    const presetRange = datePeriodRange(preset, now);
    if (range.from === presetRange.from && range.to === presetRange.to) return preset;
  }
  return null;
}
