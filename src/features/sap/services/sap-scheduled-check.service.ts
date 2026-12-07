import type { Prisma, SapScheduledCheckJob, SapScheduledRunStatus } from "@prisma/client";

import { scheduledSapActor } from "@/features/logistics/services/posting-support";
import type { PulloutCheckCursor, PulloutCheckPage } from "@/features/logistics/services/pullout-sap-check.runner";
import { checkInTransitPulloutsPage } from "@/features/logistics/services/pullout-sap-check.service";
import { runSapCopyToFollow } from "@/features/logistics/services/sap-copy-to-follow.service";
import { notificationService } from "@/features/notifications/services/notification.service";
import { SAP_SCHEDULE_JOBS, isScheduleDue } from "@/features/sap/lib/sap-schedule";
import {
  SAP_SCHEDULE_NOTICE_TTL_DAYS,
  branchDeliveryOutcome,
  errorOutcome,
  parseNoticeState,
  planSapScheduleNotices,
  pulloutOutcome,
  scDeliveryOutcome,
  scheduledRunStatus,
  scheduledRunSummary,
  type SapScheduleChannelOutcome,
  type SapScheduleNotice,
} from "@/features/sap/lib/sap-schedule-notice";
import { sapScheduledCheckRepository } from "@/features/sap/repositories/sap-scheduled-check.repository";
import { checkInTransitScPulloutsPage } from "@/features/service-center-ops/services/sc-pullout-sap-check.service";
import { checkScOrdersInSap } from "@/features/service-center-ordering/services/sc-order-sap-check.service";
import { logger } from "@/lib/shared/logger";

/**
 * The scheduled Check SAP. The cron calls this every minute per tenant; each job runs only
 * when its schedule in Settings → SAP integration says so. Runs the same checks as the
 * Check SAP buttons, for every branch and service center, with no user on what it writes.
 *
 * Budgets keep one tick (both jobs, one tenant) inside the route's 300 s: deliveries take at
 * most ~60 s plus the SC order batches, and each pull-out ledger stops starting new
 * pull-outs after 75 s. What is left is carried on at the next tick.
 */

const DELIVERY_BUDGET_MS = 60_000;
const PULLOUT_LEDGER_BUDGET_MS = 75_000;

/** Notification limits (`createNotificationSchema`). */
const TITLE_MAX = 200;
const BODY_MAX = 5_000;

export interface SapScheduledJobOutcome {
  job: SapScheduledCheckJob;
  ran: boolean;
  /** Why it did not run. */
  skipped?: "off" | "not_due" | "taken";
  status?: SapScheduledRunStatus;
  summary?: string;
}

interface JobRun {
  outcomes: SapScheduleChannelOutcome[];
  continuation: PulloutContinuation | null;
}

/** Each pull-out ledger's progress in a run that spans several ticks. */
type LedgerProgress = { done: true } | { done: false; after: PulloutCheckCursor | null };

// A type alias, not an interface, so it is assignable to Prisma's JSON input.
type PulloutContinuation = {
  branch: LedgerProgress;
  sc: LedgerProgress;
};

const FRESH_PULLOUT_RUN: PulloutContinuation = {
  branch: { done: false, after: null },
  sc: { done: false, after: null },
};

function parseProgress(value: unknown): LedgerProgress | null {
  if (!value || typeof value !== "object") return null;
  const progress = value as Record<string, unknown>;
  if (progress.done === true) return { done: true };
  const after = progress.after as Record<string, unknown> | null | undefined;
  if (after == null) return { done: false, after: null };
  if (typeof after.createdAt !== "string" || typeof after.id !== "string") return null;
  return { done: false, after: { createdAt: after.createdAt, id: after.id } };
}

/** The stored continuation, or null when there is none or it does not parse (start fresh). */
function parseContinuation(value: Prisma.JsonValue | null): PulloutContinuation | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const branch = parseProgress(value.branch);
  const sc = parseProgress(value.sc);
  return branch && sc ? { branch, sc } : null;
}

async function runDeliveryJob(tenantId: string): Promise<JobRun> {
  const outcomes: SapScheduleChannelOutcome[] = [];
  try {
    outcomes.push(branchDeliveryOutcome(await runSapCopyToFollow(tenantId, { budgetMs: DELIVERY_BUDGET_MS })));
  } catch (error) {
    outcomes.push(errorOutcome("branchDeliveries", error));
  }
  try {
    outcomes.push(scDeliveryOutcome(await checkScOrdersInSap(tenantId, null, null)));
  } catch (error) {
    outcomes.push(errorOutcome("scDeliveries", error));
  }
  return { outcomes, continuation: null };
}

