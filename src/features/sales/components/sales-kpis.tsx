import type { SalesKpis } from "@/features/sales/services/sales-kpi.service";
import { buildSalesPageHref, type SalesPageTab } from "@/features/sales/utils/sales-page-href";
import { GlobalKpiCards, buildStatusKpiItems } from "@/lib/kpi-cards";
import { formatPeso } from "@/utils/format-currency";

/** Peso hint under the line count. The count is every matching line; this is this month. */
function thisMonthPesoHint(amount: number): string {
  return `${formatPeso(amount)} this month`;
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
}

export function SalesKpisStrip({
  kpis,
  status,
  q,
  limit,
  sort,
  sortDir,
  tab,
}: SalesKpisStripProps) {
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
      hint: thisMonthPesoHint(monthAmount),
      href: buildSalesPageHref({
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
