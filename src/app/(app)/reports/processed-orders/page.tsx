import { ProcessedOrdersReportPanel } from "@/app/(app)/reports/processed-orders/_components/processed-orders-report-panel";
import { requirePermission } from "@/lib/auth/permissions";

export default async function ProcessedOrdersReportPage() {
  await requirePermission("reports.view");

  return <ProcessedOrdersReportPanel />;
}
