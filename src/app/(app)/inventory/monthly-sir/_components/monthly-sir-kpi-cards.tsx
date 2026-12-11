import { ClipboardList, Cloud, Hourglass, ListChecks } from "lucide-react";

import type {
  MonthlySirStageFilter,
  MonthlySirSummary,
} from "@/features/monthly-sir/lib/monthly-sir-workflow";
import { GlobalKpiCards, applyKpiCardFilter, type KpiCardItem } from "@/lib/kpi-cards";

interface MonthlySirKpiCardsProps {
  summary: MonthlySirSummary;
  stage: MonthlySirStageFilter;
  /** List href for a stage. */
  hrefFor: (stage: MonthlySirStageFilter) => string;
}

const CARD_STAGES = ["for_approval", "in_progress", "pending_sap"] as const;

export function MonthlySirKpiCards({ summary, stage, hrefFor }: MonthlySirKpiCardsProps) {
  const items: KpiCardItem[] = [
    {
      key: "total",
      label: "Total requests",
      value: summary.total,
      hint: "In this branch and period",
      icon: <ClipboardList aria-hidden="true" />,
    },
    {
      key: "for_approval",
      label: "For approval",
      value: summary.forApproval,
      hint: "Waiting for a reviewer",
      icon: <Hourglass aria-hidden="true" />,
    },
    {
      key: "in_progress",
      label: "In progress",
      value: summary.inProgress,
      hint: "Approved counts still open",
      icon: <ListChecks aria-hidden="true" />,
    },
    {
      key: "pending_sap",
      label: "Pending SAP",
      value: summary.pendingSap,
      hint: "Posted and waiting on SAP",
      icon: <Cloud aria-hidden="true" />,
    },
  ];

  return (
    <GlobalKpiCards
      items={applyKpiCardFilter(items, {
        selected: stage === "all" ? undefined : stage,
        filterKeys: CARD_STAGES,
        hrefFor: (value) => hrefFor(CARD_STAGES.find((key) => key === value) ?? "all"),
      })}
    />
  );
}
