import type {
  MonthlySirRequestStatus,
  StockCountLineStatus,
  StockCountSessionStatus,
} from "@prisma/client";

import { manilaMonthWindow } from "@/features/orders/utils/manila-calendar";

/**
 * Table chips and KPI cards. `all` leaves the stage predicate out of the query.
 * `in_progress` overlaps Approved and Uploaded: approved requests with an open count.
 */
export const MONTHLY_SIR_STAGE_FILTERS = [
  "all",
  "for_approval",
  "in_progress",
  "approved",
  "uploaded",
  "pending_sap",
  "completed",
  "disapproved",
] as const;

export type MonthlySirStageFilter = (typeof MONTHLY_SIR_STAGE_FILTERS)[number];

/** Badge stage. Request status stays pending | approved | rejected in the database. */
export const MONTHLY_SIR_WORKFLOW_STAGES = [
  "for_approval",
  "approved",
  "uploaded",
  "pending_sap",
  "completed",
  "disapproved",
] as const;

export type MonthlySirWorkflowStage = (typeof MONTHLY_SIR_WORKFLOW_STAGES)[number];

export const MONTHLY_SIR_WORKFLOW_STAGE_LABELS: Record<MonthlySirWorkflowStage, string> = {
  for_approval: "For approval",
  approved: "Approved",
  uploaded: "Uploaded",
  pending_sap: "Pending SAP",
  completed: "Completed",
  disapproved: "Disapproved",
};

export const MONTHLY_SIR_STAGE_FILTER_LABELS: Record<MonthlySirStageFilter, string> = {
  all: "All",
  for_approval: "For approval",
  in_progress: "In progress",
  approved: "Approved",
  uploaded: "Uploaded",
  pending_sap: "Pending SAP",
  completed: "Completed",
  disapproved: "Disapproved",
};

/** Approved requests whose session is still in the count, not posted or closed. */
export const MONTHLY_SIR_IN_PROGRESS_SESSION_STATUSES = [
  "draft",
  "in_progress",
  "counting_complete",
  "variances_under_investigation",
  "pending_adjustment",
  "posting",
] as const satisfies readonly StockCountSessionStatus[];

/**
 * Approved and Uploaded chips exclude these session statuses.
 * A missing session stays in those chips.
 */
export const MONTHLY_SIR_OPEN_STAGE_EXCLUDED_SESSION_STATUSES = [
  "closed",
  "adjustment_requested",
] as const satisfies readonly StockCountSessionStatus[];

const MONTH_KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;

export interface ManilaMonthBounds {
  monthKey: string;
  /** 00:00:00.000 Asia/Manila on the first. */
  start: Date;
  /** 00:00:00.000 Asia/Manila on the first of the next month. */
  endExclusive: Date;
}

/** Calendar month of an instant in Asia/Manila, `YYYY-MM`. */
export function manilaMonthKey(at: Date): string {
  const { year, month } = manilaMonthWindow(at);
  return `${year}-${String(month).padStart(2, "0")}`;
}

/**
 * Inclusive-exclusive `createdAt` window for a `YYYY-MM` key.
 * Returns null when the key is not a real month.
 */
