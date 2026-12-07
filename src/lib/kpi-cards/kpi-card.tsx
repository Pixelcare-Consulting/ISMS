import type { ReactNode } from "react";
import Link from "next/link";

import type { KpiCardTone } from "@/lib/kpi-cards/types";
import { cn } from "@/utils/cn";

export interface KpiCardProps {
  label: ReactNode;
  value: ReactNode;
  href?: string;
  selected?: boolean;
  icon?: ReactNode;
  tone?: KpiCardTone;
  hint?: ReactNode;
  className?: string;
}

const toneBorderClass: Record<KpiCardTone, string> = {
  neutral: "",
  info: "border-l-4 border-l-primary",
  warning: "border-l-4 border-l-amber-500",
  danger: "border-l-4 border-l-destructive",
};

const toneValueClass: Record<KpiCardTone, string> = {
  neutral: "",
  info: "text-primary",
  warning: "text-amber-600 dark:text-amber-400",
  danger: "text-destructive",
};

export function KpiCard({
  label,
  value,
  href,
  selected = false,
  icon,
  tone = "neutral",
  hint,
  className,
}: KpiCardProps) {
  const content = (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 text-sm leading-snug text-muted-foreground">
          {label}
        </div>
        {icon ? (
          <span className="shrink-0 text-muted-foreground [&_svg]:size-4">{icon}</span>
        ) : null}
      </div>
      <div
        className={cn(
          "mt-1 text-2xl font-semibold tabular-nums",
          toneValueClass[tone],
        )}
      >
        {value}
      </div>
      {hint ? (
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </>
  );

  const cardClassName = cn(
    "min-w-0 rounded-xl border bg-card p-3 shadow-sm sm:p-4",
    toneBorderClass[tone],
    href && "transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    selected && "ring-2 ring-primary",
    className,
  );

  if (href) {
    return (
      <Link
        href={href}
        aria-current={selected ? "true" : undefined}
        className={cn(cardClassName, "block")}
      >
        {content}
      </Link>
    );
  }

  return <div className={cardClassName}>{content}</div>;
}
