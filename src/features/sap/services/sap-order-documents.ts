import {
  createSapDocument,
  ismsRefFilter,
  LINES_FIELD,
  readSapDocRef,
  SAP_DOC_ENTITY,
  type SapDocRef,
} from "@/features/sap/services/sap-documents";
import { isSapCancelled, runSapDocumentAction } from "@/features/sap/services/sap-document-status";
import { sapErrorMessage, sapText } from "@/features/sap/services/sap-master-data";
import { sapServiceLayerClient } from "@/features/sap/services/sap-service-layer-client";
import type { SapServiceLayerCredentials } from "@/features/sap/types/sap-service-layer";
import { logger } from "@/lib/shared/logger";

/**
 * Posts an approved order (branch or service center) as one or more ITRs or SOs. The
 * client's pre-printed DR form holds 30 serial numbers and prints once per SAP document,
 * so a larger order is split. Every document carries the same ISMS order number, which
 * Copy To passes on to the IT / DR.
 */

export const SAP_ORDER_DOC_MAX_UNITS = 30;

/** The document a Copy To from each order document makes. */
const COPY_TARGET = { ITR: "IT", SO: "DR" } as const;
/** Page size for the lookup by order number: well above the parts one order can need. */
const LOOKUP_PAGE_SIZE = 200;

type OrderDocKind = keyof typeof COPY_TARGET;

interface OrderLine {
  itemCode: string;
  quantity: number;
}

export interface PostedSapOrderDocument<T extends OrderLine> {
  ref: SapDocRef;
  /** The order lines (with their share of the quantity) on this document, in SAP line order. */
  lines: T[];
}

/**
 * Lines grouped into documents of at most `SAP_ORDER_DOC_MAX_UNITS` units, filled in order.
 * A line that does not fit is split, its remainder opening the next document.
 */
export function splitOrderLines<T extends OrderLine>(lines: readonly T[]): T[][] {
  const parts: T[][] = [];
  let room = 0;
  for (const line of lines) {
    let remaining = line.quantity;
    while (remaining > 0) {
      if (room === 0) {
        parts.push([]);
        room = SAP_ORDER_DOC_MAX_UNITS;
      }
      const quantity = Math.min(remaining, room);
      parts[parts.length - 1].push({ ...line, quantity });
      remaining -= quantity;
      room -= quantity;
    }
  }
  return parts;
}

interface ExistingDocument {
  docEntry: number;
  open: boolean;
  signature: string;
}

function signatureOf(lines: readonly OrderLine[]): string {
  return lines.map((line) => `${line.itemCode}x${line.quantity}`).join("|");
}

async function sapList(
  creds: SapServiceLayerCredentials,
  entity: string,
  query: string,
): Promise<Record<string, unknown>[]> {
  const response = await sapServiceLayerClient.request<{ value?: Record<string, unknown>[] }>({
    creds,
    method: "GET",
    path: `/${entity}?${query}`,
    headers: { Prefer: `odata.maxpagesize=${LOOKUP_PAGE_SIZE}` },
  });
  if (response.statusCode >= 400) {
    throw new Error(sapErrorMessage(response.statusCode, response.rawBody, entity));
  }
  return response.data?.value ?? [];
}

/** Documents already in SAP for this order number, cancelled ones left out. */
async function findOrderDocuments(
  creds: SapServiceLayerCredentials,
  kind: OrderDocKind,
  ismsRef: string,
): Promise<ExistingDocument[]> {
  // No $select: the status fields differ between StockTransfer and marketing documents.
  const rows = await sapList(creds, SAP_DOC_ENTITY[kind], ismsRefFilter(ismsRef));
  return rows
    .filter((row) => !isSapCancelled(row))
    .map((row) => {
      const lines = (row[LINES_FIELD[kind]] as Record<string, unknown>[] | undefined) ?? [];
      return {
        docEntry: Number(row.DocEntry),
        open: row.DocumentStatus !== "bost_Close",
        signature: signatureOf(
          lines.map((line) => ({ itemCode: sapText(line.ItemCode), quantity: Number(line.Quantity) })),
        ),
      };
    })
    .sort((a, b) => a.docEntry - b.docEntry);
}

