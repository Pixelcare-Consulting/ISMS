"use client";

import { FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { MONTHLY_SIR_STAGE_FILTER_LABELS } from "@/features/monthly-sir/lib/monthly-sir-workflow";
import type {
  MonthlySirStageFilter,
  MonthlySirSummary,
} from "@/features/monthly-sir/lib/monthly-sir-workflow";
import { cn } from "@/utils/cn";

import { monthlySirStageCount, monthlySirStageFilters } from "./monthly-sir-model";

interface MonthlySirBranchOption {
  id: string;
  name: string;
  sapCode: string;
}

interface MonthlySirRequestFiltersProps {
  q: string;
  stage: MonthlySirStageFilter;
  summary: MonthlySirSummary;
  branches: MonthlySirBranchOption[];
  branchId: string;
  onSearch: (q: string) => void;
  onStage: (stage: MonthlySirStageFilter) => void;
  onBranch: (branchId: string) => void;
}

export function MonthlySirRequestFilters({
  q,
  stage,
  summary,
  branches,
  branchId,
  onSearch,
  onStage,
  onBranch,
}: MonthlySirRequestFiltersProps) {
  const [draft, setDraft] = useState(q);
  const [seenQ, setSeenQ] = useState(q);
  if (q !== seenQ) {
    setSeenQ(q);
    setDraft(q);
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSearch(draft.trim());
  }

  return (
    <div className="space-y-3">
      <div className="flex w-full min-w-0 flex-col gap-2 md:flex-row md:items-center">
        <form className="flex w-full min-w-0 flex-1 gap-2" onSubmit={submitSearch}>
          <Input
            className="min-w-0 flex-1"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Search branch, code, request #, or purpose"
            aria-label="Search requests"
          />
          <Button type="submit" variant="outline" className="shrink-0">
            Search
          </Button>
        </form>
        <SearchableSelect
          className="w-full md:w-55"
          options={[
            { id: "", label: "All branches" },
            ...branches.map((branch) => ({
              id: branch.id,
              label: `${branch.name} (${branch.sapCode})`,
            })),
          ]}
          value={branchId}
          onChange={onBranch}
          placeholder="All branches"
          searchPlaceholder="Search branches…"
          emptyMessage="No branches found."
        />
      </div>
      <div className="flex w-full min-w-0 flex-wrap gap-2" role="group" aria-label="Request stage">
        {monthlySirStageFilters().map((value) => {
          const count = monthlySirStageCount(value, summary);
          const selected = value === stage;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={selected}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                selected
                  ? "border-emerald-600 bg-emerald-600 text-white"
                  : "border-border bg-background text-foreground hover:bg-muted",
              )}
              onClick={() => {
                if (value !== stage) onStage(value);
              }}
            >
              {MONTHLY_SIR_STAGE_FILTER_LABELS[value]}
              {count != null ? <span className="tabular-nums">{count}</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
