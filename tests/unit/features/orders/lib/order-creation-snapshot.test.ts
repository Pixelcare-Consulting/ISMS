import {
  mergeOrderCreationSnapshot,
  modelIdsMissingFromSnapshot,
  readOrderCreationSnapshot,
  replaceOrderCreationSnapshot,
  snapshotBrandSalesQty,
  snapshotPlanningFigures,
  worksheetLineFromSnapshot,
} from "@/features/orders/lib/order-creation-snapshot";
import {
  NO_SALES_DII_REASON,
  WORKSHEET_INVENTORY_AMOUNT_BASIS,
  WORKSHEET_SALES_TIME_ZONE,
  type OrderWorksheetLine,
  type OrderWorksheetPayload,
} from "@/features/orders/types/order-analytics";

function line(
  modelId: string,
  patch: Partial<Omit<OrderWorksheetLine, "inventory">> & { onHandQty?: number } = {},
): OrderWorksheetLine {
  const { onHandQty = 5, ...rest } = patch;
  return {
    modelId,
    skuCode: modelId.toUpperCase(),
    name: `Model ${modelId}`,
    brandId: "sony",
    brandName: "Sony",
    modelStatus: "active",
    origin: "planogram",
    newlyOrderable: true,
    onPlanogram: true,
    matchesBrandFilter: true,
    shelfMax: 10,
    srp: 100,
    cbm: 0.5,
    inventory: {
      onHandQty,
      availableToSellQty: onHandQty,
      defectiveQty: 0,
      awaitingPulloutQty: 0,
      transitIncomingQty: 0,
      transitOutgoingQty: 0,
      transitUnclassifiedQty: 0,
      ditQty: 0,
      byStatus: [{ code: "STK", count: onHandQty, color: "green" }],
    },
    salesQty: 2,
    salesAmount: 200,
    salesUnavailable: false,
    sugQty: 5,
    suggestionUnavailableReason: null,
    milDays: 30,
    incomingQty: 0,
    outstandingOrderQty: 0,
    ...rest,
  };
}

function payload(lines: OrderWorksheetLine[]): OrderWorksheetPayload {
  return {
    branchId: "b1",
    branchName: "Branch 1",
    dealerId: null,
    dealerName: null,
    brands: [],
    brandId: null,
    orderType: "manual",
    deliveryFrequencyCode: "F1",
    brandQuotas: [
      { brandId: "sony", quantity: 40, targetDii: 30 },
      { brandId: "lg", quantity: 10, targetDii: 30 },
    ],
    lines,
    summary: {
      branchId: "b1",
      branchName: "Branch 1",
      brandId: null,
      brandName: null,
      brandFiltered: false,
      branchScopeLabel: "Branch 1",
      brandScopeLabel: "All brands",
      metricScopeLabel: "Branch 1, all brands",
      includesHistoricalOrderLines: false,
      offBrandRowCount: 0,
      salesTimeZone: WORKSHEET_SALES_TIME_ZONE,
      salesPeriodLabel: "December 1 to 1",
      inventoryAsOf: "2026-12-01T01:00:00.000Z",
      daysElapsed: 10,
      computedDii: null,
      diiUnavailableReason: null,
      targetDiiDays: null,
      inventoryAmount: 0,
      inventoryAmountBasis: WORKSHEET_INVENTORY_AMOUNT_BASIS,
      salesQty: null,
      salesAmount: null,
      salesUnavailable: false,
    },
  };
}

const CREATED = new Date("2026-12-01T02:00:00.000Z");
const EDITED = new Date("2026-12-02T02:00:00.000Z");
const APPROVED = new Date("2026-12-02T06:00:00.000Z");

