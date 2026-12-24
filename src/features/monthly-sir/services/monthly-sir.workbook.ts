import ExcelJS from "exceljs";
import * as XLSX from "xlsx";

import {
  MONTHLY_SIR_PCOUNT_FILL,
  MONTHLY_SIR_SYSTEM_FILL,
  MONTHLY_SIR_VARIANCE_LABELS,
} from "@/features/monthly-sir/constants/monthly-sir";
import { isUncountedExcludedUnit } from "@/features/monthly-sir/constants/pcount-excluded-status";
import {
  normalizePcountUploadStatus,
  pcountDisplayRemark,
  pcountFileStatus,
  pcountFromUncataloguedVariance,
  pcountMissingRemark,
  pcountNotesAreExplicit,
  pcountRemarkForUploadedRow,
  serialFromUncataloguedVariance,
  uploadedPcountStatusText,
} from "@/features/monthly-sir/constants/pcount-upload";
import { IN_TRANSIT_STATUS, isInTransitRemark } from "@/features/stock-audit/lib/in-transit-line";
import {
  isReservedLine,
  RESERVED_STATUS,
  RESERVED_VARIANCE_REMARK,
} from "@/features/stock-audit/lib/reserved-line";
import {
  investigationNotesText,
  recountHistoryText,
} from "@/features/stock-audit/lib/recount-result";
import { inventoryRepository } from "@/features/inventory/repositories/inventory.repository";
import { prisma } from "@/lib/database/client";

const HEADERS = [
  "BRANCH",
  "DR_DATE",
  "DR_NO",
  "BRAND",
  "ITEM/MODEL",
  "SERIAL NUMBER",
  "AGING",
  "REMARKS",
  "ACCTG REMARKS",
  "SAP/SYSTEM STOCK",
  "LAST UPDATE DATE",
  "LAST UPDATE BY",
  "P-COUNT",
  "UPLOAD DATE",
  "UPLOADED BY",
  "PENDING",
  "UPLOAD DATE",
] as const;

/** First header named P-COUNT. The sheet also has two UPLOAD DATE columns after it. */
const PCOUNT_COLUMN = HEADERS.indexOf("P-COUNT") + 1;

/** First download, before upload: headers only. Parser matches these labels. */
const BLANK_TEMPLATE_HEADERS = ["BRANCH", "SERIAL NUMBER", "P-COUNT"] as const;

const SERIAL_HEADERS = ["SERIAL NUMBER", "SERIAL NO", "SERIAL NO.", "SERIAL", "SN"] as const;
const PCOUNT_HEADERS = ["P-COUNT", "PCOUNT", "P COUNT"] as const;
const STATUS_HEADERS = ["STATUS", "COUNT STATUS"] as const;

interface CountLineSnapshot {
  expectedInCount: boolean;
  status: string;
  notes?: string | null;
  countedStatusCode?: string | null;
  variance?: { varianceType?: string | null } | null;
  branchInventory?: {
    branchId?: string;
    statusCode?: { code: string } | null;
  } | null;
}

function cellText(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Date) return value.toISOString();
  return String(value).trim();
}

function headerLabel(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, " ");
}

function modelCode(model: { skuCode?: string | null } | null | undefined): string {
  return model?.skuCode?.trim() ?? "";
}

function isAtThisBranch(
  inventory: { branchId?: string } | null | undefined,
  branchId: string,
): boolean {
  if (!inventory) return false;
  if (inventory.branchId && inventory.branchId !== branchId) return false;
  return true;
}

function liveStatusCode(
  inventory: { branchId?: string; statusCode?: { code: string } | null } | null | undefined,
  branchId: string,
): string {
  if (!isAtThisBranch(inventory, branchId)) return "";
  return inventory?.statusCode?.code?.trim().toUpperCase() ?? "";
}

function comparisonRemark(input: {
  line: CountLineSnapshot | null;
  atBranch: boolean;
  liveStatus: string;
  fileStatus: string;
  postUpload: boolean;
}): string {
  if (input.line && pcountNotesAreExplicit(input.line.notes)) {
    return pcountDisplayRemark({
      expectedInCount: input.line.expectedInCount,
      lineStatus: input.line.status,
      varianceType: input.line.variance?.varianceType ?? null,
      notes: input.line.notes,
    });
  }
  if (input.fileStatus) {
    return pcountRemarkForUploadedRow({
      pcount: input.fileStatus,
      atBranch: input.atBranch,
      systemStatus: input.liveStatus,
    });
  }
  const notCounted =
    !input.line ||
    input.line.status === "pending" ||
    input.line.variance?.varianceType === "missing";
  if (
    notCounted &&
    input.atBranch &&
    input.postUpload &&
    input.liveStatus === IN_TRANSIT_STATUS
  ) {
    return IN_TRANSIT_STATUS;
  }
  if (input.line) {
    const fromLine = pcountDisplayRemark({
      expectedInCount: input.line.expectedInCount,
      lineStatus: input.line.status,
      varianceType: input.line.variance?.varianceType ?? null,
      notes: input.line.notes,
    });
    if (fromLine) return fromLine;
  }
  if (input.atBranch && input.postUpload) return pcountMissingRemark(input.liveStatus);
  return "";
}

