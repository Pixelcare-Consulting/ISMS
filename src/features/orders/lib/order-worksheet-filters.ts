/**
 * Worksheet filters hide rows only.
 * Callers keep the full line list for quantities, remarks, and totals.
 */

export interface WorksheetLineFilter {
  orderedOnly: boolean;
  modelSearch: string;
  /** Empty string shows every brand. */
  brandId: string;
}

export const EMPTY_WORKSHEET_LINE_FILTER: WorksheetLineFilter = {
  orderedOnly: false,
  modelSearch: "",
  brandId: "",
};

/**
 * Brand choices for the create-order model list.
 * Only brands that appear on this branch's planogram lines. Additional items
 * can use other brands, and those stay out of this list.
 *
 * A branch with nothing on its planogram (a new branch ordering its first
 * stock) gets every brand it was given, so a Special order can still pick a
 * brand and use Additional item.
 */
export function planogramBrandOptions(
  brands: readonly { id: string; name: string }[],
  lines: readonly { brandId: string | null; brandName?: string | null; onPlanogram: boolean }[],
): { id: string; name: string }[] {
  if (!lines.some((line) => line.onPlanogram)) {
    return brands
      .map((brand) => ({ id: brand.id, name: brand.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  const allowed = new Set<string>();
  const namesFromLines = new Map<string, string>();
  for (const line of lines) {
    if (!line.onPlanogram || !line.brandId) continue;
    allowed.add(line.brandId);
    const name = line.brandName?.trim();
    if (name) namesFromLines.set(line.brandId, name);
  }
  const listed = brands
    .filter((brand) => allowed.has(brand.id))
    .map((brand) => ({ id: brand.id, name: brand.name }));
  const seen = new Set(listed.map((brand) => brand.id));
  for (const [id, name] of namesFromLines) {
    if (seen.has(id)) continue;
    listed.push({ id, name });
  }
  listed.sort((a, b) => a.name.localeCompare(b.name));
  return listed;
}

/**
 * Brands handed to the create-order sheet. The planogram's brands when the
 * branch has any planogram line; otherwise every brand in the active-model
 * catalog (plus any already on the sheet), so an empty planogram still lists
 * the brand's models under Additional item.
 */
export function createOrderBrandChoices(
  worksheetBrands: readonly { id: string; name: string }[],
  lines: readonly { onPlanogram: boolean }[],
  catalog: readonly { brandId: string | null; brandName: string | null }[],
): { id: string; name: string }[] {
  if (lines.some((line) => line.onPlanogram)) return [...worksheetBrands];
  const byId = new Map<string, string>();
  for (const brand of worksheetBrands) byId.set(brand.id, brand.name);
  for (const model of catalog) {
    const name = model.brandName?.trim();
    if (model.brandId && name && !byId.has(model.brandId)) byId.set(model.brandId, name);
  }
  return [...byId.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const DEFAULT_CREATE_ORDER_BRAND_NAME = "devant";

/**
 * Brand a new Manual or Special order opens on.
 * Devant when that branch's planogram has it; otherwise the first brand in the list.
 */
export function defaultCreateOrderBrandId(
  brands: readonly { id: string; name: string }[],
): string {
  const devant = brands.find(
    (brand) => brand.name.trim().toLowerCase() === DEFAULT_CREATE_ORDER_BRAND_NAME,
  );
  return devant?.id ?? brands[0]?.id ?? "";
}

/** Fixed worksheet page size. The sheet does not offer a larger page. */
export const WORKSHEET_PAGE_SIZE = 10;

export interface WorksheetFilterableLine {
  skuCode: string;
  name: string;
  brandId: string | null;
  requestedQty: number;
  /** Rows Supply Planning approved without a request count as having a quantity. */
  approvedQty?: number | null;
}

export interface WorksheetTotalLine {
  requestedQty: number;
  approvedQty: number | null;
  srp: number;
  cbm: number;
}

export interface WorksheetOrderTotals {
  requestedAmount: number;
  requestedCbm: number;
  approvedAmount: number;
  approvedCbm: number;
}

export type WorksheetLineTag = "Requested" | "Added";

/**
 * How a row came to be on the order. A requested row stays "Requested" even at approved 0;
 * "Added" is a model Supply Planning gave a quantity without a request.
 */
export function worksheetLineTag(
  line: Pick<WorksheetFilterableLine, "requestedQty" | "approvedQty">,
): WorksheetLineTag | null {
  if (line.requestedQty >= 1) return "Requested";
  return (line.approvedQty ?? 0) > 0 ? "Added" : null;
}

/**
 * Returns the same line objects that still match. It does not copy or clear
 * quantities, remarks, or any other stored field.
 */
export function visibleWorksheetLines<T extends WorksheetFilterableLine>(
  lines: readonly T[],
  filter: WorksheetLineFilter,
): T[] {
  const search = filter.modelSearch.trim().toLowerCase();
  const brandId = filter.brandId.trim();
  return lines.filter((line) => {
    if (filter.orderedOnly && worksheetLineTag(line) === null) return false;
    if (brandId && line.brandId !== brandId) return false;
    if (!search) return true;
    const haystack = `${line.skuCode} ${line.name}`.toLowerCase();
    return haystack.includes(search);
  });
}

export interface WorksheetRequestedSections<T> {
  rows: T[];
  requestedCount: number;
  otherCount: number;
}

/**
 * Requested models first, each group in sheet order. Groups by the request and not the
 * approved qty, so a row stays put while Supply Planning types in it.
 */
export function requestedLinesFirst<T extends { requestedQty: number }>(
  lines: readonly T[],
): WorksheetRequestedSections<T> {
  const requested = lines.filter((line) => line.requestedQty >= 1);
  const others = lines.filter((line) => line.requestedQty < 1);
  return {
    rows: [...requested, ...others],
    requestedCount: requested.length,
    otherCount: others.length,
  };
}

/** Totals always come from the full stored list, never from the visible subset. */
export function worksheetOrderTotals(
  lines: readonly WorksheetTotalLine[],
  options?: { includeApproved?: boolean },
): WorksheetOrderTotals {
  let requestedAmount = 0;
  let requestedCbm = 0;
  let approvedAmount = 0;
  let approvedCbm = 0;
  const includeApproved = options?.includeApproved === true;

  for (const line of lines) {
    if (line.requestedQty >= 1) {
      requestedAmount += line.requestedQty * line.srp;
      requestedCbm += line.requestedQty * line.cbm;
    }
    if (!includeApproved) continue;
    // Supply Planning may approve a model that was not requested.
    const approved = line.approvedQty ?? (line.requestedQty >= 1 ? line.requestedQty : 0);
    if (approved < 1) continue;
    approvedAmount += approved * line.srp;
    approvedCbm += approved * line.cbm;
  }

  return { requestedAmount, requestedCbm, approvedAmount, approvedCbm };
}

export interface WorksheetRequestedFooter {
  lineCount: number;
  quantity: number;
}

/**
 * Page a list that is already filtered.
 * Row numbers stay on the full filtered list: page 2 starts at 11.
 */
export function paginateWorksheetLines<T>(
  lines: readonly T[],
  page: number,
  pageSize: number = WORKSHEET_PAGE_SIZE,
): {
  page: number;
  totalPages: number;
  total: number;
  indexOffset: number;
  rows: T[];
} {
  const size = pageSize > 0 ? pageSize : WORKSHEET_PAGE_SIZE;
  const total = lines.length;
  const totalPages = Math.max(1, Math.ceil(total / size) || 1);
  const requested = Number.isFinite(page) ? Math.trunc(page) : 1;
  const safePage = Math.min(Math.max(1, requested), totalPages);
  const indexOffset = (safePage - 1) * size;
  return {
    page: safePage,
    totalPages,
    total,
    indexOffset,
    rows: lines.slice(indexOffset, indexOffset + size),
  };
}

/** Lines the user is ordering: requested quantity greater than zero. */
export function worksheetRequestedFooter(
  lines: readonly { requestedQty: number }[],
): WorksheetRequestedFooter {
  let lineCount = 0;
  let quantity = 0;
  for (const line of lines) {
    if (!(line.requestedQty > 0)) continue;
    lineCount += 1;
    quantity += line.requestedQty;
  }
  return { lineCount, quantity };
}

/** Left side of the sheet pager. Same wording on the order sheet and analytics. */
export function worksheetTotalsLabel(lineCount: number, quantity: number): string {
  return `Total lines: ${lineCount.toLocaleString()} · Total qty: ${quantity.toLocaleString()}`;
}