describe("mergeOrderCreationSnapshot", () => {
  it("saves only order lines, but brand totals over every worksheet model", () => {
    const snapshot = mergeOrderCreationSnapshot({
      existing: null,
      payload: payload([
        line("a", { onHandQty: 5 }),
        line("b", { onHandQty: 3 }),
        line("c", { brandId: "lg", brandName: "LG", onHandQty: 1, srp: 50 }),
      ]),
      modelIds: ["a"],
      capturedAt: CREATED,
    });

    expect(snapshot.lines.map((row) => row.modelId)).toEqual(["a"]);
    expect(snapshot.lines[0]).not.toHaveProperty("cbm");
    expect(snapshot.lines[0]).not.toHaveProperty("matchesBrandFilter");
    expect(snapshot.lines[0]?.capturedAt).toBe(CREATED.toISOString());
    expect(snapshot.deliveryFrequencyCode).toBe("F1");
    expect(snapshot.brands).toEqual([
      { brandId: "sony", brandName: "Sony", inventoryAmount: 800, salesAmount: 400, salesQty: 4 },
      { brandId: "lg", brandName: "LG", inventoryAmount: 50, salesAmount: 200, salesQty: 2 },
    ]);
  });

  it("keeps saved lines as they were and adds only new models", () => {
    const first = mergeOrderCreationSnapshot({
      existing: null,
      payload: payload([line("a", { onHandQty: 5 }), line("b")]),
      modelIds: ["a"],
      capturedAt: CREATED,
    });
    // Stock moved after creation; the edit adds model b.
    const second = mergeOrderCreationSnapshot({
      existing: first,
      payload: payload([line("a", { onHandQty: 1 }), line("b", { onHandQty: 9 })]),
      modelIds: ["a", "b"],
      capturedAt: EDITED,
    });

    expect(second.lines.map((row) => [row.modelId, row.inventory.onHandQty])).toEqual([
      ["a", 5],
      ["b", 9],
    ]);
    expect(second.capturedAt).toBe(CREATED.toISOString());
    expect(second.lines[1]?.capturedAt).toBe(EDITED.toISOString());
    expect(second.brands).toEqual(first.brands);
  });

  it("marks a brand's sales unavailable when any model's sales failed", () => {
    const snapshot = mergeOrderCreationSnapshot({
      existing: null,
      payload: payload([line("a"), line("b", { salesUnavailable: true, salesQty: null })]),
      modelIds: ["a"],
      capturedAt: CREATED,
    });
    expect(snapshot.brands[0]).toMatchObject({ salesAmount: null, salesQty: null });
  });
});

describe("replaceOrderCreationSnapshot", () => {
  it("replaces a saved line's on-hand, and the brand inventory amount follows that replacement", () => {
    const saved = mergeOrderCreationSnapshot({
      existing: null,
      payload: payload([
        line("a", { onHandQty: 5, srp: 100, salesQty: 2, sugQty: 5 }),
        line("b", { onHandQty: 3, srp: 100 }),
        line("c", { brandId: "lg", brandName: "LG", onHandQty: 2, srp: 50 }),
      ]),
      modelIds: ["a"],
      capturedAt: CREATED,
    });
    expect(saved.lines[0]?.inventory.onHandQty).toBe(5);
    expect(saved.brands).toEqual([
      { brandId: "sony", brandName: "Sony", inventoryAmount: 800, salesAmount: 400, salesQty: 4 },
      { brandId: "lg", brandName: "LG", inventoryAmount: 100, salesAmount: 200, salesQty: 2 },
    ]);

    const replaced = replaceOrderCreationSnapshot({
      payload: payload([
        line("a", { onHandQty: 1, srp: 80, salesQty: 9, salesAmount: 720, sugQty: 4 }),
        line("b", { onHandQty: 4, srp: 100 }),
        line("c", { brandId: "lg", brandName: "LG", onHandQty: 8, srp: 50 }),
      ]),
      modelIds: ["a"],
      capturedAt: APPROVED,
    });

    expect(replaced.approvalRecord).toBe(true);
    expect(replaced.capturedAt).toBe(APPROVED.toISOString());
    expect(replaced.lines).toHaveLength(1);
    expect(replaced.lines[0]).toMatchObject({
      modelId: "a",
      srp: 80,
      salesQty: 9,
      sugQty: 4,
      capturedAt: APPROVED.toISOString(),
    });
    // The count from the first save does not survive approval.
    expect(replaced.lines[0]?.inventory.onHandQty).toBe(1);
    expect(replaced.lines[0]?.inventory.onHandQty).not.toBe(saved.lines[0]?.inventory.onHandQty);
    // Brand inventory is on-hand times price for every model at the branch, including ones not ordered.
    expect(replaced.brands).toEqual([
      { brandId: "sony", brandName: "Sony", inventoryAmount: 480, salesAmount: 920, salesQty: 11 },
      { brandId: "lg", brandName: "LG", inventoryAmount: 400, salesAmount: 200, salesQty: 2 },
    ]);
    expect(readOrderCreationSnapshot(JSON.parse(JSON.stringify(replaced)))).toEqual(replaced);
  });

  it("sets total inventory amount to inventory amount plus the approved amount", () => {
    const snapshot = replaceOrderCreationSnapshot({
      payload: payload([
        line("a", { onHandQty: 1, srp: 80 }),
        line("b", { onHandQty: 4, srp: 100 }),
        line("c", { brandId: "lg", brandName: "LG", onHandQty: 8, srp: 50 }),
      ]),
      modelIds: ["a", "c"],
      capturedAt: APPROVED,
    });
    const figures = snapshotPlanningFigures({
      snapshot,
      rows: [
        { brandId: "sony", srp: 80, cbm: 0.5, requestedQty: 2, approvedQty: 3 },
        { brandId: "lg", srp: 50, cbm: 1, requestedQty: 1, approvedQty: 2 },
      ],
      brandId: "",
    });

    expect(figures.inventoryAmount).toBe(880);
    expect(figures.approvedOrderAmount).toBe(3 * 80 + 2 * 50);
    expect(figures.totalInventoryAmount).toBe(
      figures.inventoryAmount + figures.approvedOrderAmount,
    );
  });

  it("does not mark a first save as an approval record", () => {
    const saved = mergeOrderCreationSnapshot({
      existing: null,
      payload: payload([line("a")]),
      modelIds: ["a"],
      capturedAt: CREATED,
    });
    const read = readOrderCreationSnapshot(JSON.parse(JSON.stringify(saved)));
    expect(read?.approvalRecord).toBeUndefined();
    expect(saved.approvalRecord).toBeUndefined();
  });
});

