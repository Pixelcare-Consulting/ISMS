import { DEFAULT_TABLE_PAGE_SIZE } from "@/components/data-table/table-page-size";
import type { DateRangeFilter } from "@/utils/date-range-filter";

export const LOGISTICS_DELIVERIES_PATH = "/logistics/deliveries";
export const LOGISTICS_TRANSFERS_PATH = "/logistics/transfers";
export const LOGISTICS_DELIVERY_TRANSFERS_PATH = "/logistics/delivery-transfers";
export const LOGISTICS_PICKUPS_PATH = "/logistics/pickups";
export const SC_DELIVERIES_PATH = "/service-centers/deliveries";
export const SC_PULLOUTS_PATH = "/service-centers/pullouts";

export function buildLogisticsPageHref(
  basePath: string,
  page: number,
  limit: number = DEFAULT_TABLE_PAGE_SIZE,
  sort?: string,
  sortDir?: string,
  q?: string,
  /** Status KPI card filter (`?status=`). */
  status?: string | null,
  /** List date range (`?from=&to=`), e.g. the Deliveries SP approval date. */
  dateRange?: DateRangeFilter,
): string {
  const params = new URLSearchParams();
  if (q?.trim()) params.set("q", q.trim());
  if (status) params.set("status", status);
  if (dateRange?.from) params.set("from", dateRange.from);
  if (dateRange?.to) params.set("to", dateRange.to);
  if (page > 1) params.set("page", String(page));
  if (limit !== DEFAULT_TABLE_PAGE_SIZE) params.set("limit", String(limit));
  if (sort) params.set("sort", sort);
  if (sort && sortDir) params.set("dir", sortDir);
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}
