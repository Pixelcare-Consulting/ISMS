import {
  editOrderDrafts,
  editOrderHasNewExtraItem,
  editOrderLines,
  editSheetOrderType,
  editedOrderType,
} from "@/features/orders/lib/edit-order-lines";
import { EMPTY_WORKSHEET_DRAFT } from "@/features/orders/lib/order-worksheet-rows";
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
      orderLines: [{ modelId: "a", quantity: 3, note: "rush" }],
      sheetType: "special",
      previous: {},
      additionalIds: new Set(),
    });
    expect(drafts.a).toMatchObject({ requestedQty: 3, remarks: "rush", additionalItem: false });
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
          { modelId: "a", requestedQty: 2, remarks: "  rush  " },
          { modelId: "b", requestedQty: 0, remarks: "" },
          { modelId: "c", requestedQty: 1, remarks: "" },
        ],
        new Set(["c"]),
      ),
    ).toEqual([{ modelId: "a", quantity: 2, remarks: "rush", additionalItem: false }]);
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
      { modelId: "a", quantity: 2, remarks: null, additionalItem: false },
      { modelId: "back", quantity: 9, remarks: null, additionalItem: true },
    ]);
  });
});

describe("extra items on Edit Order", () => {
  it("counts an extra item that is still on the order with a quantity", () => {
    expect(
      editOrderHasNewExtraItem({
        extraIds: new Set(["back"]),
        removedIds: new Set(),
        drafts: { back: { requestedQty: 9 } },
      }),
    ).toBe(true);
  });

  it("ignores an extra item at quantity 0 or removed again", () => {
    expect(
      editOrderHasNewExtraItem({
        extraIds: new Set(["zero", "gone"]),
        removedIds: new Set(["gone"]),
        drafts: { zero: { requestedQty: 0 }, gone: { requestedQty: 4 } },
      }),
    ).toBe(false);
  });

  it("lists a Manual sheet as Special once it has an extra item, so no suggestion cap", () => {
    expect(editSheetOrderType("manual", true)).toBe("special");
    expect(editSheetOrderType("manual", false)).toBe("manual");
    expect(editSheetOrderType("special", false)).toBe("special");
  });
});

describe("type shown before saving", () => {
  it("shows Special when a Manual order's lines change at Pending SP", () => {
    expect(
      editedOrderType({
        orderType: "manual",
        status: "pending_sp",
        linesChanged: true,
        hasNewExtraItem: false,
      }),
    ).toBe("special");
  });

  it("keeps Manual when only notes change at Pending SP", () => {
    expect(
      editedOrderType({
        orderType: "manual",
        status: "pending_sp",
        linesChanged: false,
        hasNewExtraItem: false,
      }),
    ).toBe("manual");
  });

  it("shows Special on a draft once an extra item is added", () => {
    expect(
      editedOrderType({
        orderType: "manual",
        status: "draft",
        linesChanged: true,
        hasNewExtraItem: true,
      }),
    ).toBe("special");
  });
});
