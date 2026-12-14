import { listPcountReportAction } from "@/features/stock-audit/actions/stock-audit.actions";
import { requireAnyPermission } from "@/lib/auth/permissions";
import { PcountReportPanel } from "@/app/(app)/reports/pcount/_components/pcount-report-panel";

interface PcountReportPageProps {
  searchParams: Promise<{
    page?: string;
    branchId?: string;
    dealerId?: string;
    from?: string;
    to?: string;
    sort?: string;
    dir?: string;
  }>;
}

export default async function PcountReportPage({
  searchParams,
}: PcountReportPageProps) {
  await requireAnyPermission(["reports.view", "inventory.view"]);
  const params = await searchParams;
  const page = Number(params.page) || 1;
  const sortDir = params.dir === "asc" ? "asc" : "desc";

  const sessions = await listPcountReportAction({
    page,
    branchId: params.branchId,
    dealerId: params.dealerId,
    from: params.from,
    to: params.to,
    sort: params.sort,
    sortDir,
  });

  return (
    <PcountReportPanel
      sessions={sessions}
      currentBranchId={params.branchId}
      currentDealerId={params.dealerId}
      currentFrom={params.from}
      currentTo={params.to}
      currentSort={params.sort}
      currentSortDir={sortDir}
    />
  );
}
