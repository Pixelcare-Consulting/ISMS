import { withRequestStock, withWarehouseQty } from "@/features/orders/lib/order-warehouse-stock";
import {
  EMPTY_WORKSHEET_DRAFT,
  projectWorksheetLines,
} from "@/features/orders/lib/order-worksheet-rows";
import type { OrderWorksheetLine } from "@/features/orders/types/order-analytics";

const LINE = {
  modelId: "m1",
  skuCode: "SKU-1",
  modelStatus: "active",
  newlyOrderable: true,
  onPlanogram: true,
  sugQty: 10,
} as OrderWorksheetLine;
const drafts = { m1: { ...EMPTY_WORKSHEET_DRAFT, requestedQty: 5 } };

describe("request stock", () => {
  it("locks a new request at 0 when the warehouse has none", () => {
    const [row] = projectWorksheetLines(
      withRequestStock([LINE], new Set()),
      drafts,
      "manual",
      "create",
    );
    expect(row).toMatchObject({ requestedQty: 0, requestable: false });
    expect(row).not.toHaveProperty("warehouseQty");
  });

  it("keeps the saved quantity of a line already on the order", () => {
    const [row] = projectWorksheetLines(
      withRequestStock([LINE], new Set(), new Map([["m1", 3]])),
      drafts,
      "manual",
      "create",
    );
    expect(row).toMatchObject({ requestedQty: 3, requestable: false });
  });

  it("locks nothing when in stock or unknown", () => {
    for (const skus of [new Set(["SKU-1"]), null]) {
      const [row] = projectWorksheetLines(withRequestStock([LINE], skus), drafts, "manual", "create");
      expect(row).toMatchObject({ requestedQty: 5, requestable: true });
    }
  });
});

describe("Supply Planning stock", () => {
  const typed = { m1: { ...drafts.m1, approvedQty: 4 } };
  const approve = (stock: Record<string, number> | null) =>
    projectWorksheetLines(withWarehouseQty([LINE], stock), typed, "manual", "readonly")[0];

  it("caps the approval at the warehouse stock, and restores it for a stocked warehouse", () => {
    expect(approve({})).toMatchObject({ warehouseQty: 0, outOfStock: true, approvedQty: 0 });
    expect(approve({ "SKU-1": 2 })).toMatchObject({
      warehouseQty: 2,
      outOfStock: false,
      approvedQty: 2,
    });
    expect(approve({ "SKU-1": 9 })?.approvedQty).toBe(4);
  });

  it("locks nothing when stock is unknown", () => {
    expect(approve(null)?.approvedQty).toBe(4);
  });
});
