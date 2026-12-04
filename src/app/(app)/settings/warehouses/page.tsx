import { listWarehousesAction } from "@/features/warehouses/actions/warehouse.actions";
import { canSyncFromSap } from "@/features/sap/constants/sap-permissions";
import { requirePermission } from "@/lib/auth/permissions";
import { WAREHOUSES_PAGE_TUTORIAL } from "@/content/page-tutorials/warehouses";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { WAREHOUSE_KPI_FILTERS } from "@/app/(app)/settings/warehouses/_components/warehouses-kpis";
import { parseKpiCardFilter } from "@/lib/kpi-cards";
import {
  WarehousesSettingsTabs,
  type WarehousesTab,
} from "@/app/(app)/settings/warehouses/_components/warehouses-settings-tabs";

interface SettingsWarehousesPageProps {
  searchParams: Promise<{ tab?: string; status?: string }>;
}

function parseTab(value?: string): WarehousesTab {
  return value === "stock" ? "stock" : "setup";
}

export default async function SettingsWarehousesPage({
  searchParams,
}: SettingsWarehousesPageProps) {
  const session = await requirePermission("warehouses.manage");
  const params = await searchParams;
  const warehouses = await listWarehousesAction();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Warehouses"
        tutorial={WAREHOUSES_PAGE_TUTORIAL}
        description="Manage warehouse locations and storage aisles, stock serials into a location, or open warehouse stock serials (CSV step 4)."
        sticky={false}
      />
      <WarehousesSettingsTabs
        warehouses={warehouses}
        activeTab={parseTab(params.tab)}
        canSync={canSyncFromSap(session.user.permissions)}
        kpiFilter={parseKpiCardFilter(params.status, WAREHOUSE_KPI_FILTERS)}
      />
    </div>
  );
}
