import {
  COMPETITOR_CARD_FILTERS,
  type CompetitorCardFilter,
} from "@/features/competitors/lib/competitor-card-filter";
import type { CompetitorKpis } from "@/features/competitors/services/competitor.service";
import { GlobalKpiCards, applyKpiCardFilter, type KpiCardItem } from "@/lib/kpi-cards";
import { formatPeso } from "@/utils/format-currency";

interface CompetitorKpisStripProps {
  kpis: CompetitorKpis;
  totalEntries: number;
  selected?: CompetitorCardFilter;
  hrefFor: (filter: string | undefined) => string;
}

export function CompetitorKpisStrip({
  kpis,
  totalEntries,
  selected,
  hrefFor,
}: CompetitorKpisStripProps) {
  const items: KpiCardItem[] = [
    { key: "total", label: "All entries", value: totalEntries },
    { key: "this-month", label: "Entries this month", value: kpis.entriesThisMonth },
    {
      key: "competitors",
      label: "Distinct competitors",
      value: kpis.distinctCompetitors,
      hint: "Latest entry of each",
    },
    {
      key: "priced",
      label: "Average price",
      value: kpis.avgPrice != null ? formatPeso(kpis.avgPrice) : "—",
      hint: "Entries with a price",
    },
  ];

  return (
    <GlobalKpiCards
      items={applyKpiCardFilter(items, { selected, filterKeys: COMPETITOR_CARD_FILTERS, hrefFor })}
    />
  );
}
