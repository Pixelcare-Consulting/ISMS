import { DiiReportPanel } from "@/app/(app)/reports/dii/_components/dii-report-panel";
import { requirePermission } from "@/lib/auth/permissions";

export default async function DiiReportPage() {
  await requirePermission("reports.view");

  return <DiiReportPanel />;
}
