import {
  getStockCountKpisAction,
  listStockCountSessionsAction,
} from "@/features/stock-audit/actions/stock-audit.actions";
import { StockCountKpisStrip } from "@/features/stock-audit/components/stock-count-kpis";
import { parseTablePageSize } from "@/components/data-table/table-page-size";
import { requirePermission } from "@/lib/auth/permissions";
import { parseKpiStatusParam } from "@/lib/kpi-cards";
import { buildStockCountHref } from "@/features/stock-audit/utils/stock-count-href";
import { SectionPageLead } from "@/components/navigation/section-page-lead";
import { StockCountListPanel } from "@/app/(app)/inventory/stock-count/_components/stock-count-list-panel";

interface StockCountPageProps {
  searchParams: Promise<{
    page?: string;
    limit?: string;
    sort?: string;
    dir?: string;
    status?: string;
  }>;
}

export default async function StockCountPage({ searchParams }: StockCountPageProps) {
  await requirePermission("inventory.view");
  const params = await searchParams;
  const page = Number(params.page) || 1;
  const limit = parseTablePageSize(params.limit);
  const status = parseKpiStatusParam(params.status);
  const [sessions, kpis] = await Promise.all([
    listStockCountSessionsAction({ page, limit, sort: params.sort, sortDir: params.dir, status }),
    getStockCountKpisAction(),
  ]);

  return (
    <div className="space-y-4">
      <SectionPageLead>
        Count list from branch STK, PS scan, variance report, and TL investigation. Posting differences settles them; inventory statuses do not change.
      </SectionPageLead>
      <StockCountKpisStrip
        kpis={kpis}
        filter={{
          selected: status,
          hrefFor: (next) =>
            buildStockCountHref(1, limit, params.sort, params.sort ? params.dir : undefined, next),
        }}
      />
      <StockCountListPanel
        sessions={sessions}
        initialSort={params.sort ?? ""}
        initialSortDir={params.dir ?? "desc"}
      />
    </div>
  );
}
