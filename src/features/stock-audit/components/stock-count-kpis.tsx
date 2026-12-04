import type { StockCountKpis } from "@/features/stock-audit/services/stock-audit.service";
import { GlobalKpiCards, buildStatusKpiItems, type StatusKpiFilter } from "@/lib/kpi-cards";

interface StockCountKpisStripProps {
  kpis: StockCountKpis;
  /** When set, cards filter the session list by status. */
  filter?: StatusKpiFilter;
}

export function StockCountKpisStrip({ kpis, filter }: StockCountKpisStripProps) {
  return (
    <GlobalKpiCards
      items={buildStatusKpiItems({
        totalLabel: "Total sessions",
        totalValue: kpis.totalSessions,
        statuses: kpis.statuses,
        filter,
      })}
    />
  );
}
