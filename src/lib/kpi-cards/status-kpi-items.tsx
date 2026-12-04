import { StatusCodeBadge } from "@/features/reason-status/components/status-code-badge";
import type { KpiCardItem, KpiStatusCount } from "@/lib/kpi-cards/types";

/** Turns status KPI cards into table filters. */
export interface StatusKpiFilter {
  /** Status code currently in the URL, if any. */
  selected?: string;
  /** List href for a status code, or the unfiltered list when undefined. */
  hrefFor: (status: string | undefined) => string;
}

interface BuildStatusKpiItemsOptions {
  totalLabel: string;
  totalValue: number;
  statuses: KpiStatusCount[];
  /**
   * When true, status cards use StatusCodeBadge (masterdata colors) instead of
   * plain "Name (CODE)" text. Total card stays a neutral label.
   */
  statusBadges?: boolean;
  /** When false, the total card is omitted. Status cards are unchanged. */
  includeTotal?: boolean;
  /**
   * When false, plain-text cards use the status name only.
   * Badge cards keep their own code display.
   */
  showStatusCode?: boolean;
  /**
   * Makes the cards filter the module's table. The total card clears the filter;
   * a status card sets it. Clicking the selected status card again clears it.
   */
  filter?: StatusKpiFilter;
}

function plainStatusLabel(status: KpiStatusCount, showStatusCode: boolean): string {
  if (showStatusCode) return `${status.name} (${status.code})`;
  const name = status.name.trim();
  return name || status.code;
}

/** Builds the "total, then one card per status" item list used by the status KPI strips. */
export function buildStatusKpiItems({
  totalLabel,
  totalValue,
  statuses,
  statusBadges = false,
  includeTotal = true,
  showStatusCode = true,
  filter,
}: BuildStatusKpiItemsOptions): KpiCardItem[] {
  const statusItems: KpiCardItem[] = statuses.map((status) => ({
    key: status.code,
    label: statusBadges ? (
      <StatusCodeBadge
        code={status.code}
        name={status.name}
        color={status.color}
        showCode
        className="max-w-full whitespace-normal text-left"
      />
    ) : (
      plainStatusLabel(status, showStatusCode)
    ),
    value: status.count,
    ...(filter
      ? {
          href: filter.hrefFor(filter.selected === status.code ? undefined : status.code),
          selected: filter.selected === status.code,
        }
      : {}),
  }));

  if (!includeTotal) return statusItems;
  const totalItem: KpiCardItem = {
    key: "total",
    label: totalLabel,
    value: totalValue,
    ...(filter ? { href: filter.hrefFor(undefined), selected: !filter.selected } : {}),
  };
  return [totalItem, ...statusItems];
}
