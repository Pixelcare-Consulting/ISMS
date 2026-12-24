/**
 * Rules for `cleanup-set-aside-variances.ts`. No database access, so they can be tested.
 */
import { isPcountExcludedStatus } from "../src/features/monthly-sir/constants/pcount-excluded-status";
import { RESERVED_STATUS } from "../src/features/stock-audit/lib/reserved-line";

export interface SetAsideCandidate {
  varianceType: string;
  description: string | null;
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
 * - `reserve`: remove the variance and tag the line RSV.
 * - `exclude`: remove the variance and take the line off the count.
 */
export type SetAsideAction = "reserve" | "exclude";

function actionFor(status: string | null | undefined): SetAsideAction | null {
  if (status === RESERVED_STATUS) return "reserve";
  return isPcountExcludedStatus(status) ? "exclude" : null;
}

/**
 * What the 0.123.2 rules would have done with a variance. Null keeps it.
 *
 * Missing: the upload wrote the status at completion into the note, so that note decides. A
 * scanned count has no note: the status when the count opened and the status now must agree.
 * Status mismatch: only a unit that was RSV when it was compared. A sold or pulled-out unit the
 * file lists with another status was physically found, so it stays a variance.
 */
export function setAsideAction(variance: SetAsideCandidate): SetAsideAction | null {
  const { line } = variance;
  if (!line) return null;
  if (variance.varianceType === "status_mismatch") {
    const compared = /^System ([A-Z0-9_]+);/.exec(variance.description ?? "")?.[1];
    return compared === RESERVED_STATUS && line.countedStatusCode?.trim() ? "reserve" : null;
  }
  if (variance.varianceType !== "missing") return null;
  if (line.countedAt || line.countedStatusCode?.trim()) return null;
  const notes = line.notes?.trim() ?? "";
  if (notes) return actionFor(/^([A-Z0-9_]+) NOT IN FILE$/.exec(notes)?.[1]);
  const opened = actionFor(line.openedStatus);
  return opened === actionFor(line.liveStatus) ? opened : null;
}
