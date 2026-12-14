import ExcelJS from "exceljs";

import {
  WORKBOOK_AGEING_BUCKET_HEADERS,
  WORKBOOK_AGEING_DETAIL_HEADERS,
} from "@/features/reports/constants/report-headers";

const NAVY_HEADER_FILL = "FF1F4E79";
const GREEN_HEADER_FILL = "FF2E7D32";

export type WorkbookCell = string | number | null | undefined;

export type AgeingWorkbookSummaryRow = {
  label: string;
  value: WorkbookCell;
};

export type AgeingWorkbookBucketRow = {
  range: string;
  count: number;
  percent: string;
  status: string;
};

function paintHeader(sheet: ExcelJS.Worksheet, rowNumber: number, columnCount: number, fillArgb: string) {
  const headerRow = sheet.getRow(rowNumber);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  headerRow.height = 22;
  for (let col = 1; col <= columnCount; col += 1) {
    headerRow.getCell(col).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: fillArgb },
    };
  }
}

function writeCells(sheet: ExcelJS.Worksheet, cells: readonly WorkbookCell[]) {
  sheet.addRow(cells.map((cell) => cell ?? ""));
}

/** A short header block, a blank row, then a frozen column header and the table. */
export type WorkbookTableSheet = {
  sheetName: string;
  preamble: WorkbookCell[][];
  headers: readonly string[];
  rows: WorkbookCell[][];
  columnWidths: number[];
  /** Bold row under the table, e.g. grand totals. */
  footer?: WorkbookCell[];
};

function addTableSheet(workbook: ExcelJS.Workbook, input: WorkbookTableSheet) {
  const sheet = workbook.addWorksheet(input.sheetName);
  for (const line of input.preamble) writeCells(sheet, line);
  writeCells(sheet, []);
  writeCells(sheet, [...input.headers]);
  for (const row of input.rows) writeCells(sheet, row);
  if (input.footer) {
    writeCells(sheet, input.footer);
    sheet.getRow(sheet.rowCount).font = { bold: true };
  }

  const headerRowNumber = input.preamble.length + 2;
  paintHeader(sheet, headerRowNumber, input.headers.length, NAVY_HEADER_FILL);
  input.columnWidths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: headerRowNumber }];
}

/**
 * One table sheet. Used by variance and consolidated discrepancy.
 */
export async function buildTableWorkbook(input: WorkbookTableSheet): Promise<Buffer> {
  return buildTableSheetsWorkbook([input]);
}

/** Several table sheets in one file, in the order given (e.g. P-Count Summary, then Details). */
export async function buildTableSheetsWorkbook(sheets: readonly WorkbookTableSheet[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "ISMS";
  workbook.created = new Date();
  for (const sheet of sheets) addTableSheet(workbook, sheet);

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

/**
 * Ageing sheet: six summary lines, the four age buckets, then the serial detail.
 */
export async function buildAgeingWorkbook(input: {
  summary: AgeingWorkbookSummaryRow[];
  buckets: AgeingWorkbookBucketRow[];
  detailRows: WorkbookCell[][];
}): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "ISMS";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Ageing");
  for (const line of input.summary) {
    writeCells(sheet, [line.label, line.value]);
    sheet.getRow(sheet.rowCount).getCell(1).font = { bold: true };
  }
  writeCells(sheet, []);
  writeCells(sheet, [...WORKBOOK_AGEING_BUCKET_HEADERS]);
  const bucketHeaderRow = sheet.rowCount;
  for (const bucket of input.buckets) {
    writeCells(sheet, [bucket.range, bucket.count, bucket.percent, bucket.status]);
  }
  writeCells(sheet, []);
  writeCells(sheet, [...WORKBOOK_AGEING_DETAIL_HEADERS]);
  const detailHeaderRow = sheet.rowCount;
  for (const row of input.detailRows) writeCells(sheet, row);

  paintHeader(sheet, bucketHeaderRow, WORKBOOK_AGEING_BUCKET_HEADERS.length, NAVY_HEADER_FILL);
  paintHeader(sheet, detailHeaderRow, WORKBOOK_AGEING_DETAIL_HEADERS.length, GREEN_HEADER_FILL);

  const columnCount = Math.max(WORKBOOK_AGEING_DETAIL_HEADERS.length, 4);
  for (let col = 1; col <= columnCount; col += 1) {
    sheet.getColumn(col).width = col === 1 ? 62 : 18;
  }
  sheet.views = [{ state: "frozen", ySplit: detailHeaderRow }];

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
