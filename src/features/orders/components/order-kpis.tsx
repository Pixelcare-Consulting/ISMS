import type { OrderKpis } from "@/features/orders/services/order.service";
import { GlobalKpiCards, buildStatusKpiItems, type StatusKpiFilter } from "@/lib/kpi-cards";
import { formatPeso } from "@/utils/format-currency";

interface OrderKpisSummaryProps {
  kpis: OrderKpis;
  /** When set, cards filter the orders list by status. */
  filter?: StatusKpiFilter;
}

export function OrderKpisSummary({ kpis, filter }: OrderKpisSummaryProps) {
  const amountByCode = new Map(kpis.statuses.map((row) => [row.code, row.amount] as const));
  const items = buildStatusKpiItems({
    totalLabel: "Total orders",
    totalValue: kpis.totalOrders,
    statuses: kpis.statuses,
    filter,
  }).map((item) => ({
    ...item,
    // Requested amount: quantity × price saved on each line.
    hint: formatPeso(
      item.key === "total" ? kpis.totalAmount : (amountByCode.get(item.key) ?? 0),
    ),
  }));

  return (
    <GlobalKpiCards
      // Two columns on phones so the counts do not push the list below the fold.
      gridClassName="responsive-card-grid max-sm:grid-cols-2! max-sm:gap-3!"
      items={items}
    />
  );
}
