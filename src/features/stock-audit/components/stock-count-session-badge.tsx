import type { StockCountSessionStatus } from "@prisma/client";

import { Badge } from "@/components/ui/badge";
import { STOCK_COUNT_SESSION_LABELS } from "@/features/stock-audit/constants/stock-count-workflow";
import { cn } from "@/utils/cn";

/** Soft outline tints for stock-count session statuses. */
const STOCK_COUNT_SESSION_BADGE_CLASS: Record<StockCountSessionStatus, string> = {
  draft:
    "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-200",
  in_progress:
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200",
  counting_complete:
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200",
  variances_under_investigation:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200",
  pending_adjustment:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200",
  posting:
    "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200",
  adjustment_requested:
    "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-200",
  closed:
    "border-emerald-200 bg-slate-50 text-emerald-800 dark:border-emerald-800 dark:bg-slate-900/40 dark:text-emerald-200",
};

interface StockCountSessionBadgeProps {
  status: StockCountSessionStatus;
  className?: string;
}

export function StockCountSessionBadge({ status, className }: StockCountSessionBadgeProps) {
  return (
    <Badge
      variant="outline"
      className={cn("font-normal", STOCK_COUNT_SESSION_BADGE_CLASS[status], className)}
    >
      {STOCK_COUNT_SESSION_LABELS[status]}
    </Badge>
  );
}
