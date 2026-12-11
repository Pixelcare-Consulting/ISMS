"use client";

import { useEffect, useMemo } from "react";

import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { dropsPerMonthForFrequency } from "@/features/demand-planning/engine/demand-planning.constants";
import { displayPeriodLabel } from "@/features/demand-planning/lib/planning-period-dates";
import type {
  DemandPlanningWizardBranch,
  DemandPlanningWizardDealer,
  DemandPlanningWizardPeriod,
} from "@/features/demand-planning/types/run.types";
import {
  FREQUENCY_LABELS,
  type DeliveryFrequencyValue,
} from "@/features/frequency-codes/constants";
import {
  dropsPerMonthForOrderingSchedule,
  orderingScheduleCadenceOptions,
  selectBranchesForOrderingSchedule,
  type OrderingScheduleCadenceOption,
} from "@/features/orders/utils/ordering-schedule";
import { cn } from "@/utils/cn";

import { WizardField, WizardFieldGrid } from "./demand-planning-wizard-field";
import { WizardBranchPicker, WizardDealerPicker } from "./wizard-scope-pickers";

export function WizardStepScope({
  periods,
  dealers,
  branches,
  periodId,
  name,
  dealerIds,
  branchIds,
  frequencyOverride,
  scheduleTag,
  historyFrom,
  historyTo,
  branchCaption,
  onPeriodId,
  onName,
  onDealerIds,
  onBranchIds,
  onFrequencyOverride,
  onScheduleTag,
  onHistoryFrom,
  onHistoryTo,
}: {
  periods: DemandPlanningWizardPeriod[];
  dealers: DemandPlanningWizardDealer[];
  branches: DemandPlanningWizardBranch[];
  periodId: string;
  name: string;
  dealerIds: string[];
  branchIds: string[];
  frequencyOverride: number | null;
  scheduleTag: string;
  historyFrom: string;
  historyTo: string;
  branchCaption?: string;
  onPeriodId: (value: string) => void;
  onName: (value: string) => void;
  onDealerIds: (value: string[]) => void;
  onBranchIds: (value: string[]) => void;
  onFrequencyOverride: (value: number | null) => void;
  onScheduleTag: (value: string) => void;
  onHistoryFrom: (value: string) => void;
  onHistoryTo: (value: string) => void;
}) {
  const dealerBranches = useMemo(
    () =>
      selectBranchesForOrderingSchedule(branches, {
        dealerIds,
        scheduleTag: "",
      }),
    [branches, dealerIds],
  );
  const scheduleOptions = useMemo(
    () => orderingScheduleCadenceOptions(dealerBranches),
    [dealerBranches],
  );
  const selectedSchedule = scheduleTag
    ? (scheduleOptions.find((option) => option.tag === scheduleTag) ?? null)
    : null;
  const lockedDrops = selectedSchedule?.frequency
    ? dropsPerMonthForFrequency(selectedSchedule.frequency)
    : null;
  const scopedBranches = useMemo(
    () =>
      selectBranchesForOrderingSchedule(branches, {
        dealerIds,
        scheduleTag,
      }),
    [branches, dealerIds, scheduleTag],
  );

  function publishSchedule(
    nextTag: string,
    source: DemandPlanningWizardBranch[],
  ) {
    onScheduleTag(nextTag);
    onFrequencyOverride(dropsPerMonthForOrderingSchedule(source, nextTag));
  }

  function commitScope(nextDealerIds: string[], tag: string) {
    const nextDealerBranches = selectBranchesForOrderingSchedule(branches, {
      dealerIds: nextDealerIds,
      scheduleTag: "",
    });
    const nextTag = orderingScheduleCadenceOptions(nextDealerBranches).some(
      (option) => option.tag === tag,
    )
      ? tag
      : "";
    if (nextTag !== scheduleTag) publishSchedule(nextTag, nextDealerBranches);
    onBranchIds(
      selectBranchesForOrderingSchedule(branches, {
        dealerIds: nextDealerIds,
        scheduleTag: nextTag,
      }).map((branch) => branch.id),
    );
  }

  function filterBranchesToDealers(nextDealerIds: string[]) {
    commitScope(nextDealerIds, scheduleTag);
  }

  function handleScheduleTag(next: string) {
    publishSchedule(next, dealerBranches);
    onBranchIds(
      selectBranchesForOrderingSchedule(branches, {
        dealerIds,
        scheduleTag: next,
      }).map((branch) => branch.id),
    );
  }

  useEffect(() => {
    if (!scheduleTag) return;
    onFrequencyOverride(dropsPerMonthForOrderingSchedule(dealerBranches, scheduleTag));
  }, [scheduleTag, dealerBranches, onFrequencyOverride]);

  return (
    <WizardFieldGrid>
      <WizardField label="Run name" htmlFor="run-name">
        <Input
          id="run-name"
          value={name}
          onChange={(event) => onName(event.target.value)}
          placeholder="December national plan"
          maxLength={120}
        />
      </WizardField>

      <WizardField label="Sales period">
        <SearchableSelect
          options={periods.map((period) => {
            const label = displayPeriodLabel(period.label);
            return {
              id: period.id,
              label: period.isActive ? `${label} (active)` : label,
            };
          })}
          value={periodId}
          onChange={onPeriodId}
          placeholder={periods.length === 0 ? "No periods yet" : "Select period…"}
          searchPlaceholder="Search periods…"
          emptyMessage="Import an SFE forecast in Settings to create a period."
        />
      </WizardField>

      <div className="sm:col-span-2 xl:col-span-2 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <WizardField
          label="Date from"
          htmlFor="history-from"
          hint="Sales history used for the average (excludes the planning month when left at default)"
        >
          <Input
            id="history-from"
            type="date"
            value={historyFrom}
            onChange={(event) => onHistoryFrom(event.target.value)}
          />
        </WizardField>

        <WizardField label="Date to" htmlFor="history-to">
          <Input
            id="history-to"
            type="date"
            value={historyTo}
            onChange={(event) => onHistoryTo(event.target.value)}
          />
        </WizardField>
      </div>

      <WizardField label="Dealers in scope" className="sm:col-span-2 xl:col-span-3">
        <WizardDealerPicker
          dealers={dealers}
          dealerIds={dealerIds}
          onDealerIds={onDealerIds}
          onFilterBranches={filterBranchesToDealers}
        />
      </WizardField>

      <WizardField
        label="Ordering schedule"
        hint="Blank includes every branch of the selected dealers."
        className="sm:col-span-2 xl:col-span-3"
      >
        <SearchableSelect
          options={scheduleOptions.map((option) => ({ id: option.tag, label: option.tag }))}
          value={scheduleTag}
          onChange={handleScheduleTag}
          allowClear
          placeholder="All schedules"
          searchPlaceholder="Search schedules…"
          emptyMessage="No schedules for the selected dealers."
          ariaLabel="Ordering schedule"
        />
      </WizardField>

      <WizardField
        label="Branches in scope"
        hint={branchCaption}
        className="sm:col-span-2 xl:col-span-3"
      >
        <WizardBranchPicker
          branches={scopedBranches}
          branchIds={branchIds}
          onBranchIds={onBranchIds}
        />
      </WizardField>

      <WizardField
        label="Delivery frequency / month"
        htmlFor="frequency-override"
        hint={
          lockedDrops != null && selectedSchedule
            ? scheduleFrequencyHint(selectedSchedule)
            : "Blank uses each branch schedule. Filled value overrides the run."
        }
      >
        <Input
          id="frequency-override"
          type="number"
          min={1}
          step={0.5}
          readOnly={lockedDrops != null}
          aria-readonly={lockedDrops != null}
          placeholder="Each branch schedule"
          className={cn(lockedDrops != null && "bg-muted/40")}
          value={lockedDrops ?? frequencyOverride ?? ""}
          onChange={(event) => {
            if (lockedDrops != null) return;
            const raw = event.target.value;
            if (!raw) {
              onFrequencyOverride(null);
              return;
            }
            const next = Number(raw);
            onFrequencyOverride(Number.isFinite(next) && next > 0 ? next : null);
          }}
        />
      </WizardField>
    </WizardFieldGrid>
  );
}

function scheduleFrequencyHint(option: OrderingScheduleCadenceOption): string {
  const frequency = option.frequency ?? "";
  const cadence =
    frequency in FREQUENCY_LABELS
      ? FREQUENCY_LABELS[frequency as DeliveryFrequencyValue].toLowerCase()
      : frequency.replaceAll("_", " ");
  return `Taken from ${option.frequencyCode}, ${cadence}.`;
}
