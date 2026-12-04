import { WORKBOOK_INVENTORY_DETAIL_HEADERS } from "@/features/reports/constants/report-headers";
import { buildCsvContent, buildCsvRow } from "@/lib/shared/csv";

/**
 * Stimulsoft inventory preview columns. The Excel detail sheet and the
 * sectioned CSV use {@link WORKBOOK_INVENTORY_DETAIL_HEADERS} instead.
 * Do not point the preview dataset at the workbook list.
 */
export const INVENTORY_REPORT_DETAIL_HEADERS = [
  "DEALER NAME",
  "BRANCH NAME",
  "DEALER TYPE",
  "MODE OF PAYMENT",
  "AREA",
  "DEALER AREA",
  "BRANCH AREA",
  "SERIAL NO",
  "SKU",
  "MODEL",
  "STATUS",
  "SAP DOC#",
  "SAP DOC DATE",
  "AGING DAYS",
  "REMARKS",
] as const;

export const INVENTORY_REPORT_SUMMARY_HEADERS = [
  "BRANCH",
  "SKU",
  "STATUS",
  "QTY",
] as const;

/** SUMMARY block then DETAIL serial rows (no DB). Detail columns are the workbook's 26. */
export function buildInventoryReportSectionedCsv(
  summaryRows: (string | number | null | undefined)[][],
  detailRows: (string | number | null | undefined)[][],
): string {
  const lines = [
    "# SUMMARY",
    buildCsvRow([...INVENTORY_REPORT_SUMMARY_HEADERS]),
    ...summaryRows.map((row) => buildCsvRow(row)),
    "# DETAIL",
    buildCsvContent([...WORKBOOK_INVENTORY_DETAIL_HEADERS], detailRows),
  ];
  return lines.join("\r\n");
}
