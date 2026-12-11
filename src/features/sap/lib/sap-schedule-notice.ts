import { createHash } from "node:crypto";

import type { Prisma, SapScheduledRunStatus } from "@prisma/client";

import {
  LOGISTICS_DELIVERY_DISPATCH,
  PULLOUTS_MANAGE,
} from "@/features/logistics/constants/logistics-permissions";
import {
  summarizePulloutSapCheckAll,
  type PulloutSapCheckAllResult,
} from "@/features/logistics/lib/pullout-sap-check-all";
import { ERROR_NOTIFICATION_SUFFIX } from "@/features/notifications/lib/notification-severity";
import { summarizeSapCheck, type SapCheckResult } from "@/features/logistics/lib/sap-check-summary";
import { SC_LOGISTICS_MANAGE } from "@/features/service-center-ops/constants/sc-permissions";
import {
  summarizeScOrderSapCheck,
  type ScOrderSapCheckResult,
} from "@/features/service-center-ordering/lib/sc-order-sap-check";

/**
 * What a scheduled SAP check tells people. Pure, so the rules are unit tested: each part of
 * a run (branch / service center, deliveries / pull-outs) is one channel with its own
 * audience. A channel notifies when SAP brought something new, or when its problems differ
 * from the ones last notified, so a problem that stays is told once, not every 10 minutes.
 */

export type SapScheduleChannel = "branchDeliveries" | "scDeliveries" | "branchPullouts" | "scPullouts";

export const SAP_SCHEDULE_CHANNELS: Record<
  SapScheduleChannel,
  { label: string; permission: string; href: string }
> = {
  branchDeliveries: {
    label: "Branch deliveries",
    permission: LOGISTICS_DELIVERY_DISPATCH,
    href: "/logistics/deliveries",
  },
  scDeliveries: {
    label: "Service center deliveries",
    permission: SC_LOGISTICS_MANAGE,
    href: "/service-centers/deliveries",
  },
  branchPullouts: { label: "Branch pull-outs", permission: PULLOUTS_MANAGE, href: "/logistics/pickups" },
  scPullouts: { label: "Service center pull-outs", permission: SC_LOGISTICS_MANAGE, href: "/service-centers/pullouts" },
};

/** Notification `type`; one per channel so the inbox can tell them apart. */
export const SAP_SCHEDULE_NOTIFICATION_PREFIX = "sap-schedule:";

/** Scheduled-check notifications drop out of the inbox after this. */
export const SAP_SCHEDULE_NOTICE_TTL_DAYS = 7;

const SCHEDULED_NOTE = "Found by the scheduled SAP check.";

export interface SapScheduleChannelOutcome {
  channel: SapScheduleChannel;
  /** SAP brought something new into ISMS. */
  found: boolean;
  /** Lines a person should look at; told once until they change. */
  problems: string[];
  /** Something went wrong or was left out (drives the Partly done status). */
  warning: boolean;
  /** This part of the run threw before it could check anything. */
  error: boolean;
  title: string;
  description?: string;
}

export function branchDeliveryOutcome(result: SapCheckResult): SapScheduleChannelOutcome {
  const summary = summarizeSapCheck(result);
  return {
    channel: "branchDeliveries",
    found: result.applied > 0 || result.importedOrders > 0,
    // Documents that could not be added already have their own notification (Copy To attention).
    problems: result.soImportError ? [`Could not read Sales Orders from SAP: ${result.soImportError}`] : [],
    // Not the summary's tone: "Sales Order import is off" is a setting, not a problem.
    warning: result.failed + result.flagged + result.skippedOrders > 0 || result.soImportError !== null,
    error: false,
    title: summary.title,
    description: summary.description,
  };
}

export function scDeliveryOutcome(result: ScOrderSapCheckResult): SapScheduleChannelOutcome {
  const summary = summarizeScOrderSapCheck(result);
  return {
    channel: "scDeliveries",
    found: result.deliveriesCreated > 0,
    problems: result.problems,
    warning: result.problems.length > 0,
    error: false,
    title: summary.title,
    description: summary.description,
  };
}

