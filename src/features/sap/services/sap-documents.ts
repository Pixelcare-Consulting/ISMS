import {
  SAP_CUSTOMER_REF_NO_MAX,
  SAP_LINE_PO_NUMBER_MAX,
  SAP_LINE_REMARKS_MAX,
  SAP_LINE_SPECIAL_INSTRUCTIONS_MAX,
} from "@/features/sap/constants/sap-line-fields";
import { sapErrorMessage, sapText } from "@/features/sap/services/sap-master-data";
import { sapServiceLayerClient } from "@/features/sap/services/sap-service-layer-client";
import type { SapServiceLayerCredentials } from "@/features/sap/types/sap-service-layer";

/**
 * Builds, posts and reads back the SAP B1 Service Layer documents the ordering and
 * logistics flows emit. Builders are pure; `postSapDocument` is the only I/O.
 */

export type SapDocKind = "ITR" | "SO" | "IT" | "DR" | "RETURN";

export const SAP_DOC_ENTITY: Record<SapDocKind, string> = {
  ITR: "InventoryTransferRequests",
  SO: "Orders",
  IT: "StockTransfers",
  DR: "DeliveryNotes",
  RETURN: "Returns",
};

/** ITR and IT are both StockTransfer documents; the rest are generic Documents. */
export const LINES_FIELD: Record<SapDocKind, "StockTransferLines" | "DocumentLines"> = {
  ITR: "StockTransferLines",
  IT: "StockTransferLines",
  SO: "DocumentLines",
  DR: "DocumentLines",
  RETURN: "DocumentLines",
};

/** SAP object-type code of a Delivery (DR), the base document of a Return line. */

export interface SapDocRef {
  docEntry: number;
  docNum: number;
  /** YYYY-MM-DD */
  docDate: string;
  /** What users see: the DR number when SAP has one, else DocNum. */
  displayNo: string;
  lineNums: number[];
}

export interface SapSerialLine {
  itemCode: string;
  serialNos: string[];
  baseEntry?: number;
  baseLine?: number;
  /** Row "Remarks" column (U_free_text). Serials with different remarks go on separate lines. */
  remarks?: string | null;
}

interface PlainLine {
  itemCode: string;
  quantity: number;
  /** Supply Planning PO number for this model. Omitted on the SAP line when blank. */
  poNumber?: string | null;
  /** Supply Planning remarks for this model, for the row "Remarks" column. Omitted when blank. */
  remarks?: string | null;
  /** Row "Special Instructions" column. Omitted when blank. */
  specialInstructions?: string | null;
}

/**
 * The ISMS reference is the idempotency key: it is what the lookup in `postSapDocument` matches on.
 * `remarks` replaces the default Comments, e.g. to name the original ITR or SO; `journalMemo`
 * replaces SAP's localized default Journal Remarks ("Traslados -").
 */
function header(ismsRef: string, remarks?: string, journalMemo?: string) {
  return {
    U_ISMS_PO_No: ismsRef,
    Comments: remarks ? fitSapText(remarks, ORDER_DOC_TEXT_LIMITS.comments) : `ISMS ${ismsRef}`,
    ...(journalMemo ? { JournalMemo: fitSapText(journalMemo, ORDER_DOC_TEXT_LIMITS.journalMemo) } : {}),
  };
}

function serialPayload(line: SapSerialLine) {
  return {
    Quantity: line.serialNos.length,
    SerialNumbers: line.serialNos.map((s) => ({ InternalSerialNumber: s, Quantity: 1 })),
  };
}

/**
 * Column sizes in this company DB, the same on the ITR (OWTQ / WTQ1) and the SO
 * (ORDR / RDR1): read from UserFieldsMD on 2026-10-27/28; Comments and JournalMemo are
 * B1's own. A longer value makes SAP refuse the document, so every free-text value is
 * fitted before it is sent.
 */
