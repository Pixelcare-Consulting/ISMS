import { PullOutReportPanel } from "@/app/(app)/reports/pull-outs/_components/pull-out-report-panel";
import { requirePermission } from "@/lib/auth/permissions";

export default async function PullOutReportPage() {
  await requirePermission("reports.view");

  return <PullOutReportPanel />;
}
