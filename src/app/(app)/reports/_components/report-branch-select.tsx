"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { listReportBranchOptionsAction } from "@/features/reports/actions/reports.actions";

type BranchOption = { id: string; name: string };
type LoadState = "LOADING" | "READY" | "ERROR";

/**
 * Branches in the viewer's report scope, loaded once, with a retry after a failed load.
 * A loader may return extra fields per branch (Sales & Returns adds the dealer).
 */
export function useReportBranchOptions<T extends BranchOption = BranchOption>(
  loadBranches: () => Promise<T[]> = listReportBranchOptionsAction as () => Promise<T[]>,
) {
  const [branches, setBranches] = useState<T[]>([]);
  const [loadState, setLoadState] = useState<LoadState>("LOADING");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadBranches()
      .then((loaded) => {
        if (cancelled) return;
        setBranches(loaded);
        setLoadState("READY");
      })
      .catch(() => {
        if (!cancelled) setLoadState("ERROR");
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, loadBranches]);

  function retry() {
    setLoadState("LOADING");
    setAttempt((current) => current + 1);
  }

  /** The branch's name for filter summaries; "All branches" when none is picked. */
  function branchLabel(branchId: string | undefined): string {
    return branches.find((branch) => branch.id === branchId)?.name ?? "All branches";
  }

  return { branches, loadState, retry, branchLabel };
}

/** Optional single-branch filter; empty means every branch the viewer may see. */
export function ReportBranchSelect({
  id,
  value,
  onChange,
  options,
}: {
  id: string;
  value: string;
  onChange: (branchId: string) => void;
  options: Pick<ReturnType<typeof useReportBranchOptions>, "branches" | "loadState" | "retry">;
}) {
  const ready = options.loadState === "READY";
  return (
    <div className="space-y-2">
      <SearchableSelect
        id={id}
        label="Branch"
        options={options.branches.map((branch) => ({ id: branch.id, label: branch.name }))}
        value={value}
        onChange={onChange}
        placeholder={ready ? "All assigned branches" : "Loading…"}
        searchPlaceholder="Search branch…"
        emptyMessage="No branches in your area."
        allowClear
        disabled={!ready}
      />
      {options.loadState === "ERROR" ? (
        <p className="flex flex-wrap items-center gap-2 text-sm text-destructive" role="alert">
          Branches could not load.
          <Button type="button" variant="outline" size="sm" className="max-sm:h-11" onClick={options.retry}>
            Try again
          </Button>
        </p>
      ) : null}
    </div>
  );
}
