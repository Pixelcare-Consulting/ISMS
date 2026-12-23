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
}

/** Models and quantity asked for in each series, by heading label. */
export function worksheetSeriesTotals(
  lines: readonly { seriesName?: string | null; requestedQty: number }[],
): Map<string, WorksheetSeriesTotals> {
  const totals = new Map<string, WorksheetSeriesTotals>();
  for (const line of lines) {
    const label = worksheetSeriesLabel(line);
    const current = totals.get(label) ?? { modelCount: 0, requestedQty: 0 };
    current.modelCount += 1;
    current.requestedQty += Math.max(0, line.requestedQty);
    totals.set(label, current);
  }
  return totals;
}
