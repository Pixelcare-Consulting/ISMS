import { ClipboardList, Cloud, Hourglass, ListChecks, type LucideIcon } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import type { MonthlySirSummary } from "@/features/monthly-sir/lib/monthly-sir-workflow";
import { cn } from "@/utils/cn";

interface KpiItem {
  label: string;
  value: number;
  description: string;
  icon: LucideIcon;
  accent: string;
}

interface MonthlySirKpiCardsProps {
  summary: MonthlySirSummary;
}

export function MonthlySirKpiCards({ summary }: MonthlySirKpiCardsProps) {
  const items: KpiItem[] = [
    {
      label: "Total requests",
      value: summary.total,
      description: "In this branch and period",
      icon: ClipboardList,
      accent: "bg-emerald-50 text-emerald-700",
    },
    {
      label: "For approval",
      value: summary.forApproval,
      description: "Waiting for a reviewer",
      icon: Hourglass,
      accent: "bg-amber-50 text-amber-700",
    },
    {
      label: "In progress",
      value: summary.inProgress,
      description: "Approved counts still open",
      icon: ListChecks,
      accent: "bg-sky-50 text-sky-700",
    },
    {
      label: "Pending SAP",
      value: summary.pendingSap,
      description: "Posted and waiting on SAP",
      icon: Cloud,
      accent: "bg-violet-50 text-violet-700",
    },
  ];

  return (
    <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((item) => (
        <Card key={item.label} className="shadow-sm">
          <CardContent className="flex items-start gap-3 p-4">
            <span
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-lg",
                item.accent,
              )}
            >
              <item.icon className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">{item.label}</p>
              <p className="text-2xl font-semibold tabular-nums leading-tight">{item.value}</p>
              <p className="text-xs text-muted-foreground">{item.description}</p>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
