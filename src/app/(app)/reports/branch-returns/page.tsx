import { BranchReturnReportPanel } from "@/app/(app)/reports/branch-returns/_components/branch-return-report-panel";
import { requirePermission } from "@/lib/auth/permissions";

export default async function BranchReturnReportPage() {
  await requirePermission("reports.view");

  return <BranchReturnReportPanel />;
}