/** One ledger's share of a tick. A ledger that throws is done for this run, not retried every tick. */
async function runPulloutLedger(
  channel: "branchPullouts" | "scPullouts",
  progress: LedgerProgress,
  check: (options: { after: PulloutCheckCursor | null; budgetMs: number }) => Promise<PulloutCheckPage>,
): Promise<{ progress: LedgerProgress; outcome: SapScheduleChannelOutcome | null }> {
  if (progress.done) return { progress, outcome: null };
  try {
    const page = await check({ after: progress.after, budgetMs: PULLOUT_LEDGER_BUDGET_MS });
    return {
      progress: page.finished ? { done: true } : { done: false, after: page.resumeAfter },
      outcome: pulloutOutcome(channel, page.result),
    };
  } catch (error) {
    return { progress: { done: true }, outcome: errorOutcome(channel, error) };
  }
}

async function runPulloutJob(tenantId: string, resume: PulloutContinuation | null): Promise<JobRun> {
  const actor = scheduledSapActor(tenantId);
  const start = resume ?? FRESH_PULLOUT_RUN;
  const branch = await runPulloutLedger("branchPullouts", start.branch, (options) =>
    checkInTransitPulloutsPage(actor, options),
  );
  // Service centers wait until branches are through, so one tick stays inside its budget.
  const sc = branch.progress.done
    ? await runPulloutLedger("scPullouts", start.sc, (options) => checkInTransitScPulloutsPage(actor, options))
    : { progress: start.sc, outcome: null };

  const outcomes = [branch.outcome, sc.outcome].filter((o): o is SapScheduleChannelOutcome => o !== null);
  const finished = branch.progress.done && sc.progress.done;
  return { outcomes, continuation: finished ? null : { branch: branch.progress, sc: sc.progress } };
}

async function publishNotices(tenantId: string, notices: readonly SapScheduleNotice[]): Promise<void> {
  const expiresAt = new Date(Date.now() + SAP_SCHEDULE_NOTICE_TTL_DAYS * 24 * 60 * 60_000);
  for (const notice of notices) {
    try {
      await notificationService.createNotification({
        tenantId,
        actorUserId: null,
        data: {
          audience: "PERMISSION",
          permissionKey: notice.permission,
          type: notice.type,
          title: notice.title.slice(0, TITLE_MAX),
          body: notice.body.slice(0, BODY_MAX),
          href: notice.href,
          expiresAt,
        },
      });
    } catch (error) {
      // The run's work is saved; a lost notification must not fail it.
      logger.warn(
        { tenantId, channel: notice.channel, err: error instanceof Error ? error.message : error },
        "sap scheduled check: notification not created",
      );
    }
  }
}

async function runJobIfDue(tenantId: string, job: SapScheduledCheckJob, now: Date): Promise<SapScheduledJobOutcome> {
  const row = await sapScheduledCheckRepository.ensure(tenantId, job);
  if (!row.enabled) return { job, ran: false, skipped: "off" };

  const continuation = job === "PULLOUT" ? parseContinuation(row.continuation) : null;
  const state = { lastStartedAt: row.lastStartedAt, lastFinishedAt: row.lastFinishedAt, continuing: continuation !== null };
  if (!isScheduleDue(row, state, now)) return { job, ran: false, skipped: "not_due" };
  if (!(await sapScheduledCheckRepository.claim(tenantId, job, row.lastStartedAt, now))) {
    return { job, ran: false, skipped: "taken" };
  }

  const previousNotices = parseNoticeState(row.noticeState);
  let run: JobRun;
  try {
    run = job === "DELIVERY" ? await runDeliveryJob(tenantId) : await runPulloutJob(tenantId, continuation);
  } catch (error) {
    // Each part catches its own SAP errors, so this is ISMS itself (database, code).
    const message = error instanceof Error ? error.message : "Unknown error";
    logger.error({ tenantId, job, err: message }, "sap scheduled check failed");
    await sapScheduledCheckRepository.finish(tenantId, job, {
      status: "FAILED",
      summary: `The check stopped: ${message}`,
      continuation: null,
      noticeState: previousNotices,
    });
    return { job, ran: true, status: "FAILED", summary: message };
  }

  const continuing = run.continuation !== null;
  const status = scheduledRunStatus(run.outcomes, continuing);
  const summary = scheduledRunSummary(run.outcomes, continuing);
  const { notices, state: noticeState } = planSapScheduleNotices(run.outcomes, previousNotices);
  await sapScheduledCheckRepository.finish(tenantId, job, {
    status,
    summary,
    continuation: run.continuation,
    noticeState,
  });
  await publishNotices(tenantId, notices);
  return { job, ran: true, status, summary };
}

/** Runs every job that is due for this tenant, deliveries first. */
export async function runDueSapScheduledChecks(
  tenantId: string,
  now: Date = new Date(),
): Promise<SapScheduledJobOutcome[]> {
  const outcomes: SapScheduledJobOutcome[] = [];
  for (const job of SAP_SCHEDULE_JOBS) {
    try {
      outcomes.push(await runJobIfDue(tenantId, job, now));
    } catch (error) {
      // One job's database trouble must not stop the other.
      const message = error instanceof Error ? error.message : "Unknown error";
      logger.error({ tenantId, job, err: message }, "sap scheduled check: job not run");
      outcomes.push({ job, ran: false, status: "FAILED", summary: message });
    }
  }
  return outcomes;
}
