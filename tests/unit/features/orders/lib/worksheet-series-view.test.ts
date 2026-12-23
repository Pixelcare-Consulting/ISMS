import {
  linesBySeries,
  NO_SERIES_LABEL,
  worksheetSeriesLabel,
  worksheetSeriesTotals,
} from "@/features/orders/lib/worksheet-series-view";

const line = (modelId: string, seriesName: string | null | undefined, requestedQty = 0) => ({
  modelId,
  seriesName,
  requestedQty,
});

describe("order sheet Series view", () => {
  it("puts models of the same series together, A to Z, with no series last", () => {
    const rows = [
      line("a", "55UHW"),
      line("b", null),
      line("c", "32STW"),
      line("d", "55UHW"),
      line("e", "  "),
      line("f", "32STW"),
    ];
    expect(linesBySeries(rows).map((row) => row.modelId)).toEqual(["c", "f", "a", "d", "b", "e"]);
  });

  it("labels a model with no series", () => {
    expect(worksheetSeriesLabel({ seriesName: undefined })).toBe(NO_SERIES_LABEL);
    expect(worksheetSeriesLabel({ seriesName: " 43UHD " })).toBe("43UHD");
  });

  it("counts models and quantity per series", () => {
    const totals = worksheetSeriesTotals([
      line("a", "32STW", 2),
      line("b", "32STW", 3),
      line("c", null, 1),
    ]);
    expect(totals.get("32STW")).toEqual({ modelCount: 2, requestedQty: 5 });
    expect(totals.get(NO_SERIES_LABEL)).toEqual({ modelCount: 1, requestedQty: 1 });
  });
});
