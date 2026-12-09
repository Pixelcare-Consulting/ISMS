import {
  getOfficialSalesKpisAction,
  listOfficialSalesDealersAction,
  listOfficialSalesStagingAction,
} from "@/features/official-sales/actions/official-sales.actions";
import { OfficialSalesKpisStrip } from "@/features/official-sales/components/official-sales-kpis";
import { hasPermission, requireAnyPermission } from "@/lib/auth/permissions";
import { kpiFilterHref } from "@/lib/kpi-cards";
import { parseDateRangeFilter } from "@/utils/date-range-filter";
import { OfficialSalesPanel } from "@/app/(app)/reports/official-sales/_components/official-sales-panel";

const OFFICIAL_SALES_PATH = "/reports/official-sales";
const OFFICIAL_SALES_STATUSES = ["pending", "success", "error"] as const;

interface OfficialSalesPageProps {
  searchParams: Promise<{ status?: string; from?: string; to?: string; dealer?: string }>;
}

export default async function OfficialSalesPage({ searchParams }: OfficialSalesPageProps) {
  const session = await requireAnyPermission([
    "official_sales.view",
    "official_sales.manage",
  ]);
  const params = await searchParams;
  const dateRange = parseDateRangeFilter(params);
  const dealer = params.dealer?.trim() || undefined;
  const [rows, kpis, dealers] = await Promise.all([
    listOfficialSalesStagingAction({ ...dateRange, dealer }),
    getOfficialSalesKpisAction(),
    listOfficialSalesDealersAction(),
  ]);
  const canManage = hasPermission(session.user.permissions, "official_sales.manage");
  const status = OFFICIAL_SALES_STATUSES.find((code) => code === params.status);

  return (
    <div className="space-y-6">
      <OfficialSalesKpisStrip
        kpis={kpis}
        filter={{
          selected: status,
          hrefFor: (next) => kpiFilterHref(OFFICIAL_SALES_PATH, params, next),
        }}
      />
      <OfficialSalesPanel
        rows={rows}
        canManage={canManage}
        statusFilter={status}
        dateRange={dateRange}
        dealer={dealer}
        dealers={dealers}
      />
    </div>
  );
}
