import type {
  PcountBranchRow,
  PcountDealerGroup,
} from "@/features/stock-audit/services/pcount-dashboard.service";

export const PCOUNT_CARD_FILTERS = ["done", "counting", "ready", "pending-sap"] as const;

export type PcountCardFilter = (typeof PCOUNT_CARD_FILTERS)[number];

/** Same flags the card totals count, so a card always matches the rows it shows. */
const PCOUNT_CARD_MATCHERS: Record<PcountCardFilter, (row: PcountBranchRow) => boolean> = {
  done: (row) => row.isDone,
  counting: (row) => row.isCountingOpen,
  ready: (row) => row.isPostable,
  "pending-sap": (row) => row.isPendingSap,
};

/**
 * Keeps the matching branches and drops dealers with none. Each dealer's progress
 * numbers still cover all of its branches.
 */
export function filterPcountGroups(
  groups: PcountDealerGroup[],
  filter: PcountCardFilter | undefined,
): PcountDealerGroup[] {
  if (!filter) return groups;
  const matches = PCOUNT_CARD_MATCHERS[filter];
  return groups
    .map((group) => ({ ...group, branches: group.branches.filter(matches) }))
    .filter((group) => group.branches.length > 0);
}
