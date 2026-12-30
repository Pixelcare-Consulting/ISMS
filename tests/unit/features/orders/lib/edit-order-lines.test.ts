import {
  canEditPastMaxQty,
  editOrderDrafts,
  editOrderHasNewExtraItem,
  editOrderLines,
  editOrderOverMaxQty,
  editSheetOrderType,
  editedOrderType,
} from "@/features/orders/lib/edit-order-lines";
import {
  EMPTY_WORKSHEET_DRAFT,
  projectWorksheetLines,
} from "@/features/orders/lib/order-worksheet-rows";
import type { OrderWorksheetLine } from "@/features/orders/types/order-analytics";

function sheetLine(modelId: string, patch: Partial<OrderWorksheetLine> = {}): OrderWorksheetLine {
  return {
    modelId,
    skuCode: modelId.toUpperCase(),
    name: modelId,
    brandId: "brand-1",
    brandName: "Devant",
    modelStatus: "active",
    origin: "planogram",
    newlyOrderable: true,
    onPlanogram: true,
    matchesBrandFilter: true,
    shelfMax: 10,
    srp: 100,
    cbm: 0,
    inventory: {} as OrderWorksheetLine["inventory"],
    salesQty: 0,
    salesAmount: 0,
    salesUnavailable: false,
    sugQty: 5,
    suggestionUnavailableReason: null,
    milDays: 30,
    incomingQty: 0,
    outstandingOrderQty: 0,
    ...patch,
  } as OrderWorksheetLine;
}

describe("Edit Order page drafts", () => {
  it("starts saved lines at their quantity and note, and other models at 0", () => {
    const drafts = editOrderDrafts({
      worksheetLines: [sheetLine("a"), sheetLine("b")],
      orderLines: [{ modelId: "a", quantity: 3, note: "rush", poNumber: "PO-77" }],
      sheetType: "special",
      previous: {},
      additionalIds: new Set(),
    });
    expect(drafts.a).toMatchObject({ requestedQty: 3, remarks: "rush", poNumber: "PO-77", additionalItem: false });
    expect(drafts.b).toEqual(EMPTY_WORKSHEET_DRAFT);
  });

  it("keeps a saved off-planogram line editable", () => {
    const drafts = editOrderDrafts({
      worksheetLines: [sheetLine("off", { newlyOrderable: false, onPlanogram: false })],
      orderLines: [{ modelId: "off", quantity: 2, note: null }],
      sheetType: "special",
      previous: {},
      additionalIds: new Set(),
    });
    expect(drafts.off).toMatchObject({ requestedQty: 2, additionalItem: true });
  });

  it("keeps changes already made when the sheet reloads, and adds new extra items at 1", () => {
    const changed = { ...EMPTY_WORKSHEET_DRAFT, requestedQty: 7 };
    const drafts = editOrderDrafts({
      worksheetLines: [sheetLine("a"), sheetLine("extra", { newlyOrderable: false })],
      orderLines: [{ modelId: "a", quantity: 3, note: null }],
      sheetType: "special",
      previous: { a: changed },
      additionalIds: new Set(["extra"]),
    });
    expect(drafts.a).toBe(changed);
    expect(drafts.extra).toMatchObject({ requestedQty: 1, additionalItem: true });
  });
});

describe("Edit Order page save lines", () => {
  it("saves models with a quantity, trims notes, and leaves removed models out", () => {
    expect(
      editOrderLines(
        [
          { modelId: "a", requestedQty: 2, remarks: "  rush  ", poNumber: " PO-77 " },
          { modelId: "b", requestedQty: 0, remarks: "" },
          { modelId: "c", requestedQty: 1, remarks: "" },
        ],
        new Set(["c"]),
      ),
    ).toEqual([{ modelId: "a", quantity: 2, remarks: "rush", poNumber: "PO-77", additionalItem: false }]);
  });

  it("marks only the models added or put back through Additional item", () => {
    expect(
      editOrderLines(
        [
          { modelId: "a", requestedQty: 2, remarks: "", additionalItem: true },
          { modelId: "back", requestedQty: 9, remarks: "", additionalItem: true },
        ],
        new Set(),
        new Set(["back"]),
      ),
    ).toEqual([
      { modelId: "a", quantity: 2, remarks: null, poNumber: null, additionalItem: false },
      { modelId: "back", quantity: 9, remarks: null, poNumber: null, additionalItem: true },
    ]);
  });
});

