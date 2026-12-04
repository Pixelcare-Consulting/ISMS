import {
  WORKBOOK_CONSOLIDATED_DISCREPANCY_HEADERS,
  WORKBOOK_VARIANCE_HEADERS,
} from "@/features/reports/constants/report-headers";

export type DiscrepancyReportCells = {
  branchName: string;
  serialNo: string;
  modelName: string;
  ageingDays: number | "";
  status: string;
  remarks: string;
  accountingRemarks: string;
  isVariance: string;
  drDate: string;
};

/** Nine columns shared by the variance sheet and the consolidated sheet. */
export function discrepancyCells(input: DiscrepancyReportCells): (string | number)[] {
  return [
    input.branchName,
    input.serialNo,
    input.modelName,
    input.ageingDays,
    input.status,
    input.remarks,
    input.accountingRemarks,
    input.isVariance,
    input.drDate,
  ];
}

export function discrepancyHeaderCount(): number {
  return WORKBOOK_VARIANCE_HEADERS.length;
}

export function consolidatedHeaderCount(): number {
  return WORKBOOK_CONSOLIDATED_DISCREPANCY_HEADERS.length;
}