export function pulloutOutcome(
  channel: "branchPullouts" | "scPullouts",
  result: PulloutSapCheckAllResult,
): SapScheduleChannelOutcome {
  // A scheduled run carries on by itself, so drop the "run Check SAP again" hint.
  const summary = summarizePulloutSapCheckAll({ ...result, total: result.checked || result.total });
  const problems = [...result.failures, ...result.notes];
  return {
    channel,
    found: result.pulledOutUnits > 0 || result.redeliveries > 0,
    problems,
    warning: result.failures.length > 0,
    error: false,
    title: summary.title,
    description: summary.description,
  };
}

export function errorOutcome(channel: SapScheduleChannel, error: unknown): SapScheduleChannelOutcome {
  const message = error instanceof Error ? error.message : "Unknown error";
  return {
    channel,
    found: false,
    problems: [`Could not check SAP: ${message}`],
    warning: true,
    error: true,
    title: "Could not check SAP",
    description: message,
  };
}

export function scheduledRunStatus(
  outcomes: readonly SapScheduleChannelOutcome[],
  continuing: boolean,
): SapScheduledRunStatus {
  if (outcomes.length > 0 && outcomes.every((outcome) => outcome.error)) return "FAILED";
  if (continuing || outcomes.some((outcome) => outcome.warning)) return "PARTIAL";
  return "SUCCESS";
}

/** The "Last run" line in settings. */
export function scheduledRunSummary(outcomes: readonly SapScheduleChannelOutcome[], continuing: boolean): string {
  const parts = outcomes.map((outcome) => `${SAP_SCHEDULE_CHANNELS[outcome.channel].label}: ${outcome.title}.`);
  if (continuing) parts.push("More pull-outs are checked on the next run.");
  return parts.join(" ") || "Nothing to check.";
}

/** Fingerprint per channel of the problems last notified. */
export type SapScheduleNoticeState = Partial<Record<SapScheduleChannel, string | null>>;

export function parseNoticeState(value: Prisma.JsonValue | null): SapScheduleNoticeState {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const state: SapScheduleNoticeState = {};
  for (const channel of Object.keys(SAP_SCHEDULE_CHANNELS) as SapScheduleChannel[]) {
    const fingerprint = (value as Record<string, unknown>)[channel];
    if (typeof fingerprint === "string") state[channel] = fingerprint;
  }
  return state;
}

function problemsFingerprint(problems: readonly string[]): string | null {
  if (problems.length === 0) return null;
  return createHash("sha256").update([...problems].sort().join("\n")).digest("hex");
}

export interface SapScheduleNotice {
  channel: SapScheduleChannel;
  permission: string;
  type: string;
  title: string;
  body: string;
  href: string;
}

/** Which channels notify this run, and the state to remember for the next one. */
export function planSapScheduleNotices(
  outcomes: readonly SapScheduleChannelOutcome[],
  previous: SapScheduleNoticeState,
): { notices: SapScheduleNotice[]; state: SapScheduleNoticeState } {
  const state: SapScheduleNoticeState = { ...previous };
  const notices: SapScheduleNotice[] = [];
  for (const outcome of outcomes) {
    const fingerprint = problemsFingerprint(outcome.problems);
    const newProblems = fingerprint !== null && fingerprint !== (previous[outcome.channel] ?? null);
    state[outcome.channel] = fingerprint;
    if (!outcome.found && !newProblems) continue;

    const channel = SAP_SCHEDULE_CHANNELS[outcome.channel];
    const failed = outcome.warning && outcome.problems.length > 0;
    notices.push({
      channel: outcome.channel,
      permission: channel.permission,
      type: `${SAP_SCHEDULE_NOTIFICATION_PREFIX}${outcome.channel}${failed ? ERROR_NOTIFICATION_SUFFIX : ""}`,
      title: `${channel.label}: ${outcome.title}`,
      body: [outcome.description, SCHEDULED_NOTE].filter(Boolean).join(" "),
      href: channel.href,
    });
  }
  return { notices, state };
}
