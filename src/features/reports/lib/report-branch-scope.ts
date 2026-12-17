import { branchService } from "@/features/branches/services/branch.service";
import { hasDashboardFullAccess } from "@/features/dashboard/constants/dashboard-permissions";
import { getUserBranchIds } from "@/lib/aor/scope";

export interface ReportViewer {
  tenantId: string;
  userId: string;
  permissions: string[];
}

/**
 * What a viewer with no branch AOR sees. Order-based reports have always
 * returned nothing; the inventory report has always returned every branch.
 */
export type UnassignedBranchRule = "NO_BRANCHES" | "ALL_BRANCHES";

/** `undefined` = no branch restriction; an array = only these branches (empty = none). */
export type ReportBranchScope = string[] | undefined;

/**
 * Branch scope for reports and report-backed dashboards, in priority order:
 * 1. Role/permission: approvers and `branches.manage` holders see every branch
 *    (same rule as the Operations/Sales dashboards).
 * 2. AOR: everyone else sees their assigned branches.
 * 3. No AOR: falls back to the report's `unassigned` rule.
 */
export async function resolveReportBranchScope(
  viewer: ReportViewer,
  unassigned: UnassignedBranchRule,
): Promise<ReportBranchScope> {
  if (hasDashboardFullAccess(viewer.permissions)) return undefined;
  const aorBranchIds = await getUserBranchIds(viewer.tenantId, viewer.userId);
  if (aorBranchIds && aorBranchIds.length > 0) return aorBranchIds;
  return unassigned === "ALL_BRANCHES" ? undefined : [];
}

/** Narrows a scope to one requested branch; `null` when that branch is outside it. */
export function narrowBranchScope(scope: ReportBranchScope, branchId: string | undefined): ReportBranchScope | null {
  if (!branchId) return scope;
  if (scope !== undefined && !scope.includes(branchId)) return null;
  return [branchId];
}

export const REPORT_DEALER_BRANCH_SCOPE_ERROR = "Dealer or branch is outside your assigned area";

export type ReportDealerBranchRef = { id: string; dealerId: string | null };

/** Narrows a scope to one dealer's branches; `null` when that dealer owns no branch inside it. */
export function narrowDealerScope(
  scope: ReportBranchScope,
  branches: readonly ReportDealerBranchRef[],
  dealerId: string | undefined,
): ReportBranchScope | null {
  if (!dealerId) return scope;
  const allowed = scope === undefined ? null : new Set(scope);
  const matched = branches
    .filter((branch) => branch.dealerId === dealerId && (allowed === null || allowed.has(branch.id)))
    .map((branch) => branch.id);
  return matched.length > 0 ? matched : null;
}

/**
 * Narrows a scope to one dealer, then one branch. A filter never widens the scope;
 * `null` when the dealer or branch is outside it, or the branch is not the dealer's.
 * Branches are only loaded when a dealer is picked.
 */
export async function narrowReportScope(
  tenantId: string,
  scope: ReportBranchScope,
  filters: { dealerId?: string; branchId?: string },
): Promise<ReportBranchScope | null> {
  const dealerId = filters.dealerId?.trim() || undefined;
  const branchId = filters.branchId?.trim() || undefined;
  if (!dealerId) return narrowBranchScope(scope, branchId);

  const branches = await branchService.listBranches(tenantId);
  const dealerScope = narrowDealerScope(
    scope,
    branches.map((branch) => ({ id: branch.id, dealerId: branch.dealer?.id ?? null })),
    dealerId,
  );
  if (dealerScope === null) return null;
  return narrowBranchScope(dealerScope, branchId);
}
