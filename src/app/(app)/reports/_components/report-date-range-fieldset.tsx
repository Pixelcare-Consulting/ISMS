"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ORDER_SUMMARY_RANGE_LABELS,
  ORDER_SUMMARY_RANGE_PRESETS,
  orderSummaryRange,
  type OrderSummaryRangePreset,
} from "@/features/reports/lib/order-summary-range";
import { describeDateRange } from "@/features/reporting/lib/filter-summary";

/** Quick ranges (Today first) plus a custom From/To, in Manila days. */
export function ReportDateRangeFieldset({
  idPrefix,
  preset,
  customFrom,
  customTo,
  onPresetChange,
  onCustomFromChange,
  onCustomToChange,
}: {
  idPrefix: string;
  preset: OrderSummaryRangePreset;
  customFrom: string;
  customTo: string;
  onPresetChange: (preset: OrderSummaryRangePreset) => void;
  onCustomFromChange: (value: string) => void;
  onCustomToChange: (value: string) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Dates</legend>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Date range">
        {ORDER_SUMMARY_RANGE_PRESETS.map((value) => (
          <Button
            key={value}
            type="button"
            size="sm"
            variant={preset === value ? "default" : "outline"}
            aria-pressed={preset === value}
            className="max-sm:h-11"
            onClick={() => onPresetChange(value)}
          >
            {ORDER_SUMMARY_RANGE_LABELS[value]}
          </Button>
        ))}
      </div>
      {preset === "CUSTOM" ? (
        <div className="grid gap-4 pt-2 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-from`}>From</Label>
            <Input
              id={`${idPrefix}-from`}
              type="date"
              value={customFrom}
              onChange={(event) => onCustomFromChange(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-to`}>To</Label>
            <Input
              id={`${idPrefix}-to`}
              type="date"
              value={customTo}
              min={customFrom || undefined}
              onChange={(event) => onCustomToChange(event.target.value)}
            />
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          {describeDateRange(orderSummaryRange(preset).from, orderSummaryRange(preset).to)}
        </p>
      )}
    </fieldset>
  );
}
