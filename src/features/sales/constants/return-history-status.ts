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

/** The request is still in progress, so the sale cannot take another one yet. */
export function isOpenReturnRequestStatus(status: string | null | undefined): boolean {
  return isCancellableReturnStatus(status);
}

export interface SaleLineReturnRef {
  status: string;
  saleDetailId: string | null;
}

/**
 * The request that gives a sale line its lasting status: the open or completed one covering
 * it. A sale returns its lines one at a time, so a line has at most one; rejected and
 * cancelled requests leave the line as it was.
 */
export function lineReturnRequest<T extends SaleLineReturnRef>(
  requests: readonly T[],
  lineId: string,
): T | null {
  return (
    requests.find(
      (request) =>
        isReturnHistoryStatus(request.status) &&
        returnRequestAppliesToLine(request.saleDetailId, lineId),
    ) ?? null
  );
}

/**
 * The sale can take a new Return / Replacement: no request is in progress. ATR Reserve means
 * a return is still running. A Closed ATR is fine: older sales closed after their first return.
 */
export function saleAcceptsReturnRequest(sale: {
  atrStatus: string;
  returnRequest?: { status: string } | null;
}): boolean {
  return sale.atrStatus !== "reserve" && !isOpenReturnRequestStatus(sale.returnRequest?.status);
}

/** This line can be returned / replaced: it has a serial and no open or finished return. */
export function canRequestLineReturn(
  requests: readonly SaleLineReturnRef[],
  line: { id: string; serialNumberId: string | null },
): boolean {
  return Boolean(line.serialNumberId) && lineReturnRequest(requests, line.id) == null;
}

/**
 * Sale-level label for the lines finished so far: "Partially Returned" while other lines are
 * still sold, "Returned" once every line is done. Returns and replacements together read
 * "Returned/Replaced"; service wording only when every finished request was a service one.
 * Null when no line is finished.
 */
export function saleReturnSummaryRef(
  lineIds: readonly string[],
  requests: readonly (SaleLineReturnRef & {
    actionType?: ReturnHistoryAction | null;
    documentType?: { name: string } | null;
  })[],
): ReturnHistoryStatusRef | null {
  const finished = requests.filter((request) => request.status === "completed");
  if (finished.length === 0) return null;
  const allLinesDone = lineIds.every((lineId) =>
    finished.some((request) => returnRequestAppliesToLine(request.saleDetailId, lineId)),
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

/** ATR after a request ends: Closed once every line is returned or replaced, else Open. */
export function atrStatusAfterReturn(
  lineIds: readonly string[],
  requests: readonly SaleLineReturnRef[],
): "open" | "closed" {
  const done = lineIds.every((lineId) =>
    requests.some(
      (request) =>
        request.status === "completed" && returnRequestAppliesToLine(request.saleDetailId, lineId),
    ),
  );
  return lineIds.length > 0 && done ? "closed" : "open";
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
