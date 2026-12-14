import { createOrderHasOffPlanQuantity } from "@/features/orders/lib/create-order-special";

const brand = new Map<string, string | null>([
  ["on-plan", "brand-1"],
  ["off-plan", "brand-1"],
  ["other-brand", "brand-2"],
]);

function special(input: {
  qty?: number;
  removed?: boolean;
  additional?: boolean;
  modelId?: string;
  activeBrandId?: string;
}) {
  const modelId = input.modelId ?? "off-plan";
  return createOrderHasOffPlanQuantity({
    activeBrandId: input.activeBrandId ?? "brand-1",
    removedIds: input.removed ? [modelId] : [],
    sheetLines: [
      { modelId: "on-plan", brandId: "brand-1" },
      { modelId, brandId: brand.get(modelId) ?? "brand-1" },
    ],
    additionalIds: input.additional === false ? [] : [modelId],
    brandByModelId: brand,
    drafts: {
      [modelId]: {
        requestedQty: input.qty ?? 1,
        additionalItem: input.additional !== false,
      },
    },
  });
}

describe("create order special clears when off-plan lines are gone", () => {
  it("stays special while an off-plan line still has a quantity", () => {
    expect(special({ qty: 1 })).toBe(true);
  });

  it("clears when that quantity goes back to 0", () => {
    expect(special({ qty: 0 })).toBe(false);
  });

  it("clears when the off-plan line is removed", () => {
    expect(special({ qty: 1, removed: true })).toBe(false);
  });

  it("ignores a shelf-plan line and another brand", () => {
    expect(special({ modelId: "on-plan", additional: false, qty: 3 })).toBe(false);
    expect(special({ modelId: "other-brand", qty: 2 })).toBe(false);
  });
});

describe("a planogram model removed and put back through Additional item", () => {
  it("keeps the order Special, so its quantity is not held to Max Qty", () => {
    expect(
      createOrderHasOffPlanQuantity({
        activeBrandId: "brand-1",
        removedIds: [],
        // Put back on the sheet: it is a planogram line, so it is not in additionalIds.
        sheetLines: [{ modelId: "on-plan", brandId: "brand-1" }],
        additionalIds: [],
        brandByModelId: brand,
        drafts: { "on-plan": { requestedQty: 50, additionalItem: true } },
      }),
    ).toBe(true);
  });
});
