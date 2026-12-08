"use client";

import { useCallback } from "react";

import { TableDateRangeFilter } from "@/components/data-table/table-date-range-filter";
import { useUrlFilterParams } from "@/components/data-table/use-url-filter-params";
import { SearchableSelect } from "@/components/ui/searchable-select";
import type { SalesListFilters } from "@/features/sales/utils/sales-list-filters";
import type { DateRangeFilter } from "@/utils/date-range-filter";

interface SalesTableFiltersProps {
  /** Applied filters, parsed from the address bar. */
  filters: SalesListFilters;
  /** Branch choices; null hides the Branch filter (Service Center tab). */
  branches: ReadonlyArray<{ id: string; name: string }> | null;
}

/**
 * Transaction date and branch filters in the Sales table toolbar. They narrow the cards
 * and the table together; status, search, sort, and page size are kept.
 */
export function SalesTableFilters({ filters, branches }: SalesTableFiltersProps) {
  const { apply, pending } = useUrlFilterParams();
  const showBranch = branches != null && branches.length > 1;
  const applyDates = useCallback(
    (range: DateRangeFilter) => apply({ from: range.from, to: range.to }),
    [apply],
  );

  return (
    <div
      className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-2 sm:w-auto sm:max-w-none"
      aria-busy={pending}
    >
      <TableDateRangeFilter
        label="Date"
        idPrefix="sales-date"
        value={{ from: filters.from, to: filters.to }}
        onChange={applyDates}
        disabled={pending}
      />
      {showBranch ? (
        <SearchableSelect
          id="sales-branch-filter"
          ariaLabel="Branch"
          options={branches.map((branch) => ({ id: branch.id, label: branch.name }))}
          value={filters.branch ?? ""}
          onChange={(branch) => apply({ branch: branch || undefined })}
          placeholder="All branches"
          searchPlaceholder="Search branch…"
          emptyMessage="No branches in your area."
          allowClear
          disabled={pending}
          side="top"
          align="end"
          className="w-full min-w-0 max-w-full sm:w-48 sm:max-w-none sm:flex-none"
        />
      ) : null}
    </div>
  );
}
