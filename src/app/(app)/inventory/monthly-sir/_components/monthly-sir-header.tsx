"use client";

import { Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  PCOUNT_EXTRA_COUNT_MESSAGE,
  type PcountUploadAllowance,
} from "@/features/monthly-sir/lib/pcount-upload-allowance";

import type { MonthlySirMonthOption } from "./monthly-sir-model";

const SLOT_RULE =
  "Each account's first count at a branch this month starts immediately. Another count by that account at the same branch waits for Accounting. Product Specialists can upload on the 14th, 15th, 16th, the last three days of the month, and the 1st of the next month. An approved request does not open a closed day.";

function allowanceBadgeLabel(allowance: PcountUploadAllowance): string {
  if (allowance.role === "ps") {
    if (allowance.canDirectUpload) return "Upload open today";
    if (allowance.message === PCOUNT_EXTRA_COUNT_MESSAGE) return "Waiting for Accounting";
    return "Upload closed today";
  }
  if ((allowance.slotsRemainingToday ?? 0) > 0) {
    return `${allowance.slotsRemainingToday} of ${allowance.slotsTotalMonth} free left`;
  }
  return "0 free · request needed";
}

interface MonthlySirHeaderProps {
  month: string;
  monthOptions: MonthlySirMonthOption[];
  onMonthChange: (month: string) => void;
  allowance: PcountUploadAllowance | null;
  canUpload: boolean;
  canDirectUpload: boolean;
  startDisabled: boolean;
  onStart: () => void;
  /** Buttons stacked under the start button. */
  quickActions: ReactNode;
}

export function MonthlySirHeader({
  month,
  monthOptions,
  onMonthChange,
  allowance,
  canUpload,
  canDirectUpload,
  startDisabled,
  onStart,
  quickActions,
}: MonthlySirHeaderProps) {
  const showAllowance =
    canUpload &&
    allowance != null &&
    !allowance.unlimited &&
    (allowance.role === "tl" || allowance.role === "ps");

  return (
    <div className="flex min-w-0 flex-col gap-4 md:flex-row md:items-start md:justify-between">
      <div className="min-w-0 space-y-2">
        {/* <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
          <ol className="flex items-center gap-1.5">
            <li>
              <Link href="/inventory" className="hover:text-foreground">
                Inventory
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li className="text-foreground">Monthly SIR</li>
          </ol>
        </nav> */}
        {/* <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">Monthly SIR</h1>
          <Badge className="border-transparent bg-emerald-600 text-white hover:bg-emerald-600">
            Control Center
          </Badge>
        </div> */}
        <div className="max-w-3xl space-y-2 pt-1">
          <Alert variant="info">
            <Info aria-hidden="true" />
            <AlertDescription>
              Manage your monthly physical inventory process in one place.
            </AlertDescription>
          </Alert>
          <Alert variant="warning">
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>Upload days</AlertTitle>
            <AlertDescription>{SLOT_RULE}</AlertDescription>
          </Alert>
        </div>
      </div>
      <div className="flex w-full min-w-0 flex-col gap-2 sm:w-56 sm:shrink-0">
        <label className="flex w-full flex-col gap-1 text-xs font-medium text-muted-foreground">
          Month
          <select
            id="monthly-sir-month"
            className="h-9 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm text-foreground shadow-sm"
            value={month}
            onChange={(event) => onMonthChange(event.target.value)}
          >
            <option value="">All periods</option>
            {monthOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        {showAllowance && allowance ? (
          <Badge variant="outline" className="justify-center font-normal text-muted-foreground">
            {allowanceBadgeLabel(allowance)}
          </Badge>
        ) : null}
        {canUpload ? (
          <Button type="button" className="w-full" disabled={startDisabled} onClick={onStart}>
            {canDirectUpload ? "Upload P-COUNT" : "New Request"}
          </Button>
        ) : null}
        {quickActions}
      </div>
    </div>
  );
}
