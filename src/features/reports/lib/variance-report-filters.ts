import {
  orderSummaryRange,
  type OrderSummaryRangePreset,
} from "@/features/reports/lib/order-summary-range";
import type { ReportInstantRange } from "@/features/reports/lib/workbook-report-math";

/** `undefined` = every branch the caller already scoped; an array = only these ids. */
export type VarianceBranchScope = string[] | undefined;

export type VarianceBranchRef = {
  id: string;
  dealerId: string | null;
  dealerName: string | null;
};

export type VarianceDealerOption = { id: string; name: string };

const ALL_DEALERS_LABEL = "All dealers";

/** Dealers that own at least one branch inside the viewer's scope. */
export function varianceDealerOptions(
  branches: readonly VarianceBranchRef[],
  scope: VarianceBranchScope,
): VarianceDealerOption[] {
  const visible = visibleBranches(branches, scope);
  const dealers = new Map<string, string>();
  for (const branch of visible) {
    if (!branch.dealerId || !branch.dealerName) continue;
    if (!dealers.has(branch.dealerId)) dealers.set(branch.dealerId, branch.dealerName);
  }
  return [...dealers.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

/**
 * Branches the export may include: the viewer's scope, then one dealer when chosen.
 * A chosen dealer never widens the scope. Unknown or out-of-area dealers are refused.
 */
export function varianceExportBranchIds(
  branches: readonly VarianceBranchRef[],
  scope: VarianceBranchScope,
  dealerId: string | undefined,
): { branchIds: VarianceBranchScope; dealerLabel: string } | { error: string } {
  if (!dealerId) {
    return { branchIds: scope, dealerLabel: ALL_DEALERS_LABEL };
  }

  const matched = visibleBranches(branches, scope).filter((branch) => branch.dealerId === dealerId);
  if (matched.length === 0) return { error: "That dealer is outside your area." };

  const dealerLabel = matched.find((branch) => branch.dealerName)?.dealerName ?? "Dealer";
  return { branchIds: matched.map((branch) => branch.id), dealerLabel };
}

/**
 * Inclusive close-date window. No bounds means every closed count.
 * A null close instant is never inside the window.
 */
export function sessionClosedInRange(closedAt: Date | null, range: ReportInstantRange): boolean {
  if (!closedAt) return false;
  if (range.from && closedAt.getTime() < range.from.getTime()) return false;
  if (range.to && closedAt.getTime() > range.to.getTime()) return false;
  return true;
}

/** Prisma `closedAt` filter matching {@link sessionClosedInRange}. */
export function closedCountAtFilter(range: ReportInstantRange): { not: null } | { gte?: Date; lte?: Date } {
  if (!range.from && !range.to) return { not: null };
  return {
    ...(range.from ? { gte: range.from } : {}),
    ...(range.to ? { lte: range.to } : {}),
  };
}

/**
 * Preset buttons become a from/to pair. Custom dates may be blank (every closed count)
 * or only one side. A reversed custom pair is refused.
 */
export function varianceDateInputs(
  preset: OrderSummaryRangePreset,
  customFrom: string,
  customTo: string,
  now: Date = new Date(),
): { from?: string; to?: string } | { error: string } {
  if (preset !== "CUSTOM") {
    const range = orderSummaryRange(preset, now);
    return { from: range.from, to: range.to };
  }
  const from = customFrom.trim();
  const to = customTo.trim();
  if (from && to && to < from) return { error: "From date is after the to date." };
  return {
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  };
}

function visibleBranches(branches: readonly VarianceBranchRef[], scope: VarianceBranchScope) {
  if (scope === undefined) return branches;
  const allowed = new Set(scope);
  return branches.filter((branch) => allowed.has(branch.id));
}
