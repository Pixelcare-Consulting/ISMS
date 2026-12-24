/** Inventory status of a unit held for a customer or a branch request. */
export const RESERVED_STATUS = "RSV";

/** Variance-report remark for a reserved unit. It is not reported as missing. */
export const RESERVED_VARIANCE_REMARK = "Waiting Resolution";

/**
 * A reserved unit set aside by the count. It never gets a variance: not when the count did not
 * find it, and not when the file lists another status. Its note is RSV, like DIT for in transit.
 * A reserved unit the file lists as RSV is a normal match and keeps its IN FILE remark.
 */
export function isReservedLine(line: { status: string; notes: string | null }): boolean {
  return (
    (line.status === "pending" || line.status === "counted") &&
    line.notes?.trim() === RESERVED_STATUS
  );
}

/** Same, but only when nobody counted it. */
export function isUncountedReservedLine(line: { status: string; notes: string | null }): boolean {
  return line.status === "pending" && isReservedLine(line);
}
