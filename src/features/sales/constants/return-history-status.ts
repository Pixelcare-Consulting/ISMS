import { isServiceDocumentTypeName } from "@/features/sales/constants/process-return";

/** Product status kept on a normal sales return. */
export const RETURNED_STATUS = "Returned";

/** Product status kept on a normal sales replacement. */
export const REPLACED_STATUS = "Replaced";

/** Product status kept on a service return. */
export const SERVICE_RETURNED_STATUS = "Service Returned";

/** Product status kept on a service replacement. */
export const SERVICE_REPLACED_STATUS = "Service Replaced";

/**
 * Combined label still shown on service-center sales, which do not split
 * return and replacement.
 */
export const RETURNED_REPLACED_STATUS = "Returned/Replaced";

/** Combined service-center label. Branch sales use the split labels above. */
export const SERVICE_RETURNED_REPLACED_STATUS = "Service Returned/Replaced";

export type ReturnHistoryAction = "return" | "replacement";

/**
 * Service Return / Replacement steps at the service center (Process V-b). The unit is
 * Reserve ODRF until the service center finishes or rejects the request.
 */
export const SC_SERVICE_OPEN_RETURN_STATUSES = ["pending_sc", "awaiting_stock"] as const;

export type ScServiceOpenReturnStatus = (typeof SC_SERVICE_OPEN_RETURN_STATUSES)[number];

/** Every return-request step that is still in progress (not completed or rejected). */
export const OPEN_RETURN_REQUEST_STATUSES = [
  "pending_cs",
  "pending_tl",
  "approved",
  ...SC_SERVICE_OPEN_RETURN_STATUSES,
] as const;

/** Cancel is allowed at every open step; a completed request is already transacted. */
export const CANCELLABLE_RETURN_REQUEST_STATUSES = OPEN_RETURN_REQUEST_STATUSES;

export type CancellableReturnRequestStatus = (typeof CANCELLABLE_RETURN_REQUEST_STATUSES)[number];

const CANCELLABLE_STATUS_SET = new Set<string>(CANCELLABLE_RETURN_REQUEST_STATUSES);

export function isCancellableReturnStatus(
  status: string | null | undefined,
): status is CancellableReturnRequestStatus {
  return status != null && CANCELLABLE_STATUS_SET.has(status);
}

/** The request ended without a return (rejected or cancelled): the sale is an open sale again. */
export const ENDED_WITHOUT_RETURN_STATUSES = ["rejected", "cancelled"] as const;

/**
 * Return-request steps during which the sale keeps a return status (open or finished).
 * Rejected sales go back to their sale status. Later steps must not clear this.
 */
export const RETURN_HISTORY_STATUSES = [...OPEN_RETURN_REQUEST_STATUSES, "completed"] as const;

const RETURN_HISTORY_STATUS_SET = new Set<string>(RETURN_HISTORY_STATUSES);
const SC_SERVICE_OPEN_STATUS_SET = new Set<string>(SC_SERVICE_OPEN_RETURN_STATUSES);

export function isReturnHistoryStatus(
  status: string | null | undefined,
): boolean {
  return status != null && RETURN_HISTORY_STATUS_SET.has(status);
}

/** The service center still has to finish this Service Return / Replacement. */
export function isScServiceOpenReturnStatus(
  status: string | null | undefined,
): status is ScServiceOpenReturnStatus {
  return status != null && SC_SERVICE_OPEN_STATUS_SET.has(status);
}

/** Inventory code of a sold unit sent to a service center for a service return. */
export const RESERVE_ODRF_CODE = "ODRF";

/** Sale-line status while the service center has the unit (fallback when the code is unseeded). */
export const RESERVE_ODRF_STATUS: ReturnHistoryStatusRef = {
  code: RESERVE_ODRF_CODE,
  name: "Reserve ODRF",
  color: "orange",
};

/** A return without a line id covers the sale; otherwise only that line. */
export function returnRequestAppliesToLine(
  saleDetailId: string | null | undefined,
  lineId: string,
): boolean {
  return saleDetailId == null || saleDetailId === lineId;
}

/** The request is still in progress (not completed, rejected or cancelled). */
export function isOpenReturnRequestStatus(status: string | null | undefined): boolean {
  return isCancellableReturnStatus(status);
}

export interface SaleLineReturnRef {
  status: string;
  saleDetailId: string | null;
  /**
   * The unit the line held when the request was made. A same-invoice replacement puts the new
   * unit on the line, so the finished request then no longer belongs to the line. Null on
   * requests made before this was recorded: they keep covering their line.
   */
  returnedSerialNumberId?: string | null;
}

/** A sale line: its id alone, or with its current serial to tell a replaced unit from the new one. */
export type SaleLineRef = string | { id: string; serialNumberId?: string | null };

function saleLineId(line: SaleLineRef): string {
  return typeof line === "string" ? line : line.id;
}

/**
 * The request is about the unit the line holds now. False once a same-invoice replacement
 * swapped the unit: the new unit is Sold on the line and can be returned or replaced again.
 */
