import {
  linesBySeries,
  NO_SERIES_LABEL,
  worksheetSeriesLabel,
  worksheetSeriesTotals,
} from "@/features/orders/lib/worksheet-series-view";

const line = (
  modelId: string,
  seriesName: string | null | undefined,
  requestedQty = 0,
  { stock = 0, sales = 0 as number | null, salesUnavailable = false } = {},
) => ({
  modelId,
  seriesName,
  requestedQty,
  inventory: { onHandQty: stock },
  salesQty: sales,
  salesUnavailable,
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

  it("totals models, quantity, stock and sales per series", () => {
    const totals = worksheetSeriesTotals([
      line("a", "32STW", 2, { stock: 4, sales: 1 }),
      line("b", "32STW", 3, { stock: 6, sales: 2 }),
      line("c", null, 1, { stock: 5 }),
    ]);
    expect(totals.get("32STW")).toEqual({
      modelCount: 2,
      requestedQty: 5,
      stockQty: 10,
      salesQty: 3,
    });
    expect(totals.get(NO_SERIES_LABEL)).toEqual({
      modelCount: 1,
      requestedQty: 1,
      stockQty: 5,
      salesQty: 0,
    });
  });

  it("has no sales total when any model in the series has no sales figure", () => {
    const totals = worksheetSeriesTotals([
      line("a", "32STW", 0, { sales: null }),
      line("b", "32STW", 0, { sales: 2 }),
      line("c", "43UHD", 0, { sales: 2 }),
      line("d", "43UHD", 0, { sales: 0, salesUnavailable: true }),
      line("e", "55UHW", 0, { sales: 7 }),
    ]);
    expect(totals.get("32STW")?.salesQty).toBeNull();
    expect(totals.get("43UHD")?.salesQty).toBeNull();
    expect(totals.get("55UHW")?.salesQty).toBe(7);
  });
});
