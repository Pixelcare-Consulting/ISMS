import { NextResponse } from "next/server";

import {
  narrowReportScope,
  REPORT_DEALER_BRANCH_SCOPE_ERROR,
  resolveReportBranchScope,
} from "@/features/reports/lib/report-branch-scope";
import { salesReportService } from "@/features/reports/services/sales-report.service";
import { requirePermission } from "@/lib/auth/permissions";

export async function GET(request: Request) {
  const session = await requirePermission("reports.view");
  const { searchParams } = new URL(request.url);
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  const branchIds = await narrowReportScope(
    session.user.tenantId,
    await resolveReportBranchScope(
      { tenantId: session.user.tenantId, userId: session.user.id, permissions: session.user.permissions ?? [] },
      "NO_BRANCHES",
    ),
    { dealerId: searchParams.get("dealerId") ?? undefined, branchId: searchParams.get("branchId") ?? undefined },
  );
  if (branchIds === null) {
    return NextResponse.json({ error: REPORT_DEALER_BRANCH_SCOPE_ERROR }, { status: 403 });
  }

  const csv = await salesReportService.generateCsv(session.user.tenantId, {
    from: from ? new Date(from) : undefined,
    to: to ? new Date(`${to}T23:59:59.999Z`) : undefined,
    branchIds,
  });

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="sales-report-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
