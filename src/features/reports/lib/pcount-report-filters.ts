import {
  varianceExportBranchIds,
  type VarianceBranchRef,
  type VarianceBranchScope,
} from "@/features/reports/lib/variance-report-filters";

export type PcountBranchRef = VarianceBranchRef & { name: string };

const ALL_BRANCHES_LABEL = "All branches";

/**
 * Branches the P-Count download may include: the viewer's scope, then one dealer,
 * then one branch. A filter never widens the scope; out-of-area picks are refused.
 * A branch that is not the chosen dealer's is refused too.
 */
export function pcountReportBranchIds(
  branches: readonly PcountBranchRef[],
  scope: VarianceBranchScope,
  filters: { dealerId?: string; branchId?: string },
):
  | { branchIds: VarianceBranchScope; dealerLabel: string; branchLabel: string }
  | { error: string } {
  const dealerId = filters.dealerId?.trim() || undefined;
  const branchId = filters.branchId?.trim() || undefined;

  const byDealer = varianceExportBranchIds(branches, scope, dealerId);
  if ("error" in byDealer) return byDealer;
  if (!branchId) {
    return { ...byDealer, branchLabel: ALL_BRANCHES_LABEL };
  }

  const inScope = byDealer.branchIds === undefined || byDealer.branchIds.includes(branchId);
  const branch = branches.find((row) => row.id === branchId);
  if (!inScope || !branch) {
    return {
      error: dealerId ? "That branch is not under the chosen dealer." : "That branch is outside your area.",
    };
  }
  return {
    branchIds: [branchId],
    dealerLabel: byDealer.dealerLabel,
    branchLabel: branch.name,
  };
}
