import { ConsolidatedDiscrepancyReportPanel } from "@/app/(app)/reports/consolidated-discrepancy/_components/consolidated-discrepancy-report-panel";
import { requirePermission } from "@/lib/auth/permissions";

export default async function ConsolidatedDiscrepancyReportPage() {
  await requirePermission("reports.view");

  return <ConsolidatedDiscrepancyReportPanel />;
}
