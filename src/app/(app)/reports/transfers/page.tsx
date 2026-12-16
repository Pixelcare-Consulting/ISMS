import { TransferReportPanel } from "@/app/(app)/reports/transfers/_components/transfer-report-panel";
import { requirePermission } from "@/lib/auth/permissions";

export default async function TransferReportPage() {
  await requirePermission("reports.view");

  return <TransferReportPanel />;
}
