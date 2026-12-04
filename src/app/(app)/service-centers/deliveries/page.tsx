import { redirect } from "next/navigation";

import {
  getScDeliveryKpisAction,
  listScDeliveriesAction,
} from "@/features/service-center-ops/actions/sc-logistics.actions";
import {
  canAccessScLogistics,
  resolveScLogisticsCapabilities,
} from "@/features/service-center-ops/constants/sc-permissions";
import { loadWorkflowCatalog } from "@/features/logistics/constants/workflow-catalog";
import { DeliveryKpisStrip } from "@/features/logistics/components/delivery-kpis";
import { parseTablePageSize } from "@/components/data-table/table-page-size";
import { ModuleGuide } from "@/components/module-guide";
import { SC_OPS_MODULE_GUIDE } from "@/content/module-guides/service-center-ops";
import { SC_DELIVERIES_PAGE_TUTORIAL } from "@/content/page-tutorials/service-center-ops";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { ScDeliveriesPanel } from "@/app/(app)/service-centers/deliveries/_components/sc-deliveries-panel";
import {
  SC_DELIVERIES_PATH,
  buildLogisticsPageHref,
} from "@/app/(app)/logistics/_components/logistics-paths";
import { requireAuth } from "@/lib/auth/permissions";
import { parseKpiStatusParam } from "@/lib/kpi-cards";
import { pageMetadata } from "@/lib/shared/seo";

export const metadata = pageMetadata(
  "Service center deliveries",
  "Receive SAP deliveries into service center inventory.",
);

interface PageProps {
  searchParams: Promise<{
    page?: string;
    limit?: string;
    sort?: string;
    dir?: string;
    status?: string;
  }>;
}

export default async function ScDeliveriesPage({ searchParams }: PageProps) {
  const session = await requireAuth();
  if (!canAccessScLogistics(session.user.permissions)) {
    redirect("/dashboard?error=forbidden");
  }

  const params = await searchParams;
  const limit = parseTablePageSize(params.limit);
  const status = parseKpiStatusParam(params.status);
  const [deliveries, kpis, workflowStatuses] = await Promise.all([
    listScDeliveriesAction({
      page: Number(params.page) || 1,
      limit,
      sort: params.sort,
      sortDir: params.dir,
      status,
    }),
    getScDeliveryKpisAction(),
    loadWorkflowCatalog(session.user.tenantId, "delivery_workflow"),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Service center deliveries"
        sticky={false}
        tutorial={SC_DELIVERIES_PAGE_TUTORIAL}
        description="After Supply Planning approves an SC order, SAP users copy its Sales Order to a DR. Check SAP now brings the DR in, and the service center receives the units into STK."
      />
      <ModuleGuide {...SC_OPS_MODULE_GUIDE} />
      <DeliveryKpisStrip
        kpis={kpis}
        filter={{
          selected: status,
          hrefFor: (next) =>
            buildLogisticsPageHref(
              SC_DELIVERIES_PATH,
              1,
              limit,
              params.sort,
              params.sort ? params.dir : undefined,
              undefined,
              next,
            ),
        }}
      />
      <ScDeliveriesPanel
        deliveries={deliveries}
        workflowStatuses={workflowStatuses}
        canCheckSap={resolveScLogisticsCapabilities(session.user.permissions).canCheckSap}
        initialSort={params.sort ?? ""}
        initialSortDir={params.dir ?? "desc"}
      />
    </div>
  );
}
