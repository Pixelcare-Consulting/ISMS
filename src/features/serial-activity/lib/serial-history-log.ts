import type { SerialHistoryTxnType } from "@prisma/client";

import type { SerialActivityType } from "@/features/serial-activity/constants/serial-activity-display";

interface HistoryActivity {
  type: SerialActivityType;
  /** Finer event name when the ledger type is narrower than the feed type. */
  typeLabel?: string;
}

/**
 * Ledger types the live feed already lists (transfer, sale, pull-out, count).
 * Those stay null so the log does not show the same movement twice.
 * Every other history type is a movement the live tables do not describe.
 */
const HISTORY_ACTIVITY: Record<SerialHistoryTxnType, HistoryActivity | null> = {
  grpo: { type: "registered", typeLabel: "Goods receipt" },
  delivery: { type: "transferred", typeLabel: "Delivery" },
  backload: { type: "transferred", typeLabel: "Backload" },
  inv_acknowledgement: { type: "status", typeLabel: "Acknowledged" },
  inv_status_update: { type: "status" },
  transfer: null,
  pullout: null,
  sales: null,
  reserved_sold: null,
  return: { type: "sold", typeLabel: "Return" },
  replacement: { type: "sold", typeLabel: "Replacement" },
  pcount: null,
  defect: { type: "status", typeLabel: "Defect" },
};

export function historyActivityForTxn(
  txnType: SerialHistoryTxnType,
): HistoryActivity | null {
  return HISTORY_ACTIVITY[txnType];
}

/** What a cancelled request writes: `<label> cancelled on <sale no.>: <reason> … (request <id>)`. */
const CANCELLED_ON = /\bcancelled on (.+?):\s/iu;

export type ReturnCancelHistoryLabel =
  | "Return"
  | "Replacement"
  | "Service return"
  | "Service replacement";

/**
 * Ledger text for a cancelled Return / Replacement. The log reads the sale number back from
 * it (Reference) and names the event "… cancelled"; the request id links its approvals.
 */
export function returnCancelledHistoryDetails(input: {
  label: ReturnCancelHistoryLabel;
  transactionNo: string;
  reason: string;
  returnRequestId: string;
  /** Where the unit went, e.g. "back to Makati". */
  note?: string | null;
}): string {
  const note = input.note ? ` · ${input.note}` : "";
  return `${input.label} cancelled on ${input.transactionNo}: ${input.reason}${note} (request ${input.returnRequestId})`;
}

function isCancelledReturnDetails(details: string | null | undefined): boolean {
  return CANCELLED_ON.test(details ?? "");
}

/** Event name on the log: a cancelled return or replacement reads "Return cancelled". */
export function historyTypeLabel(
  txnType: SerialHistoryTxnType,
  details: string | null | undefined,
): string | undefined {
  const label = HISTORY_ACTIVITY[txnType]?.typeLabel;
  if (!label) return undefined;
  const isReturn = txnType === "return" || txnType === "replacement";
  return isReturn && isCancelledReturnDetails(details) ? `${label} cancelled` : label;
}

/** Ledger types that belong on the feed for this event filter (or all of them). */
export function historyTxnTypesForActivity(
  activityType?: SerialActivityType,
): SerialHistoryTxnType[] {
  const types: SerialHistoryTxnType[] = [];
  for (const [txnType, activity] of Object.entries(HISTORY_ACTIVITY) as Array<
    [SerialHistoryTxnType, HistoryActivity | null]
  >) {
    if (!activity) continue;
    if (activityType && activity.type !== activityType) continue;
    types.push(txnType);
  }
  return types;
}

/**
 * Opening of the ledger text a completed delivery return writes. The log lists those
 * returns from their request (with its approval trail), so it skips these ledger rows.
 */
export const DELIVERY_RETURN_HISTORY_PREFIX = "Returned to warehouse on ";