const ORDER_DOC_TEXT_LIMITS = {
  comments: 254,
  journalMemo: 50,
  lineIsmsRef: 21,
  lineBranchNameLong: 100,
} as const;

/** Row "Remarks". Blank stays off the document, like the PO number. */
function lineRemarks(remarks: string | null | undefined): Record<string, unknown> {
  const text = remarks?.trim();
  return text ? { U_free_text: fitSapText(text, SAP_LINE_REMARKS_MAX) } : {};
}

/** Row "Special Instructions". Blank stays off the document. */
function lineSpecialInstructions(value: string | null | undefined): Record<string, unknown> {
  const text = value?.trim();
  return text ? { U_Special_Instructions: fitSapText(text, SAP_LINE_SPECIAL_INSTRUCTIONS_MAX) } : {};
}

/** Header Customer Ref. No. of a Sales Order. Blank stays off the document. */
export function customerRefNoHeader(value: string | null | undefined): Record<string, unknown> {
  const text = value?.trim();
  return text ? { NumAtCard: fitSapText(text, SAP_CUSTOMER_REF_NO_MAX) } : {};
}

/** Line PO Number. Blank stays off the document so SAP does not receive an empty UDF. */
function linePoNumber(poNumber: string | null | undefined): Record<string, unknown> {
  const po = poNumber?.trim();
  return po ? { U_PO_Number: fitSapText(po, SAP_LINE_PO_NUMBER_MAX) } : {};
}