/** Clean file-and-branch agreement, including status-specific "IN FILE AND IN {code}". */
function isMatchedVarianceLabel(remark: string): boolean {
  if (remark === MONTHLY_SIR_VARIANCE_LABELS.matched) return true;
  return /^IN FILE AND IN [A-Z0-9_]+$/.test(remark);
}

/**
 * Short variance type for REMARKS. The long comparison phrase stays in IS VARIANCE.
 */
function shortVarianceRemark(input: {
  remark: string;
  varianceType?: string | null;
  atBranch: boolean;
  liveStatus: string;
  fileStatus: string;
  /** The count set this unit aside as reserved, even if its status changed since. */
  reservedLine?: boolean;
}): string {
  if (
    (input.liveStatus === RESERVED_STATUS || input.reservedLine) &&
    !isMatchedVarianceLabel(input.remark)
  ) {
    return RESERVED_VARIANCE_REMARK;
  }
  if (input.varianceType === "missing") return "missing";
  if (input.varianceType === "surplus") return "surplus";
  if (input.varianceType === "status_mismatch") return "status mismatch";
  if (isMatchedVarianceLabel(input.remark) || input.varianceType === "matched") return "";
  if (
    input.remark === MONTHLY_SIR_VARIANCE_LABELS.missing ||
    / NOT IN FILE$/.test(input.remark)
  ) {
    return "missing";
  }
  if (input.remark.startsWith("IN FILE NOT IN ")) {
    const fileFromRemark = input.remark.slice("IN FILE NOT IN ".length);
    const live = input.liveStatus.trim().toUpperCase();
    const file = (input.fileStatus || fileFromRemark).trim().toUpperCase();
    if (input.atBranch && live && file && live !== file) return "status mismatch";
    return "surplus";
  }
  return "";
}

const RECOUNTED_ACTION = "RECOUNTED";
const RECOUNTED_FONT_COLOR = "FFFF0000";

/** Recorded recount and rejection only. A blank cell is left for Accounting. */
function varianceAction(status: string | null | undefined, recounted: boolean): string {
  return [recounted ? RECOUNTED_ACTION : "", status === "rejected" ? "REJECT" : ""]
    .filter(Boolean)
    .join(", ");
}

function formatDate(value: Date | null | undefined): string {
  return value ? value.toISOString().slice(0, 10) : "";
}

function addFilledDataRow(
  sheet: ExcelJS.Worksheet,
  input: {
    branchName: string;
    drDate?: string;
    drNo?: string;
    brand?: string;
    model?: string;
    serialNo: string;
    aging?: number | "";
    remarks?: string;
    systemStatus?: string;
    lastUpdateDate?: string;
    lastUpdateBy?: string;
    pcount?: string;
    uploadDate?: string;
    uploadedBy?: string;
  },
) {
  const status = uploadedPcountStatusText(input.pcount);
  const uploadDate = input.uploadDate ?? "";
  const added = sheet.addRow([
    input.branchName,
    input.drDate ?? "",
    input.drNo ?? "",
    input.brand ?? "",
    input.model ?? "",
    input.serialNo,
    input.aging ?? "",
    input.remarks ?? "",
    "",
    input.systemStatus ?? "",
    input.lastUpdateDate ?? "",
    input.lastUpdateBy ?? "",
    status,
    uploadDate,
    input.uploadedBy ?? "",
    "",
    uploadDate,
  ]);
  const cell = added.getCell(PCOUNT_COLUMN);
  cell.value = status;
  cell.numFmt = "@";
}

function styleDataSheet(sheet: ExcelJS.Worksheet) {
  sheet.views = [{ state: "frozen", ySplit: 5 }];
  sheet.autoFilter = { from: "A5", to: "Q5" };
  sheet.getRow(5).font = { bold: true };
  for (let column = 10; column <= 12; column += 1) {
    sheet.getCell(5, column).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: MONTHLY_SIR_SYSTEM_FILL },
    };
  }
  for (let column = PCOUNT_COLUMN; column <= PCOUNT_COLUMN + 2; column += 1) {
    sheet.getCell(5, column).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: MONTHLY_SIR_PCOUNT_FILL },
    };
  }
  sheet.getColumn(PCOUNT_COLUMN).numFmt = "@";
  [
    18, 12, 16, 16, 24, 22, 10, 22, 22, 12, 18, 20, 12, 18, 20, 12, 18,
  ].forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
}

