"use client";

import { useEffect, useState } from "react";

import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  datePeriodRange,
  hasDateRangeFilter,
  matchDatePeriodPreset,
  type DatePeriodPreset,
  type DateRangeFilter,
} from "@/utils/date-range-filter";

type PeriodChoice = "ALL" | DatePeriodPreset | "CUSTOM";

/** Typing a date passes through partial values (year 0002…); wait for a pause. */
const DATE_INPUT_DEBOUNCE_MS = 500;

const PERIOD_CHOICES: ReadonlyArray<{ value: PeriodChoice; label: string }> = [
  { value: "ALL", label: "All dates" },
  { value: "THIS_MONTH", label: "This month" },
  { value: "LAST_MONTH", label: "Last month" },
  { value: "CUSTOM", label: "Custom range" },
];

function periodChoiceFor(range: DateRangeFilter): PeriodChoice {
  if (!hasDateRangeFilter(range)) return "ALL";
  return matchDatePeriodPreset(range) ?? "CUSTOM";
}

interface TableDateRangeFilterProps {
  /** Which date the range filters, shown in the trigger, e.g. "SP approved". */
  label: string;
  /** Prefix for the control ids. */
  idPrefix: string;
  /** Applied range, already parsed from the address bar. */
  value: DateRangeFilter;
  /** Called with the next range; the caller writes it to the address bar. */
  onChange: (next: DateRangeFilter) => void;
  /** Locks the period dropdown while a change loads. The date boxes stay typeable. */
  disabled?: boolean;
}

/**
 * Compact date filter for a table toolbar: a period dropdown (All, This month, Last month,
 * Custom range). Custom range adds From / To boxes inline; typed dates apply after a pause.
 */
export function TableDateRangeFilter({
  label,
  idPrefix,
  value,
  onChange,
  disabled = false,
}: TableDateRangeFilterProps) {
  const appliedChoice = periodChoiceFor(value);
  const appliedFrom = value.from ?? "";
  const appliedTo = value.to ?? "";
  const appliedKey = `${appliedFrom}|${appliedTo}`;

  const [customOpen, setCustomOpen] = useState(appliedChoice === "CUSTOM");
  const [draft, setDraft] = useState({ from: appliedFrom, to: appliedTo });
  const [draftKey, setDraftKey] = useState(appliedKey);
  if (draftKey !== appliedKey) {
    // The address changed (preset, back): show the applied dates.
    setDraftKey(appliedKey);
    setDraft({ from: appliedFrom, to: appliedTo });
    if (!appliedFrom && !appliedTo) setCustomOpen(false);
  }
  // "Custom range" shows the date boxes before any date is applied, and keeps them over a preset.
  const activeChoice: PeriodChoice = customOpen ? "CUSTOM" : appliedChoice;

  useEffect(() => {
    if (draft.from === appliedFrom && draft.to === appliedTo) return;
    const handle = window.setTimeout(() => {
      onChange({ from: draft.from || undefined, to: draft.to || undefined });
    }, DATE_INPUT_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [appliedFrom, appliedTo, draft, onChange]);

  function choosePeriod(choice: PeriodChoice) {
    if (choice === "CUSTOM") {
      setCustomOpen(true);
      return;
    }
    setCustomOpen(false);
    onChange(choice === "ALL" ? {} : datePeriodRange(choice));
  }

  return (
    <div className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-2 sm:w-auto sm:max-w-none">
      <Select
        value={activeChoice}
        onValueChange={(next) => choosePeriod(next as PeriodChoice)}
        disabled={disabled}
      >
        <SelectTrigger
          id={`${idPrefix}-period`}
          aria-label={`${label} date`}
          className="w-full min-w-0 max-w-full overflow-hidden bg-card shadow-sm sm:w-fit sm:max-w-none sm:flex-none [&_[data-slot=select-value]]:min-w-0"
        >
          <span className="shrink-0 text-muted-foreground">{label}:</span>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PERIOD_CHOICES.map((choice) => (
            <SelectItem key={choice.value} value={choice.value}>
              {choice.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {activeChoice === "CUSTOM" ? (
        <div className="flex w-full min-w-0 max-w-full items-center gap-2 sm:w-auto sm:max-w-none">
          <Input
            id={`${idPrefix}-from`}
            type="date"
            aria-label={`${label} from`}
            className="w-0 min-w-0 max-w-full flex-1 sm:w-38 sm:max-w-none sm:flex-none"
            value={draft.from}
            max={draft.to || undefined}
            onChange={(event) => {
              const from = event.target.value;
              setDraft((current) => ({ ...current, from }));
            }}
          />
          <span aria-hidden className="text-sm text-muted-foreground">
            to
          </span>
          <Input
            id={`${idPrefix}-to`}
            type="date"
            aria-label={`${label} to`}
            className="w-0 min-w-0 max-w-full flex-1 sm:w-38 sm:max-w-none sm:flex-none"
            value={draft.to}
            min={draft.from || undefined}
            onChange={(event) => {
              const to = event.target.value;
              setDraft((current) => ({ ...current, to }));
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
