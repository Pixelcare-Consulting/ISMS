import { WORKBOOK_VARIANCE_HEADERS } from "@/features/reports/constants/report-headers";
import { pcountReportBranchIds } from "@/features/reports/lib/pcount-report-filters";
import {
  emptyPcountReportMessage,
  PCOUNT_SUMMARY_WIDTHS,
  pcountDetailRow,
  pcountSummaryRow,
  pcountTotals,
  pcountTotalsRow,
  WORKBOOK_PCOUNT_DETAIL_HEADERS,
  WORKBOOK_PCOUNT_SUMMARY_HEADERS,
} from "@/features/reports/lib/pcount-report-summary";

const branches = [
  { id: "b1", name: "Alpha", dealerId: "d1", dealerName: "Dealer One" },
  { id: "b2", name: "Bravo", dealerId: "d1", dealerName: "Dealer One" },
  { id: "b3", name: "Charlie", dealerId: "d2", dealerName: "Dealer Two" },
];

describe("pcountReportBranchIds", () => {
  it("keeps the whole scope when nothing is picked", () => {
    expect(pcountReportBranchIds(branches, undefined, {})).toEqual({
      branchIds: undefined,
      dealerLabel: "All dealers",
      branchLabel: "All branches",
    });
    expect(pcountReportBranchIds(branches, ["b1"], {})).toMatchObject({ branchIds: ["b1"] });
  });

  it("narrows to a dealer's branches inside the scope", () => {
    expect(pcountReportBranchIds(branches, undefined, { dealerId: "d1" })).toEqual({
      branchIds: ["b1", "b2"],
      dealerLabel: "Dealer One",
      branchLabel: "All branches",
    });
    expect(pcountReportBranchIds(branches, ["b2", "b3"], { dealerId: "d1" })).toMatchObject({
      branchIds: ["b2"],
    });
  });

  it("narrows to one branch, also under its dealer", () => {
    expect(pcountReportBranchIds(branches, undefined, { branchId: "b3" })).toEqual({
      branchIds: ["b3"],
      dealerLabel: "All dealers",
      branchLabel: "Charlie",
    });
    expect(pcountReportBranchIds(branches, undefined, { dealerId: "d1", branchId: "b2" })).toEqual({
      branchIds: ["b2"],
      dealerLabel: "Dealer One",
      branchLabel: "Bravo",
    });
  });

  it("refuses picks outside the scope or under another dealer", () => {
    expect(pcountReportBranchIds(branches, ["b1"], { branchId: "b3" })).toEqual({
      error: "That branch is outside your area.",
    });
    expect(pcountReportBranchIds(branches, ["b1"], { dealerId: "d2" })).toEqual({
      error: "That dealer is outside your area.",
    });
    expect(pcountReportBranchIds(branches, undefined, { dealerId: "d1", branchId: "b3" })).toEqual({
      error: "That branch is not under the chosen dealer.",
    });
  });
});

describe("P-Count summary rows", () => {
  const session = {
    sessionNo: "PC-001",
    branchKey: "b1",
    branchName: "Alpha",
    branchSapCode: "A01",
    dealerName: "Dealer One",
    pcountDateTime: "2026-11-30 09:15",
    closedDate: "2026-12-01",
    createdByName: "Ana",
    createdByRole: "Promodiser",
    lines: [
      { counted: true, hasVariance: false },
      { counted: true, hasVariance: true },
      { counted: false, hasVariance: true },
    ],
  };

  it("counts lines, counted, not counted, matched and variances per session", () => {
    const row = pcountSummaryRow(session);
    expect(row).toHaveLength(WORKBOOK_PCOUNT_SUMMARY_HEADERS.length);
    expect(PCOUNT_SUMMARY_WIDTHS).toHaveLength(WORKBOOK_PCOUNT_SUMMARY_HEADERS.length);
    expect(row).toEqual([
      "PC-001",
      "Alpha",
      "A01",
      "Dealer One",
      "2026-11-30 09:15",
      "2026-12-01",
      "Ana",
      "Promodiser",
      3,
      2,
      1,
      1,
      2,
    ]);
  });

  it("totals every session and counts distinct branches", () => {
    const totals = pcountTotals([
      session,
      { ...session, sessionNo: "PC-002", lines: [{ counted: true, hasVariance: false }] },
      { ...session, sessionNo: "PC-003", branchKey: "b2", lines: [] },
    ]);
    expect(totals).toEqual({
      sessions: 3,
      branches: 2,
      lines: 4,
      counted: 3,
      notCounted: 1,
      matched: 2,
      variances: 2,
    });
    const row = pcountTotalsRow(totals);
    expect(row).toHaveLength(WORKBOOK_PCOUNT_SUMMARY_HEADERS.length);
    expect(row.slice(0, 2)).toEqual(["TOTAL", "2 branches"]);
    expect(row[WORKBOOK_PCOUNT_SUMMARY_HEADERS.indexOf("CREATED BY")]).toBe("3 counts");
  });

  it("puts the session number in front of the variance columns on Details", () => {
    expect(WORKBOOK_PCOUNT_DETAIL_HEADERS).toEqual([
      "SESSION NO",
      ...WORKBOOK_VARIANCE_HEADERS,
      "P-COUNT DATE/TIME",
      "CREATED BY",
      "ROLE",
    ]);
    expect(WORKBOOK_PCOUNT_DETAIL_HEADERS).toContain("STATUS UPON COUNT");
    // Columns L and M are the P-Count date/time and who created it; N is their role.
    expect(WORKBOOK_PCOUNT_DETAIL_HEADERS[11]).toBe("P-COUNT DATE/TIME");
    expect(WORKBOOK_PCOUNT_DETAIL_HEADERS[12]).toBe("CREATED BY");
    expect(WORKBOOK_PCOUNT_DETAIL_HEADERS[13]).toBe("ROLE");
  });

  it("ends each Details row with the session's date/time, creator and role", () => {
    const row = pcountDetailRow(
      { sessionNo: "PC-001", pcountDateTime: "2026-11-30 09:15", createdByName: "Ana", createdByRole: "Promodiser" },
      ["c1", "c2"],
    );
    expect(row).toEqual(["PC-001", "c1", "c2", "2026-11-30 09:15", "Ana", "Promodiser"]);
  });

  it("names the filters in the empty message", () => {
    expect(emptyPcountReportMessage({ ranged: false, dealer: false, branch: false })).toBe(
      "No closed P-Count in your area.",
    );
    expect(emptyPcountReportMessage({ ranged: true, dealer: true, branch: false })).toBe(
      "No closed P-Count for that dealer in that date range.",
    );
    expect(emptyPcountReportMessage({ ranged: false, dealer: true, branch: true })).toBe(
      "No closed P-Count for that branch.",
    );
  });
});
