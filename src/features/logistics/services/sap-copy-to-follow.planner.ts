import {
  isLeftByPullout,
  NOTHING_SENT_ON_PULLOUT,
  type SentOnPullout,
} from "@/features/inventory/lib/pullout-placement";
import type { CurrentPlacement } from "@/features/inventory/services/serial-placement";
import { orderSapDocEntries, type OrderSapDocType } from "@/features/orders/constants/order-sap-doc-type";

/**
 * Rules for following the documents SAP users create with Copy To from an approved
 * order: ITR → Inventory Transfer (IT), SO → Delivery (DR). Pure: no SAP, no database.
 * `sap-copy-to-follow.service.ts` fetches the documents and applies what this decides.
 */

export type FollowedDocKind = "IT" | "DR";

/** Values stored in `delivery_sap_documents.status`. */
export const SAP_FOLLOW_STATUS = {
  APPLIED: "APPLIED",
  /** Could not be applied this run; retried on later runs. */
  FAILED: "FAILED",
  /** Needs a person: cancelled in SAP, or not based on this order's ITR/SO. Not retried. */
  FLAGGED: "FLAGGED",
  /** A person settled a FLAGGED entry in ISMS (e.g. closed the order); no longer notified. */
  RESOLVED: "RESOLVED",
} as const;

/**
 * `delivery_sap_documents.doc_kind` for the base SO of an order made in SAP, recorded when
 * SAP closed or cancelled that SO without a DR (nothing will ever arrive for the delivery).
 */
export const CLOSED_SALES_ORDER_KIND = "SO";
export type SapFollowStatus = (typeof SAP_FOLLOW_STATUS)[keyof typeof SAP_FOLLOW_STATUS];

/** The document each order type is followed into: an ITR becomes an IT, an SO a DR. */
export const FOLLOWED_KIND_FOR_ORDER: Record<OrderSapDocType, FollowedDocKind> = {
  ITR: "IT",
  SO: "DR",
};

/** How SAP names the base document on a copied line. */
const BASE_TYPE: Record<FollowedDocKind, string | number> = {
  IT: "InventoryTransferRequest",
  DR: 17,
};

export interface FollowedLine {
  itemCode: string;
  /** True when the line was copied from the order's kind of base document (ITR / SO). */
  basedOnOrderDoc: boolean;
  baseEntry: number | null;
  serialNos: string[];
  /** Row "Special Instructions" (`U_Special_Instructions`) on one line, or null when blank. */
  specialInstructions: string | null;
}

export interface FollowedDocument {
  kind: FollowedDocKind;
  docEntry: number;
  docNum: number;
  /** YYYY-MM-DD, or null when SAP sent none. */
  docDate: string | null;
  /** What users see: the DR number when SAP has one, else DocNum. */
  displayNo: string;
  /** Delivery receipt number: an IT's DCS Remarks (null when blank), a DR's display number. */
  drNo: string | null;
  /** Header `U_ISMS_PO_No`: the ISMS order number, copied over from the ITR / SO. */
  ismsRef: string;
  /** Cancelled, or itself a cancellation document (DRs only; ITs carry no such flag). */
  cancelled: boolean;
  /** IT target warehouse, so the serial's SAP warehouse link can follow it. */
  toWarehouse: string | null;
  lines: FollowedLine[];
}

