import type { OfficialSalesKpis } from "@/features/official-sales/services/official-sales-kpi.service";
import { GlobalKpiCards, buildStatusKpiItems, type StatusKpiFilter } from "@/lib/kpi-cards";

interface OfficialSalesKpisStripProps {
  kpis: OfficialSalesKpis;
  /** When set, cards filter the staging rows by status. */
  filter?: StatusKpiFilter;
}

export function OfficialSalesKpisStrip({ kpis, filter }: OfficialSalesKpisStripProps) {
  return (
    <GlobalKpiCards
      items={buildStatusKpiItems({
        totalLabel: "Total rows",
        totalValue: kpis.totalRows,
        statuses: kpis.statuses,
        filter,
      })}
    />
  );
}
