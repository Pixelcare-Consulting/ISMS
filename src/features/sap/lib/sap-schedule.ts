/**
 * Scheduled SAP checks: when the cron runs Check SAP on its own for deliveries and pull-outs.
 * Client-safe (no Prisma runtime): the settings form uses the same defaults, limits and
 * labels the cron uses to decide what is due. Times are Asia/Manila, which has no DST.
 */

import type { SapScheduleMode, SapScheduledCheckJob, SapScheduledRunStatus } from "@prisma/client";

export const SAP_SCHEDULE_JOBS = ["DELIVERY", "PULLOUT"] as const satisfies readonly SapScheduledCheckJob[];
export const SAP_SCHEDULE_MODES = ["INTERVAL", "DAILY_TIMES"] as const satisfies readonly SapScheduleMode[];

/** Below this SAP is asked too often for no gain; the cron ticks once a minute anyway. */
export const MIN_INTERVAL_MINUTES = 5;
/** One day: anything longer is better expressed as a time of day. */
export const MAX_INTERVAL_MINUTES = 24 * 60;
export const MAX_DAILY_TIMES = 12;

/**
 * A daily time still runs when the tick lands this late after it (ticks drift, the app
 * restarts). Later than this the slot counts as missed and is skipped, not caught up.
 */
export const DAILY_SLOT_GRACE_MINUTES = 15;

/**
 * Ticks are a minute apart and a run takes a few seconds, so an exact interval comparison
 * would slip one tick every time. This much early still counts as due.
 */
const INTERVAL_EARLY_TOLERANCE_MS = 30_000;

/** A claim older than this with no finish is a run that died (restart); it may be retaken. */
export const STALE_RUN_MS = 15 * 60_000;

const MANILA_OFFSET_MS = 8 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

export interface SapScheduleSettings {
  enabled: boolean;
  mode: SapScheduleMode;
  intervalMinutes: number;
  /** Minutes from midnight, Asia/Manila; sorted and unique. */
  dailyTimes: number[];
}

export const SAP_SCHEDULE_DEFAULTS: Record<SapScheduledCheckJob, SapScheduleSettings> = {
  DELIVERY: { enabled: true, mode: "INTERVAL", intervalMinutes: 10, dailyTimes: [10 * 60, 22 * 60] },
  PULLOUT: { enabled: true, mode: "DAILY_TIMES", intervalMinutes: 12 * 60, dailyTimes: [10 * 60, 22 * 60] },
};

export const SAP_SCHEDULE_JOB_LABELS: Record<SapScheduledCheckJob, string> = {
  DELIVERY: "Deliveries",
  PULLOUT: "Pull-outs",
};

export const SAP_SCHEDULE_JOB_DESCRIPTIONS: Record<SapScheduledCheckJob, string> = {
  DELIVERY:
    "Brings in the ITs and DRs SAP users made with Copy To from approved branch orders, Sales Orders made in SAP, and DRs from service center Sales Orders.",
  PULLOUT:
    "Checks every In transit branch and service center pull-out for the IT or Return that carries its pull-out number, and follows redelivery DRs.",
};

export const SAP_SCHEDULE_MODE_LABELS: Record<SapScheduleMode, string> = {
  INTERVAL: "Every",
  DAILY_TIMES: "At set times",
};

export const SAP_RUN_STATUS_LABELS: Record<SapScheduledRunStatus, string> = {
  SUCCESS: "Success",
  PARTIAL: "Partly done",
  FAILED: "Failed",
};

/** Sorted, unique, in range: how daily times are stored and compared. */
export function normalizeDailyTimes(times: readonly number[]): number[] {
  return [...new Set(times.filter((t) => Number.isInteger(t) && t >= 0 && t < 24 * 60))].sort((a, b) => a - b);
}

/** Midnight Asia/Manila of the day `now` falls on, as a UTC instant. */
function manilaMidnight(now: Date): number {
  const local = now.getTime() + MANILA_OFFSET_MS;
  return local - (((local % DAY_MS) + DAY_MS) % DAY_MS) - MANILA_OFFSET_MS;
}

/** The latest daily slot at or before `now` (today's or yesterday's), or null with none set. */
export function latestDailySlot(dailyTimes: readonly number[], now: Date): Date | null {
  const times = normalizeDailyTimes(dailyTimes);
  if (times.length === 0) return null;
  const midnight = manilaMidnight(now);
  for (const day of [midnight, midnight - DAY_MS]) {
    for (let i = times.length - 1; i >= 0; i -= 1) {
      const slot = day + times[i]! * 60_000;
      if (slot <= now.getTime()) return new Date(slot);
    }
  }
  return null;
}

