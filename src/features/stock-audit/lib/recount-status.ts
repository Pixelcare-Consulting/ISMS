import { VARIANCE_TYPES } from "@/features/stock-audit/constants/stock-count-workflow";

/** Active inventory_system code shown when a missing serial is recounted. */
export type RecountInventoryStatus = {
  code: string;
  name: string;
};

/**
 * A missing or status-mismatch line needs a P-Count status before it can be reopened, so the
 * recount can correct what the first count said. Surplus recounts do not.
 */
export function recountRequiresCountedStatus(line: {
  expectedInCount: boolean;
  status: string;
  countedStatusCode?: string | null;
  varianceType?: string | null;
}): boolean {
  if (!line.expectedInCount) return false;
  if (line.varianceType === VARIANCE_TYPES.surplus) return false;
  if (
    line.varianceType === VARIANCE_TYPES.missing ||
    line.varianceType === VARIANCE_TYPES.status_mismatch
  ) {
    return true;
  }
  return line.status !== "counted" || !line.countedStatusCode?.trim();
}
