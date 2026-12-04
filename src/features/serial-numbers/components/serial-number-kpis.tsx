import type { SerialNumberKpis } from "@/features/serial-numbers/services/serial-number.service";
import { GlobalKpiCards, buildStatusKpiItems, type StatusKpiFilter } from "@/lib/kpi-cards";

interface SerialNumberKpisStripProps {
  kpis: SerialNumberKpis;
  /** Flat list uses serial counts; By model uses model counts. */
  mode?: "serials" | "models";
  /** When set, cards filter the list by record status. */
  filter?: StatusKpiFilter;
}

export function SerialNumberKpisStrip({
  kpis,
  mode = "serials",
  filter,
}: SerialNumberKpisStripProps) {
  const totalLabel = mode === "models" ? "Total models" : "Total serials";
  const totalValue = mode === "models" ? kpis.totalModels : kpis.totalSerials;

  return (
    <GlobalKpiCards
      items={buildStatusKpiItems({
        totalLabel,
        totalValue,
        statuses: kpis.statuses,
        filter,
      })}
    />
  );
}