function text(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

function int(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number.parseInt(text(value), 10);
  return Number.isInteger(parsed) ? parsed : null;
}

/**
 * The DR# a SAP user types into an IT's DCS Remarks: free text such as "DR# 555" or several
 * RSP codes on their own lines (SAP stores bare CRs). Kept as typed, line breaks normalized.
 */
export function dcsRemarksDrNo(value: unknown): string | null {
  const normalized = text(value)
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
  return normalized || null;
}

/** A SAP document date as YYYY-MM-DD, null when blank or malformed. */
export function sapDocDate(value: unknown): string | null {
  const date = text(value).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

/** A row's Special Instructions on one line (SAP keeps bare CRs), null when blank. */
export function lineSpecialInstructions(value: unknown): string | null {
  return text(value).replace(/\s+/g, " ") || null;
}

/** Special Instructions of the line each serial is on; serials on a blank line are left out. */
export function specialInstructionsBySerial(doc: FollowedDocument): Map<string, string> {
  const bySerial = new Map<string, string>();
  for (const line of doc.lines) {
    if (!line.specialInstructions) continue;
    for (const serialNo of line.serialNos) bySerial.set(serialNo, line.specialInstructions);
  }
  return bySerial;
}

/** Turn a Service Layer StockTransfer / DeliveryNote into the fields the follow-up uses. */
export function parseFollowedDocument(
  kind: FollowedDocKind,
  raw: Record<string, unknown>,
): FollowedDocument | { error: string } {
  const docEntry = int(raw.DocEntry);
  const docNum = int(raw.DocNum);
  if (docEntry == null || docNum == null) return { error: "SAP document has no DocEntry/DocNum" };

  const rawLines = (kind === "IT" ? raw.StockTransferLines : raw.DocumentLines) as
    | Record<string, unknown>[]
    | undefined;
  const lines: FollowedLine[] = (rawLines ?? []).map((line) => ({
    itemCode: text(line.ItemCode),
    basedOnOrderDoc: line.BaseType === BASE_TYPE[kind] || text(line.BaseType) === String(BASE_TYPE[kind]),
    baseEntry: int(line.BaseEntry),
    serialNos: ((line.SerialNumbers as Record<string, unknown>[] | undefined) ?? [])
      .map((serial) => text(serial.InternalSerialNumber))
      .filter(Boolean),
    specialInstructions: lineSpecialInstructions(line.U_Special_Instructions),
  }));

  const drNumber = kind === "DR" ? text(raw.U_DR_NUMBER) : "";
  const displayNo = drNumber || String(docNum);
  return {
    kind,
    docEntry,
    docNum,
    docDate: sapDocDate(raw.DocDate),
    displayNo,
    drNo: kind === "IT" ? dcsRemarksDrNo(raw.U_DcsRemarks) : displayNo,
    ismsRef: text(raw.U_ISMS_PO_No),
    cancelled: raw.Cancelled === "tYES" || raw.CancelStatus === "csCancellation",
    toWarehouse: kind === "IT" ? text(raw.ToWarehouse) || null : null,
    lines,
  };
}

export type FollowCheck =
  | { ok: true; serialNos: string[] }
  | { ok: false; status: typeof SAP_FOLLOW_STATUS.FLAGGED; reason: string };

/**
 * Whether a document really is this order's Copy To: the right kind, not cancelled,
 * every line based on one of the order's own ITRs / SOs, and at least one serial. Anything else
 * is flagged for a person rather than guessed at.
 */
export function checkFollowedDocument(
  doc: FollowedDocument,
  order: { sapDocType: OrderSapDocType; sapDocEntry: number; sapDocEntries?: number[] },
): FollowCheck {
  const flag = (reason: string): FollowCheck => ({
    ok: false,
    status: SAP_FOLLOW_STATUS.FLAGGED,
    reason,
  });
  if (doc.kind !== FOLLOWED_KIND_FOR_ORDER[order.sapDocType]) {
    return flag(`An ${order.sapDocType} order is followed by a ${FOLLOWED_KIND_FOR_ORDER[order.sapDocType]}, not a ${doc.kind}`);
  }
  if (doc.cancelled) return flag(`${doc.kind} ${doc.displayNo} is cancelled in SAP`);
  if (doc.lines.length === 0) return flag(`${doc.kind} ${doc.displayNo} has no lines`);
  const orderEntries = new Set(orderSapDocEntries(order));
  const foreign = doc.lines.find(
    (line) => !line.basedOnOrderDoc || line.baseEntry == null || !orderEntries.has(line.baseEntry),
  );
  if (foreign) {
    return flag(
      `${doc.kind} ${doc.displayNo} has a line (${foreign.itemCode || "no item"}) that is not copied from this order's ${order.sapDocType}`,
    );
  }
  const serialNos = [...new Set(doc.lines.flatMap((line) => line.serialNos))];
  if (serialNos.length === 0) return flag(`${doc.kind} ${doc.displayNo} lists no serial numbers`);
  return { ok: true, serialNos };
}

/**
 * Delivery status once a Copy To document lands on it. The first document dispatches
 * the delivery; a later one (partial copies) adds DIT units, so a fully accepted
 * delivery goes back to partly accepted. A rejected delivery is not reopened, except
 * for an order split across several ITRs / SOs: rejecting everything on the first
 * document must not lose the units still coming on the others.
 */
export function deliveryStatusAfterFollow(
  current: string,
  order: { splitOrder: boolean } = { splitOrder: false },
): "pending" | "partial" | null {
  switch (current) {
    case "approved":
    case "pending":
      return "pending";
    case "partial":
    case "accepted":
      return "partial";
    case "rejected":
      return order.splitOrder ? "partial" : null;
    default:
      return null;
  }
}

/**
 * Which current placement rows the dispatch replaces for one serial. SAP is the source
 * of truth: the serial left the source warehouse, so a warehouse row, or a branch STK
 * row (the serial sync's own stock row), is replaced. So is the row a pull-out left at a
 * branch or service center: the serial is being delivered again. Anything else (sold,
 * defective, in transit or in stock at a service center) means ISMS disagrees with SAP
 * and stops the document.
 */
export function placementsToReplace(
  placements: readonly CurrentPlacement[],
  sentOnPullout: SentOnPullout = NOTHING_SENT_ON_PULLOUT,
): { replaceIds: string[]; blocked: CurrentPlacement[] } {
  const replaceIds: string[] = [];
  const blocked: CurrentPlacement[] = [];
  for (const row of placements) {
    const replaceable =
      row.table === "warehouse" ||
      (row.table === "branch" && row.statusCode === "STK") ||
      isLeftByPullout(row, sentOnPullout);
    if (replaceable) replaceIds.push(row.id);
    else blocked.push(row);
  }
  return { replaceIds, blocked };
}
