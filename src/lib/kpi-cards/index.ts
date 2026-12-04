/**
 * Global KPI cards — single reusable KPI card UI for the whole app.
 * Track down: search "GlobalKpiCards" or import from `@/lib/kpi-cards`.
 */
export { GlobalKpiCards } from "@/lib/kpi-cards/global-kpi-cards";
export { KpiCard } from "@/lib/kpi-cards/kpi-card";
export { buildStatusKpiItems } from "@/lib/kpi-cards/status-kpi-items";
export {
  KPI_STATUS_PARAM,
  applyKpiCardFilter,
  parseKpiCardFilter,
  kpiFilterHref,
  parseKpiStatusParam,
  withKpiStatusParam,
} from "@/lib/kpi-cards/status-filter";
export type { StatusKpiFilter } from "@/lib/kpi-cards/status-kpi-items";
export type { GlobalKpiCardsProps } from "@/lib/kpi-cards/global-kpi-cards";
export type { KpiCardProps } from "@/lib/kpi-cards/kpi-card";
export type { KpiCardItem, KpiCardTone, KpiStatusCount } from "@/lib/kpi-cards/types";
