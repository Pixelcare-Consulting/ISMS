import {
  PRICE_LIST_TEMPLATE_NO_PACKAGE_TYPE,
  priceListTemplateFilterSchema,
} from "@/features/master-data/schemas/price-list-import.schema";

describe("priceListTemplateFilterSchema", () => {
  it("treats an empty filter as no filter", () => {
    expect(priceListTemplateFilterSchema.parse({})).toEqual({
      modelIds: [],
      brandIds: [],
      packageTypeIds: [],
      periodFrom: undefined,
      periodTo: undefined,
    });
  });

  it("treats blank date inputs as no bound", () => {
    const parsed = priceListTemplateFilterSchema.parse({ periodFrom: "", periodTo: " " });
    expect(parsed.periodFrom).toBeUndefined();
    expect(parsed.periodTo).toBeUndefined();
  });

  it("keeps the selected SKUs, brands, package types and dates", () => {
    expect(
      priceListTemplateFilterSchema.parse({
        modelIds: ["m1"],
        brandIds: ["b1", "b2"],
        packageTypeIds: ["p1", PRICE_LIST_TEMPLATE_NO_PACKAGE_TYPE],
        periodFrom: "2026-12-01",
        periodTo: "2027-01-31",
      }),
    ).toEqual({
      modelIds: ["m1"],
      brandIds: ["b1", "b2"],
      packageTypeIds: ["p1", PRICE_LIST_TEMPLATE_NO_PACKAGE_TYPE],
      periodFrom: "2026-12-01",
      periodTo: "2027-01-31",
    });
  });

  it("accepts a single-day range", () => {
    expect(
      priceListTemplateFilterSchema.safeParse({ periodFrom: "2026-12-15", periodTo: "2026-12-15" })
        .success,
    ).toBe(true);
  });

  it.each(["2026-13-01", "2026-12-32", "2026-12", "15-12-2026", "2026-1-5"])(
    "rejects date %s",
    (day) => {
      expect(priceListTemplateFilterSchema.safeParse({ periodFrom: day }).success).toBe(false);
    },
  );

  it("rejects a range that ends before it starts", () => {
    const result = priceListTemplateFilterSchema.safeParse({
      periodFrom: "2027-02-01",
      periodTo: "2027-01-31",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Period from must be on or before Period to.");
  });

  it("rejects blank ids", () => {
    expect(priceListTemplateFilterSchema.safeParse({ modelIds: [""] }).success).toBe(false);
  });
});
