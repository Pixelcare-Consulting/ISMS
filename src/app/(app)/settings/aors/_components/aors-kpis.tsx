import { GlobalKpiCards, applyKpiCardFilter, type KpiCardItem } from "@/lib/kpi-cards";

interface AorKpiRow {
  user: { id: string };
  branch: { id: string } | null;
  warehouse: { id: string } | null;
  dealer: { id: string } | null;
  serviceCenter?: { id: string } | null;
}

/** Cards that filter the AOR table (`?status=`) to users with that kind of assignment. */
export const AOR_KPI_FILTERS = ["branches", "warehouses", "dealers", "serviceCenters"] as const;
export type AorKpiFilter = (typeof AOR_KPI_FILTERS)[number];

export function matchesAorKpiFilter(row: AorKpiRow, filter: AorKpiFilter): boolean {
  switch (filter) {
    case "branches":
      return Boolean(row.branch);
    case "warehouses":
      return Boolean(row.warehouse);
    case "dealers":
      return Boolean(row.dealer);
    case "serviceCenters":
      return Boolean(row.serviceCenter);
    default: {
      const _exhaustive: never = filter;
      return _exhaustive;
    }
  }
}

/**
 * Keeps every assignment of each user who has at least one of the filtered kind.
 * The table saves a user's full assignment set, so rows are never dropped per user.
 */
export function filterAorsByKpi<T extends AorKpiRow>(
  rows: T[],
  filter: AorKpiFilter | undefined,
): T[] {
  if (!filter) return rows;
  const userIds = new Set(
    rows.filter((row) => matchesAorKpiFilter(row, filter)).map((row) => row.user.id),
  );
  return rows.filter((row) => userIds.has(row.user.id));
}

function aorsHref(filter: string | undefined): string {
  return filter ? `/settings/aors?status=${filter}` : "/settings/aors";
}

export function AorsKpisStrip({
  rows,
  selected,
}: {
  rows: AorKpiRow[];
  selected?: AorKpiFilter;
}) {
  const total = rows.length;
  const usersWithAors = new Set(rows.map((r) => r.user.id)).size;
  const count = (filter: AorKpiFilter) => rows.filter((r) => matchesAorKpiFilter(r, filter)).length;

  const items: KpiCardItem[] = [
    { key: "users", label: "Users with AORs", value: usersWithAors },
    { key: "total", label: "Total assignments", value: total },
    { key: "branches", label: "Branch assignments", value: count("branches") },
    { key: "warehouses", label: "Warehouse assignments", value: count("warehouses") },
    { key: "dealers", label: "Dealer assignments", value: count("dealers") },
    {
      key: "serviceCenters",
      label: "Service center assignments",
      value: count("serviceCenters"),
    },
  ];

  return (
    <GlobalKpiCards
      items={applyKpiCardFilter(items, {
        selected,
        filterKeys: AOR_KPI_FILTERS,
        hrefFor: aorsHref,
      })}
    />
  );
}
