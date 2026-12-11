import type {
  StockCountActorDto,
  StockCountSessionDetailDto,
} from "@/features/stock-audit/services/stock-count-session-detail";

/** Newest events kept for the session activity list. */
export const STOCK_COUNT_ACTIVITY_LIMIT = 12;

export type StockCountActivityKind =
  | "session_started"
  | "serial_counted"
  | "variance_recorded"
  | "investigation"
  | "adjustment_posted"
  | "session_closed";

export type StockCountActivityEvent = {
  id: string;
  at: string;
  kind: StockCountActivityKind;
  message: string;
  actorName: string | null;
};

function actorName(actor: StockCountActorDto | null): string | null {
  if (!actor) return null;
  const name = actor.name?.trim();
  if (name) return name;
  const email = actor.email.trim();
  return email || null;
}

function timestamp(value: string | null | undefined): string | null {
  if (!value) return null;
  const time = Date.parse(value);
  if (Number.isNaN(time)) return null;
  return value;
}

function serialCountedMessage(
  serialNo: string,
  countedStatusCode: string | null,
): string {
  const code = countedStatusCode?.trim();
  if (code) return `Serial ${serialNo} counted (${code})`;
  return `Serial ${serialNo} counted`;
}

function varianceRecordedMessage(
  variance: StockCountSessionDetailDto["variances"][number],
): string {
  const serialNo = variance.line?.serialNumber.serialNo;
  if (serialNo) return `Variance recorded for ${serialNo}`;
  return "Variance recorded";
}

function investigationMessage(
  variance: StockCountSessionDetailDto["variances"][number],
): string {
  const serialNo = variance.line?.serialNumber.serialNo;
  if (serialNo) return `Investigation recorded for ${serialNo}`;
  return "Investigation recorded";
}

/**
 * Posted locally. A stored SAP document number is included when one exists.
 * sap_handoff means the local correction already finished and the variance is closed.
 */
function adjustmentMessage(
  variance: StockCountSessionDetailDto["variances"][number],
): string {
  const sapDocRef = variance.sapDocRef?.trim();
  if (sapDocRef) return `Adjustment posted. SAP document ${sapDocRef}`;
  if (variance.status === "sap_handoff") {
    return "Adjustment posted. Closed";
  }
  return "Adjustment posted";
}

function byNewest(a: StockCountActivityEvent, b: StockCountActivityEvent): number {
  const diff = Date.parse(b.at) - Date.parse(a.at);
  if (diff !== 0) return diff;
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

/**
 * Newest-first activity from stored timestamps only.
 * Events without a timestamp are omitted. updatedAt is never used.
 */
export function buildStockCountActivity(
  session: StockCountSessionDetailDto,
  limit = STOCK_COUNT_ACTIVITY_LIMIT,
): StockCountActivityEvent[] {
  const events: StockCountActivityEvent[] = [];

  const startedAt = timestamp(session.createdAt);
  if (startedAt) {
    events.push({
      id: `session-started:${session.id}`,
      at: startedAt,
      kind: "session_started",
      message: "Session started",
      actorName: actorName(session.createdBy),
    });
  }

  for (const line of session.lines) {
    const countedAt = timestamp(line.countedAt);
    if (!countedAt) continue;
    events.push({
      id: `serial-counted:${line.id}`,
      at: countedAt,
      kind: "serial_counted",
      message: serialCountedMessage(
        line.serialNumber.serialNo,
        line.countedStatusCode,
      ),
      actorName: actorName(line.countedBy),
    });
  }

  for (const variance of session.variances) {
    const recordedAt = timestamp(variance.createdAt);
    if (recordedAt) {
      events.push({
        id: `variance-recorded:${variance.id}`,
        at: recordedAt,
        kind: "variance_recorded",
        message: varianceRecordedMessage(variance),
        actorName: null,
      });
    }

    const investigatedAt = timestamp(variance.investigatedAt);
    if (investigatedAt) {
      events.push({
        id: `investigation:${variance.id}`,
        at: investigatedAt,
        kind: "investigation",
        message: investigationMessage(variance),
        actorName: actorName(variance.investigatedBy),
      });
    }

    const postedAt = timestamp(variance.adjustmentRequestedAt);
    if (postedAt) {
      events.push({
        id: `adjustment-posted:${variance.id}`,
        at: postedAt,
        kind: "adjustment_posted",
        message: adjustmentMessage(variance),
        actorName: null,
      });
    }
  }

  const closedAt = timestamp(session.closedAt);
  if (closedAt) {
    events.push({
      id: `session-closed:${session.id}`,
      at: closedAt,
      kind: "session_closed",
      message: "Session closed",
      actorName: null,
    });
  }

  events.sort(byNewest);
  const cap = limit < 0 ? 0 : limit;
  return events.slice(0, cap);
}
