import type { StockCountSessionStatus } from "@prisma/client";

import { StockCountSessionBadge } from "@/features/stock-audit/components/stock-count-session-badge";
import { STOCK_COUNT_SESSION_LABELS } from "@/features/stock-audit/constants/stock-count-workflow";
import type { StockCountKpis } from "@/features/stock-audit/services/stock-audit.service";
import { GlobalKpiCards, buildStatusKpiItems, type StatusKpiFilter } from "@/lib/kpi-cards";

interface StockCountKpisStripProps {
  kpis: StockCountKpis;
  /** When set, cards filter the session list by status. */
  filter?: StatusKpiFilter;
}

function isStockCountSessionStatus(value: string): value is StockCountSessionStatus {
  return value in STOCK_COUNT_SESSION_LABELS;
}

export function StockCountKpisStrip({ kpis, filter }: StockCountKpisStripProps) {
  const items = buildStatusKpiItems({
    totalLabel: "Total sessions",
    totalValue: kpis.totalSessions,
    statuses: kpis.statuses,
    showStatusCode: false,
    filter,
  }).map((item) => {
    if (!isStockCountSessionStatus(item.key)) return item;
    return {
      ...item,
      label: (
        <StockCountSessionBadge
          status={item.key}
          className="h-auto max-w-full whitespace-normal text-left leading-snug"
        />
      ),
    };
  });

  return <GlobalKpiCards items={items} />;
}
