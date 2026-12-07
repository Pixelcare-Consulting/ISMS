import type { SalesKpis } from "@/features/sales/services/sales-kpi.service";
import {
  matchSalesPeriodPreset,
  type SalesListFilters,
  type SalesPeriodPreset,
} from "@/features/sales/utils/sales-list-filters";
import { buildSalesPageHref, type SalesPageTab } from "@/features/sales/utils/sales-page-href";
import { GlobalKpiCards, buildStatusKpiItems } from "@/lib/kpi-cards";
import { formatPeso } from "@/utils/format-currency";

const PERIOD_HINT: Record<SalesPeriodPreset, string> = {
  THIS_MONTH: "this month",
  LAST_MONTH: "last month",
};

/** What the peso hint covers: this month by default, or the selected date filter. */
function pesoPeriodLabel(kpis: SalesKpis, filters: SalesListFilters): string {
  if (kpis.amountBasis === "CURRENT_MONTH") return PERIOD_HINT.THIS_MONTH;
  const preset = matchSalesPeriodPreset(filters);
  return preset ? PERIOD_HINT[preset] : "in date range";
}

interface SalesKpisStripProps {
  kpis: SalesKpis;
  /** Canonical status from `?status=`. Empty means the full list. */
  status?: string;
  /** Active table search. Card counts already reflect it; links keep it. */
  q?: string;
  limit: number;
  sort?: string;
  sortDir?: string;
  /** Sales Transactions tab the cards link to. Defaults to the branch tab. */
  tab?: SalesPageTab;
  /** Branch and date filters. Card counts already reflect them; links keep them. */
  filters: SalesListFilters;
}

export function SalesKpisStrip({
  kpis,
  status,
  q,
  limit,
  sort,
  sortDir,
  tab,
  filters,
}: SalesKpisStripProps) {
  const periodLabel = pesoPeriodLabel(kpis, filters);
  const monthByCode = new Map(
    kpis.statuses.map((row) => [row.code, row.monthAmount] as const),
  );
  const items = buildStatusKpiItems({
    totalLabel: "Total lines",
    totalValue: kpis.totalLines,
    statuses: kpis.statuses,
    statusBadges: true,
  }).map((item) => {
    const itemStatus = item.key === "total" ? undefined : item.key;
    const monthAmount =
      item.key === "total" ? kpis.monthAmount : (monthByCode.get(item.key) ?? 0);
    return {
      ...item,
      hint: `${formatPeso(monthAmount)} ${periodLabel}`,
      href: buildSalesPageHref({
        ...filters,
        tab,
        limit,
        sort,
        sortDir: sort ? sortDir : undefined,
        status: itemStatus,
        q,
      }),
      selected: item.key === "total" ? !status : status === item.key,
    };
  });

  return <GlobalKpiCards items={items} />;
}
