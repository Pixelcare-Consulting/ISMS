import { VARIANCE_TYPES } from "@/features/stock-audit/constants/stock-count-workflow";

/** Active inventory_system code shown when a missing serial is recounted. */
export type RecountInventoryStatus = {
  code: string;
  name: string;
};

/**
 * A missing expected line needs a P-Count status before it can be reopened.
 * Surplus recounts do not. A status mismatch that already has a counted status
 * keeps that status.
 */
export function recountRequiresCountedStatus(line: {
  expectedInCount: boolean;
  status: string;
  countedStatusCode?: string | null;
  varianceType?: string | null;
}): boolean {
  if (!line.expectedInCount) return false;
  if (line.varianceType === VARIANCE_TYPES.surplus) return false;
  if (line.varianceType === VARIANCE_TYPES.missing) return true;
  if (
    line.varianceType === VARIANCE_TYPES.status_mismatch &&
    Boolean(line.countedStatusCode?.trim())
  ) {
    return false;
  }
  return line.status !== "counted" || !line.countedStatusCode?.trim();
}
