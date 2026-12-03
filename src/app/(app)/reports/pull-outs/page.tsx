import { PullOutReportPanel } from "@/app/(app)/reports/pull-outs/_components/pull-out-report-panel";
import { PULLOUT_REPORT_ACCESS } from "@/features/reports/constants/report-access";
import { requireAnyPermission } from "@/lib/auth/permissions";

export default async function PullOutReportPage() {
  await requireAnyPermission([...PULLOUT_REPORT_ACCESS]);

  return <PullOutReportPanel />;
}
