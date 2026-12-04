/** URL param a status KPI card sets to filter its module's table. */
export const KPI_STATUS_PARAM = "status";

const STATUS_CODE_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/** Reads `?status=` from a page's search params. Anything that is not a plain status code is ignored. */
export function parseKpiStatusParam(value: string | string[] | null | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  const trimmed = raw?.trim();
  return trimmed && STATUS_CODE_PATTERN.test(trimmed) ? trimmed : undefined;
}

/** Adds (or removes, when empty) the status filter on a list href built by a module's own builder. */
export function withKpiStatusParam(href: string, status: string | null | undefined): string {
  const [path, query = ""] = href.split("?", 2);
  const params = new URLSearchParams(query);
  const code = parseKpiStatusParam(status);
  if (code) params.set(KPI_STATUS_PARAM, code);
  else params.delete(KPI_STATUS_PARAM);
  const next = params.toString();
  return next ? `${path}?${next}` : path;
}

/**
 * List href for a KPI card on a page whose table already reads `param` from the URL.
 * Keeps every other current search param, goes back to page 1, and sets or clears `param`.
 */
export function kpiFilterHref(
  path: string,
  current: Record<string, string | string[] | undefined>,
  value: string | undefined,
  param: string = KPI_STATUS_PARAM,
): string {
  const params = new URLSearchParams();
  for (const [key, raw] of Object.entries(current)) {
    const entry = Array.isArray(raw) ? raw[0] : raw;
    if (key === "page" || key === param || !entry) continue;
    params.set(key, entry);
  }
  if (value) params.set(param, value);
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

/**
 * Makes the listed cards of a hand-built KPI strip filter the table, the same way
 * status cards do: the `total` card clears the filter, the others set it, and
 * clicking the selected card again clears it. Cards not listed stay plain.
 */
export function applyKpiCardFilter<T extends { key: string; href?: string; selected?: boolean }>(
  items: T[],
  options: {
    selected: string | undefined;
    filterKeys: readonly string[];
    hrefFor: (value: string | undefined) => string;
  },
): T[] {
  const { selected, filterKeys, hrefFor } = options;
  return items.map((item) => {
    if (item.key === "total") {
      return { ...item, href: hrefFor(undefined), selected: !selected };
    }
    if (!filterKeys.includes(item.key)) return item;
    const isSelected = selected === item.key;
    return { ...item, href: hrefFor(isSelected ? undefined : item.key), selected: isSelected };
  });
}

/** Narrows a `?status=` value to one of a strip's filter keys. */
export function parseKpiCardFilter<K extends string>(
  value: string | string[] | undefined,
  keys: readonly K[],
): K | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return keys.find((key) => key === raw);
}