async function latestDeliveries(tenantId: string, serialNumberIds: string[]) {
  const rows = await prisma.branchDeliveryLine.findMany({
    where: {
      serialNumberId: { in: serialNumberIds },
      delivery: { tenantId, acceptedAt: { not: null } },
    },
    select: {
      serialNumberId: true,
      delivery: {
        select: { deliveryNo: true, acceptedAt: true, createdAt: true },
      },
    },
    orderBy: { delivery: { acceptedAt: "desc" } },
  });
  const result = new Map<
    string,
    { deliveryNo: string; deliveryDate: Date | null }
  >();
  for (const row of rows) {
    if (!result.has(row.serialNumberId)) {
      result.set(row.serialNumberId, {
        deliveryNo: row.delivery.deliveryNo,
        deliveryDate: row.delivery.acceptedAt ?? row.delivery.createdAt,
      });
    }
  }
  const transfers = await inventoryRepository.findNewestTransferReceipts(tenantId, serialNumberIds);
  for (const [serialNumberId, slip] of transfers) {
    const deliveryDate = result.get(serialNumberId)?.deliveryDate ?? null;
    result.set(serialNumberId, { deliveryNo: slip.drNo, deliveryDate });
  }
  return result;
}

/** Blank P-Count sheet downloaded before the first upload. No serial rows. */
export async function buildMonthlySirBlankTemplate(input: {
  tenantId: string;
  sessionId: string;
}): Promise<{ buffer: Buffer; filename: string }> {
  const session = await prisma.stockCountSession.findFirst({
    where: { id: input.sessionId, tenantId: input.tenantId },
    select: { branch: { select: { name: true, sapCode: true } } },
  });
  if (!session) throw new Error("Linked count session not found");

  const now = new Date();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "ISMS";
  workbook.created = now;
  const sheet = workbook.addWorksheet("P-COUNT");
  sheet.addRow([`P-COUNT - ( ${session.branch.name} )`]);
  sheet.addRow([...BLANK_TEMPLATE_HEADERS]);
  sheet.addRow([session.branch.name]);
  sheet.getRow(2).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 2 }];
  [24, 22, 14].forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  sheet.getColumn(3).numFmt = "@";
  const buffer = await workbook.xlsx.writeBuffer();
  const period = now.toISOString().slice(0, 7);
  return {
    buffer: Buffer.from(buffer),
    filename: `pcount-${session.branch.sapCode}-${period}.xlsx`,
  };
}

