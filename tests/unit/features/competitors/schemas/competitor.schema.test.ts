import {
  createCompetitorObservationRequestSchema,
  createCompetitorObservationSchema,
  MAX_OBSERVATIONS_PER_REQUEST,
} from "@/features/competitors/schemas/competitor.schema";

const base = {
  competitorId: "c1",
  branchId: "b1",
  competitorBrandId: "brand-1",
  modelName: "oled 55",
  category: "tv",
  quantity: 3,
  price: 100,
  observedAt: new Date("2026-12-07T12:00:00"),
};

describe("createCompetitorObservationSchema", () => {
  it("requires a brand, uppercases model and category, and keeps a price of zero or more", () => {
    const result = createCompetitorObservationSchema.safeParse(base);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.competitorBrandId).toBe("brand-1");
    expect(result.data.modelName).toBe("OLED 55");
    expect(result.data.category).toBe("TV");
    expect(result.data.price).toBe(100);
    expect("competitorModelId" in result.data).toBe(false);
  });

  it("accepts a zero price and a numeric string", () => {
    const zero = createCompetitorObservationSchema.safeParse({ ...base, price: 0 });
    const text = createCompetitorObservationSchema.safeParse({ ...base, price: "12.50" });
    expect(zero.success).toBe(true);
    expect(text.success).toBe(true);
    if (zero.success) expect(zero.data.price).toBe(0);
    if (text.success) expect(text.data.price).toBe(12.5);
  });

  it("rejects a missing brand, model, category, or price", () => {
    expect(
      createCompetitorObservationSchema.safeParse({ ...base, competitorBrandId: "" }).success,
    ).toBe(false);
    expect(createCompetitorObservationSchema.safeParse({ ...base, modelName: "  " }).success).toBe(
      false,
    );
    expect(createCompetitorObservationSchema.safeParse({ ...base, category: "" }).success).toBe(
      false,
    );
    expect(createCompetitorObservationSchema.safeParse({ ...base, price: "" }).success).toBe(false);
    expect(createCompetitorObservationSchema.safeParse({ ...base, price: null }).success).toBe(
      false,
    );
  });

  it("rejects a negative price and a category longer than 120 characters", () => {
    expect(createCompetitorObservationSchema.safeParse({ ...base, price: -1 }).success).toBe(false);
    expect(
      createCompetitorObservationSchema.safeParse({ ...base, category: "A".repeat(121) }).success,
    ).toBe(false);
  });

  it("drops a competitor model id sent with the observation", () => {
    const result = createCompetitorObservationSchema.safeParse({
      ...base,
      competitorModelId: "model-1",
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).not.toHaveProperty("competitorModelId");
  });

  it("requires a whole-number quantity of 1 or more", () => {
    const text = createCompetitorObservationSchema.safeParse({ ...base, quantity: "12" });
    expect(text.success).toBe(true);
    if (text.success) expect(text.data.quantity).toBe(12);

    for (const quantity of [undefined, null, "", "  ", 0, -2, 1.5, "2.5", "abc"]) {
      expect(createCompetitorObservationSchema.safeParse({ ...base, quantity }).success).toBe(
        false,
      );
    }
  });
});

describe("createCompetitorObservationRequestSchema", () => {
  const header = {
    competitorId: "c1",
    branchId: "b1",
    notes: "  ",
    observedAt: new Date("2026-12-07T12:00:00"),
  };
  const item = {
    competitorBrandId: "brand-1",
    modelName: "oled 55",
    category: "tv",
    quantity: "2",
    price: "100",
  };

  it("keeps several brand lines in one request, each with its own quantity", () => {
    const result = createCompetitorObservationRequestSchema.safeParse({
      ...header,
      items: [item, { ...item, competitorBrandId: "brand-2", modelName: "qled 65", quantity: 5 }],
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.notes).toBeNull();
    expect(result.data.items).toHaveLength(2);
    expect(result.data.items[0]).toMatchObject({ modelName: "OLED 55", quantity: 2, price: 100 });
    expect(result.data.items[1]).toMatchObject({
      competitorBrandId: "brand-2",
      modelName: "QLED 65",
      quantity: 5,
    });
  });

  it("refuses an empty request or one past the line limit", () => {
    expect(
      createCompetitorObservationRequestSchema.safeParse({ ...header, items: [] }).success,
    ).toBe(false);
    expect(
      createCompetitorObservationRequestSchema.safeParse({
        ...header,
        items: Array.from({ length: MAX_OBSERVATIONS_PER_REQUEST + 1 }, () => item),
      }).success,
    ).toBe(false);
  });

  it("points at the line with a missing quantity", () => {
    const result = createCompetitorObservationRequestSchema.safeParse({
      ...header,
      items: [item, { ...item, quantity: "" }],
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues[0]?.path).toEqual(["items", 1, "quantity"]);
    expect(result.error.issues[0]?.message).toBe("Quantity is required");
  });
});
