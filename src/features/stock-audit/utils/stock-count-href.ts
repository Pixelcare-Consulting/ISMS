import { DEFAULT_TABLE_PAGE_SIZE } from "@/components/data-table/table-page-size";

/** Stock Count list URL. Shared by the list panel and the status KPI cards. */
export function buildStockCountHref(
  page: number,
  limit: number,
  sort?: string,
  sortDir?: string,
  /** Status KPI card filter (`?status=`). */
  status?: string | null,
): string {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (page > 1) params.set("page", String(page));
  if (limit !== DEFAULT_TABLE_PAGE_SIZE) params.set("limit", String(limit));
  if (sort) params.set("sort", sort);
  if (sort && sortDir) params.set("dir", sortDir);
  const query = params.toString();
  return query ? `/inventory/stock-count?${query}` : "/inventory/stock-count";
}
