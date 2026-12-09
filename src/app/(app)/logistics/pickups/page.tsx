import {
  getPulloutKpisAction,
  listPulloutsAction,
} from "@/features/logistics/actions/logistics.actions";
import {
  PULLOUTS_VIEW,
  resolvePulloutCapabilities,
} from "@/features/logistics/constants/logistics-permissions";
import { PulloutKpisStrip } from "@/features/logistics/components/pullout-kpis";
import { loadWorkflowCatalog } from "@/features/logistics/constants/workflow-catalog";
import { parseTablePageSize } from "@/components/data-table/table-page-size";
import { requirePermission } from "@/lib/auth/permissions";
import { SectionPageLead } from "@/components/navigation/section-page-lead";
import { PulloutsPanel } from "@/app/(app)/logistics/_components/pullouts-panel";
import {
  LOGISTICS_PICKUPS_PATH,
  buildLogisticsPageHref,
} from "@/app/(app)/logistics/_components/logistics-paths";
import { parseKpiStatusParam } from "@/lib/kpi-cards";
import { parseDateRangeFilter } from "@/utils/date-range-filter";


interface PickupsPageProps {
  searchParams: Promise<{
    page?: string;
    limit?: string;
    sort?: string;
    dir?: string;
    q?: string;
    status?: string;
    from?: string;
    to?: string;
  }>;
}

export default async function PickupsPage({ searchParams }: PickupsPageProps) {
  const session = await requirePermission(PULLOUTS_VIEW);
  const capabilities = resolvePulloutCapabilities(session.user.permissions);
  const params = await searchParams;
  const page = Number(params.page) || 1;
  const limit = parseTablePageSize(params.limit);
  const status = parseKpiStatusParam(params.status);
  const [pullouts, kpis, workflowStatuses] = await Promise.all([
    listPulloutsAction({
      page,
      limit,
      sort: params.sort,
      sortDir: params.dir,
      q: params.q,
      status,
      from: params.from,
      to: params.to,
    }),
    getPulloutKpisAction(),
    loadWorkflowCatalog(session.user.tenantId, "pullout_workflow"),
  ]);
  const currentUserName = session.user.name?.trim() || session.user.email || "";

  return (
    <div className="space-y-4">
      <SectionPageLead>
        Request a pull-out, approve it, save the logistics list, then send it. Sending puts the units in transit and ends the pull-out.
      </SectionPageLead>
      <PulloutKpisStrip
        kpis={kpis}
        filter={{
          selected: status,
          hrefFor: (next) =>
            buildLogisticsPageHref(
              LOGISTICS_PICKUPS_PATH,
              1,
              limit,
              params.sort,
              params.sort ? params.dir : undefined,
              params.q,
              next,
              parseDateRangeFilter({ from: params.from, to: params.to }),
            ),
        }}
      />
      <PulloutsPanel
        pullouts={{
          ...pullouts,
          items: pullouts.items.map(({ branch, ...row }) => ({ ...row, place: branch })),
        }}
        capabilities={capabilities}
        workflowStatuses={workflowStatuses}
        currentUserName={currentUserName}
        initialSort={params.sort ?? ""}
        initialSortDir={params.dir ?? "desc"}
        initialQuery={params.q ?? ""}
      />
    </div>
  );
}
