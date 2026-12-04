import { GlobalKpiCards, applyKpiCardFilter, type KpiCardItem } from "@/lib/kpi-cards";

interface WarehouseKpiRow {
  isMain: boolean;
  locations: unknown[];
  _count: { aors: number };
}

/** Cards that filter the warehouses table (`?status=`). */
export const WAREHOUSE_KPI_FILTERS = ["main", "aor"] as const;
export type WarehouseKpiFilter = (typeof WAREHOUSE_KPI_FILTERS)[number];

export function matchesWarehouseKpiFilter(
  row: WarehouseKpiRow,
  filter: WarehouseKpiFilter,
): boolean {
  return filter === "main" ? row.isMain : row._count.aors > 0;
}

function warehousesHref(filter: string | undefined): string {
  return filter ? `/settings/warehouses?status=${filter}` : "/settings/warehouses";
}

export function WarehousesKpisStrip({
  rows,
  selected,
}: {
  rows: WarehouseKpiRow[];
  selected?: WarehouseKpiFilter;
}) {
  const total = rows.length;
  const main = rows.filter((r) => matchesWarehouseKpiFilter(r, "main")).length;
  const totalLocations = rows.reduce((sum, r) => sum + r.locations.length, 0);
  const aorLinked = rows.filter((r) => matchesWarehouseKpiFilter(r, "aor")).length;

  const items: KpiCardItem[] = [
    { key: "total", label: "Total warehouses", value: total },
    { key: "main", label: "Main warehouses", value: main },
    { key: "locations", label: "Total locations", value: totalLocations },
    { key: "aor", label: "AOR-linked warehouses", value: aorLinked },
  ];

  return (
    <GlobalKpiCards
      items={applyKpiCardFilter(items, {
        selected,
        filterKeys: WAREHOUSE_KPI_FILTERS,
        hrefFor: warehousesHref,
      })}
    />
  );
}
