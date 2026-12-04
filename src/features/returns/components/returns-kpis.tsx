import type { ReturnsKpis } from "@/features/returns/services/returns-kpi.service";
import { GlobalKpiCards, buildStatusKpiItems, type StatusKpiFilter } from "@/lib/kpi-cards";

interface ReturnsKpisStripProps {
  kpis: ReturnsKpis;
  /** When set, cards filter the returns list by status. */
  filter?: StatusKpiFilter;
}

export function ReturnsKpisStrip({ kpis, filter }: ReturnsKpisStripProps) {
  return (
    <GlobalKpiCards
      items={buildStatusKpiItems({
        totalLabel: "Total returns",
        totalValue: kpis.totalReturns,
        statuses: kpis.statuses,
        filter,
      })}
    />
  );
}