export async function buildMonthlySirTemplate(input: {
  tenantId: string;
  sessionId: string;
  generatedBy: string;
  uploadedAt?: Date | null;
  uploadedBy?: string | null;
  scannedSerialNos?: string[];
}): Promise<{ buffer: Buffer; filename: string }> {
  const session = await prisma.stockCountSession.findFirst({
    where: { id: input.sessionId, tenantId: input.tenantId },
    include: {
      branch: { select: { name: true, sapCode: true } },
      lines: {
        orderBy: { serialNumber: { serialNo: "asc" } },
        include: {
          serialNumber: { select: { id: true, serialNo: true } },
          model: { select: { name: true, skuCode: true, brand: { select: { name: true } } } },
          branchInventory: {
            select: {
              branchId: true,
              createdAt: true,
              updatedAt: true,
              updatedBy: { select: { name: true, email: true } },
              statusCode: { select: { code: true } },
            },
          },
          variance: { select: { varianceType: true, description: true } },
        },
      },
      variances: {
        select: { lineId: true, varianceType: true, description: true },
      },
    },
  });
  if (!session) throw new Error("Linked count session not found");

  const branchUnits = await prisma.branchInventory.findMany({
    where: { tenantId: input.tenantId, branchId: session.branchId },
    select: {
      branchId: true,
      createdAt: true,
      updatedAt: true,
      updatedBy: { select: { name: true, email: true } },
      statusCode: { select: { code: true } },
      serialNumber: {
        select: {
          id: true,
          serialNo: true,
          model: {
            select: { skuCode: true, brand: { select: { name: true } } },
          },
        },
      },
    },
    orderBy: { serialNumber: { serialNo: "asc" } },
  });

  const scannedSerialNos = [...new Set(
    (input.scannedSerialNos ?? [])
      .map((serialNo) => serialNo.trim())
      .filter(Boolean)
      .map((serialNo) => serialNo.toUpperCase()),
  )];
  const scannedSerials = scannedSerialNos.length
    ? await prisma.serialNumber.findMany({
        where: {
          tenantId: input.tenantId,
          deletedAt: null,
          OR: scannedSerialNos.map((serialNo) => ({
            serialNo: { equals: serialNo, mode: "insensitive" as const },
          })),
        },
        include: {
          model: {
            select: {
              name: true,
              skuCode: true,
              brand: { select: { name: true } },
            },
          },
          branchInventories: {
            where: { branchId: session.branchId },
            select: {
              branchId: true,
              createdAt: true,
              updatedAt: true,
              updatedBy: { select: { name: true, email: true } },
              statusCode: { select: { code: true } },
            },
            take: 1,
          },
        },
      })
    : [];
  const scannedKeys = new Set(scannedSerialNos);
  const catalogBySerial = new Map(
    scannedSerials.map((serial) => [serial.serialNo.toUpperCase(), serial]),
  );
  const invalidSerials = scannedSerialNos.filter(
    (serialNo) => !catalogBySerial.has(serialNo),
  );

  const sessionSerials = new Set(
    session.lines.map((line) => line.serialNumber.serialNo.toUpperCase()),
  );
  const extraBranchUnits = branchUnits.filter(
    (unit) => !sessionSerials.has(unit.serialNumber.serialNo.toUpperCase()),
  );
  const extraSerials = new Set(
    extraBranchUnits.map((unit) => unit.serialNumber.serialNo.toUpperCase()),
  );
  const surplusSerials = scannedSerials.filter((serial) => {
    const key = serial.serialNo.toUpperCase();
    return !sessionSerials.has(key) && !extraSerials.has(key);
  });
  const deliveries = await latestDeliveries(
    input.tenantId,
    [
      ...session.lines.map((line) => line.serialNumber.id),
      ...extraBranchUnits.map((unit) => unit.serialNumber.id),
      ...surplusSerials.map((serial) => serial.id),
    ],
  );
  const postUpload = Boolean(input.uploadedAt);
  const now = new Date();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "ISMS";
  workbook.created = now;
  const period = now.toISOString().slice(0, 7);
  const rawSheetName = `${now.toISOString().slice(0, 10).replaceAll("-", "")}-pcount-${session.branch.sapCode}-all_${period}`;
  const sheet = workbook.addWorksheet(rawSheetName.slice(0, 31));
  sheet.addRow([`P-COUNT - ( ${session.branch.name} )`]);
  sheet.addRow([`DATETIME GENERATED - ${now.toISOString()}`]);
  sheet.addRow([`GENERATED BY - ${input.generatedBy}`]);
  sheet.addRow([]);
  sheet.addRow([...HEADERS]);

  for (const line of session.lines) {
    const delivery = deliveries.get(line.serialNumber.id);
    const ageAnchor = delivery?.deliveryDate ?? line.branchInventory?.createdAt ?? now;
    const aging = Math.max(
      0,
      Math.floor((now.getTime() - ageAnchor.getTime()) / 86_400_000),
    );
    const atBranch = isAtThisBranch(line.branchInventory, session.branchId);
    const liveStatus = liveStatusCode(line.branchInventory, session.branchId);
    const fileStatus = pcountFileStatus({
      countedStatusCode: line.countedStatusCode,
      notes: line.notes,
      varianceDescription: line.variance?.description,
    });
    const counted =
      Boolean(fileStatus) || scannedKeys.has(line.serialNumber.serialNo.toUpperCase());
    if (isUncountedExcludedUnit({ systemStatus: liveStatus, counted })) continue;
    addFilledDataRow(sheet, {
      branchName: session.branch.name,
      drDate: formatDate(delivery?.deliveryDate),
      drNo: delivery?.deliveryNo ?? "",
      brand: line.model.brand?.name ?? "",
      model: modelCode(line.model),
      serialNo: line.serialNumber.serialNo,
      aging,
      remarks: comparisonRemark({
        line,
        atBranch,
        liveStatus,
        fileStatus,
        postUpload,
      }),
      systemStatus: liveStatus,
      lastUpdateDate: formatDate(line.branchInventory?.updatedAt),
      lastUpdateBy:
        line.branchInventory?.updatedBy?.name ??
        line.branchInventory?.updatedBy?.email ??
        "",
      pcount: fileStatus,
      uploadDate: formatDate(input.uploadedAt),
      uploadedBy: input.uploadedBy ?? "",
    });
  }
  for (const unit of extraBranchUnits) {
    const delivery = deliveries.get(unit.serialNumber.id);
    const ageAnchor = delivery?.deliveryDate ?? unit.createdAt ?? now;
    const aging = Math.max(
      0,
      Math.floor((now.getTime() - ageAnchor.getTime()) / 86_400_000),
    );
    const liveStatus = liveStatusCode(unit, session.branchId);
    const counted = scannedKeys.has(unit.serialNumber.serialNo.toUpperCase());
    if (isUncountedExcludedUnit({ systemStatus: liveStatus, counted })) continue;
    addFilledDataRow(sheet, {
      branchName: session.branch.name,
      drDate: formatDate(delivery?.deliveryDate),
      drNo: delivery?.deliveryNo ?? "",
      brand: unit.serialNumber.model.brand?.name ?? "",
      model: modelCode(unit.serialNumber.model),
      serialNo: unit.serialNumber.serialNo,
      aging,
      remarks: comparisonRemark({
        line: null,
        atBranch: true,
        liveStatus,
        fileStatus: "",
        postUpload,
      }),
      systemStatus: liveStatus,
      lastUpdateDate: formatDate(unit.updatedAt),
      lastUpdateBy: unit.updatedBy?.name ?? unit.updatedBy?.email ?? "",
      pcount: "",
      uploadDate: formatDate(input.uploadedAt),
      uploadedBy: input.uploadedBy ?? "",
    });
  }
  for (const serial of surplusSerials) {
    const inventory = serial.branchInventories[0];
    const delivery = deliveries.get(serial.id);
    const ageAnchor = delivery?.deliveryDate ?? inventory?.createdAt ?? now;
    const aging = Math.max(
      0,
      Math.floor((now.getTime() - ageAnchor.getTime()) / 86_400_000),
    );
    const atBranch = isAtThisBranch(inventory, session.branchId);
    const liveStatus = liveStatusCode(inventory, session.branchId);
    addFilledDataRow(sheet, {
      branchName: session.branch.name,
      drDate: formatDate(delivery?.deliveryDate),
      drNo: delivery?.deliveryNo ?? "",
      brand: serial.model.brand?.name ?? "",
      model: modelCode(serial.model),
      serialNo: serial.serialNo,
      aging,
      remarks: comparisonRemark({
        line: null,
        atBranch,
        liveStatus,
        fileStatus: "",
        postUpload,
      }),
      systemStatus: liveStatus,
      lastUpdateDate: formatDate(inventory?.updatedAt),
      lastUpdateBy: inventory?.updatedBy?.name ?? inventory?.updatedBy?.email ?? "",
      pcount: "",
    });
  }

  const listedSerials = new Set<string>([
    ...session.lines.map((line) => line.serialNumber.serialNo.toUpperCase()),
    ...extraBranchUnits.map((unit) => unit.serialNumber.serialNo.toUpperCase()),
    ...surplusSerials.map((serial) => serial.serialNo.toUpperCase()),
  ]);
  const appendUnknown = (serialNo: string, pcount: string, remark: string) => {
    const key = serialNo.trim().toUpperCase();
    if (!key || listedSerials.has(key)) return;
    listedSerials.add(key);
    addFilledDataRow(sheet, {
      branchName: session.branch.name,
      serialNo: serialNo.trim(),
      remarks: remark,
      pcount,
      uploadDate: formatDate(input.uploadedAt),
      uploadedBy: input.uploadedBy ?? "",
    });
  };
  for (const serialNo of invalidSerials) appendUnknown(serialNo, "", "");
  for (const variance of session.variances) {
    if (variance.lineId || variance.varianceType !== "surplus") continue;
    const serialNo = serialFromUncataloguedVariance(variance.description);
    if (!serialNo) continue;
    const fileStatus = pcountFromUncataloguedVariance(variance.description) ?? "";
    const remark = fileStatus
      ? pcountRemarkForUploadedRow({
          pcount: fileStatus,
          atBranch: false,
          systemStatus: null,
        })
      : MONTHLY_SIR_VARIANCE_LABELS.surplus;
    appendUnknown(serialNo, fileStatus, remark);
  }

  styleDataSheet(sheet);
  const buffer = await workbook.xlsx.writeBuffer();
  return {
    buffer: Buffer.from(buffer),
    filename: input.scannedSerialNos
      ? `pcount-${session.branch.sapCode}-${period}-pcount-from-scans.xlsx`
      : `pcount-${session.branch.sapCode}-${period}.xlsx`,
  };
}

