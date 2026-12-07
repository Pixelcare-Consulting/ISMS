import { NextResponse } from "next/server";

import { manilaTodayIso } from "@/features/orders/utils/manila-calendar";
import { narrowBranchScope, resolveReportBranchScope } from "@/features/reports/lib/report-branch-scope";
import {
  dailyStockReportService,
  resolveDailyStockRange,
} from "@/features/reports/services/daily-stock-report.service";
import { requirePermission } from "@/lib/auth/permissions";

export async function GET(request: Request) {
  const session = await requirePermission("reports.view");
  const { searchParams } = new URL(request.url);
  const fromIso = searchParams.get("from") || searchParams.get("date") || manilaTodayIso();
  const range = resolveDailyStockRange(fromIso, searchParams.get("to") ?? undefined);
  if ("error" in range) {
    return NextResponse.json({ error: range.error }, { status: 400 });
  }
  const branchIds = narrowBranchScope(
    await resolveReportBranchScope(
      { tenantId: session.user.tenantId, userId: session.user.id, permissions: session.user.permissions ?? [] },
      "NO_BRANCHES",
    ),
    searchParams.get("branchId")?.trim() || undefined,
  );
  if (branchIds === null) {
    return NextResponse.json({ error: "Branch is outside your assigned area" }, { status: 403 });
  }

  const csv = await dailyStockReportService.generateCsv(session.user.tenantId, {
    from: range.from,
    to: range.to,
    branchIds,
  });
  const filename =
    range.from.date === range.to.date
      ? `daily-stock-${range.from.date}.csv`
      : `daily-stock-${range.from.date}-to-${range.to.date}.csv`;

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