describe("extra items on Edit Order", () => {
  it("counts an extra item still on the sheet, even at quantity 0", () => {
    expect(
      editOrderHasNewExtraItem({ extraIds: new Set(["zero"]), removedIds: new Set() }),
    ).toBe(true);
  });

  it("ignores an extra item removed again", () => {
    expect(
      editOrderHasNewExtraItem({ extraIds: new Set(["gone"]), removedIds: new Set(["gone"]) }),
    ).toBe(false);
  });

  it("lists a Manual sheet as Special once it has an extra item, so no suggestion cap", () => {
    expect(editSheetOrderType("manual", true)).toBe("special");
    expect(editSheetOrderType("manual", false)).toBe("manual");
    expect(editSheetOrderType("special", false)).toBe("special");
  });
});

describe("type shown before saving", () => {
  it("keeps Manual when planogram quantities change at Pending SP", () => {
    expect(
      editedOrderType({
        orderType: "manual",
        status: "pending_sp",
        hasNewExtraItem: false,
      }),
    ).toBe("manual");
  });

  it("shows Special at Pending SP once an extra item is added", () => {
    expect(
      editedOrderType({
        orderType: "manual",
        status: "pending_sp",
        hasNewExtraItem: true,
      }),
    ).toBe("special");
  });

  it("shows Special on a draft once an extra item is added", () => {
    expect(
      editedOrderType({
        orderType: "manual",
        status: "draft",
        hasNewExtraItem: true,
      }),
    ).toBe("special");
  });
});

describe("going past Max Qty on Edit Order", () => {
  it("is allowed at Pending SP, or on a draft for someone who can create Special", () => {
    expect(canEditPastMaxQty({ status: "pending_sp", canCreateSpecial: false })).toBe(true);
    expect(canEditPastMaxQty({ status: "draft", canCreateSpecial: true })).toBe(true);
    expect(canEditPastMaxQty({ status: "draft", canCreateSpecial: false })).toBe(false);
  });

  it("lets a planogram row at Max Qty (suggestion 0) take a quantity, uncapped", () => {
    const lines = [sheetLine("full", { sugQty: 0 }), sheetLine("gap", { sugQty: 2 })];
    const drafts = {
      full: { ...EMPTY_WORKSHEET_DRAFT, requestedQty: 1 },
      gap: { ...EMPTY_WORKSHEET_DRAFT, requestedQty: 4 },
    };

    const capped = projectWorksheetLines(lines, drafts, editSheetOrderType("manual", false), "create");
    expect(capped.map((line) => [line.requestable, line.requestedQty])).toEqual([
      [false, 0],
      [true, 2],
    ]);

    const open = projectWorksheetLines(
      lines,
      drafts,
      editSheetOrderType("manual", false, true),
      "create",
    );
    expect(open.map((line) => [line.requestable, line.requestedQty])).toEqual([
      [true, 1],
      [true, 4],
    ]);
    expect(editOrderOverMaxQty(open)).toBe(true);
  });

  it("is not over Max Qty within the suggestion or on an off-planogram row", () => {
    expect(
      editOrderOverMaxQty([
        { requestedQty: 2, onPlanogram: true, sugQty: 2 },
        { requestedQty: 0, onPlanogram: true, sugQty: 0 },
        { requestedQty: 5, onPlanogram: false, sugQty: null },
      ]),
    ).toBe(false);
  });

  it("shows Special before saving once a quantity is past Max Qty", () => {
    expect(
      editedOrderType({
        orderType: "manual",
        status: "pending_sp",
        hasNewExtraItem: false,
        overMaxQty: true,
      }),
    ).toBe("special");
  });
});
