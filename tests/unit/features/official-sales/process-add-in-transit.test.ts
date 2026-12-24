import { markSerialSoldFromStockSource } from "@/features/inventory/services/inventory-serial-moves";
import { officialSalesRepository } from "@/features/official-sales/repositories/official-sales.repository";
import { acceptInTransitUnit } from "@/features/official-sales/services/accept-in-transit-unit";
import { processOfficialSalesRow } from "@/features/official-sales/services/official-sales-process";

jest.mock("@/lib/database/client", () => ({
  prisma: {
    $transaction: jest.fn((run: (tx: unknown) => unknown) =>
      run({
        branchSalesTransaction: {
          findUnique: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({ id: "sale1" }),
        },
        branchSalesTransactionDetail: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({ id: "detail1" }),
        },
      }),
    ),
  },
}));
jest.mock("@/features/audit/services/audit.service", () => ({ auditService: { log: jest.fn() } }));
jest.mock("@/features/inventory/services/inventory-serial-moves", () => ({
  markSerialSoldFromStockSource: jest.fn(),
  restoreSerialToStockSource: jest.fn(),
}));
jest.mock("@/features/official-sales/services/accept-in-transit-unit", () => ({
  acceptInTransitUnit: jest.fn(),
}));
jest.mock("@/features/sales/services/model-price", () => ({
  resolveModelPriceForSales: jest.fn().mockResolvedValue(null),
}));
jest.mock("@/features/official-sales/repositories/official-sales.repository", () => ({
  officialSalesRepository: {
    hasCompletedServiceReturn: jest.fn().mockResolvedValue(false),
    resolveBranch: jest.fn().mockResolvedValue({ id: "b1", name: "Branch 1" }),
    findInventoryBySerial: jest.fn(),
    isPulloutHold: jest.fn().mockResolvedValue(false),
    findSaleDetailBySerialTransBranch: jest.fn().mockResolvedValue(null),
    findOpenSaleDetailBySerial: jest.fn().mockResolvedValue(null),
  },
}));

it("accepts a DIT unit and sells it on ADD", async () => {
  jest.mocked(officialSalesRepository.findInventoryBySerial).mockResolvedValue({
    id: "inv1",
    serialNumberId: "s1",
    branchId: "b1",
    statusCodeId: "dit",
    statusCode: { code: "DIT" },
    serialNumber: { modelId: "m1" },
    branch: { name: "Branch 1" },
  } as never);

  const result = await processOfficialSalesRow(
    "t1",
    "u1",
    {
      id: "row1",
      serial: "SN1",
      drDate: null,
      drNo: null,
      siDate: null,
      siNo: "SI-1",
      branchSold: "Branch 1",
      action: "ADD",
      itemModel: null,
      brand: null,
      saleAmount: 100,
      packageName: null,
    },
    { stkCodeId: "stk", ditCodeId: "dit", sldCodeId: "sld", rsvCodeId: "rsv", ofsCodeId: "ofs" },
  );

  expect(result).toBe("ADD — Official Sold");
  expect(acceptInTransitUnit).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ serialNumberId: "s1", branchId: "b1" }),
  );
  expect(jest.mocked(acceptInTransitUnit).mock.invocationCallOrder[0]).toBeLessThan(
    jest.mocked(markSerialSoldFromStockSource).mock.invocationCallOrder[0],
  );
});
