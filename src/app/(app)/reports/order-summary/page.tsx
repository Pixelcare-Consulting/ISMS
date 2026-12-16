import { OrderSummaryReportPanel } from "@/app/(app)/reports/order-summary/_components/order-summary-report-panel";
import { requirePermission } from "@/lib/auth/permissions";

export default async function OrderSummaryReportPage() {
  await requirePermission("reports.view");

  return <OrderSummaryReportPanel />;
}
