import type { StockCountSessionStatus } from "@prisma/client";

import { STOCK_COUNT_SESSION_LABELS } from "@/features/stock-audit/constants/stock-count-workflow";
import type { MonthlySirCapabilities } from "@/features/monthly-sir/constants/monthly-sir-permissions";
import {
  MONTHLY_SIR_STATUS_LABELS,
} from "@/features/monthly-sir/constants/monthly-sir";
import {
  MONTHLY_SIR_STAGE_FILTERS,
  MONTHLY_SIR_WORKFLOW_STAGE_LABELS,
  manilaMonthBounds,
  manilaMonthKey,
  monthlySirNextStep,
  monthlySirWorkflowStage,
  type MonthlySirLineProgress,
  type MonthlySirNextStep,
  type MonthlySirStageFilter,
  type MonthlySirSummary,
  type MonthlySirWorkflowStage,
} from "@/features/monthly-sir/lib/monthly-sir-workflow";
import { manilaMonthWindow } from "@/features/orders/utils/manila-calendar";

export interface MonthlySirPerson {
  name: string | null;
  email: string;
}

export interface MonthlySirRow {
  id: string;
  purpose: string;
  status: keyof typeof MONTHLY_SIR_STATUS_LABELS;
  reviewRemarks: string | null;
  createdAt: Date | string;
  uploadedAt: Date | string | null;
  /** Optional so list fixtures compile before these fields are mapped. */
  reviewedAt?: Date | string | null;
  reviewedBy?: MonthlySirPerson | null;
  uploadedBy?: MonthlySirPerson | null;
  branch: { id: string; name: string; sapCode: string };
  requestedBy: MonthlySirPerson;
  stockCountSession: {
    id: string;
    sessionNo: string;
    status: string;
  } | null;
  /** Present on live list rows. Derived when a fixture omits it. */
  workflowStage?: MonthlySirWorkflowStage;
  expectedTotal?: number;
  expectedCounted?: number;
  progress?: MonthlySirLineProgress | null;
}

export interface MonthlySirListPage {
  items: MonthlySirRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary?: MonthlySirSummary;
}

const PERIOD_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const WHEN_FORMAT = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Manila",
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export function asMonthlySirDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function monthlySirPersonLabel(person: MonthlySirPerson | null | undefined): string | null {
  if (!person) return null;
  const name = person.name?.trim();
  if (name) return name;
  const email = person.email.trim();
  return email || null;
}

export function formatMonthlySirMonthKey(monthKey: string): string {
  const bounds = manilaMonthBounds(monthKey);
  if (!bounds) return monthKey;
  const [year, month] = bounds.monthKey.split("-").map(Number);
  return PERIOD_FORMAT.format(new Date(Date.UTC(year, month - 1, 1)));
}

/** Manila month of `createdAt`, for example "Dec 2026". */
export function formatMonthlySirPeriod(createdAt: Date | string): string {
  const date = asMonthlySirDate(createdAt);
  if (!date) return "—";
  return formatMonthlySirMonthKey(manilaMonthKey(date));
}

export function formatMonthlySirWhen(value: Date | string | null | undefined): string | null {
  const date = asMonthlySirDate(value);
  if (!date) return null;
  return WHEN_FORMAT.format(date);
}

export function monthlySirRequestNumber(row: MonthlySirRow): string {
  return row.stockCountSession?.sessionNo ?? "—";
}

export function monthlySirSessionStatus(
  status: string | null | undefined,
): StockCountSessionStatus | null {
  if (!status || !(status in STOCK_COUNT_SESSION_LABELS)) return null;
  return status as StockCountSessionStatus;
}

export function monthlySirSessionStatusLabel(status: string | null | undefined): string | null {
  const known = monthlySirSessionStatus(status);
  if (!known) return null;
  if (known === "adjustment_requested") return "Posted";
  return STOCK_COUNT_SESSION_LABELS[known];
}

export function resolveMonthlySirRowStage(row: MonthlySirRow): MonthlySirWorkflowStage {
  if (row.workflowStage) return row.workflowStage;
  return monthlySirWorkflowStage({
    status: row.status,
    sessionStatus: monthlySirSessionStatus(row.stockCountSession?.status),
    uploadedAt: asMonthlySirDate(row.uploadedAt),
  });
}

export function monthlySirWorkflowBadgeClass(stage: MonthlySirWorkflowStage): string {
  switch (stage) {
    case "for_approval":
      return "border-amber-200 bg-amber-50 text-amber-900";
    case "approved":
      return "border-emerald-200 bg-emerald-50 text-emerald-800";
    case "uploaded":
      return "border-sky-200 bg-sky-50 text-sky-900";
    case "completed":
      return "border-emerald-300 bg-emerald-100 text-emerald-950";
    case "disapproved":
      return "border-rose-200 bg-rose-50 text-rose-800";
    default: {
      const exhaustive: never = stage;
      return exhaustive;
    }
  }
}

export function monthlySirRowNextStep(
  row: MonthlySirRow,
  capabilities: MonthlySirCapabilities,
): MonthlySirNextStep {
  return monthlySirNextStep({
    status: row.status,
    sessionStatus: monthlySirSessionStatus(row.stockCountSession?.status),
    uploadedAt: asMonthlySirDate(row.uploadedAt),
    capabilities: {
      ...capabilities,
      canApprove: capabilities.canApprove || capabilities.canApproveExtra,
    },
  });
}