export function deliveryReturnHistoryDetails(
  requestNo: string,
  sapKind: string,
  sapDocNo: string,
): string {
  return `${DELIVERY_RETURN_HISTORY_PREFIX}${requestNo} (SAP ${sapKind} ${sapDocNo})`;
}

const DETAIL_PHRASES: ReadonlyArray<{
  phrase: string;
  take: "token" | "rest";
}> = [
  { phrase: "sold on same invoice ", take: "rest" },
  { phrase: "sold on new invoice ", take: "rest" },
  { phrase: "p-count session ", take: "token" },
  { phrase: "returned to warehouse from ", take: "token" },
  { phrase: DELIVERY_RETURN_HISTORY_PREFIX.toLowerCase(), take: "token" },
  { phrase: "hold released on ", take: "token" },
  { phrase: "in transit on ", take: "token" },
  { phrase: "dispatched on ", take: "token" },
  { phrase: "accepted on ", take: "token" },
  { phrase: "reserved on ", take: "token" },
  { phrase: "released on ", take: "token" },
  { phrase: "received on ", take: "token" },
  { phrase: "approved on ", take: "token" },
  { phrase: "added to ", take: "token" },
];

/** Document prefixes written by logistics, counts, replacements, and SAP refs. */
const DOCUMENT_PREFIX =
  /\b((?:DLV|XFR|UTR|RTN|PLT|CNT|REPL|SCS|SCO|SAP|SP)-[A-Z0-9]+(?:-[A-Z0-9]+)*)\b/iu;

/** `Return SI → STK …`, `Replacement SI → …`, and the service center's `Service replacement SI → …`. */
const UNTIL_ARROW = /^(?:service\s+)?(?:return|replacement)\s+(.+?)\s+→/iu;

function cleanReference(value: string): string | null {
  const cleaned = value.trim().replace(/[.,;:]+$/u, "").trim();
  return cleaned.length > 0 ? cleaned : null;
}

function firstToken(value: string): string | null {
  const token = value.trim().split(/\s+/u)[0];
  if (!token) return null;
  return cleanReference(token);
}

function textAfterPhrase(details: string, phrase: string): string | null {
  const index = details.toLowerCase().indexOf(phrase);
  if (index < 0) return null;
  return details.slice(index + phrase.length);
}

function loneDocumentToken(details: string): string | null {
  if (/\s/u.test(details)) return null;
  if (!/\d/u.test(details) && !details.includes("-")) return null;
  return cleanReference(details);
}

/**
 * Document number stored inside `SerialNumberHistory.details`.
 * The log still shows the full details text beside this number.
 */
export function documentReferenceFromHistoryDetails(
  details: string | null | undefined,
): string | null {
  const text = details?.trim() ?? "";
  if (!text) return null;

  // Before the arrow rule: a cancel reason may contain any text.
  const cancelled = CANCELLED_ON.exec(text);
  if (cancelled?.[1]) {
    const fromCancel = cleanReference(cancelled[1]);
    if (fromCancel) return fromCancel;
  }

  const arrow = UNTIL_ARROW.exec(text);
  if (arrow?.[1]) {
    const fromArrow = cleanReference(arrow[1]);
    if (fromArrow) return fromArrow;
  }

  for (const cue of DETAIL_PHRASES) {
    const rest = textAfterPhrase(text, cue.phrase);
    if (rest == null) continue;
    const reference = cue.take === "rest" ? cleanReference(rest) : firstToken(rest);
    if (reference) return reference;
  }

  const prefixed = DOCUMENT_PREFIX.exec(text);
  if (prefixed?.[1]) return prefixed[1];

  return loneDocumentToken(text);
}

const RETURN_REQUEST_ID = /\(request ([^\s)]+)\)\s*$/u;

/** Sales return / replacement request id the ledger text ends with, e.g. `(request ck…)`. */
export function returnRequestIdFromHistoryDetails(
  details: string | null | undefined,
): string | null {
  return RETURN_REQUEST_ID.exec(details?.trim() ?? "")?.[1] ?? null;
}