describe("modelIdsMissingFromSnapshot", () => {
  it("lists each order model the snapshot does not cover", () => {
    const snapshot = mergeOrderCreationSnapshot({
      existing: null,
      payload: payload([line("a"), line("b")]),
      modelIds: ["a"],
      capturedAt: CREATED,
    });
    expect(modelIdsMissingFromSnapshot(snapshot, ["a", "b", "b"])).toEqual(["b"]);
    expect(modelIdsMissingFromSnapshot(null, ["a"])).toEqual(["a"]);
  });
});

describe("readOrderCreationSnapshot", () => {
  const saved = mergeOrderCreationSnapshot({
    existing: null,
    payload: payload([line("a"), line("b")]),
    modelIds: ["a", "b"],
    capturedAt: CREATED,
  });

  it("round-trips a saved snapshot through JSON", () => {
    expect(readOrderCreationSnapshot(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
  });

  it("rejects other JSON and skips lines that cannot be shown", () => {
    expect(readOrderCreationSnapshot(null)).toBeNull();
    expect(readOrderCreationSnapshot({ kind: "order-review-snapshot", version: 1 })).toBeNull();
    expect(readOrderCreationSnapshot({ ...saved, version: 2 })).toBeNull();

    const broken = JSON.parse(JSON.stringify(saved));
    broken.lines[1].inventory = null;
    expect(readOrderCreationSnapshot(broken)?.lines.map((row) => row.modelId)).toEqual(["a"]);
  });
});

describe("snapshot display", () => {
  const snapshot = mergeOrderCreationSnapshot({
    existing: null,
    payload: payload([
      line("a", { onHandQty: 5 }),
      line("b", { onHandQty: 3 }),
      line("c", { brandId: "lg", brandName: "LG", onHandQty: 2, srp: 50, salesAmount: 0 }),
    ]),
    modelIds: ["a", "c"],
    capturedAt: CREATED,
  });

  it("uses the model's current CBM on a saved line", () => {
    const saved = snapshot.lines[0]!;
    expect(worksheetLineFromSnapshot(saved, 0.75)).toMatchObject({
      modelId: "a",
      cbm: 0.75,
      matchesBrandFilter: true,
    });
    expect(worksheetLineFromSnapshot(saved, null).cbm).toBe(0);
  });

  it("gives saved brand sales for the rate column", () => {
    expect(snapshotBrandSalesQty(snapshot).get("sony")).toBe(4);
  });

  it("computes figures from saved totals, saved price and current CBM", () => {
    const rows = [
      { brandId: "sony", srp: 100, cbm: 0.5, requestedQty: 4, approvedQty: 3 },
      { brandId: "lg", srp: 50, cbm: 1, requestedQty: 2, approvedQty: null },
    ];
    const all = snapshotPlanningFigures({ snapshot, rows, brandId: "" });
    expect(all).toMatchObject({
      quotaQty: 50,
      targetDiiDays: 30,
      inventoryAmount: 900,
      approvedOrderAmount: 300,
      totalInventoryAmount: 1200,
      totalCbm: 3.5,
      salesUnavailable: false,
    });
    // 900 stock / (400 sales over 10 days)
    expect(all.computedDii).toBeCloseTo(22.5);

    const lg = snapshotPlanningFigures({ snapshot, rows, brandId: "lg" });
    expect(lg).toMatchObject({
      quotaQty: 10,
      inventoryAmount: 100,
      approvedOrderAmount: 0,
      totalCbm: 2,
      computedDii: null,
      diiUnavailableReason: NO_SALES_DII_REASON,
    });
  });
});