export interface MonthlySirUploadRow {
  rowNumber: number;
  serialNo: string;
  pcount: string;
}

function columnFor(headerMap: Map<string, number>, names: readonly string[]): number | undefined {
  for (const name of names) {
    const column = headerMap.get(name);
    if (column !== undefined) return column;
  }
  return undefined;
}

function findPcountHeader(sheet: XLSX.WorkSheet, range: XLSX.Range): {
  headerRow: number;
  serialColumn: number;
  pcountColumn: number;
} {
  const lastRow = Math.min(range.e.r, range.s.r + 29);
  let fallback: { headerRow: number; serialColumn: number; pcountColumn: number } | null = null;
  for (let row = range.s.r; row <= lastRow; row += 1) {
    const headerMap = new Map<string, number>();
    for (let column = range.s.c; column <= range.e.c; column += 1) {
      const label = headerLabel(sheetCell(sheet, row, column));
      if (label && !headerMap.has(label)) headerMap.set(label, column);
    }
    const serialColumn = columnFor(headerMap, SERIAL_HEADERS);
    const pcountColumn = columnFor(headerMap, PCOUNT_HEADERS);
    const statusColumn = columnFor(headerMap, STATUS_HEADERS);
    if (serialColumn !== undefined && pcountColumn !== undefined) {
      return { headerRow: row, serialColumn, pcountColumn };
    }
    if (serialColumn !== undefined && statusColumn !== undefined && !fallback) {
      fallback = { headerRow: row, serialColumn, pcountColumn: statusColumn };
    }
  }
  if (fallback) return fallback;
  throw new Error("The template must contain a serial column and a P-COUNT or STATUS column");
}

