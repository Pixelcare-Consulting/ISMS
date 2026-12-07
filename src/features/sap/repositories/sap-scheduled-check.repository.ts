import type { SapScheduledCheckJob, SapScheduledRunStatus } from "@prisma/client";

import { Prisma } from "@/lib/database/generated/prisma/client";

import {
  SAP_SCHEDULE_DEFAULTS,
  SAP_SCHEDULE_JOBS,
  normalizeDailyTimes,
  type SapScheduleSettings,
} from "@/features/sap/lib/sap-schedule";
import { prisma } from "@/lib/database/client";

/** One job's settings and last run, a row or the defaults when there is none yet. */
export interface SapScheduledCheckView extends SapScheduleSettings {
  job: SapScheduledCheckJob;
  lastStartedAt: Date | null;
  lastFinishedAt: Date | null;
  lastStatus: SapScheduledRunStatus | null;
  lastSummary: string | null;
  continuation: Prisma.JsonValue | null;
  noticeState: Prisma.JsonValue | null;
}

const VIEW_SELECT = {
  job: true,
  enabled: true,
  mode: true,
  intervalMinutes: true,
  dailyTimes: true,
  lastStartedAt: true,
  lastFinishedAt: true,
  lastStatus: true,
  lastSummary: true,
  continuation: true,
  noticeState: true,
} satisfies Prisma.SapScheduledCheckSelect;

function defaultView(job: SapScheduledCheckJob): SapScheduledCheckView {
  return {
    job,
    ...SAP_SCHEDULE_DEFAULTS[job],
    lastStartedAt: null,
    lastFinishedAt: null,
    lastStatus: null,
    lastSummary: null,
    continuation: null,
    noticeState: null,
  };
}

function settingsData(settings: SapScheduleSettings) {
  return {
    enabled: settings.enabled,
    mode: settings.mode,
    intervalMinutes: settings.intervalMinutes,
    dailyTimes: normalizeDailyTimes(settings.dailyTimes),
  };
}

export interface SapScheduledRunFinish {
  status: SapScheduledRunStatus;
  summary: string;
  continuation: Prisma.InputJsonValue | null;
  noticeState: Prisma.InputJsonValue | null;
}

export const sapScheduledCheckRepository = {
  /** Both jobs, in display order, defaults filled in. */
  async list(tenantId: string): Promise<SapScheduledCheckView[]> {
    const rows = await prisma.sapScheduledCheck.findMany({ where: { tenantId }, select: VIEW_SELECT });
    const byJob = new Map(rows.map((row) => [row.job, row]));
    return SAP_SCHEDULE_JOBS.map((job) => byJob.get(job) ?? defaultView(job));
  },

  /** The job's row, created with the defaults the first time the cron looks at it. */
  async ensure(tenantId: string, job: SapScheduledCheckJob): Promise<SapScheduledCheckView> {
    // Read first: the cron asks every minute and the row almost always exists.
    const existing = await prisma.sapScheduledCheck.findUnique({
      where: { tenantId_job: { tenantId, job } },
      select: VIEW_SELECT,
    });
    if (existing) return existing;
    return prisma.sapScheduledCheck.upsert({
      where: { tenantId_job: { tenantId, job } },
      create: { tenantId, job, ...settingsData(SAP_SCHEDULE_DEFAULTS[job]) },
      update: {},
      select: VIEW_SELECT,
    });
  },

  /**
   * Take the job for one run. Matches on the start time the caller saw, so when two ticks
   * overlap only one gets it. False when another tick already did.
   */
  async claim(
    tenantId: string,
    job: SapScheduledCheckJob,
    seenStartedAt: Date | null,
    now: Date,
  ): Promise<boolean> {
    const claimed = await prisma.sapScheduledCheck.updateMany({
      where: { tenantId, job, lastStartedAt: seenStartedAt },
      data: { lastStartedAt: now },
    });
    return claimed.count === 1;
  },

  async finish(tenantId: string, job: SapScheduledCheckJob, result: SapScheduledRunFinish): Promise<void> {
    await prisma.sapScheduledCheck.update({
      where: { tenantId_job: { tenantId, job } },
      data: {
        lastFinishedAt: new Date(),
        lastStatus: result.status,
        // Truncated: SAP errors can carry a whole stack.
        lastSummary: result.summary.slice(0, 1_000),
        continuation: result.continuation ?? Prisma.DbNull,
        noticeState: result.noticeState ?? Prisma.DbNull,
      },
    });
  },

  /** Save a job's settings, audited. A run carrying on is dropped when the job is turned off. */
  async save(
    tenantId: string,
    job: SapScheduledCheckJob,
    settings: SapScheduleSettings,
    userId: string,
  ): Promise<void> {
    const data = { ...settingsData(settings), updatedById: userId };
    await prisma.$transaction(async (tx) => {
      const before = await tx.sapScheduledCheck.findUnique({
        where: { tenantId_job: { tenantId, job } },
        select: { enabled: true, mode: true, intervalMinutes: true, dailyTimes: true },
      });
      const saved = await tx.sapScheduledCheck.upsert({
        where: { tenantId_job: { tenantId, job } },
        create: { tenantId, job, ...data },
        update: { ...data, ...(settings.enabled ? {} : { continuation: Prisma.DbNull }) },
        select: { id: true },
      });
      await tx.auditLog.create({
        data: {
          tenantId,
          userId,
          action: "sap.schedule_updated",
          entityType: "SapScheduledCheck",
          entityId: saved.id,
          metadata: { job, before: { ...(before ?? SAP_SCHEDULE_DEFAULTS[job]) }, after: settingsData(settings) },
        },
      });
    });
  },
};
