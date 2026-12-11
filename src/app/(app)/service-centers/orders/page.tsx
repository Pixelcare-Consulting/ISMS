import { redirect } from "next/navigation";

import { listScCentersForOpsAction } from "@/features/service-center-ops/actions/sc-inventory.actions";
import { listScOrdersAction } from "@/features/service-center-ops/actions/sc-orders.actions";
import {
  canAccessScOrders,
  canApproveScOrders,
  SC_ORDERS_CREATE,
} from "@/features/service-center-ops/constants/sc-permissions";
import { ModuleGuide } from "@/components/module-guide";
import { SC_OPS_MODULE_GUIDE } from "@/content/module-guides/service-center-ops";
import { SC_ORDERS_PAGE_TUTORIAL } from "@/content/page-tutorials/service-center-ops";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { ScOrderKpis } from "@/app/(app)/service-centers/orders/_components/sc-order-kpis";
import { ScOrdersPanel } from "@/app/(app)/service-centers/orders/_components/sc-orders-panel";
import { hasPermission, requireAuth } from "@/lib/auth/permissions";
import { kpiFilterHref, parseKpiStatusParam } from "@/lib/kpi-cards";
import { pageMetadata } from "@/lib/shared/seo";

export const metadata = pageMetadata(
  "Service center orders",
  "Create and approve service center manual orders.",
);

interface PageProps {
  searchParams: Promise<{ status?: string }>;
}

export default async function ScOrdersPage({ searchParams }: PageProps) {
  const session = await requireAuth();
  if (!canAccessScOrders(session.user.permissions)) {
    redirect("/dashboard?error=forbidden");
  }

  const params = await searchParams;
  const status = parseKpiStatusParam(params.status);
  const [result, centers] = await Promise.all([
    listScOrdersAction({ status }),
    listScCentersForOpsAction(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Service center orders"
        sticky={false}
        tutorial={SC_ORDERS_PAGE_TUTORIAL}
        description="Supply Planning approves each order, which posts the Sales Order to SAP. Once SAP copies it to a DR, Check SAP now on Deliveries brings the DR in."
      />
      <ModuleGuide {...SC_OPS_MODULE_GUIDE} />
      <ScOrderKpis
        statusCounts={result.statusCounts}
        filter={{
          selected: status,
          hrefFor: (next) => kpiFilterHref("/service-centers/orders", params, next),
        }}
      />
      <ScOrdersPanel
        statusFilter={status}
        items={result.items}
        centers={centers}
        canCreate={hasPermission(session.user.permissions, SC_ORDERS_CREATE)}
        canApprove={canApproveScOrders(session.user.permissions)}
      />
    </div>
  );
}