export function requestCoversLine(
  request: Pick<SaleLineReturnRef, "saleDetailId" | "returnedSerialNumberId">,
  line: SaleLineRef,
): boolean {
  if (!returnRequestAppliesToLine(request.saleDetailId, saleLineId(line))) return false;
  if (typeof line === "string" || line.serialNumberId === undefined) return true;
  const returnedSerialId = request.returnedSerialNumberId;
  return returnedSerialId == null || returnedSerialId === line.serialNumberId;
}

/**
 * The request that gives a sale line its lasting status: the open or completed one covering
 * it. A line has at most one; rejected and cancelled requests leave the line as it was, and a
 * finished replacement that swapped the unit leaves the new unit as sold.
 */
export function lineReturnRequest<T extends SaleLineReturnRef>(
  requests: readonly T[],
  line: SaleLineRef,
): T | null {
  return (
    requests.find(
      (request) => isReturnHistoryStatus(request.status) && requestCoversLine(request, line),
    ) ?? null
  );
}

/**
 * This line can be returned / replaced: it has a serial and no open or finished return on the
 * unit it holds now. Only the line's own unit counts, never the sale's ATR or another line.
 */
export function canRequestLineReturn(
  requests: readonly SaleLineReturnRef[],
  line: { id: string; serialNumberId: string | null },
): boolean {
  return Boolean(line.serialNumberId) && lineReturnRequest(requests, line) == null;
}

/**
 * Sale-level label for the lines finished so far: "Partially Returned" while other lines are
 * still sold, "Returned" once every line is done. Returns and replacements together read
 * "Returned/Replaced"; service wording only when every finished request was a service one.
 * Null when no line is finished.
 */
export function saleReturnSummaryRef(
  lines: readonly SaleLineRef[],
  requests: readonly (SaleLineReturnRef & {
    actionType?: ReturnHistoryAction | null;
    documentType?: { name: string } | null;
  })[],
): ReturnHistoryStatusRef | null {
  // A replacement that put a new unit on its line covers no line any more: that line is sold again.
  const finished = requests.filter(
    (request) =>
      request.status === "completed" && lines.some((line) => requestCoversLine(request, line)),
  );
  if (finished.length === 0) return null;
  const allLinesDone = lines.every((line) =>
    finished.some((request) => requestCoversLine(request, line)),
  );
  const actions = new Set(
    finished.map((request) => (request.actionType === "replacement" ? "replacement" : "return")),
  );
  const service = finished.every((request) =>
    isServiceDocumentTypeName(request.documentType?.name),
  );
  const label = returnHistoryStatusLabel(service, actions.size === 1 ? [...actions][0] : null);
  const name = allLinesDone ? label : `Partially ${label}`;
  return {
    code: name.toLowerCase().replace(/[^a-z]+/g, "_"),
    name,
    color: service ? "teal" : "violet",
  };
}

/** ATR from the sale's requests: Reserve while any is open, Closed once every line is returned or replaced, else Open. */
export function atrStatusAfterReturn(
  lines: readonly SaleLineRef[],
  requests: readonly SaleLineReturnRef[],
): "open" | "closed" | "reserve" {
  if (requests.some((request) => isOpenReturnRequestStatus(request.status))) return "reserve";
  // A line whose replacement put a new unit on it is sold again, not done.
  const done = lines.every((line) =>
    requests.some((request) => request.status === "completed" && requestCoversLine(request, line)),
  );
  return lines.length > 0 && done ? "closed" : "open";
}

export function returnHistoryStatusLabel(
  service: boolean,
  actionType?: ReturnHistoryAction | null,
): string {
  if (actionType == null) {
    return service ? SERVICE_RETURNED_REPLACED_STATUS : RETURNED_REPLACED_STATUS;
  }
  switch (actionType) {
    case "return":
      return service ? SERVICE_RETURNED_STATUS : RETURNED_STATUS;
    case "replacement":
      return service ? SERVICE_REPLACED_STATUS : REPLACED_STATUS;
    default: {
      const _exhaustive: never = actionType;
      return _exhaustive;
    }
  }
}

export interface ReturnHistoryStatusRef {
  code: string;
  name: string;
  color: string;
}

/**
 * Stable sale status for a return that is requested, approved, or finished.
 * Reserve ODRF while a service center still has the unit.
 * Null when there is no return, or the request was rejected.
 */
export function returnHistoryStatusRef(
  status: string | null | undefined,
  documentTypeName: string | null | undefined,
  actionType?: ReturnHistoryAction | null,
): ReturnHistoryStatusRef | null {
  if (!isReturnHistoryStatus(status)) return null;
  if (isScServiceOpenReturnStatus(status)) return RESERVE_ODRF_STATUS;
  const service = isServiceDocumentTypeName(documentTypeName);
  const kind: ReturnHistoryAction =
    actionType === "replacement" ? "replacement" : "return";
  switch (kind) {
    case "return":
      return {
        code: service ? "service_returned" : "returned",
        name: service ? SERVICE_RETURNED_STATUS : RETURNED_STATUS,
        color: service ? "teal" : "violet",
      };
    case "replacement":
      return {
        code: service ? "service_replaced" : "replaced",
        name: service ? SERVICE_REPLACED_STATUS : REPLACED_STATUS,
        color: service ? "teal" : "violet",
      };
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}
