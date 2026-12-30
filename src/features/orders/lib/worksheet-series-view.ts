/**
 * Model or Series view of the order sheet. Series view keeps one row per model, so
 * quantities are still entered per model, and puts the models of each series together
 * under a series heading. Client-safe: no server imports.
 */

export type WorksheetLineView = "model" | "series";

export const WORKSHEET_LINE_VIEWS: readonly { value: WorksheetLineView; label: string }[] = [
  { value: "model", label: "Model" },
  { value: "series", label: "Series" },
];

/** Heading for models with no series in the product master. */
export const NO_SERIES_LABEL = "No series";

export function worksheetSeriesLabel(line: { seriesName?: string | null }): string {
  return line.seriesName?.trim() || NO_SERIES_LABEL;
}

/** Models grouped by series name, A to Z, with "No series" last. Order inside a series is kept. */
export function linesBySeries<T extends { seriesName?: string | null }>(lines: readonly T[]): T[] {
  return lines
    .map((line, index) => ({ line, index, label: worksheetSeriesLabel(line) }))
    .sort((a, b) => {
      const aNone = a.label === NO_SERIES_LABEL;
      const bNone = b.label === NO_SERIES_LABEL;
      if (aNone !== bNone) return aNone ? 1 : -1;
      return a.label.localeCompare(b.label) || a.index - b.index;
    })
    .map((entry) => entry.line);
}

export interface WorksheetSeriesTotals {
  modelCount: number;
  requestedQty: number;
  /** Branch units in STK status. */
  stockQty: number;
  /** Null when at least one model in the series has no sales figure. */
  salesQty: number | null;
}

export interface WorksheetSeriesLine {
  seriesName?: string | null;
  requestedQty: number;
  inventory: { onHandQty: number };
  salesQty: number | null;
  salesUnavailable: boolean;
}

/** Models, stock, sales and quantity asked for in each series, by heading label. */
export function worksheetSeriesTotals(
  lines: readonly WorksheetSeriesLine[],
): Map<string, WorksheetSeriesTotals> {
  const totals = new Map<string, WorksheetSeriesTotals>();
  for (const line of lines) {
    const label = worksheetSeriesLabel(line);
    const current = totals.get(label) ?? {
      modelCount: 0,
      requestedQty: 0,
      stockQty: 0,
      salesQty: 0,
    };
    const lineSales = line.salesUnavailable ? null : line.salesQty;
    current.modelCount += 1;
    current.requestedQty += Math.max(0, line.requestedQty);
    current.stockQty += line.inventory.onHandQty;
    current.salesQty =
      current.salesQty == null || lineSales == null ? null : current.salesQty + lineSales;
    totals.set(label, current);
  }
  return totals;
}
