import type { SerialActivityKpis } from "@/features/serial-activity/services/serial-activity-kpi.service";
import { GlobalKpiCards, buildStatusKpiItems, type StatusKpiFilter } from "@/lib/kpi-cards";

interface SerialActivityKpisStripProps {
  kpis: SerialActivityKpis;
  /** When set, cards filter the feed by activity type. */
  filter?: StatusKpiFilter;
}

export function SerialActivityKpisStrip({ kpis, filter }: SerialActivityKpisStripProps) {
  return (
    <GlobalKpiCards
      items={buildStatusKpiItems({
        totalLabel: "Total events",
        totalValue: kpis.totalEvents,
        statuses: kpis.statuses,
        filter,
      })}
    />
  );
}
