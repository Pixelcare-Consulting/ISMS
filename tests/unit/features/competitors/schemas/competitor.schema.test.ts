import { createCompetitorObservationSchema } from "@/features/competitors/schemas/competitor.schema";

const base = {
  competitorId: "c1",
  branchId: "b1",
  competitorBrandId: "brand-1",
  modelName: "oled 55",
  category: "tv",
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
});
