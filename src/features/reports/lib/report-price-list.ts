import { formatPeriodDate } from "@/features/master-data/types/client-price-list";
import { pickActivePriceListRow } from "@/features/master-data/utils/resolve-price-list";
import { decimalToNumber } from "@/lib/database/decimal";

/** Price-list fields the report date needs. Amount may be a Prisma Decimal. */
export type ReportPriceListRow = {
  amount: { toString(): string } | number;
  periodStart: Date | string;
  periodEnd: Date | string;
  packageTypeId: string | null;
};

/** `YYYY-MM-DD` for {@link pickActivePriceListRow}. A Date uses its UTC day, matching that helper. */
export function reportPriceListDate(reportDate: Date | string): string {
  return typeof reportDate === "string" ? reportDate.slice(0, 10) : reportDate.toISOString().slice(0, 10);
}

/**
 * Active price-list amount for one model's rows on the report date.
 * General rows win over package rows, then the latest start. Null when no row covers the date.
 */
export function activeReportPriceAmount(
  rows: readonly ReportPriceListRow[],
  reportDate: Date | string,
): number | null {
  const active = pickActivePriceListRow(
    rows,
    (row) => ({
      periodStart: formatPeriodDate(row.periodStart),
      periodEnd: formatPeriodDate(row.periodEnd),
      packageTypeId: row.packageTypeId,
    }),
    reportPriceListDate(reportDate),
  );
  if (!active) return null;
  return decimalToNumber(active.amount);
}
