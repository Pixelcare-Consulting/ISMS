"use server";

import { manilaDayWindow, manilaTodayIso } from "@/features/orders/utils/manila-calendar";
import { PULLOUT_REPORT_ACCESS } from "@/features/reports/constants/report-access";
import { pulloutReportGroups } from "@/features/reports/constants/pullout-report";
import {
  narrowBranchScope,
  resolveReportBranchScope,
} from "@/features/reports/lib/report-branch-scope";
import { pulloutReportCsvService } from "@/features/reports/services/pullout-report-csv.service";
import { datasetParamsSchema } from "@/features/reporting/schemas/dataset-params.schema";
import { requireAnyPermission } from "@/lib/auth/permissions";
import type { AppSession } from "@/lib/auth/session";

function viewer(session: AppSession) {
  return {
    tenantId: session.user.tenantId,
    userId: session.user.id,
    permissions: session.user.permissions ?? [],
  };
}

/**
 * Same Manila window as the pull-out preview. A missing date is today, and a
 * missing end date is the start date.
 */
function previewWindow(from: string | undefined, to: string | undefined) {
  return {
    from: manilaDayWindow(from ?? manilaTodayIso()),
    to: manilaDayWindow(to ?? from ?? manilaTodayIso()),
  };
}

export async function exportPulloutReportCsvAction(input: unknown) {
  const session = await requireAnyPermission([...PULLOUT_REPORT_ACCESS]);
  const parsed = datasetParamsSchema.safeParse(input ?? {});
  if (!parsed.success) return { error: "Invalid export filters" as const };

  const { from, to } = previewWindow(parsed.data.from, parsed.data.to);
  if (!from || !to || to.date < from.date) {
    return { error: "Pick a start date, and an end date on or after it." as const };
  }

  const scope = await resolveReportBranchScope(viewer(session), "NO_BRANCHES");
  const branchIds = narrowBranchScope(scope, parsed.data.branchId);
  if (branchIds === null) return { error: "Branch is outside your assigned area" as const };

  const csv = await pulloutReportCsvService.generateCsv(session.user.tenantId, {
    from: from.start,
    to: to.end,
    statusGroups: pulloutReportGroups(parsed.data.pulloutStatuses),
    branchIds,
    conditions: parsed.data.pulloutConditions,
    reasonCodeIds: parsed.data.pulloutReasonIds,
    sapStatus: parsed.data.pulloutSapStatus,
  });

  return {
    success: true as const,
    csv,
    filename: `pull-outs-${from.date}-to-${to.date}.csv`,
  };
}
