import { InventoryReportPanel } from "@/app/(app)/reports/inventory/_components/inventory-report-panel";
import { requirePermission } from "@/lib/auth/permissions";

export default async function InventoryReportPage() {
  await requirePermission("reports.view");

  return <InventoryReportPanel />;
}
