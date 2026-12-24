import Link from "next/link";

import type { DashboardSalesAnalytics } from "@/features/dashboard/services/dashboard-sales.service";
import {
  DASHBOARD_SALES_PERIODS,
  type DashboardSalesPeriod,
} from "@/features/dashboard/lib/dashboard-sales-period";
import { DashboardSalesKpisStrip } from "@/app/(app)/dashboard/_components/dashboard-sales-kpis";
import { DashboardSalesStatusDonut } from "@/app/(app)/dashboard/_components/dashboard-sales-status-donut";
import { DashboardSalesPipelineBars } from "@/app/(app)/dashboard/_components/dashboard-sales-pipeline-bars";
import { DashboardSalesRankings } from "@/app/(app)/dashboard/_components/dashboard-sales-rankings";
import { cn } from "@/utils/cn";

interface DashboardSalesSectionProps {
  analytics: DashboardSalesAnalytics;
  /** Month the sales counts, amount and rankings cover. */
  period?: DashboardSalesPeriod;
  /** "December 2026". */
  monthLabel?: string;
}

const PERIOD_HREF: Record<DashboardSalesPeriod, string> = {
  current: "/dashboard/sales",
  previous: "/dashboard/sales?month=previous",
};

export function DashboardSalesSection({
  analytics,
  period = "current",
  monthLabel,
}: DashboardSalesSectionProps) {
  const monthWord = period === "previous" ? "last month" : "this month";
  return (
    <section className="space-y-3" aria-labelledby="dashboard-sales-heading">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="dashboard-sales-heading" className="text-lg font-semibold">
            Sales overview
          </h2>
          <p className="text-sm text-muted-foreground">
            Branch sales and returns in your area {monthWord}
            {monthLabel ? ` (${monthLabel})` : ""}. Status mix, open ATR and returns are as of today.
          </p>
        </div>
        <nav
          aria-label="Month"
          className="inline-flex h-9 shrink-0 items-center self-start rounded-lg bg-muted/70 p-0.5 sm:self-auto"
        >
          {DASHBOARD_SALES_PERIODS.map((option) => {
            const active = option.value === period;
            return (
              <Link
                key={option.value}
                href={PERIOD_HREF[option.value]}
                aria-current={active ? "page" : undefined}
                scroll={false}
                className={cn(
                  "flex h-8 items-center rounded-md px-3 text-sm font-medium transition-colors",
                  active
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <DashboardSalesKpisStrip kpis={analytics.kpis} monthWord={monthWord} />

      <div className="grid items-stretch gap-3 lg:grid-cols-2">
        <DashboardSalesStatusDonut data={analytics.saleStatusMix} />
        <div className="min-w-0 h-full">
          <DashboardSalesPipelineBars data={analytics.atrReturnPipeline} />
        </div>
      </div>

      <DashboardSalesRankings
        topBranches={analytics.topBranches}
        topModels={analytics.topModels}
        monthWord={monthWord}
      />
    </section>
  );
}
