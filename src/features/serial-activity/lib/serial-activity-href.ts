import { DEFAULT_TABLE_PAGE_SIZE } from "@/components/data-table/table-page-size";

/** Filters the Serial Number Logs URL keeps. */
export interface SerialActivityFilters {
  type?: string;
  q?: string;
  dateFrom?: string;
  dateTo?: string;
  dir?: string;
}

/** Serial Number Logs URL. Shared by the table and the type KPI cards. */
export function buildSerialActivityHref(
  page: number,
  limit: number,
  filters: SerialActivityFilters = {},
): string {
  const params = new URLSearchParams();
  if (page > 1) params.set("page", String(page));
  if (limit !== DEFAULT_TABLE_PAGE_SIZE) params.set("limit", String(limit));
  if (filters.type) params.set("type", filters.type);
  if (filters.q) params.set("q", filters.q);
  if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
  if (filters.dateTo) params.set("dateTo", filters.dateTo);
  if (filters.dir) params.set("dir", filters.dir);
  const query = params.toString();
  return query
    ? `/audit-logs/serial-numbers?${query}`
    : "/audit-logs/serial-numbers";
}
