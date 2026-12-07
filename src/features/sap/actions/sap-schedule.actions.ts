"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  SAP_INTEGRATION_PAGE_PERMISSIONS,
  SAP_SCHEDULE,
} from "@/features/sap/constants/sap-permissions";
import {
  MAX_DAILY_TIMES,
  MAX_INTERVAL_MINUTES,
  MIN_INTERVAL_MINUTES,
  SAP_SCHEDULE_JOBS,
  SAP_SCHEDULE_MODES,
  formatIntervalMinutes,
  nextScheduledRun,
  normalizeDailyTimes,
} from "@/features/sap/lib/sap-schedule";
import { sapScheduledCheckRepository } from "@/features/sap/repositories/sap-scheduled-check.repository";
import { requireAnyPermission, requirePermission } from "@/lib/auth/permissions";

/** One job as the settings card shows it; dates as ISO strings for the client. */
export interface SapScheduleCardData {
  job: (typeof SAP_SCHEDULE_JOBS)[number];
  enabled: boolean;
  mode: (typeof SAP_SCHEDULE_MODES)[number];
  intervalMinutes: number;
  dailyTimes: number[];
  lastStartedAt: string | null;
  lastFinishedAt: string | null;
  lastStatus: "SUCCESS" | "PARTIAL" | "FAILED" | null;
  lastSummary: string | null;
  nextRunAt: string | null;
  continuing: boolean;
}

export async function getSapSchedulesAction(): Promise<SapScheduleCardData[]> {
  const session = await requireAnyPermission([...SAP_INTEGRATION_PAGE_PERMISSIONS]);
  const rows = await sapScheduledCheckRepository.list(session.user.tenantId);
  const now = new Date();
  return rows.map((row) => {
    const continuing = row.continuation !== null;
    const next = continuing
      ? now
      : nextScheduledRun(row, { lastStartedAt: row.lastStartedAt, lastFinishedAt: row.lastFinishedAt, continuing }, now);
    return {
      job: row.job,
      enabled: row.enabled,
      mode: row.mode,
      intervalMinutes: row.intervalMinutes,
      dailyTimes: normalizeDailyTimes(row.dailyTimes),
      lastStartedAt: row.lastStartedAt?.toISOString() ?? null,
      lastFinishedAt: row.lastFinishedAt?.toISOString() ?? null,
      lastStatus: row.lastStatus,
      lastSummary: row.lastSummary,
      nextRunAt: row.enabled ? (next?.toISOString() ?? null) : null,
      continuing,
    };
  });
}

const saveSchema = z
  .object({
    job: z.enum(SAP_SCHEDULE_JOBS),
    enabled: z.boolean(),
    mode: z.enum(SAP_SCHEDULE_MODES),
    intervalMinutes: z
      .number()
      .int("Enter whole minutes.")
      .min(MIN_INTERVAL_MINUTES, `Run at most every ${formatIntervalMinutes(MIN_INTERVAL_MINUTES)}.`)
      .max(MAX_INTERVAL_MINUTES, `Run at least once every ${formatIntervalMinutes(MAX_INTERVAL_MINUTES)}.`),
    dailyTimes: z
      .array(z.number().int().min(0).max(24 * 60 - 1))
      .max(MAX_DAILY_TIMES, `Set at most ${MAX_DAILY_TIMES} times.`),
  })
  .superRefine((value, ctx) => {
    if (value.mode === "DAILY_TIMES" && normalizeDailyTimes(value.dailyTimes).length === 0) {
      ctx.addIssue({ code: "custom", path: ["dailyTimes"], message: "Add at least one time." });
    }
  });

export async function saveSapScheduleAction(input: unknown): Promise<{ success: true } | { error: string }> {
  const session = await requirePermission(SAP_SCHEDULE);
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid schedule" };

  const { job, ...settings } = parsed.data;
  try {
    await sapScheduledCheckRepository.save(session.user.tenantId, job, settings, session.user.id);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not save the schedule" };
  }
  revalidatePath("/settings/sap-integration");
  return { success: true };
}