export interface MonthlySirFileActionState {
  showReview: boolean;
  showDownload: boolean;
  showScan: boolean;
  showUpload: boolean;
  showVariance: boolean;
  showOpen: boolean;
}

/**
 * Same gates as the old row buttons.
 * Scan and upload require an approved session still `in_progress`.
 * Variance is the other approved branch. Open P-Count follows approval only.
 */
export function monthlySirFileActionState(
  row: MonthlySirRow,
  capabilities: MonthlySirCapabilities,
): MonthlySirFileActionState {
  const approved = row.status === "approved";
  const inProgress = row.stockCountSession?.status === "in_progress";
  return {
    showReview:
      row.status === "pending" &&
      (capabilities.canApprove || capabilities.canApproveExtra),
    showDownload: approved && capabilities.canDownloadTemplate,
    showScan: approved && inProgress && capabilities.canScanSerials,
    showUpload: approved && inProgress && capabilities.canUpload,
    showVariance: approved && !inProgress && capabilities.canGenerateVariance,
    showOpen: approved && capabilities.canOpenPcount,
  };
}

export function monthlySirStageCount(
  stage: MonthlySirStageFilter,
  summary: MonthlySirSummary,
): number | null {
  switch (stage) {
    case "all":
      return summary.total;
    case "for_approval":
      return summary.forApproval;
    case "in_progress":
      return summary.inProgress;
    case "approved":
    case "uploaded":
    case "completed":
    case "disapproved":
      return null;
    default: {
      const exhaustive: never = stage;
      return exhaustive;
    }
  }
}

export function monthlySirStageFilters(): readonly MonthlySirStageFilter[] {
  return MONTHLY_SIR_STAGE_FILTERS;
}

export function monthlySirWorkflowLabel(stage: MonthlySirWorkflowStage): string {
  return MONTHLY_SIR_WORKFLOW_STAGE_LABELS[stage];
}

export interface MonthlySirMonthOption {
  value: string;
  label: string;
}

/** Recent Manila months, plus the applied month when it sits outside that window. */
export function buildMonthlySirMonthOptions(
  selected: string,
  now: Date = new Date(),
): MonthlySirMonthOption[] {
  const current = manilaMonthWindow(now);
  let year = current.year;
  let month = current.month;
  const options: MonthlySirMonthOption[] = [];
  for (let index = 0; index < 18; index += 1) {
    const value = `${year}-${String(month).padStart(2, "0")}`;
    options.push({ value, label: formatMonthlySirMonthKey(value) });
    month -= 1;
    if (month === 0) {
      month = 12;
      year -= 1;
    }
  }
  if (selected && !options.some((option) => option.value === selected)) {
    options.unshift({ value: selected, label: formatMonthlySirMonthKey(selected) });
  }
  return options;
}

/**
 * Drawer request wins. Otherwise the only approved in-progress row
 * for the selected branch on this page. Several matches stay unresolved.
 * On All branches nothing is picked: the header keeps only Upload P-COUNT and
 * View reports, instead of file buttons that come and go with the page shown.
 */
export function resolveMonthlySirQuickTarget(
  rows: readonly MonthlySirRow[],
  branchId: string,
  openRow: MonthlySirRow | null,
): MonthlySirRow | null {
  if (openRow) return openRow;
  if (!branchId) return null;
  const matches = rows.filter((row) => {
    if (row.status !== "approved") return false;
    if (row.stockCountSession?.status !== "in_progress") return false;
    return row.branch.id === branchId;
  });
  return matches.length === 1 ? matches[0] : null;
}

export interface MonthlySirTimelineStep {
  label: string;
  detail: string;
  done: boolean;
}

function joinDetail(parts: Array<string | null>): string {
  return parts.filter((part): part is string => Boolean(part)).join(" · ");
}

/**
 * Requested and reviewed use stored people and times.
 * The session step uses status only and sits above upload.
 * Upload stays "Not started" until `uploadedAt` is stored.
 */
export function buildMonthlySirTimeline(row: MonthlySirRow): MonthlySirTimelineStep[] {
  const requestedWhen = formatMonthlySirWhen(row.createdAt);
  const reviewedWhen = formatMonthlySirWhen(row.reviewedAt);
  const uploadedWhen = formatMonthlySirWhen(row.uploadedAt);
  const sessionLabel = monthlySirSessionStatusLabel(row.stockCountSession?.status);

  return [
    {
      label: "Requested",
      done: requestedWhen != null,
      detail:
        joinDetail([monthlySirPersonLabel(row.requestedBy), requestedWhen]) || "Not started",
    },
    {
      label: "Reviewed",
      done: reviewedWhen != null,
      detail:
        reviewedWhen == null
          ? "Not started"
          : joinDetail([monthlySirPersonLabel(row.reviewedBy), reviewedWhen]),
    },
    {
      label: "P-Count session",
      done: sessionLabel != null,
      detail: sessionLabel ?? "Not started",
    },
    {
      label: "Uploaded",
      done: uploadedWhen != null,
      detail:
        uploadedWhen == null
          ? "Not started"
          : joinDetail([monthlySirPersonLabel(row.uploadedBy), uploadedWhen]),
    },
  ];
}
