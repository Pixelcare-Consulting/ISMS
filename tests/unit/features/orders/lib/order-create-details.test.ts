import { buildOrderCreateDetails, worksheetLinesOnOrder } from "@/features/orders/lib/order-create-details";

describe("buildOrderCreateDetails", () => {
  it("omits a removed model even when that line still has a quantity", () => {
    const details = buildOrderCreateDetails(
      [
        { modelId: "removed", requestedQty: 4, remarks: "drop me" },
        { modelId: "kept", requestedQty: 3, remarks: "  keep  ", poNumber: " PO-77 " },
        { modelId: "zero", requestedQty: 0, remarks: "" },
      ],
      new Set(["removed"]),
    );

    expect(details).toEqual([
      { modelId: "kept", quantity: 3, remarks: "keep", poNumber: "PO-77", additionalItem: false },
    ]);
    expect(details.map((line) => line.modelId)).not.toContain("removed");
  });

  it("marks a line added through Additional item", () => {
    const details = buildOrderCreateDetails(
      [{ modelId: "readded", requestedQty: 9, remarks: "", additionalItem: true }],
      new Set(),
    );

    expect(details).toEqual([
      { modelId: "readded", quantity: 9, remarks: null, poNumber: null, additionalItem: true },
    ]);
  });
});

describe("worksheetLinesOnOrder", () => {
  it("hides planogram rows that were not saved on the order", () => {
    const lines = worksheetLinesOnOrder(
      [
        { modelId: "removed", skuCode: "32STV105" },
        { modelId: "kept", skuCode: "55QUHW01" },
      ],
      new Set(["kept"]),
    );
    expect(lines.map((line) => line.modelId)).toEqual(["kept"]);
  });
});
