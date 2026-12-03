import {
  PULLOUT_WORKFLOW_CODE,
  type PulloutWorkflowCodeKey,
} from "@/features/logistics/constants/workflow-codes";

/**
 * Filter choices on the Pull-outs report. Values are the API/dataset contract; labels are what
 * users see. Drafts are never listed: they are not requests yet.
 */
export const PULLOUT_REPORT_STATUS_GROUPS = [
  "PENDING_TL",
  "FOR_PULLOUT",
  "IN_TRANSIT",
  "PULLED_OUT",
  "CANCELLED",
] as const;

export type PulloutReportStatusGroup = (typeof PULLOUT_REPORT_STATUS_GROUPS)[number];

/** The page opens on what left the branches today (Keanu, 2026-12-02). */
export const PULLOUT_REPORT_DEFAULT_STATUS_GROUPS: readonly PulloutReportStatusGroup[] = ["IN_TRANSIT"];

export const PULLOUT_REPORT_STATUS_LABELS: Record<PulloutReportStatusGroup, string> = {
  PENDING_TL: "Reserve pull-out",
  FOR_PULLOUT: "For pull-out",
  IN_TRANSIT: "Pull-out in transit",
  PULLED_OUT: "Pulled out",
  CANCELLED: "Cancelled or rejected",
};

/** Workflow codes per group. Legacy codes sit with the step that replaced them. */
export const PULLOUT_REPORT_GROUP_CODES: Record<PulloutReportStatusGroup, readonly PulloutWorkflowCodeKey[]> = {
  PENDING_TL: [PULLOUT_WORKFLOW_CODE.requested, PULLOUT_WORKFLOW_CODE.pending_tl],
  FOR_PULLOUT: [
    PULLOUT_WORKFLOW_CODE.approved,
    PULLOUT_WORKFLOW_CODE.for_pullout,
    PULLOUT_WORKFLOW_CODE.scheduled,
    PULLOUT_WORKFLOW_CODE.pending_logistics,
  ],
  IN_TRANSIT: [PULLOUT_WORKFLOW_CODE.in_transit],
  PULLED_OUT: [PULLOUT_WORKFLOW_CODE.pulled_out, PULLOUT_WORKFLOW_CODE.completed],
  CANCELLED: [PULLOUT_WORKFLOW_CODE.cancelled],
};

/**
 * History entries that date each group: the day it was approved, sent, pulled out, or cancelled
 * (a Team Lead rejection also ends Cancelled). Reserve pull-outs are dated by their request.
 */
export const PULLOUT_REPORT_GROUP_DATE_ACTIONS: Record<PulloutReportStatusGroup, readonly string[]> = {
  PENDING_TL: [],
  FOR_PULLOUT: ["pullout.approved"],
  IN_TRANSIT: ["pullout.finalized"],
  PULLED_OUT: ["pullout.pulled_out", "pullout.completed"],
  CANCELLED: ["pullout.cancelled", "pullout.rejected"],
};

export function pulloutReportGroup(code: string): PulloutReportStatusGroup | null {
  return (
    PULLOUT_REPORT_STATUS_GROUPS.find((group) =>
      (PULLOUT_REPORT_GROUP_CODES[group] as readonly string[]).includes(code),
    ) ?? null
  );
}

/** Chosen groups; none chosen means every status but drafts. */
export function pulloutReportGroups(
  groups: readonly PulloutReportStatusGroup[] | undefined,
): PulloutReportStatusGroup[] {
  return [...(groups && groups.length > 0 ? new Set(groups) : PULLOUT_REPORT_STATUS_GROUPS)];
}

/** Each unit's condition when it joined the pull-out. */
export const PULLOUT_REPORT_CONDITIONS = ["STK", "DEF"] as const;

export type PulloutReportCondition = (typeof PULLOUT_REPORT_CONDITIONS)[number];

export const PULLOUT_REPORT_CONDITION_LABELS: Record<PulloutReportCondition, string> = {
  STK: "Stock (STK)",
  DEF: "Defective (DEF)",
};

/** Whether Check SAP found the unit's IT or Return. */
export const PULLOUT_REPORT_SAP_STATUSES = ["IN_SAP", "NOT_IN_SAP"] as const;

export type PulloutReportSapStatus = (typeof PULLOUT_REPORT_SAP_STATUSES)[number];

export const PULLOUT_REPORT_SAP_STATUS_LABELS: Record<PulloutReportSapStatus, string> = {
  IN_SAP: "In SAP",
  NOT_IN_SAP: "Not in SAP yet",
};
