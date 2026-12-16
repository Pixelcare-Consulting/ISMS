import { VarianceDiscrepancyReportPanel } from "@/app/(app)/reports/variance-discrepancy/_components/variance-discrepancy-report-panel";
import { requirePermission } from "@/lib/auth/permissions";

export default async function VarianceDiscrepancyReportPage() {
  await requirePermission("reports.view");

  return <VarianceDiscrepancyReportPanel />;
}
