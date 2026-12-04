import type { LogisticsKpis } from "@/features/logistics/actions/logistics.actions";
import { GlobalKpiCards, buildStatusKpiItems, type StatusKpiFilter } from "@/lib/kpi-cards";

export function TransferKpisStrip({
  kpis,
  filter,
}: {
  kpis: LogisticsKpis;
  /** When set, cards filter the list by status. */
  filter?: StatusKpiFilter;
}) {
  return (
    <GlobalKpiCards
      items={buildStatusKpiItems({
        totalLabel: "Total transfers",
        totalValue: kpis.total,
        statuses: kpis.statuses,
        statusBadges: true,
        filter,
        includeTotal: false,
      })}
    />
  );
}
