import { buildInventoryReportSectionedCsv } from "@/features/reports/utils/inventory-report-csv";
import { WORKBOOK_INVENTORY_DETAIL_HEADERS } from "@/features/reports/constants/report-headers";

function detailSample(): string[] {
  const row = Array<string>(WORKBOOK_INVENTORY_DETAIL_HEADERS.length).fill("");
  row[0] = "Dealer";
  row[1] = "Branch A";
  row[18] = "SN-1";
  row[22] = "IN FILE AND IN STK";
  return row;
}

describe("buildInventoryReportSectionedCsv", () => {
  it("emits SUMMARY then DETAIL sections with the 26 workbook columns", () => {
    const csv = buildInventoryReportSectionedCsv(
      [["Branch A", "SKU-1", "Stock", 2]],
      [detailSample()],
    );

    expect(WORKBOOK_INVENTORY_DETAIL_HEADERS).toHaveLength(26);
    expect(csv.startsWith("# SUMMARY\r\n")).toBe(true);
    expect(csv).toContain("BRANCH,SKU,STATUS,QTY");
    expect(csv).toContain("Branch A,SKU-1,Stock,2");
    expect(csv).toContain("# DETAIL\r\n");
    expect(csv).toContain("DEALER NAME/ WAREHOUSE NAME");
    expect(csv).toContain("SERIAL NUMBER");
    expect(csv).toContain("P.COUNT/SIR RESULT");
    expect(csv).toContain("TL P.COUNT/SIR DATE");
    expect(csv).toContain("SN-1");
    expect(csv).toContain("IN FILE AND IN STK");
  });
});
