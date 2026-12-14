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
  /** Status code from the counted P-Count file (STK, DU, DEF…). Blank when the unit was not in the file. */
  statusUponCount: string;
  remarks: string;
  accountingRemarks: string;
  isVariance: string;
  drDate: string;
};

/** Ten columns shared by the variance sheet, the consolidated sheet and the P-Count detail sheet. */
export function discrepancyCells(input: DiscrepancyReportCells): (string | number)[] {
  return [
    input.branchName,
    input.serialNo,
    input.modelName,
    input.ageingDays,
    input.status,
    input.statusUponCount,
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
