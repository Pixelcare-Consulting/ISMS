import {
  INVENTORY_MANAGE_SLUG,
  MONTHLY_SIR_APPROVE_SLUG,
  MONTHLY_SIR_RECOUNT_SLUG,
  MONTHLY_SIR_SCAN_SERIALS_SLUG,
} from "@/features/monthly-sir/constants/monthly-sir-permissions";

export const STOCK_COUNT_PERMISSION_MESSAGE =
  "You don't have permission to access on the branch. Please ask your administration";

/**
 * Checkbox behind each P-Count session button (Settings → Roles).
 * Branch inventory Manage covers every step except Recount, which always follows its own
 * checkbox. "manage" (opening a session outside Monthly SIR) stays on Manage alone, so the
 * one-count-a-month rule cannot be skipped.
 */
export type StockCountStep = "count" | "recount" | "post" | "manage";

const STOCK_COUNT_STEP_SLUGS: Record<StockCountStep, readonly string[]> = {
  /** Start, scan, mark counted, complete counting. */
  count: [MONTHLY_SIR_SCAN_SERIALS_SLUG, INVENTORY_MANAGE_SLUG],
  recount: [MONTHLY_SIR_RECOUNT_SLUG],
  /** Investigate, reject, post differences, close. These settle the count; they never change inventory status. */
  post: [MONTHLY_SIR_APPROVE_SLUG, INVENTORY_MANAGE_SLUG],
  manage: [INVENTORY_MANAGE_SLUG],
};

export function canDoStockCountStep(
  permissions: readonly string[] | undefined,
  step: StockCountStep,
): boolean {
  return STOCK_COUNT_STEP_SLUGS[step].some((slug) => permissions?.includes(slug) ?? false);
}
