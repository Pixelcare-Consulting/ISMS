import { listDealersAction } from "@/features/dealers/actions/dealer.actions";
import { requirePermission } from "@/lib/auth/permissions";
import { DEALERS_PAGE_TUTORIAL } from "@/content/page-tutorials/dealers";
import { PageHeader } from "@/app/(app)/_components/page-header";
import {
  DEALER_KPI_FILTERS,
  DealersKpisStrip,
  matchesDealerKpiFilter,
} from "@/app/(app)/settings/dealers/_components/dealers-kpis";
import { parseKpiCardFilter } from "@/lib/kpi-cards";
import { DealersTable } from "@/app/(app)/settings/dealers/_components/dealers-table";

interface SettingsDealersPageProps {
  searchParams: Promise<{ status?: string }>;
}

export default async function SettingsDealersPage({ searchParams }: SettingsDealersPageProps) {
  await requirePermission("dealers.manage");
  const [dealers, params] = await Promise.all([listDealersAction(), searchParams]);
  const filter = parseKpiCardFilter(params.status, DEALER_KPI_FILTERS);
  const visibleDealers = filter
    ? dealers.filter((dealer) => matchesDealerKpiFilter(dealer, filter))
    : dealers;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dealers"
        tutorial={DEALERS_PAGE_TUTORIAL}
        description="Dealer master data with area, type, and mode of payment."
        sticky={false}
      />
      <DealersKpisStrip rows={dealers} selected={filter} />
      <DealersTable dealers={visibleDealers} />
    </div>
  );
}
