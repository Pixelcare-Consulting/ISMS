import ExcelJS from "exceljs";

import { WORKBOOK_INVENTORY_DETAIL_HEADERS } from "@/features/reports/constants/report-headers";
import { INVENTORY_REPORT_SUMMARY_HEADERS } from "@/features/reports/utils/inventory-report-csv";
import { buildInventoryReportWorkbook } from "@/features/reports/utils/inventory-report.workbook";

function detailSample(): string[] {
  const row = Array<string>(WORKBOOK_INVENTORY_DETAIL_HEADERS.length).fill("");
  row[0] = "Dealer";
  row[1] = "Branch A";
  row[18] = "SN-1";
  row[22] = "IN FILE AND IN STK";
  return row;
}

describe("buildInventoryReportWorkbook", () => {
  it("creates SUMMARY and DETAIL sheets with the 26 workbook detail columns", async () => {
    const buffer = await buildInventoryReportWorkbook(
      [["Branch A", "SKU-1", "Stock", 2]],
      [detailSample()],
    );

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

    expect(workbook.worksheets.map((s) => s.name)).toEqual([
      "SUMMARY",
      "DETAIL",
    ]);

    const summary = workbook.getWorksheet("SUMMARY");
    expect(summary).toBeDefined();
    expect(
      INVENTORY_REPORT_SUMMARY_HEADERS.map((_, i) =>
        String(summary!.getRow(1).getCell(i + 1).value ?? ""),
      ),
    ).toEqual([...INVENTORY_REPORT_SUMMARY_HEADERS]);
    expect(summary!.getRow(2).getCell(1).value).toBe("Branch A");
    expect(summary!.getRow(2).getCell(4).value).toBe(2);

    const detail = workbook.getWorksheet("DETAIL");
    expect(detail).toBeDefined();
    expect(WORKBOOK_INVENTORY_DETAIL_HEADERS).toHaveLength(26);
    expect(
      WORKBOOK_INVENTORY_DETAIL_HEADERS.map((_, i) =>
        String(detail!.getRow(1).getCell(i + 1).value ?? ""),
      ),
    ).toEqual([...WORKBOOK_INVENTORY_DETAIL_HEADERS]);
    expect(detail!.getRow(2).getCell(19).value).toBe("SN-1");
    expect(detail!.getRow(1).getCell(23).value).toBe("P.COUNT/SIR RESULT");
    expect(detail!.getRow(2).getCell(23).value).toBe("IN FILE AND IN STK");
    expect(detail!.getRow(1).getCell(26).value).toBe("TL P.COUNT/SIR DATE");
    expect(summary!.columnCount).toBe(INVENTORY_REPORT_SUMMARY_HEADERS.length);
    expect(detail!.columnCount).toBe(WORKBOOK_INVENTORY_DETAIL_HEADERS.length);
  });
});
