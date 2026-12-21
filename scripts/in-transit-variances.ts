/**
 * Rules for `cleanup-in-transit-variances.ts`. No database access, so they can be tested.
 */
import {
  IN_TRANSIT_STATUS,
  LEGACY_IN_TRANSIT_REMARK,
} from "../src/features/stock-audit/lib/in-transit-line";

/** Not touched: closed counts are history, and "posting" may be changing stock right now. */
export const CLEANUP_SESSION_STATUSES = [
  "counting_complete",
  "variances_under_investigation",
  "pending_adjustment",
] as const;

/** Rejected and closed variances already have a decision. */
export const CLEANUP_VARIANCE_STATUSES = ["open", "investigating"] as const;

export interface VarianceCandidate {
  varianceType: string;
  line: {
    notes: string | null;
    countedAt: Date | null;
    countedStatusCode: string | null;
    /** Status saved on the line when the count was opened. */
    openedStatus: string | null;
    /** Status of the unit now; null when it left the branch. */
    liveStatus: string | null;
  } | null;
}

/**
 * A missing variance the new rule would not have opened. The upload wrote the status at
 * completion into the note, so that note decides. A scanned count has no note: the unit must
 * have been DIT when the count opened and still be DIT now.
 */
export function isOldInTransitVariance(variance: VarianceCandidate): boolean {
  const { line } = variance;
  if (!line || variance.varianceType !== "missing") return false;
  if (line.countedAt || line.countedStatusCode?.trim()) return false;
  const notes = line.notes?.trim() ?? "";
  if (notes) return notes === LEGACY_IN_TRANSIT_REMARK;
  return line.openedStatus === IN_TRANSIT_STATUS && line.liveStatus === IN_TRANSIT_STATUS;
}

/** With nothing left to decide, the count is "Counted", as when it finishes with no variance. */
export function sessionIsSettled(remainingStatuses: readonly string[]): boolean {
  return remainingStatuses.every((status) => status === "closed" || status === "rejected");
}
