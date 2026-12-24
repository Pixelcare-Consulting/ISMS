import { WORKBOOK_VARIANCE_HEADERS } from "@/features/reports/constants/report-headers";

/**
 * Details sheet: the session number, the Variance & Discrepancy columns, then when the
 * P-Count was made, who made it and their role (columns L, M and N).
 */
export const WORKBOOK_PCOUNT_DETAIL_HEADERS = [
  "SESSION NO",
  ...WORKBOOK_VARIANCE_HEADERS,
  "P-COUNT DATE/TIME",
  "CREATED BY",
  "ROLE",
] as const;

/** The session columns that close every Details row. */
export type PcountDetailSession = {
  sessionNo: string;
  /** Manila date and time the P-Count was created. */
  pcountDateTime: string;
  createdByName: string;
  createdByRole: string;
};

/** Details sheet row, in {@link WORKBOOK_PCOUNT_DETAIL_HEADERS} order. */
export function pcountDetailRow<T>(session: PcountDetailSession, varianceCells: readonly T[]): (T | string)[] {
  return [
    session.sessionNo,
    ...varianceCells,
    session.pcountDateTime,
    session.createdByName,
    session.createdByRole,
  ];
}

/** One row per closed P-Count session on the Summary sheet. */
export const WORKBOOK_PCOUNT_SUMMARY_HEADERS = [
  "SESSION NO",
  "BRANCH",
  "SAP CODE",
  "DEALER",
  "P-COUNT DATE/TIME",
  "DATE CLOSED",
  "CREATED BY",
  "ROLE",
  "TOTAL LINES",
  "COUNTED",
  "NOT COUNTED",
  "MATCHED",
  "VARIANCES",
] as const;

export const PCOUNT_SUMMARY_WIDTHS = [22, 32, 14, 28, 20, 16, 26, 22, 12, 12, 14, 12, 12];

/** What the summary needs from each count line. */
export type PcountSummaryLine = {
  counted: boolean;
  hasVariance: boolean;
  /** Uncounted in-transit (DIT) unit: neither matched nor a variance. */
  inTransit?: boolean;
  /** Reserved (RSV) unit set aside by the count: neither matched nor a variance. */
  reserved?: boolean;
};

export type PcountSummarySession = {
  sessionNo: string;
  branchName: string;
  branchSapCode: string;
  dealerName: string | null;
  /** Manila date and time the P-Count was created. */
  pcountDateTime: string;
  closedDate: string;
  createdByName: string;
  /** The creator's role names, comma separated. */
  createdByRole: string;
  lines: readonly PcountSummaryLine[];
};

export type PcountTotals = {
  sessions: number;
  branches: number;
  lines: number;
  counted: number;
  notCounted: number;
  matched: number;
  variances: number;
};

function lineTotals(lines: readonly PcountSummaryLine[]) {
  const counted = lines.filter((line) => line.counted).length;
  const variances = lines.filter((line) => line.hasVariance).length;
  return {
    lines: lines.length,
    counted,
    notCounted: lines.length - counted,
    matched: lines.filter((line) => !line.hasVariance && !line.inTransit && !line.reserved).length,
    variances,
  };
}

/** Summary sheet row for one session, in {@link WORKBOOK_PCOUNT_SUMMARY_HEADERS} order. */
export function pcountSummaryRow(session: PcountSummarySession): (string | number)[] {
  const totals = lineTotals(session.lines);
  return [
    session.sessionNo,
    session.branchName,
    session.branchSapCode,
    session.dealerName ?? "",
    session.pcountDateTime,
    session.closedDate,
    session.createdByName,
    session.createdByRole,
    totals.lines,
    totals.counted,
    totals.notCounted,
    totals.matched,
    totals.variances,
  ];
}

/** Totals across every session in the download. */
export function pcountTotals(
  sessions: readonly (PcountSummarySession & { branchKey: string })[],
): PcountTotals {
  const all = sessions.flatMap((session) => session.lines);
  return {
    sessions: sessions.length,
    branches: new Set(sessions.map((session) => session.branchKey)).size,
    ...lineTotals(all),
  };
}

/** Grand-total row under the session table. */
export function pcountTotalsRow(totals: PcountTotals): (string | number)[] {
  return [
    "TOTAL",
    `${totals.branches} branch${totals.branches === 1 ? "" : "es"}`,
    "",
    "",
    "",
    "",
    `${totals.sessions} count${totals.sessions === 1 ? "" : "s"}`,
    "",
    totals.lines,
    totals.counted,
    totals.notCounted,
    totals.matched,
    totals.variances,
  ];
}

/** "No closed P-Count …" message that names the filters that were used. */
export function emptyPcountReportMessage(filters: {
  ranged: boolean;
  dealer: boolean;
  branch: boolean;
}): string {
  const scope = filters.branch ? " for that branch" : filters.dealer ? " for that dealer" : "";
  const range = filters.ranged ? " in that date range" : "";
  if (!scope && !range) return "No closed P-Count in your area.";
  return `No closed P-Count${scope}${range}.`;
}
