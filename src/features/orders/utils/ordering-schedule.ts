import { dropsPerMonthForFrequency } from "@/features/demand-planning/engine/demand-planning.constants";
import { WEEKDAY_LABELS } from "@/features/orders/utils/order-window";

/** En dash between the frequency code and the delivery weekday, as in F4–Monday. */
export const ORDERING_SCHEDULE_SEPARATOR = "\u2013";

export type OrderingScheduleSource = {
  frequencyCode: string | null;
  deliveryDays: readonly number[];
};

export type OrderingScheduleBranch = OrderingScheduleSource & {
  id: string;
  dealerId: string | null;
};

/** Branch schedule plus the cadence stored on its frequency code record. */
export type OrderingScheduleCadenceBranch = OrderingScheduleSource & {
  frequency: string | null;
};

export type OrderingScheduleCadenceOption = {
  tag: string;
  frequencyCode: string;
  /**
   * DeliveryFrequency from the frequency code record.
   * Null when branches on this tag do not share one cadence.
   */
  frequency: string | null;
};

function weekdayLabel(day: number): (typeof WEEKDAY_LABELS)[number] | null {
  if (!Number.isInteger(day) || day < 0 || day >= WEEKDAY_LABELS.length) return null;
  return WEEKDAY_LABELS[day] ?? null;
}

/**
 * Tags for one delivery schedule. Each delivery weekday is its own tag.
 * A missing schedule, a blank code, or no delivery days yields none.
 */
export function orderingScheduleTags(
  schedule: OrderingScheduleSource | null | undefined,
): string[] {
  if (!schedule) return [];
  const code = schedule.frequencyCode?.trim() ?? "";
  if (!code) return [];

  const days = [...new Set(schedule.deliveryDays)]
    .filter((day) => weekdayLabel(day) !== null)
    .sort((left, right) => left - right);

  return days.map((day) => {
    const label = weekdayLabel(day);
    if (!label) return "";
    return `${code}${ORDERING_SCHEDULE_SEPARATOR}${label}`;
  }).filter((tag) => tag.length > 0);
}

/** Distinct tags across branches, in weekday order within each code. */
export function orderingScheduleTagOptions(
  branches: readonly OrderingScheduleSource[],
): string[] {
  const tags = new Set<string>();
  for (const branch of branches) {
    for (const tag of orderingScheduleTags(branch)) tags.add(tag);
  }
  return [...tags].sort((left, right) => left.localeCompare(right, "en"));
}

/**
 * Schedule choices with the frequency code's cadence attached.
 * The tag alone (F4–Tuesday) does not say how often that code delivers.
 * Branches that share a tag share one code; if their code records disagree,
 * `frequency` is null so callers do not invent a cadence from the label or weekday count.
 */
export function orderingScheduleCadenceOptions(
  branches: readonly OrderingScheduleCadenceBranch[],
): OrderingScheduleCadenceOption[] {
  const byTag = new Map<string, { frequencyCode: string; frequencies: Set<string> }>();

  for (const branch of branches) {
    const tags = orderingScheduleTags(branch);
    if (tags.length === 0) continue;
    const frequencyCode = branch.frequencyCode?.trim() ?? "";
    if (!frequencyCode) continue;
    const frequency = branch.frequency?.trim() ?? "";

    for (const tag of tags) {
      const current = byTag.get(tag) ?? {
        frequencyCode,
        frequencies: new Set<string>(),
      };
      if (frequency) current.frequencies.add(frequency);
      byTag.set(tag, current);
    }
  }

  return [...byTag.entries()]
    .sort((left, right) => left[0].localeCompare(right[0], "en"))
    .map(([tag, value]) => ({
      tag,
      frequencyCode: value.frequencyCode,
      frequency: value.frequencies.size === 1 ? ([...value.frequencies][0] ?? null) : null,
    }));
}

/**
 * Drops per month for a selected ordering schedule.
 * A blank tag (all schedules) is null. Otherwise the number is
 * `dropsPerMonthForFrequency` of that frequency code's cadence.
 */
export function dropsPerMonthForOrderingSchedule(
  branches: readonly OrderingScheduleCadenceBranch[],
  scheduleTag: string,
): number | null {
  const tag = scheduleTag.trim();
  if (!tag) return null;
  const option = orderingScheduleCadenceOptions(branches).find((item) => item.tag === tag);
  if (!option?.frequency) return null;
  return dropsPerMonthForFrequency(option.frequency);
}

/**
 * Branches in scope for an ordering-schedule picker.
 * `dealerIds: null` keeps every dealer (Suggested orders).
 * An empty dealer list keeps none (Supply Planning before dealers are chosen).
 * A blank schedule tag keeps the dealer selection unchanged.
 */
export function selectBranchesForOrderingSchedule<T extends OrderingScheduleBranch>(
  branches: readonly T[],
  input: { dealerIds: readonly string[] | null; scheduleTag: string },
): T[] {
  const tag = input.scheduleTag.trim();
  const dealerFilter = input.dealerIds === null ? null : new Set(input.dealerIds);

  return branches.filter((branch) => {
    if (dealerFilter) {
      if (!branch.dealerId || !dealerFilter.has(branch.dealerId)) return false;
    }
    if (!tag) return true;
    return orderingScheduleTags(branch).includes(tag);
  });
}
