const mockPlanogramUpsert = jest.fn();
const mockPlanogramDeleteMany = jest.fn();
const mockMilDeleteMany = jest.fn();
const mockOpenOrderLines = jest.fn();

jest.mock("@/lib/database/client", () => ({
  prisma: {
    branch: {
      findMany: jest.fn(async () => [
        { id: "b1", name: "Makati", sapCode: "MKT", status: "active" },
      ]),
    },
    productModel: {
      findMany: jest.fn(async () => [
        { id: "m1", skuCode: "OLD-1", status: "active" },
        { id: "m2", skuCode: "NEW-1", status: "active" },
      ]),
    },
    branchPlanogram: {
      findMany: jest.fn(async () => [{ id: "entry-1", branchId: "b1", modelId: "m1" }]),
      upsert: (args: unknown) => mockPlanogramUpsert(args),
      deleteMany: (args: unknown) => mockPlanogramDeleteMany(args),
    },
    branchOrderDetail: { findMany: (args: unknown) => mockOpenOrderLines(args) },
    branchAllowedModel: {
      findMany: jest.fn(async () => [{ branchId: "b1", modelId: "m1" }]),
      upsert: jest.fn(async () => ({})),
    },
    branchMilSetting: {
      upsert: jest.fn(async () => ({})),
      deleteMany: (args: unknown) => mockMilDeleteMany(args),
    },
  },
}));

jest.mock("@/lib/auth/permissions", () => ({ hasPermission: jest.fn().mockReturnValue(true) }));
jest.mock("@/lib/aor/scope", () => ({ getUserBranchIds: jest.fn() }));
jest.mock("@/features/audit/services/audit.service", () => ({
  auditService: { log: jest.fn(), logMany: jest.fn() },
}));

import { planogramImportService } from "@/features/planogram/services/planogram-import.service";

const actor = { tenantId: "t1", userId: "u1", permissions: [] };

describe("planogram import without Max Qty", () => {
  beforeEach(() => {
    mockPlanogramUpsert.mockReset().mockResolvedValue({ id: "entry-new" });
    mockPlanogramDeleteMany.mockReset().mockResolvedValue({ count: 1 });
    mockMilDeleteMany.mockReset().mockResolvedValue({ count: 1 });
    mockOpenOrderLines.mockReset().mockResolvedValue([]);
  });

  it("leaves an existing row alone even when an older file still has shelf_max", async () => {
    const { preview } = await planogramImportService.buildPlan(
      actor,
      Buffer.from("branch_name,sku,shelf_max\nMakati,OLD-1,99\n"),
    );

    expect(preview.errors).toEqual([]);
    expect(preview.rows[0]).toMatchObject({ sku: "OLD-1", action: "skip", changes: [] });
    expect(preview.canApply).toBe(false);
  });

  it("creates a new row without writing Max Qty, so the forecast upload still sets it", async () => {
    const result = await planogramImportService.apply({
      actor,
      file: Buffer.from("branch_name,sku\nMakati,NEW-1\n"),
    });

    expect(result).toMatchObject({ created: 1, updated: 0, allowedModelsAdded: 1 });
    expect(mockPlanogramUpsert).toHaveBeenCalledTimes(1);
    expect(mockPlanogramUpsert.mock.calls[0]?.[0]).toMatchObject({
      create: { tenantId: "t1", branchId: "b1", modelId: "m2" },
      update: {},
    });
    const { create } = mockPlanogramUpsert.mock.calls[0]?.[0] as { create: Record<string, unknown> };
    expect(create).not.toHaveProperty("maxQty");
    expect(create).not.toHaveProperty("maxQtyEditedAt");
  });

  it("treats a blank action as ADD", async () => {
    const { preview } = await planogramImportService.buildPlan(
      actor,
      Buffer.from("branch_name,sku,action\nMakati,NEW-1,\n"),
    );
    expect(preview.errors).toEqual([]);
    expect(preview.rows[0]).toMatchObject({ sku: "NEW-1", action: "create" });
  });

  it("rejects an action other than ADD or DELETE", async () => {
    const { preview } = await planogramImportService.buildPlan(
      actor,
      Buffer.from("branch_name,sku,action\nMakati,NEW-1,REMOVE\n"),
    );
    expect(preview.errors).toHaveLength(1);
    expect(preview.errors[0]?.message).toMatch(/ADD or DELETE/);
    expect(preview.canApply).toBe(false);
  });

  it("DELETE removes the SKU from the branch planogram", async () => {
    const { preview } = await planogramImportService.buildPlan(
      actor,
      Buffer.from("branch_name,sku,action\nMakati,OLD-1,delete\n"),
    );
    expect(preview.errors).toEqual([]);
    expect(preview).toMatchObject({ deleteCount: 1, canApply: true });

    const result = await planogramImportService.apply({
      actor,
      file: Buffer.from("branch_name,sku,action\nMakati,OLD-1,DELETE\n"),
    });
    expect(result).toMatchObject({ created: 0, updated: 0, deleted: 1 });
    expect(mockPlanogramDeleteMany).toHaveBeenCalledWith({
      where: { tenantId: "t1", branchId: "b1", modelId: "m1" },
    });
    expect(mockMilDeleteMany).toHaveBeenCalledTimes(1);
    expect(mockPlanogramUpsert).not.toHaveBeenCalled();
  });

  it("DELETE of a SKU not on the planogram is unchanged", async () => {
    const { preview } = await planogramImportService.buildPlan(
      actor,
      Buffer.from("branch_name,sku,action\nMakati,NEW-1,DELETE\n"),
    );
    expect(preview.errors).toEqual([]);
    expect(preview).toMatchObject({ deleteCount: 0, unchangedCount: 1, canApply: false });
  });

  it("DELETE is blocked while the SKU has open pending orders at that branch", async () => {
    mockOpenOrderLines.mockResolvedValue([{ modelId: "m1", order: { branchId: "b1" } }]);
    const { preview } = await planogramImportService.buildPlan(
      actor,
      Buffer.from("branch_name,sku,action\nMakati,OLD-1,DELETE\n"),
    );
    expect(preview.errors).toHaveLength(1);
    expect(preview.errors[0]?.message).toMatch(/open pending orders/);
  });
});