function sheetCell(sheet: XLSX.WorkSheet, row: number, column: number): string {
  const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })];
  if (!cell) return "";
  if (typeof cell.v === "string" || cell.t === "s" || cell.t === "str") {
    return cellText(cell.v);
  }
  return cellText(cell.w ?? cell.v);
}

export async function parseMonthlySirUpload(
  buffer: Buffer,
): Promise<MonthlySirUploadRow[]> {
  if (buffer.length === 0) throw new Error("The workbook has no worksheet");
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: "buffer", cellDates: true });
  } catch {
    throw new Error("Upload an Excel or CSV file (.xls, .xlsx, .xlsm, or .csv)");
  }
  const sheetName = workbook.SheetNames[0];
  const sheet = sheetName ? workbook.Sheets[sheetName] : undefined;
  if (!sheet?.["!ref"]) throw new Error("The workbook has no worksheet");

  const range = XLSX.utils.decode_range(sheet["!ref"]);
  const { headerRow, serialColumn, pcountColumn } = findPcountHeader(sheet, range);
  const rows: MonthlySirUploadRow[] = [];
  const seen = new Set<string>();
  for (let row = headerRow + 1; row <= range.e.r; row += 1) {
    const serialNo = sheetCell(sheet, row, serialColumn);
    const pcount = normalizePcountUploadStatus(sheetCell(sheet, row, pcountColumn));
    const rowNumber = row + 1;
    if (!serialNo && !pcount) continue;
    if (!serialNo || !pcount) {
      throw new Error(`Row ${rowNumber}: SERIAL NUMBER and P-COUNT are required`);
    }
    const key = serialNo.toUpperCase();
    if (seen.has(key)) throw new Error(`Row ${rowNumber}: duplicate serial ${serialNo}`);
    seen.add(key);
    rows.push({ rowNumber, serialNo, pcount });
  }
  if (rows.length === 0) throw new Error("No completed P-COUNT rows were found");
  return rows;
}

