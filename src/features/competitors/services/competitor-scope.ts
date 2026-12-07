import { hasPermission } from "@/lib/auth/permissions";

/**
 * Head office sees every Market Survey branch.
 * `competitors.manage` stays inside the account's area of responsibility.
 */
export function isMarketSurveyUnrestricted(permissions: string[] | undefined): boolean {
  return hasPermission(permissions, "branches.manage");
}

/**
 * Branches for the Market Survey list, KPIs, and branch filter.
 * `null` means every branch. An empty list means no rows.
 * `getUserBranchIds` returns null when the account has no area of responsibility;
 * that is an empty scope here, not every branch.
 */
export function resolveMarketSurveyBranchScope(
  permissions: string[] | undefined,
  aorBranchIds: string[] | null,
): string[] | null {
  if (isMarketSurveyUnrestricted(permissions)) return null;
  if (!aorBranchIds || aorBranchIds.length === 0) return [];
  return aorBranchIds;
}

/** Prisma branch filter. `null` matches every branch. `[]` matches no rows. */
export function marketSurveyBranchWhere(
  scope: string[] | null,
): { branchId: { in: string[] } } | Record<string, never> {
  if (scope === null) return {};
  return { branchId: { in: scope } };
}
