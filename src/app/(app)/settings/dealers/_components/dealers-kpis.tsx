import { GlobalKpiCards, applyKpiCardFilter, type KpiCardItem } from "@/lib/kpi-cards";

interface DealerKpiRow {
  status: string;
  _count: { branches: number };
}

export const DEALERS_PATH = "/settings/dealers";
/** Cards that filter the dealers table (`?status=`). */
export const DEALER_KPI_FILTERS = ["active", "inactive"] as const;
export type DealerKpiFilter = (typeof DEALER_KPI_FILTERS)[number];

export function matchesDealerKpiFilter(row: { status: string }, filter: DealerKpiFilter): boolean {
  return filter === "active" ? row.status === "active" : row.status !== "active";
}

function dealersHref(filter: string | undefined): string {
  return filter ? `${DEALERS_PATH}?status=${filter}` : DEALERS_PATH;
}

export function DealersKpisStrip({
  rows,
  selected,
}: {
  rows: DealerKpiRow[];
  selected?: DealerKpiFilter;
}) {
  const total = rows.length;
  const active = rows.filter((r) => matchesDealerKpiFilter(r, "active")).length;
  const inactive = total - active;
  const linkedBranches = rows.reduce((sum, r) => sum + r._count.branches, 0);

  const items: KpiCardItem[] = [
    { key: "total", label: "Total dealers", value: total },
    { key: "active", label: "Active", value: active },
    { key: "inactive", label: "Inactive", value: inactive },
    { key: "branches", label: "Linked branches", value: linkedBranches },
  ];

  return (
    <GlobalKpiCards
      items={applyKpiCardFilter(items, {
        selected,
        filterKeys: DEALER_KPI_FILTERS,
        hrefFor: dealersHref,
      })}
    />
  );
}
