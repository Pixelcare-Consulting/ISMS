import type { StockCountSessionStatus } from "@prisma/client";
import { Building2, CalendarDays, Clock3, FileText } from "lucide-react";
import type { ReactNode } from "react";

import { STOCK_COUNT_SESSION_LABELS } from "@/features/stock-audit/constants/stock-count-workflow";
import type { StockCountSessionDetailDto } from "@/features/stock-audit/services/stock-count-session-detail";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/utils/cn";

import { formatManilaDateTime, formatManilaMonth } from "./pcount-display";

interface PcountSessionHeaderProps {
  session: StockCountSessionDetailDto;
}

export function sessionStatusClass(status: StockCountSessionStatus): string {
  switch (status) {
    case "in_progress":
    case "counting_complete":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "variances_under_investigation":
    case "pending_adjustment":
    case "posting":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "adjustment_requested":
      return "border-violet-200 bg-violet-50 text-violet-700";
    case "draft":
    case "closed":
      return "border-slate-200 bg-slate-100 text-slate-600";
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
}

export function PcountStatusBadge({ status }: { status: StockCountSessionStatus }) {
  return (
    <Badge variant="outline" className={cn("font-medium", sessionStatusClass(status))}>
      {STOCK_COUNT_SESSION_LABELS[status]}
    </Badge>
  );
}

export function PcountSessionHeader({ session }: PcountSessionHeaderProps) {
  const period = formatManilaMonth(session.createdAt);
  const startedAt = formatManilaDateTime(session.createdAt);
  const startedBy = session.createdBy.name?.trim() || null;

  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
      <InfoTile
        icon={<FileText className="size-4" aria-hidden />}
        iconClassName="bg-violet-100 text-violet-700"
        label="Request No."
        value={session.sessionNo}
      />
      <InfoTile
        icon={<Building2 className="size-4" aria-hidden />}
        iconClassName="bg-sky-100 text-sky-700"
        label="Branch"
        value={session.branch.name}
        detail={session.branch.sapCode}
      />
      <InfoTile
        icon={<CalendarDays className="size-4" aria-hidden />}
        iconClassName="bg-amber-100 text-amber-700"
        label="Period"
        value={period ?? "—"}
      />
      <InfoTile
        icon={<Clock3 className="size-4" aria-hidden />}
        iconClassName="bg-emerald-100 text-emerald-700"
        label="Started At"
        value={startedAt ?? "—"}
        detail={startedBy}
      />
    </div>
  );
}

function InfoTile({
  icon,
  iconClassName,
  label,
  value,
  detail,
}: {
  icon: ReactNode;
  iconClassName: string;
  label: string;
  value: string;
  detail?: string | null;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-100 bg-white px-3 py-3 shadow-sm">
      <div className={cn("grid size-9 shrink-0 place-items-center rounded-full", iconClassName)}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-xs text-slate-500">{label}</p>
        <p className="text-sm font-semibold wrap-break-word text-slate-900">{value}</p>
        {detail ? <p className="text-xs wrap-break-word text-slate-500">{detail}</p> : null}
      </div>
    </div>
  );
}