async function wasCopied(creds: SapServiceLayerCredentials, kind: OrderDocKind, ismsRef: string) {
  const rows = await sapList(creds, SAP_DOC_ENTITY[COPY_TARGET[kind]], `${ismsRefFilter(ismsRef)}&$select=DocEntry`);
  return rows.length > 0;
}

/**
 * The earlier document (from an attempt that stopped before ISMS saved it) to use for each
 * part, or null where one has to be created. A closed document counts only when the order
 * was already copied in SAP: otherwise it is one a failed attempt closed.
 */
async function matchExisting(
  creds: SapServiceLayerCredentials,
  kind: OrderDocKind,
  ismsRef: string,
  parts: readonly OrderLine[][],
  existing: readonly ExistingDocument[],
): Promise<(number | null)[]> {
  const hasClosed = existing.some((doc) => !doc.open);
  const copied = hasClosed && (await wasCopied(creds, kind, ismsRef));
  const available = existing.filter((doc) => doc.open || copied);
  return parts.map((part) => {
    const index = available.findIndex((doc) => doc.signature === signatureOf(part));
    return index < 0 ? null : available.splice(index, 1)[0].docEntry;
  });
}

async function closeDocuments(
  creds: SapServiceLayerCredentials,
  kind: OrderDocKind,
  docEntries: readonly number[],
): Promise<void> {
  for (const docEntry of docEntries) {
    await runSapDocumentAction(creds, kind, docEntry, "Close");
  }
}

/**
 * After a failed attempt the order goes back to pending, so nothing of it may stay open in
 * SAP. Best effort: when SAP cannot be reached, the next approval reuses what is there.
 */
async function closeAfterFailure(creds: SapServiceLayerCredentials, kind: OrderDocKind, ismsRef: string) {
  try {
    const open = (await findOrderDocuments(creds, kind, ismsRef)).filter((doc) => doc.open);
    await closeDocuments(creds, kind, open.map((doc) => doc.docEntry));
  } catch (error) {
    logger.error(
      { kind, ismsRef, err: error instanceof Error ? error.message : error },
      "sap order post: documents of a failed attempt could not be closed",
    );
  }
}

/**
 * Posts the order's documents at most once: a retry reuses the ones an earlier attempt
 * created and creates only what is missing. All or nothing: when SAP refuses one, the ones
 * already created are closed and the error is rethrown.
 */
export async function postSapOrderDocuments<T extends OrderLine>(input: {
  creds: SapServiceLayerCredentials;
  kind: OrderDocKind;
  ismsRef: string;
  lines: readonly T[];
  buildBody: (lines: T[]) => Record<string, unknown>;
}): Promise<PostedSapOrderDocument<T>[]> {
  const { creds, kind, ismsRef, buildBody } = input;
  const parts = splitOrderLines(input.lines);
  const existing = await findOrderDocuments(creds, kind, ismsRef);
  const matches = await matchExisting(creds, kind, ismsRef, parts, existing);
  // Open documents that match no part were left by an attempt for different quantities.
  await closeDocuments(
    creds,
    kind,
    existing.filter((doc) => doc.open && !matches.includes(doc.docEntry)).map((doc) => doc.docEntry),
  );

  try {
    const posted: PostedSapOrderDocument<T>[] = [];
    for (const [i, lines] of parts.entries()) {
      const docEntry = matches[i] ?? (await createSapDocument(creds, kind, buildBody(lines)));
      const ref = await readSapDocRef(creds, kind, docEntry);
      if (ref.lineNums.length !== lines.length) {
        throw new Error(`SAP returned ${ref.lineNums.length} lines for ${lines.length} order lines`);
      }
      posted.push({ ref, lines });
    }
    return posted;
  } catch (error) {
    await closeAfterFailure(creds, kind, ismsRef);
    throw error;
  }
}
