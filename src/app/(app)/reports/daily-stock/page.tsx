import { DailyStockReportPanel } from "@/app/(app)/reports/daily-stock/_components/daily-stock-report-panel";
import { requirePermission } from "@/lib/auth/permissions";

export default async function DailyStockReportPage() {
  await requirePermission("reports.view");

  return <DailyStockReportPanel />;
}
