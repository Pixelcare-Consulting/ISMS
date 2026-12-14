"use server";

import { aorService } from "@/features/aors/services/aor.service";
import { branchService } from "@/features/branches/services/branch.service";
import { manilaTodayIso } from "@/features/orders/utils/manila-calendar";
import { pcountReportBranchIds } from "@/features/reports/lib/pcount-report-filters";
import { reportPeriodLabel, reportPersonName } from "@/features/reports/lib/report-display";
import {
  varianceDealerOptions,
  type VarianceBranchScope,
} from "@/features/reports/lib/variance-report-filters";
import { parseReportDateRange } from "@/features/reports/lib/workbook-report-math";
import { pcountReportService } from "@/features/reports/services/pcount-report.service";
import {
  PCOUNT_REPORT_ACCESS,
  isPcountReportUnrestricted,
} from "@/features/stock-audit/constants/pcount-report-access";
import { requireAnyPermission } from "@/lib/auth/permissions";
import type { AppSession } from "@/lib/auth/session";

/** Same branches the P-Count report page lists: every branch, or the viewer's AOR. */
async function pcountScope(session: AppSession): Promise<VarianceBranchScope> {
  if (isPcountReportUnrestricted(session.user.permissions)) return undefined;
  return aorService.getBranchIdsForUser(session.user.tenantId, session.user.id);
}

async function branchRefs(tenantId: string) {
  const branches = await branchService.listBranches(tenantId);
  return branches.map((branch) => ({
    id: branch.id,
    name: branch.name,
    dealerId: branch.dealer?.id ?? null,
    dealerName: branch.dealer?.name ?? null,
  }));
}

/** Dealers that own at least one branch the viewer can see on the P-Count report. */
export async function listPcountReportDealersAction() {
  const session = await requireAnyPermission([...PCOUNT_REPORT_ACCESS]);
  const [scope, branches] = await Promise.all([
    pcountScope(session),
    branchRefs(session.user.tenantId),
  ]);
  return varianceDealerOptions(branches, scope);
}

/**
 * Consolidated P-Count Excel: every closed count for the chosen branch, dealer and
 * close dates (or all), with a Summary sheet and a Details sheet.
 */
export async function exportPcountReportXlsxAction(input?: {
  branchId?: string;
  dealerId?: string;
  from?: string;
  to?: string;
}) {
  const session = await requireAnyPermission([...PCOUNT_REPORT_ACCESS]);
  const parsed = parseReportDateRange(input?.from, input?.to);
  if (!parsed.ok) return { error: parsed.error };

  const [scope, branches] = await Promise.all([
    pcountScope(session),
    branchRefs(session.user.tenantId),
  ]);
  const narrowed = pcountReportBranchIds(branches, scope, {
    dealerId: input?.dealerId,
    branchId: input?.branchId,
  });
  if ("error" in narrowed) return narrowed;

  const result = await pcountReportService.generateWorkbook(
    session.user.tenantId,
    {
      branchIds: narrowed.branchIds,
      range: parsed.range,
      dealerLabel: narrowed.dealerLabel,
      branchLabel: narrowed.branchLabel,
      periodLabel: reportPeriodLabel(input?.from, input?.to),
      picked: { branch: Boolean(input?.branchId), dealer: Boolean(input?.dealerId) },
    },
    { generatedBy: reportPersonName(session.user), generatedAt: new Date() },
  );
  if ("error" in result) return result;

  return {
    success: true as const,
    base64: result.buffer.toString("base64"),
    filename: `pcount-report-${manilaTodayIso()}.xlsx`,
    sessionCount: result.sessionCount,
  };
}
