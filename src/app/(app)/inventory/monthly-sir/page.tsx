import { parseTablePageSize } from "@/components/data-table/table-page-size";
import { hasPermission, requirePermission } from "@/lib/auth/permissions";
import {
  getPcountUploadAllowanceAction,
  listMonthlySirBranchesAction,
  listMonthlySirRequestsAction,
} from "@/features/monthly-sir/actions/monthly-sir.actions";
import { resolveMonthlySirCapabilities } from "@/features/monthly-sir/constants/monthly-sir-permissions";
import {
  isPsPcountUploadDay,
  pcountMonthWindows,
  resolvePcountAllowanceRole,
  resolvePcountUploadKindAccess,
} from "@/features/monthly-sir/lib/pcount-upload-allowance";
import {
  parseMonthlySirMonth,
  parseMonthlySirStage,
} from "@/features/monthly-sir/lib/monthly-sir-workflow";
import { MonthlySirPanel } from "@/app/(app)/inventory/monthly-sir/_components/monthly-sir-panel";
import { parseListSearch } from "@/lib/shared/pagination";

interface MonthlySirPageProps {
  searchParams: Promise<{
    tab?: string;
    branch?: string;
    page?: string;
    limit?: string;
    month?: string;
    q?: string;
    stage?: string;
  }>;
}

export default async function MonthlySirPage({
  searchParams,
}: MonthlySirPageProps) {
  const session = await requirePermission("inventory.monthly_sir.view");
  const params = await searchParams;
  const month = parseMonthlySirMonth(params.month) ?? "";
  const q = parseListSearch(params.q) ?? "";
  const hasStageParam = params.stage != null && params.stage.trim() !== "";
  const stage = hasStageParam
    ? parseMonthlySirStage(params.stage)
    : params.tab === "approval"
      ? "for_approval"
      : "all";
  const [requests, branches] = await Promise.all([
    listMonthlySirRequestsAction({
      branchId: params.branch,
      page: Number(params.page) || 1,
      limit: parseTablePageSize(params.limit),
      month,
      q,
      stage,
    }),
    listMonthlySirBranchesAction(),
  ]);
  const allowanceBranchId = params.branch || branches[0]?.id || "";
  const allowanceResult = allowanceBranchId
    ? await getPcountUploadAllowanceAction({
        branchId: allowanceBranchId,
        month: month || undefined,
      })
    : null;
  const initialAllowance =
    allowanceResult && !("error" in allowanceResult)
      ? allowanceResult.allowance
      : null;
  const initialOpenPcountBlocker =
    allowanceResult && !("error" in allowanceResult)
      ? allowanceResult.openPcountBlocker
      : null;

  const unrestricted =
    hasPermission(session.user.permissions, "branches.manage") ||
    hasPermission(session.user.permissions, "master_data.manage");
  const today = pcountMonthWindows();

  return (
    <MonthlySirPanel
      requests={requests}
      branches={branches}
      branchId={params.branch ?? ""}
      capabilities={resolveMonthlySirCapabilities(session.user.permissions)}
      uploadKinds={resolvePcountUploadKindAccess(session.user.permissions, { unrestricted })}
      scheduledUploadClosed={
        resolvePcountAllowanceRole(session.user.permissions, { unrestricted }) !== "unlimited" &&
        !isPsPcountUploadDay(today.year, today.month, today.day)
      }
      initialAllowance={initialAllowance}
      initialAllowanceBranchId={allowanceBranchId}
      initialOpenPcountBlocker={initialOpenPcountBlocker}
      summary={requests.summary}
      month={month}
      q={q}
      stage={stage}
      canViewReports={hasPermission(session.user.permissions, "reports.view")}
    />
  );
}
