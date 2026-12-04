import type { OrderKpis } from "@/features/orders/services/order.service";
import { GlobalKpiCards, buildStatusKpiItems, type StatusKpiFilter } from "@/lib/kpi-cards";

interface OrderKpisSummaryProps {
  kpis: OrderKpis;
  /** When set, cards filter the orders list by status. */
  filter?: StatusKpiFilter;
}

export function OrderKpisSummary({ kpis, filter }: OrderKpisSummaryProps) {
  return (
    <GlobalKpiCards
      // Two columns on phones so the counts do not push the list below the fold.
      gridClassName="responsive-card-grid max-sm:grid-cols-2! max-sm:gap-3!"
      items={buildStatusKpiItems({
        totalLabel: "Total orders",
        totalValue: kpis.totalOrders,
        statuses: kpis.statuses,
        filter,
      })}
    />
  );
}
