/** Inventory status of a unit on its way to the branch. */
export const IN_TRANSIT_STATUS = "DIT";

/** Remark written before in-transit units stopped being missing variances. */
export const LEGACY_IN_TRANSIT_REMARK = "DIT NOT IN FILE";

/**
 * An in-transit unit nobody counted. It has not arrived, so it is not missing: completing the
 * count leaves the line pending, with DIT as its note and no variance. A DIT unit that was
 * counted is a normal line (a status mismatch when the file says STK, DU or DEF).
 */
export function isInTransitLine(line: { status: string; notes: string | null }): boolean {
  return line.status === "pending" && line.notes?.trim() === IN_TRANSIT_STATUS;
}

/** Same, for a variance-sheet remark. Also covers counts finished under the old rule. */
export function isInTransitRemark(remark: string): boolean {
  return remark === IN_TRANSIT_STATUS || remark === LEGACY_IN_TRANSIT_REMARK;
}
