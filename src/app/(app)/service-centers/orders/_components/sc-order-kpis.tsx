import type { BranchOrderStatus } from "@prisma/client";

import { BRANCH_ORDER_STATUS_LABELS } from "@/features/orders/constants/order-status";
import { GlobalKpiCards, buildStatusKpiItems, type StatusKpiFilter } from "@/lib/kpi-cards";

/** Steps an SC order normally goes through. Other statuses get a card only when they have orders. */
const ALWAYS_SHOWN: readonly BranchOrderStatus[] = ["pending_sp", "approved", "rejected", "cancelled"];

interface ScOrderKpisProps {
  statusCounts: { status: BranchOrderStatus; count: number }[];
  filter: StatusKpiFilter;
}

export function ScOrderKpis({ statusCounts, filter }: ScOrderKpisProps) {
  const countByStatus = new Map(statusCounts.map((row) => [row.status, row.count]));
  const statuses = (Object.keys(BRANCH_ORDER_STATUS_LABELS) as BranchOrderStatus[])
    .filter(
      (code) => ALWAYS_SHOWN.includes(code) || countByStatus.has(code) || filter.selected === code,
    )
    .map((code) => ({
      code,
      name: BRANCH_ORDER_STATUS_LABELS[code],
      count: countByStatus.get(code) ?? 0,
    }));

  return (
    <GlobalKpiCards
      items={buildStatusKpiItems({
        totalLabel: "Total orders",
        totalValue: statusCounts.reduce((sum, row) => sum + row.count, 0),
        statuses,
        showStatusCode: false,
        filter,
      })}
    />
  );
}
