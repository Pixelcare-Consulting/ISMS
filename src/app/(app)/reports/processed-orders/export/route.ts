import { NextResponse } from "next/server";

import { resolveReportBranchScope } from "@/features/reports/lib/report-branch-scope";
import { processedOrdersReportService } from "@/features/reports/services/processed-orders-report.service";
import { requirePermission } from "@/lib/auth/permissions";

export async function GET(request: Request) {
  const session = await requirePermission("reports.view");
  const { searchParams } = new URL(request.url);
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  const q = searchParams.get("q");
  const branchIds = await resolveReportBranchScope(
    { tenantId: session.user.tenantId, userId: session.user.id, permissions: session.user.permissions ?? [] },
    "NO_BRANCHES",
  );

  const csv = await processedOrdersReportService.generateCsv(session.user.tenantId, {
    processedFrom: from ? new Date(from) : undefined,
    processedTo: to ? new Date(`${to}T23:59:59.999Z`) : undefined,
    branchIds,
    q: q || undefined,
  });

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="processed-orders-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