export async function buildMonthlySirVarianceWorkbook(input: {
  tenantId: string;
  sessionId: string;
  generatedBy: string;
}): Promise<{ buffer: Buffer; filename: string }> {
  const session = await prisma.stockCountSession.findFirst({
    where: { id: input.sessionId, tenantId: input.tenantId },
    include: {
      branch: { select: { name: true, sapCode: true } },
      lines: {
        orderBy: { serialNumber: { serialNo: "asc" } },
        include: {
          serialNumber: { select: { serialNo: true } },
          model: { select: { skuCode: true } },
          branchInventory: {
            select: {
              branchId: true,
              createdAt: true,
              statusCode: { select: { code: true } },
            },
          },
          variance: { select: { varianceType: true, status: true, investigationNotes: true } },
        },
      },
      variances: {
        orderBy: { createdAt: "asc" },
        include: {
          line: {
            include: {
              serialNumber: { select: { serialNo: true } },
              model: { select: { skuCode: true } },
              branchInventory: {
                select: {
                  branchId: true,
                  createdAt: true,
                  statusCode: { select: { code: true } },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!session) throw new Error("Linked count session not found");
  if (session.status === "draft" || session.status === "in_progress") {
    throw new Error("Upload and complete the P-COUNT before generating variances");
  }

  const branchUnits = session.branchId
    ? await prisma.branchInventory.findMany({
        where: { tenantId: input.tenantId, branchId: session.branchId },
        select: {
          branchId: true,
          createdAt: true,
          statusCode: { select: { code: true } },
          serialNumber: {
            select: {
              serialNo: true,
              model: { select: { skuCode: true } },
            },
          },
        },
        orderBy: { serialNumber: { serialNo: "asc" } },
      })
    : [];

  const recountedSerials = new Set(
    session.recountedSerialNos.map((serialNo) => serialNo.trim().toUpperCase()),
  );

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("P-COUNT Variance");
  sheet.addRow([`P-COUNT VARIANCE ${session.branch.name}`]);
  sheet.addRow([`DATETIME GENERATED ${new Date().toISOString()}`]);
  sheet.addRow([`GENERATED BY ${input.generatedBy}`]);
  sheet.addRow([]);
  sheet.addRow([
    "BRANCH",
    "SERIAL",
    "MODEL",
    "AGING",
    "SYSTEM STATUS",
    "PCOUNT STATUS",
    "IS VARIANCE",
    "DR UPLOAD DATE",
    "REMARKS",
    "ACTION",
  ]);
  sheet.getRow(5).font = { bold: true };
  const seen = new Set<string>();
  const addVarianceRow = (row: {
    serialNo: string;
    skuCode: string;
    aging: number | "";
    systemStatus: string;
    pcountStatus: string;
    isVariance: string;
    drDate: string;
    remarks: string;
    varianceStatus: string | null | undefined;
  }) => {
    const key = row.serialNo.trim().toUpperCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    const recounted = recountedSerials.has(key);
    // A recounted unit stays listed after it matches, so the recount is on record.
    if (isMatchedVarianceLabel(row.isVariance) && !recounted) return;
    // In transit and not counted: the unit has not arrived, so it is not a variance.
    if (isInTransitRemark(row.isVariance)) return;
    const added = sheet.addRow([
      session.branch.name,
      row.serialNo,
      row.skuCode,
      row.aging,
      row.systemStatus,
      row.pcountStatus,
      row.isVariance,
      row.drDate,
      row.remarks,
      varianceAction(row.varianceStatus, recounted),
    ]);
    if (recounted) added.getCell(10).font = { color: { argb: RECOUNTED_FONT_COLOR } };
  };

  const lineBySerial = new Map<
    string,
    {
      expectedInCount: boolean;
      status: string;
      notes?: string | null;
      countedStatusCode?: string | null;
      varianceType?: string | null;
      varianceStatus?: string | null;
      investigationNotes?: string | null;
      recountedFromRemark?: string | null;
      recountedFromStatus?: string | null;
      skuCode: string;
      createdAt?: Date | null;
      branchInventory?: CountLineSnapshot["branchInventory"] & { createdAt?: Date | null };
    }
  >();
  for (const line of session.lines ?? []) {
    lineBySerial.set(line.serialNumber.serialNo.toUpperCase(), {
      expectedInCount: line.expectedInCount,
      status: line.status,
      notes: line.notes,
      countedStatusCode: line.countedStatusCode,
      varianceType: line.variance?.varianceType ?? null,
      varianceStatus: line.variance?.status ?? null,
      investigationNotes: line.variance?.investigationNotes ?? null,
      recountedFromRemark: line.recountedFromRemark,
      recountedFromStatus: line.recountedFromStatus,
      skuCode: modelCode(line.model),
      createdAt: line.branchInventory?.createdAt ?? null,
      branchInventory: line.branchInventory ?? undefined,
    });
  }
  for (const variance of session.variances) {
    if (!variance.line) continue;
    const key = variance.line.serialNumber.serialNo.toUpperCase();
    if (lineBySerial.has(key)) continue;
    lineBySerial.set(key, {
      expectedInCount: variance.line.expectedInCount,
      status: variance.line.status,
      notes: variance.line.notes,
      countedStatusCode: variance.line.countedStatusCode,
      varianceType: variance.varianceType,
      varianceStatus: variance.status,
      investigationNotes: variance.investigationNotes,
      recountedFromRemark: variance.line.recountedFromRemark,
      recountedFromStatus: variance.line.recountedFromStatus,
      skuCode: modelCode(variance.line.model),
      createdAt: variance.line.branchInventory?.createdAt ?? null,
      branchInventory: variance.line.branchInventory ?? undefined,
    });
  }

  const pushKnown = (serialNo: string) => {
    const line = lineBySerial.get(serialNo.toUpperCase());
    const inventory = line?.branchInventory;
    const atBranch = line
      ? isAtThisBranch(inventory, session.branchId)
      : true;
    const liveStatus = line
      ? liveStatusCode(inventory, session.branchId)
      : liveStatusCode(
          branchUnits.find(
            (unit) => unit.serialNumber.serialNo.toUpperCase() === serialNo.toUpperCase(),
          ),
          session.branchId,
        );
    const fileStatus = line
      ? pcountFileStatus({
          countedStatusCode: line.countedStatusCode,
          notes: line.notes,
        })
      : "";
    // Sold or pulled out and not counted: not missing, so not a variance.
    if (isUncountedExcludedUnit({ systemStatus: liveStatus, counted: Boolean(fileStatus) })) return;
    // Counted again with no difference left: an older note may still describe the first count.
    const recountedAndCounted =
      line?.status === "counted" &&
      Boolean(fileStatus) &&
      recountedSerials.has(serialNo.trim().toUpperCase());
    const remark = comparisonRemark({
      line: line
        ? {
            expectedInCount: line.expectedInCount,
            status: line.status,
            notes: recountedAndCounted ? null : line.notes,
            countedStatusCode: line.countedStatusCode,
            variance: line.varianceType ? { varianceType: line.varianceType } : null,
            branchInventory: inventory,
          }
        : null,
      atBranch,
      liveStatus,
      fileStatus,
      postUpload: true,
    });
    const anchor = line?.createdAt ?? null;
    const aging = anchor
      ? Math.max(0, Math.floor((Date.now() - anchor.getTime()) / 86_400_000))
      : "";
    addVarianceRow({
      serialNo,
      skuCode: line?.skuCode ?? "",
      aging,
      systemStatus: liveStatus,
      pcountStatus: fileStatus,
      isVariance: remark,
      drDate: formatDate(anchor),
      remarks: [
        shortVarianceRemark({
          remark,
          varianceType: line?.varianceType,
          atBranch,
          liveStatus,
          fileStatus,
          reservedLine: line
            ? isReservedLine({ status: line.status, notes: line.notes ?? null })
            : false,
        }),
        recountHistoryText({
          fromRemark: line?.recountedFromRemark,
          fromStatus: line?.recountedFromStatus,
          currentStatus: liveStatus,
        }),
        investigationNotesText(line?.investigationNotes),
      ]
        .filter(Boolean)
        .join("; "),
      varianceStatus: line?.varianceStatus,
    });
  };

  for (const unit of branchUnits) {
    const key = unit.serialNumber.serialNo.toUpperCase();
    if (!lineBySerial.has(key)) {
      lineBySerial.set(key, {
        expectedInCount: true,
        status: "pending",
        notes: null,
        countedStatusCode: null,
        varianceType: null,
        varianceStatus: null,
        skuCode: modelCode(unit.serialNumber.model),
        createdAt: unit.createdAt,
        branchInventory: unit,
      });
    } else {
      const existing = lineBySerial.get(key);
      if (existing && !existing.branchInventory) {
        existing.branchInventory = unit;
        existing.createdAt = existing.createdAt ?? unit.createdAt;
        existing.skuCode = existing.skuCode || modelCode(unit.serialNumber.model);
      }
    }
    pushKnown(unit.serialNumber.serialNo);
  }
  for (const line of session.lines ?? []) pushKnown(line.serialNumber.serialNo);
  for (const variance of session.variances) {
    if (variance.line) {
      pushKnown(variance.line.serialNumber.serialNo);
      continue;
    }
    const serialNo = serialFromUncataloguedVariance(variance.description);
    if (!serialNo) continue;
    const fileStatus = pcountFromUncataloguedVariance(variance.description) ?? "";
    const remark = fileStatus
      ? pcountRemarkForUploadedRow({
          pcount: fileStatus,
          atBranch: false,
          systemStatus: null,
        })
      : MONTHLY_SIR_VARIANCE_LABELS.surplus;
    addVarianceRow({
      serialNo,
      skuCode: "",
      aging: "",
      systemStatus: "",
      pcountStatus: fileStatus,
      isVariance: remark,
      drDate: "",
      remarks: [
        shortVarianceRemark({
          remark,
          varianceType: variance.varianceType,
          atBranch: false,
          liveStatus: "",
          fileStatus,
        }),
        investigationNotesText(variance.investigationNotes),
      ]
        .filter(Boolean)
        .join("; "),
      varianceStatus: variance.status,
    });
  }
  sheet.views = [{ state: "frozen", ySplit: 5 }];
  [20, 22, 25, 10, 16, 16, 24, 18, 44, 20].forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  const buffer = await workbook.xlsx.writeBuffer();
  return {
    buffer: Buffer.from(buffer),
    filename: `pcount-variance-${session.branch.sapCode}-${new Date().toISOString().slice(0, 10)}.xlsx`,
  };
}
