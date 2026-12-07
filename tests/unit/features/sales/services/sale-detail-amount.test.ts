jest.mock("@/lib/database/client", () => ({ prisma: {} }));

import { saleDetailSchema } from "@/features/sales/services/sale-encode";

const line = {
  packageTypeId: "pkg",
  brandId: "brand",
  modelId: "model",
  serialNumberId: "serial",
};

describe("sale line amount", () => {
  it.each([undefined, null, "", "   "])("is required (%p)", (saleAmount) => {
    expect(saleDetailSchema.safeParse({ ...line, saleAmount }).success).toBe(false);
  });

  it("accepts 0 for a free item", () => {
    expect(saleDetailSchema.parse({ ...line, saleAmount: 0 }).saleAmount).toBe(0);
  });

  it("accepts a numeric string", () => {
    expect(saleDetailSchema.parse({ ...line, saleAmount: "1500.50" }).saleAmount).toBe(1500.5);
  });

  it.each([-1, "abc"])("rejects %p", (saleAmount) => {
    expect(saleDetailSchema.safeParse({ ...line, saleAmount }).success).toBe(false);
  });
});