/** The next daily slot after `now`, for "Next run" in settings. */
export function nextDailySlot(dailyTimes: readonly number[], now: Date): Date | null {
  const times = normalizeDailyTimes(dailyTimes);
  if (times.length === 0) return null;
  const midnight = manilaMidnight(now);
  for (const day of [midnight, midnight + DAY_MS]) {
    for (const time of times) {
      const slot = day + time * 60_000;
      if (slot > now.getTime()) return new Date(slot);
    }
  }
  return null;
}

export interface SapScheduleRunState {
  lastStartedAt: Date | null;
  lastFinishedAt: Date | null;
  /** A pull-out run ran out of time and carries on at the next tick. */
  continuing: boolean;
}

/** Claimed and not finished, and not so old that the run must have died. */
export function isRunInProgress(state: SapScheduleRunState, now: Date): boolean {
  if (!state.lastStartedAt) return false;
  if (state.lastFinishedAt && state.lastFinishedAt >= state.lastStartedAt) return false;
  return now.getTime() - state.lastStartedAt.getTime() < STALE_RUN_MS;
}

/** Whether a tick at `now` should run this job. */
export function isScheduleDue(settings: SapScheduleSettings, state: SapScheduleRunState, now: Date): boolean {
  if (!settings.enabled || isRunInProgress(state, now)) return false;
  if (state.continuing) return true;

  if (settings.mode === "INTERVAL") {
    if (!state.lastStartedAt) return true;
    const elapsed = now.getTime() - state.lastStartedAt.getTime();
    return elapsed >= settings.intervalMinutes * 60_000 - INTERVAL_EARLY_TOLERANCE_MS;
  }

  const slot = latestDailySlot(settings.dailyTimes, now);
  if (!slot) return false;
  if (now.getTime() - slot.getTime() > DAILY_SLOT_GRACE_MINUTES * 60_000) return false;
  return !state.lastStartedAt || state.lastStartedAt < slot;
}

/** When the next run is expected, for settings; null when off. */
export function nextScheduledRun(settings: SapScheduleSettings, state: SapScheduleRunState, now: Date): Date | null {
  if (!settings.enabled) return null;
  if (settings.mode === "DAILY_TIMES") return nextDailySlot(settings.dailyTimes, now);
  if (!state.lastStartedAt) return now;
  const next = state.lastStartedAt.getTime() + settings.intervalMinutes * 60_000;
  return new Date(Math.max(next, now.getTime()));
}

/** 600 → "10:00 AM". */
export function formatScheduleTime(minutes: number): string {
  const h24 = Math.floor(minutes / 60);
  const m = minutes % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${h24 >= 12 ? "PM" : "AM"}`;
}

/** 90 → "1 hr 30 min", 10 → "10 min". */
export function formatIntervalMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

/** One line for the settings card, e.g. "Every 10 min" or "At 10:00 AM and 10:00 PM". */
export function describeSchedule(settings: SapScheduleSettings): string {
  if (!settings.enabled) return "Off";
  if (settings.mode === "INTERVAL") return `Every ${formatIntervalMinutes(settings.intervalMinutes)}`;
  const times = normalizeDailyTimes(settings.dailyTimes).map(formatScheduleTime);
  if (times.length === 0) return "No times set";
  if (times.length === 1) return `At ${times[0]}`;
  return `At ${times.slice(0, -1).join(", ")} and ${times.at(-1)}`;
}

const scheduleDateTimeFormat = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  dateStyle: "medium",
  timeStyle: "short",
});

/** Last / next run in settings, always in Manila time like the schedule itself. */
export function formatScheduleDateTime(value: Date | string | null): string {
  if (!value) return "Not yet";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "Not yet" : scheduleDateTimeFormat.format(date);
}

/** Success is green, Failed red, Partly done amber. */
export function sapRunStatusClassName(status: SapScheduledRunStatus): string {
  switch (status) {
    case "SUCCESS":
      return "border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
    case "PARTIAL":
      return "border-amber-600/30 bg-amber-500/10 text-amber-800 dark:text-amber-300";
    case "FAILED":
      return "border-destructive/40 bg-destructive/10 text-destructive";
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}
