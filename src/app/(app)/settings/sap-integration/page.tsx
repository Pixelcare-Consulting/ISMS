import { SapConnectionBadge } from "@/app/(app)/settings/sap-integration/_components/sap-connection-badge";
import { SapIntegrationPanel } from "@/app/(app)/settings/sap-integration/_components/sap-integration-panel";
import { SapScheduleCard } from "@/app/(app)/settings/sap-integration/_components/sap-schedule-card";
import { parseTablePageSize } from "@/components/data-table/table-page-size";
import { getSapSchedulesAction } from "@/features/sap/actions/sap-schedule.actions";
import {
  countSapJobsByStatusAction,
  listSapJobsAction,
} from "@/features/sap/actions/sap.actions";
import {
  SAP_INTEGRATION_PAGE_PERMISSIONS,
  SAP_MANAGE,
  SAP_SCHEDULE,
} from "@/features/sap/constants/sap-permissions";
import { hasPermission, requireAnyPermission } from "@/lib/auth/permissions";

interface SapIntegrationPageProps {
  searchParams: Promise<{
    page?: string;
    limit?: string;
    sort?: string;
    dir?: string;
    view?: string;
    q?: string;
  }>;
}

export default async function SapIntegrationPage({ searchParams }: SapIntegrationPageProps) {
  const session = await requireAnyPermission([...SAP_INTEGRATION_PAGE_PERMISSIONS]);
  const permissions = session.user.permissions;
  const canManage = hasPermission(permissions, SAP_MANAGE);
  const canEditSchedule = hasPermission(permissions, SAP_SCHEDULE);
  const schedules = await getSapSchedulesAction();
  const scheduleCard = <SapScheduleCard jobs={schedules} canEdit={canEditSchedule} />;

  // The queue and connection state are SAP integration's own; the schedule has its checkbox.
  if (!canManage) return <div className="space-y-4">{scheduleCard}</div>;

  const params = await searchParams;
  const page = Number(params.page) || 1;
  const limit = parseTablePageSize(params.limit);
  const q = params.q?.trim() || undefined;
  const [jobs, counts] = await Promise.all([
    listSapJobsAction({
      page,
      limit,
      sort: params.sort,
      sortDir: params.dir,
      view: params.view,
      q,
    }),
    countSapJobsByStatusAction(),
  ]);

  return (
    <div className="space-y-4">
      <SapConnectionBadge />
      {scheduleCard}
      <SapIntegrationPanel
        jobs={jobs}
        counts={counts}
        initialSort={params.sort ?? ""}
        initialSortDir={params.dir ?? "desc"}
        initialView={params.view ?? ""}
        searchQuery={q ?? ""}
      />
    </div>
  );
}
