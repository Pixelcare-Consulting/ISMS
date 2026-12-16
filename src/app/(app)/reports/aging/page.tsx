import { AgingReportPanel } from "@/app/(app)/reports/aging/_components/aging-report-panel";
import { requirePermission } from "@/lib/auth/permissions";

export default async function AgingReportPage() {
  await requirePermission("reports.view");

  return <AgingReportPanel />;
}
