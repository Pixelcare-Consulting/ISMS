/**
 * System statuses of units that can no longer be counted at the branch:
 * sold (OFS, SLD), pulled out (PO) or marked for pull-out (FPO).
 */
export const PCOUNT_EXCLUDED_SYSTEM_STATUSES = ["OFS", "SLD", "PO", "FPO"] as const;

const EXCLUDED = new Set<string>(PCOUNT_EXCLUDED_SYSTEM_STATUSES);

export function isPcountExcludedStatus(code: string | null | undefined): boolean {
  return EXCLUDED.has(code?.trim().toUpperCase() ?? "");
}

/**
 * A sold or pulled-out unit that nobody counted. It is not missing, so the P-Count
 * variance sheet and the filled template leave it out. A unit the file did list stays,
 * because counting a unit the system calls sold is a real difference.
 */
export function isUncountedExcludedUnit(input: {
  systemStatus: string | null | undefined;
  counted: boolean;
}): boolean {
  return !input.counted && isPcountExcludedStatus(input.systemStatus);
}