/** One line of text no longer than `max`: whitespace collapsed, cut with "…" if needed. */
export function fitSapText(value: string, max: number): string {
  const text = value.replace(/\s+/g, " ").trim();
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

interface OrderDocumentText {
  ismsRef: string;
  branchName: string;
  notes?: string | null;
}

/**
 * The ISMS text an approved order carries into SAP, ITR or SO alike. Header: Remarks
 * carry the order notes (the ISMS reference when there are none), and Journal Remarks
 * read `ISMS <order #> · <branch>` instead of SAP's generic default. Lines: the order
 * number (ISMS PO#) and the full branch name in Branch Namelong.
 */
function orderDocumentText(i: OrderDocumentText): {
  header: Record<string, unknown>;
  line: Record<string, unknown>;
} {
  const branchName = i.branchName.trim();
  const notes = i.notes?.trim();
  return {
    header: {
      ...header(i.ismsRef),
      Comments: fitSapText(notes || `ISMS ${i.ismsRef}`, ORDER_DOC_TEXT_LIMITS.comments),
      JournalMemo: fitSapText(
        branchName ? `ISMS ${i.ismsRef} · ${branchName}` : `ISMS ${i.ismsRef}`,
        ORDER_DOC_TEXT_LIMITS.journalMemo,
      ),
    },
    line: orderLineText(i.ismsRef, branchName),
  };
}

/**
 * Line UDFs every ISMS document carries: the ISMS reference (ISMS PO#) and the full branch
 * name in Branch Namelong. The 20-character Branch Name column (U_Branch_Name) is left
 * unset on purpose: users fill it as free text in SAP.
 */
export function orderLineText(ismsRef: string, branchName: string): Record<string, unknown> {
  const name = branchName.trim();
  return {
    ...ismsRefLineText(ismsRef),
    ...(name ? { U_Branch_Namelong: fitSapText(name, ORDER_DOC_TEXT_LIMITS.lineBranchNameLong) } : {}),
  };
}

function ismsRefLineText(ismsRef: string): Record<string, unknown> {
  return { U_ISMS_PONum: fitSapText(ismsRef, ORDER_DOC_TEXT_LIMITS.lineIsmsRef) };
}

/**
 * An approved consignment order as an Inventory Transfer Request. Due Date is sent only
 * when the order has a delivery due date; without one SAP sets it.
 */
export function buildItrBody(
  i: OrderDocumentText & {
    fromWhs: string;
    toWhs: string;
    /** YYYY-MM-DD. Omitted (not sent) when the order has no delivery due date. */
    dueDate?: string | null;
    lines: PlainLine[];
  },
): Record<string, unknown> {
  const text = orderDocumentText(i);
  return {
    ...text.header,
    ...(i.dueDate ? { DueDate: i.dueDate } : {}),
    FromWarehouse: i.fromWhs,
    ToWarehouse: i.toWhs,
    StockTransferLines: i.lines.map((l) => ({
      ItemCode: l.itemCode,
      Quantity: l.quantity,
      FromWarehouseCode: i.fromWhs,
      WarehouseCode: i.toWhs,
      ...text.line,
      ...linePoNumber(l.poNumber),
      ...lineRemarks(l.remarks),
      ...lineSpecialInstructions(l.specialInstructions),
    })),
  };
}

/**
 * The company's cost-accounting dimensions (`Dimensions`, read 2026-10-28): dimension 1
 * is Department, 2 is Branch (coded by the branch's warehouse code, the ISMS
 * `Branch.sapCode`), 3 is Business Type and 5 is Service Center. Document lines carry
 * them as `CostingCode<N>`, and the COGS ones as `COGSCostingCode<N>` (SO 25488, 2026-10-30).
 */
const SAP_LINE_DIMENSION = {
  department: "CostingCode",
  branch: "CostingCode2",
  businessType: "CostingCode3",
  serviceCenter: "CostingCode5",
  cogsBranch: "COGSCostingCode2",
} as const;

/** Business Type (dimension 3) cost centre for outright sales. */
const SAP_BUSINESS_TYPE_OUTRIGHT = "OUTRIGHT";

/**
 * An approved outright order as a Sales Order. SAP requires its Delivery Date, so the
 * caller always sends one (the order's delivery due date, else today). Every line is
 * tagged with the Branch dimension (when given), the Outright business type, the order
 * number and the full branch name (Branch Namelong), like an ITR line.
 */
export function buildSoBody(
  i: OrderDocumentText & {
    cardCode: string;
    whs: string;
    /** Branch dimension code: the ordering branch's SAP code, or a service-center default. */
    branchCode: string | null;
    dueDate: string;
    lines: PlainLine[];
    /** Extra header fields and line fields every line carries, e.g. a service-center SO's. */
    extra?: { header?: Record<string, unknown>; line?: Record<string, unknown> };
  },
): Record<string, unknown> {
  const text = orderDocumentText(i);
  return {
    ...text.header,
    ...i.extra?.header,
    CardCode: i.cardCode,
    DocDueDate: i.dueDate,
    DocumentLines: i.lines.map((l) => ({
      ItemCode: l.itemCode,
      Quantity: l.quantity,
      WarehouseCode: i.whs,
      ...(i.branchCode ? { [SAP_LINE_DIMENSION.branch]: i.branchCode } : {}),
      [SAP_LINE_DIMENSION.businessType]: SAP_BUSINESS_TYPE_OUTRIGHT,
      ...text.line,
      ...i.extra?.line,
      ...linePoNumber(l.poNumber),
      ...lineRemarks(l.remarks),
      ...lineSpecialInstructions(l.specialInstructions),
    })),
  };
}

/**
 * The fields a service-center SO adds to an outright SO: the service center on its own
 * dimension, the department and COGS branch defaults, the SAP project, and the customer PO
 * number on the header (Customer Ref. No.) and every line (PO Number). Unset values are
 * left out so SAP applies its own.
 */
export function serviceCenterSoExtra(i: {
  serviceCenterCode: string;
  departmentCode: string | null;
  cogsBranchCode: string | null;
  projectCode: string | null;
  poNumber: string | null;
}): { header: Record<string, unknown>; line: Record<string, unknown> } {
  const po = i.poNumber?.trim();
  return {
    header: customerRefNoHeader(po),
    line: {
      [SAP_LINE_DIMENSION.serviceCenter]: i.serviceCenterCode,
      ...(i.departmentCode ? { [SAP_LINE_DIMENSION.department]: i.departmentCode } : {}),
      ...(i.cogsBranchCode ? { [SAP_LINE_DIMENSION.cogsBranch]: i.cogsBranchCode } : {}),
      ...(i.projectCode ? { ProjectCode: i.projectCode } : {}),
      ...(po ? { U_PO_Number: fitSapText(po, SAP_LINE_PO_NUMBER_MAX) } : {}),
    },
  };
}

export function buildItBody(i: {
  ismsRef: string;
  remarks?: string;
  journalMemo?: string;
  fromWhs: string;
  toWhs: string;
  baseItrEntry?: number;
  /** Extra UDFs on every line, e.g. orderLineText for a reject IT. */
  lineText?: Record<string, unknown>;
  lines: SapSerialLine[];
}): Record<string, unknown> {
  return {
    ...header(i.ismsRef, i.remarks, i.journalMemo),
    FromWarehouse: i.fromWhs,
    ToWarehouse: i.toWhs,
    StockTransferLines: i.lines.map((l) => ({
      ItemCode: l.itemCode,
      FromWarehouseCode: i.fromWhs,
      WarehouseCode: i.toWhs,
      ...serialPayload(l),
      ...i.lineText,
      ...lineRemarks(l.remarks),
      ...(l.baseEntry != null || i.baseItrEntry != null
        ? {
            BaseType: "InventoryTransferRequest",
            BaseEntry: l.baseEntry ?? i.baseItrEntry,
            BaseLine: l.baseLine ?? 0,
          }
        : {}),
    })),
  };
}

/**
 * A standalone Return for units an outright branch rejected at receipt: no base document,
 * so SAP copies nothing from the DR. Each line carries what the DR line would have given:
 * the branch and Outright dimensions, the ISMS reference and branch names, and the unit's
 * remarks. The original SO is named only in the header remarks.
 */
export function buildReturnBody(i: {
  ismsRef: string;
  remarks?: string;
  journalMemo?: string;
  cardCode: string;
  whs: string;
  /** The branch's SAP code, which is also its Branch dimension code; an SC order's default, or none. */
  branchCode: string | null;
  branchName: string;
  lines: SapSerialLine[];
  /** Fields every line carries, e.g. a service-center SO's dimensions (serviceCenterSoExtra). */
  extraLine?: Record<string, unknown>;
}): Record<string, unknown> {
  const text = orderLineText(i.ismsRef, i.branchName);
  return {
    ...header(i.ismsRef, i.remarks, i.journalMemo),
    CardCode: i.cardCode,
    DocumentLines: i.lines.map((l) => ({
      ItemCode: l.itemCode,
      WarehouseCode: i.whs,
      ...serialPayload(l),
      ...(i.branchCode ? { [SAP_LINE_DIMENSION.branch]: i.branchCode } : {}),
      [SAP_LINE_DIMENSION.businessType]: SAP_BUSINESS_TYPE_OUTRIGHT,
      ...text,
      ...i.extraLine,
      ...lineRemarks(l.remarks),
    })),
  };
}

/** Comments on the IT / Return an approved delivery return posts: names the original ITR or SO. */
export function deliveryReturnRemarks(i: {
  requestNo: string;
  orderDocType: "ITR" | "SO";
  /** One number, or "101, 102" for an order split across several documents. */
  orderDocNum: number | string | null;
  reason: string;
}): string {
  const original = i.orderDocNum != null ? `${i.orderDocType} ${i.orderDocNum}` : `${i.orderDocType} (no number)`;
  return `Return of ${original} · ISMS ${i.requestNo} · ${i.reason}`;
}

/** Journal Remarks on that IT / Return, e.g. "ISMS RTN-MVRY9XCG · Reject of ITR 372656" (fits 50). */
export function deliveryReturnJournalMemo(i: {
  requestNo: string;
  orderDocType: "ITR" | "SO";
  /** One number, or "101, 102" for an order split across several documents. */
  orderDocNum: number | string | null;
}): string {
  const original = i.orderDocNum != null ? `${i.orderDocType} ${i.orderDocNum}` : i.orderDocType;
  return `ISMS ${i.requestNo} · Reject of ${original}`;
}

interface SapDocumentResponse {
  DocEntry?: number;
  DocNum?: number;
  DocDate?: string;
  U_DR_NUMBER?: string | null;
  StockTransferLines?: { LineNum: number }[];
  DocumentLines?: { LineNum: number }[];
}

/** `$filter` for documents carrying this ISMS reference, already URL-encoded. */
export function ismsRefFilter(ismsRef: string): string {
  return `$filter=U_ISMS_PO_No eq '${encodeURIComponent(ismsRef.replace(/'/g, "''"))}'`;
}

/** Creates one document and returns its DocEntry. */
export async function createSapDocument(
  creds: SapServiceLayerCredentials,
  kind: SapDocKind,
  body: Record<string, unknown>,
): Promise<number> {
  const entity = SAP_DOC_ENTITY[kind];
  const created = await sapServiceLayerClient.request<{ DocEntry?: number }>({
    creds,
    method: "POST",
    path: `/${entity}`,
    body,
  });
  if (created.statusCode >= 400) {
    throw new Error(sapErrorMessage(created.statusCode, created.rawBody, entity));
  }
  const docEntry = created.data?.DocEntry;
  if (docEntry == null) throw new Error(`SAP ${entity} succeeded but returned no document reference`);
  return docEntry;
}

/** Reads back a document's number, date and line numbers. */
export async function readSapDocRef(
  creds: SapServiceLayerCredentials,
  kind: SapDocKind,
  docEntry: number,
): Promise<SapDocRef> {
  const entity = SAP_DOC_ENTITY[kind];
  const linesField = LINES_FIELD[kind];
  const read = await sapServiceLayerClient.request<SapDocumentResponse>({
    creds,
    method: "GET",
    path: `/${entity}(${docEntry})?$select=DocEntry,DocNum,DocDate,U_DR_NUMBER,${linesField}`,
  });
  if (read.statusCode >= 400) {
    throw new Error(sapErrorMessage(read.statusCode, read.rawBody, entity));
  }

  const doc = read.data ?? {};
  const docNum = doc.DocNum ?? 0;
  return {
    docEntry,
    docNum,
    docDate: sapText(doc.DocDate).slice(0, 10),
    displayNo: sapText(doc.U_DR_NUMBER) || String(docNum),
    lineNums: (doc[linesField] ?? []).map((l) => l.LineNum),
  };
}

/**
 * Post a document at most once per ISMS reference. A retried job (after a timeout or a
 * crash between SAP's commit and our write) finds the earlier document by
 * `U_ISMS_PO_No` and reads it back instead of creating a duplicate. Approved orders go
 * through `postSapOrderDocuments`, which can create several documents per reference.
 */
export async function postSapDocument(
  creds: SapServiceLayerCredentials,
  kind: SapDocKind,
  ismsRef: string,
  body: Record<string, unknown>,
): Promise<SapDocRef> {
  const entity = SAP_DOC_ENTITY[kind];
  const lookup = await sapServiceLayerClient.request<{ value?: { DocEntry?: number }[] }>({
    creds,
    method: "GET",
    path: `/${entity}?${ismsRefFilter(ismsRef)}&$select=DocEntry`,
  });
  if (lookup.statusCode >= 400) {
    throw new Error(sapErrorMessage(lookup.statusCode, lookup.rawBody, entity));
  }

  const docEntry = lookup.data?.value?.[0]?.DocEntry ?? (await createSapDocument(creds, kind, body));
  return readSapDocRef(creds, kind, docEntry);
}
