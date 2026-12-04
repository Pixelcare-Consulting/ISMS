"use server";

import { z } from "zod";

import { branchService } from "@/features/branches/services/branch.service";
import { manilaDateTime, manilaDayWindow } from "@/features/orders/utils/manila-calendar";
import { SALES_REPORT_ACCESS } from "@/features/reports/constants/report-access";
import { resolveReportBranchScope } from "@/features/reports/lib/report-branch-scope";
import { renderMySalesPdf } from "@/features/reports/services/my-sales-pdf";
import { mySalesReportService } from "@/features/reports/services/my-sales-report.service";
import { requireAnyPermission } from "@/lib/auth/permissions";
import type { AppSession } from "@/lib/auth/session";

const exportSchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  branchId: z.string().trim().min(1).max(64).optional(),
});

function viewer(session: AppSession) {
  return {
    tenantId: session.user.tenantId,
    userId: session.user.id,
    permissions: session.user.permissions ?? [],
  };
}

function branchFileSlug(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug || "branch";
}

/** Same branch rule as the other sales reports: approvers see every branch, others their area. */
async function branchesInScope(session: AppSession) {
  const scope = await resolveReportBranchScope(viewer(session), "NO_BRANCHES");
  const all = await branchService.listBranches(session.user.tenantId);
  return all
    .filter((branch) => scope === undefined || scope.includes(branch.id))
    .sort((left, right) => left.name.localeCompare(right.name, undefined, { sensitivity: "base" }));
}

export async function listMySalesReportBranchesAction() {
  const session = await requireAnyPermission([...SALES_REPORT_ACCESS]);
  const branches = await branchesInScope(session);
  return branches.map((branch) => ({ id: branch.id, name: branch.name }));
}

export async function exportMySalesReportPdfAction(input: unknown) {
  const session = await requireAnyPermission([...SALES_REPORT_ACCESS]);
  const parsed = exportSchema.safeParse(input ?? {});
  if (!parsed.success) {
    return { error: "Pick a start date, and an end date on or after it." as const };
  }

  const fromDay = manilaDayWindow(parsed.data.from);
  const toDay = manilaDayWindow(parsed.data.to);
  if (!fromDay || !toDay || toDay.date < fromDay.date) {
    return { error: "Pick a start date, and an end date on or after it." as const };
  }

  const branches = await branchesInScope(session);
  if (branches.length === 0) return { error: "No branches in your area" as const };

  const requestedId = parsed.data.branchId;
  const onlyBranch = branches.length === 1 ? branches[0] : undefined;
  const branch = requestedId
    ? branches.find((row) => row.id === requestedId)
    : onlyBranch;
  if (!branch) {
    if (!requestedId) return { error: "Choose a branch" as const };
    return { error: "Branch is outside your assigned area" as const };
  }

  const document = await mySalesReportService.build({
    tenantId: session.user.tenantId,
    branchId: branch.id,
    branchName: branch.name,
    from: fromDay.start,
    to: toDay.end,
    salesPeriod: `${fromDay.date} to ${toDay.date}`,
    generatedBy: session.user.name?.trim() || session.user.email?.trim() || "User",
    generatedAt: manilaDateTime(new Date()).dateTime,
  });
  const pdf = await renderMySalesPdf(document);

  return {
    success: true as const,
    base64: pdf.toString("base64"),
    filename: `my-sales-${branchFileSlug(branch.name)}-${fromDay.date}-to-${toDay.date}.pdf`,
  };
}
