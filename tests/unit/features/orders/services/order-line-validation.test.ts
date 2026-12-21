jest.mock("@/features/master-data/repositories/master-data.repository", () => ({
  masterDataRepository: {
    findModel: jest.fn(),
  },
}));

jest.mock("@/features/planogram/repositories/planogram.repository", () => ({
  planogramRepository: {
    findPlanogramEntry: jest.fn(),
    countStockForModel: jest.fn(),
  },
}));

import { masterDataRepository } from "@/features/master-data/repositories/master-data.repository";
import { planogramRepository } from "@/features/planogram/repositories/planogram.repository";
import {
  anyLineOverMaxQty,
  validateOrderLines,
} from "@/features/orders/services/order-line-validation";

const findModel = masterDataRepository.findModel as jest.Mock;
const findPlanogramEntry = planogramRepository.findPlanogramEntry as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
});

describe("validateOrderLines", () => {
  it("rejects a zero-quantity context row before anything is saved", async () => {
    await expect(
      validateOrderLines("tenant-1", "branch-1", "manual", [
        { modelId: "m-context", quantity: 0 },
      ]),
    ).rejects.toThrow("Quantity must be at least 1");

    expect(findModel).not.toHaveBeenCalled();
    expect(findPlanogramEntry).not.toHaveBeenCalled();
  });

  it("rejects a manual create for an off-planogram model", async () => {
    findModel.mockResolvedValue({ skuCode: "SKU-OFF", status: "active" });
    findPlanogramEntry.mockResolvedValue(null);

    await expect(
      validateOrderLines("tenant-1", "branch-1", "manual", [
        { modelId: "m-off", quantity: 1 },
      ]),
    ).rejects.toThrow(
      "SKU SKU-OFF is not on the branch planogram. Use a special order for off-planogram SKUs.",
    );
  });

  it("names Max Qty when a line is over the remaining quantity", async () => {
    findModel.mockResolvedValue({ skuCode: "SKU-1", status: "active" });
    findPlanogramEntry.mockResolvedValue({ maxQty: 5 });
    (planogramRepository.countStockForModel as jest.Mock).mockResolvedValue(3);

    await expect(
      validateOrderLines("tenant-1", "branch-1", "manual", [
        { modelId: "m-1", quantity: 3 },
      ]),
    ).rejects.toThrow("Quantity for SKU-1 exceeds Max Qty (2 remaining of 5)");
  });

  it("accepts an active off-planogram model on a special order", async () => {
    findModel.mockResolvedValue({ skuCode: "SKU-OFF", status: "active" });

    await expect(
      validateOrderLines("tenant-1", "branch-1", "special", [
        { modelId: "m-off", quantity: 2 },
      ]),
    ).resolves.toBeUndefined();

    expect(findPlanogramEntry).not.toHaveBeenCalled();
    expect(planogramRepository.countStockForModel).not.toHaveBeenCalled();
  });
});

describe("anyLineOverMaxQty", () => {
  it("is true only when a planogram line asks for more than Max Qty − STK", async () => {
    findPlanogramEntry.mockImplementation(async (_t: string, _b: string, modelId: string) =>
      modelId === "m-off" ? null : { maxQty: 5 },
    );
    (planogramRepository.countStockForModel as jest.Mock).mockResolvedValue(5);

    await expect(
      anyLineOverMaxQty("tenant-1", "branch-1", [{ modelId: "m-off", quantity: 9 }]),
    ).resolves.toBe(false);
    await expect(
      anyLineOverMaxQty("tenant-1", "branch-1", [{ modelId: "m-1", quantity: 1 }]),
    ).resolves.toBe(true);

    (planogramRepository.countStockForModel as jest.Mock).mockResolvedValue(3);
    await expect(
      anyLineOverMaxQty("tenant-1", "branch-1", [{ modelId: "m-1", quantity: 2 }]),
    ).resolves.toBe(false);
  });
});
