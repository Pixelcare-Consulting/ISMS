import { ServiceReturnReportPanel } from "@/app/(app)/reports/service-returns/_components/service-return-report-panel";
import { requirePermission } from "@/lib/auth/permissions";

export default async function ServiceReturnReportPage() {
  await requirePermission("reports.view");

  return <ServiceReturnReportPanel />;
}
