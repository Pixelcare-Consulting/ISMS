import {
  getCompetitorKpisAction,
  listCompetitorFormOptionsAction,
  listCompetitorObservationsAction,
} from "@/features/competitors/actions/competitor.actions";
import { CompetitorKpisStrip } from "@/features/competitors/components/competitor-kpis";
import { CompetitorsTable } from "@/features/competitors/components/competitors-table";
import {
  COMPETITOR_CARD_FILTERS,
  filterCompetitorObservations,
} from "@/features/competitors/lib/competitor-card-filter";
import { PageHeader } from "@/app/(app)/_components/page-header";
import {
  hasPermission,
  requireTenantSetupAdminOrAnyPermission,
} from "@/lib/auth/permissions";
import { kpiFilterHref, parseKpiCardFilter } from "@/lib/kpi-cards";

interface CompetitorsPageProps {
  searchParams: Promise<{ status?: string }>;
}

export default async function CompetitorsPage({ searchParams }: CompetitorsPageProps) {
  const session = await requireTenantSetupAdminOrAnyPermission(["competitors.view"]);
  const canManage = hasPermission(session.user.permissions, "competitors.manage");

  const params = await searchParams;
  const cardFilter = parseKpiCardFilter(params.status, COMPETITOR_CARD_FILTERS);

  const [observations, kpis, options] = await Promise.all([
    listCompetitorObservationsAction(),
    getCompetitorKpisAction(),
    listCompetitorFormOptionsAction(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Competitors"
        description="Manual market price observations for the branches in your area of responsibility."
      />
      <CompetitorKpisStrip
        kpis={kpis}
        totalEntries={observations.length}
        selected={cardFilter}
        hrefFor={(next) => kpiFilterHref("/competitors", params, next)}
      />
      <CompetitorsTable
        observations={filterCompetitorObservations(observations, cardFilter)}
        canManage={canManage}
        competitors={options.competitors}
        branches={options.branches}
        aorBranches={options.aorBranches}
        brands={options.brands}
      />
    </div>
  );
}