export function manilaMonthBounds(monthKey: string): ManilaMonthBounds | null {
  const match = MONTH_KEY.exec(monthKey.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const probe = new Date(Date.UTC(year, month - 1, 15, 4, 0, 0, 0));
  const window = manilaMonthWindow(probe);
  if (window.year !== year || window.month !== month) return null;
  return {
    monthKey: `${year}-${String(month).padStart(2, "0")}`,
    start: window.start,
    endExclusive: window.endExclusive,
  };
}

/** Blank or invalid month keys mean all periods. */
export function parseMonthlySirMonth(value?: string | null): string | undefined {
  if (!value?.trim()) return undefined;
  return manilaMonthBounds(value)?.monthKey;
}

export function parseMonthlySirStage(value?: string | null): MonthlySirStageFilter {
  if (value && isMonthlySirStageFilter(value)) return value;
  return "all";
}

function isMonthlySirStageFilter(value: string): value is MonthlySirStageFilter {
  return (MONTHLY_SIR_STAGE_FILTERS as readonly string[]).includes(value);
}

export interface MonthlySirWorkflowInput {
  status: MonthlySirRequestStatus;
  sessionStatus: StockCountSessionStatus | null;
  uploadedAt: Date | null;
}

/**
 * Display stage. Request status wins, then a closed or pending-SAP session,
 * then an upload timestamp, then approved.
 */
export function monthlySirWorkflowStage(
  input: MonthlySirWorkflowInput,
): MonthlySirWorkflowStage {
  switch (input.status) {
    case "rejected":
      return "disapproved";
    case "pending":
      return "for_approval";
    case "approved":
      break;
    default: {
      const _exhaustive: never = input.status;
      return _exhaustive;
    }
  }

  if (input.sessionStatus === "closed") return "completed";
  if (input.sessionStatus === "adjustment_requested") return "pending_sap";
  if (input.uploadedAt) return "uploaded";
  return "approved";
}

function sessionStillOnOpenStage(sessionStatus: StockCountSessionStatus | null): boolean {
  if (sessionStatus == null) return true;
  return (
    sessionStatus !== "closed" && sessionStatus !== "adjustment_requested"
  );
}

/**
 * Same predicates as the list WHERE clause, so a chip does not drop rows
 * after pagination.
 * A closed session matches Completed even when the request was disapproved.
 */
export function monthlySirMatchesStage(
  input: MonthlySirWorkflowInput,
  stage: MonthlySirStageFilter,
): boolean {
  switch (stage) {
    case "all":
      return true;
    case "for_approval":
      return input.status === "pending";
    case "disapproved":
      return input.status === "rejected";
    case "completed":
      return input.sessionStatus === "closed";
    case "pending_sap":
      return input.sessionStatus === "adjustment_requested";
    case "in_progress":
      return (
        input.status === "approved" &&
        input.sessionStatus != null &&
        (MONTHLY_SIR_IN_PROGRESS_SESSION_STATUSES as readonly StockCountSessionStatus[]).includes(
          input.sessionStatus,
        )
      );
    case "uploaded":
      return (
        input.status === "approved" &&
        input.uploadedAt != null &&
        sessionStillOnOpenStage(input.sessionStatus)
      );
    case "approved":
      return (
        input.status === "approved" &&
        input.uploadedAt == null &&
        sessionStillOnOpenStage(input.sessionStatus)
      );
    default: {
      const _exhaustive: never = stage;
      return _exhaustive;
    }
  }
}

export interface MonthlySirExpectedLineGroup {
  sessionId: string;
  status: StockCountLineStatus;
  expectedInCount: boolean;
  count: number;
}

export interface MonthlySirExpectedLineTotals {
  expectedTotal: number;
  expectedCounted: number;
}

function isExpectedCountedStatus(status: StockCountLineStatus): boolean {
  switch (status) {
    case "counted":
    case "variance":
    case "resolved":
      return true;
    case "pending":
      return false;
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}

/** Surplus (`expectedInCount` false) is left out of both numbers. */
export function expectedLineTotalsBySession(
  groups: readonly MonthlySirExpectedLineGroup[],
): Map<string, MonthlySirExpectedLineTotals> {
  const totals = new Map<string, MonthlySirExpectedLineTotals>();
  for (const group of groups) {
    if (!group.expectedInCount || group.count <= 0) continue;
    const current = totals.get(group.sessionId) ?? {
      expectedTotal: 0,
      expectedCounted: 0,
    };
    current.expectedTotal += group.count;
    if (isExpectedCountedStatus(group.status)) {
      current.expectedCounted += group.count;
    }
    totals.set(group.sessionId, current);
  }
  return totals;
}

export interface MonthlySirLineProgress {
  counted: number;
  expected: number;
  /** `counted / expected`. Finite because `expected` is greater than zero. */
  ratio: number;
}

/**
 * Expected lines already counted, over expected lines.
 * Null when the request has no session, or the expected denominator is 0.
 */
export function monthlySirLineProgress(input: {
  hasSession: boolean;
  expectedTotal: number;
  expectedCounted: number;
}): MonthlySirLineProgress | null {
  if (!input.hasSession) return null;
  if (!Number.isFinite(input.expectedTotal) || input.expectedTotal <= 0) return null;
  const counted = Number.isFinite(input.expectedCounted)
    ? Math.max(0, input.expectedCounted)
    : 0;
  return {
    counted,
    expected: input.expectedTotal,
    ratio: counted / input.expectedTotal,
  };
}

export interface MonthlySirSummary {
  total: number;
  forApproval: number;
  inProgress: number;
  pendingSap: number;
}

export const EMPTY_MONTHLY_SIR_SUMMARY: MonthlySirSummary = {
  total: 0,
  forApproval: 0,
  inProgress: 0,
  pendingSap: 0,
};

export const MONTHLY_SIR_NEXT_STEP_KINDS = [
  "approve",
  "upload_file",
  "scan_serials",
  "open_session",
  "generate_variance",
  "wait_for_sap",
  "none",
] as const;

export type MonthlySirNextStepKind = (typeof MONTHLY_SIR_NEXT_STEP_KINDS)[number];

export interface MonthlySirNextStep {
  kind: MonthlySirNextStepKind;
  message: string;
}

export interface MonthlySirNextStepCapabilities {
  canApprove: boolean;
  canUpload: boolean;
  canScanSerials: boolean;
  canOpenPcount: boolean;
  canGenerateVariance: boolean;
}

const NO_FURTHER_ACTION: MonthlySirNextStep = {
  kind: "none",
  message: "No further action",
};

/**
 * One next step from request status, session status, whether a file was
 * uploaded, and the caller's capabilities. No timestamps are invented.
 */
export function monthlySirNextStep(
  input: MonthlySirWorkflowInput & { capabilities: MonthlySirNextStepCapabilities },
): MonthlySirNextStep {
  const stage = monthlySirWorkflowStage(input);
  switch (stage) {
    case "disapproved":
      return NO_FURTHER_ACTION;
    case "for_approval":
      return input.capabilities.canApprove
        ? { kind: "approve", message: "Review this request" }
        : { kind: "none", message: "Waiting for approval" };
    case "pending_sap":
      return { kind: "wait_for_sap", message: "Waiting for SAP" };
    case "completed":
      return input.capabilities.canGenerateVariance
        ? { kind: "generate_variance", message: "Generate the variance workbook" }
        : NO_FURTHER_ACTION;
    case "uploaded":
      if (input.capabilities.canOpenPcount) {
        return { kind: "open_session", message: "Open the P-Count session" };
      }
      if (input.capabilities.canGenerateVariance) {
        return { kind: "generate_variance", message: "Generate the variance workbook" };
      }
      return NO_FURTHER_ACTION;
    case "approved":
      if (input.capabilities.canUpload) {
        return { kind: "upload_file", message: "Upload the P-COUNT file or Manually Input inside P-COUNT Session" };
      }
      if (input.capabilities.canScanSerials) {
        return { kind: "scan_serials", message: "Scan serials" };
      }
      if (input.capabilities.canOpenPcount) {
        return { kind: "open_session", message: "Open the P-Count session" };
      }
      return { kind: "none", message: "Waiting for the P-COUNT upload" };
    default: {
      const _exhaustive: never = stage;
      return _exhaustive;
    }
  }
}
