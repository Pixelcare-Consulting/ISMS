import { GlobalKpiCards, applyKpiCardFilter, type KpiCardItem } from "@/lib/kpi-cards";

interface BranchKpiRow {
  status: string;
  dealerId?: string | null;
}

export const BRANCHES_PATH = "/settings/branches";
/** Cards that filter the branches table (`?status=`). */
export const BRANCH_KPI_FILTERS = ["active", "inactive", "unassigned"] as const;
export type BranchKpiFilter = (typeof BRANCH_KPI_FILTERS)[number];

export function matchesBranchKpiFilter(row: BranchKpiRow, filter: BranchKpiFilter): boolean {
  switch (filter) {
    case "active":
      return row.status === "active";
    case "inactive":
      return row.status !== "active";
    case "unassigned":
      return !row.dealerId;
    default: {
      const _exhaustive: never = filter;
      return _exhaustive;
    }
  }
}

function branchesHref(filter: string | undefined): string {
  return filter ? `${BRANCHES_PATH}?status=${filter}` : BRANCHES_PATH;
}

export function BranchesKpisStrip({
  rows,
  selected,
}: {
  rows: BranchKpiRow[];
  selected?: BranchKpiFilter;
}) {
  const total = rows.length;
  const active = rows.filter((r) => matchesBranchKpiFilter(r, "active")).length;
  const inactive = total - active;
  const unassigned = rows.filter((r) => matchesBranchKpiFilter(r, "unassigned")).length;

  const items: KpiCardItem[] = [
    { key: "total", label: "Total branches", value: total },
    { key: "active", label: "Active", value: active },
    { key: "inactive", label: "Inactive", value: inactive },
    { key: "unassigned", label: "Unassigned to dealer", value: unassigned },
  ];

  return (
    <GlobalKpiCards
      items={applyKpiCardFilter(items, {
        selected,
        filterKeys: BRANCH_KPI_FILTERS,
        hrefFor: branchesHref,
      })}
    />
  );
}
