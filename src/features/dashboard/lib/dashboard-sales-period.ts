import { dateRangeBounds, datePeriodRange } from "@/utils/date-range-filter";

/**
 * Month the Sales dashboard shows. It turns to the new month on Day 1, so "previous"
 * keeps last month's figures in reach. Client-safe: no server imports.
 */
export type DashboardSalesPeriod = "current" | "previous";

export const DASHBOARD_SALES_PERIODS: readonly { value: DashboardSalesPeriod; label: string }[] = [
  { value: "current", label: "Current month" },
  { value: "previous", label: "Previous month" },
];

/** `?month=previous` opens last month; anything else is the current month. */
export function parseDashboardSalesPeriod(value: string | string[] | null | undefined): DashboardSalesPeriod {
  return value === "previous" ? "previous" : "current";
}

/** Prisma DateTime filter for the Manila calendar month of `period`. */
export function dashboardSalesMonthBounds(
  period: DashboardSalesPeriod,
  now: Date = new Date(),
): { gte?: Date; lte?: Date } {
  const range = datePeriodRange(period === "previous" ? "LAST_MONTH" : "THIS_MONTH", now);
  return dateRangeBounds(range) ?? {};
}

/** "December 2026": the month name and year of `period`, in Manila. */
export function dashboardSalesMonthLabel(period: DashboardSalesPeriod, now: Date = new Date()): string {
  const { from } = datePeriodRange(period === "previous" ? "LAST_MONTH" : "THIS_MONTH", now);
  const [year, month] = from.split("-").map(Number);
  return new Intl.DateTimeFormat("en-PH", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
}
