import { cn } from "@/utils/cn";

import { buildMonthlySirTimeline, type MonthlySirRow } from "./monthly-sir-model";

interface MonthlySirTimelineProps {
  row: MonthlySirRow;
}

export function MonthlySirTimeline({ row }: MonthlySirTimelineProps) {
  const steps = buildMonthlySirTimeline(row);
  return (
    <ol className="space-y-4">
      {steps.map((step, index) => {
        const last = index === steps.length - 1;
        return (
          <li key={step.label} className="relative flex gap-3">
            {last ? null : (
              <span
                className="absolute top-2 left-[5px] h-[calc(100%+1rem)] w-px bg-border"
                aria-hidden="true"
              />
            )}
            <span
              className={cn(
                "relative z-10 mt-0.5 size-2.5 shrink-0 rounded-full ring-4 ring-background",
                step.done ? "bg-emerald-600" : "bg-muted-foreground/35",
              )}
              aria-hidden="true"
            />
            <div className="min-w-0 space-y-1 pb-0.5">
              <p className="text-sm font-medium leading-none">{step.label}</p>
              <p className="text-xs leading-snug text-muted-foreground">{step.detail}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
