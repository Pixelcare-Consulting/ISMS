import { finalizeDeliveryIfSettled } from "@/features/logistics/services/delivery-posting.service";
import { findOpenReturnLines } from "@/features/logistics/services/delivery-settle";
import { findOpenTransferLines } from "@/features/logistics/services/delivery-transfer-open-lines";
import { acceptInTransitUnit } from "@/features/official-sales/services/accept-in-transit-unit";

jest.mock("@/features/inventory/services/serial-placement", () => ({
  lockSerialNumbers: jest.fn(),
}));
jest.mock("@/features/logistics/services/delivery-posting.service", () => ({
  finalizeDeliveryIfSettled: jest.fn(),
}));
jest.mock("@/features/logistics/services/delivery-settle", () => ({
  findOpenReturnLines: jest.fn(),
  onOpenReturnError: () => "on reject request",
}));
jest.mock("@/features/logistics/services/delivery-transfer-open-lines", () => ({
  findOpenTransferLines: jest.fn(),
}));

const input = {
  tenantId: "t1",
  userId: "u1",
  serialNumberId: "s1",
  serialNo: "SN1",
  branchId: "b1",
  ditCodeId: "dit",
  stkCodeId: "stk",
};

function fakeTx() {
  return {
    branchInventory: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    branchPulloutLine: { findFirst: jest.fn().mockResolvedValue(null) },
    branchTransferLine: { findFirst: jest.fn().mockResolvedValue(null) },
    branchDelivery: { findMany: jest.fn().mockResolvedValue([{ id: "d1" }]) },
    serialNumberHistory: { create: jest.fn() },
  };
}

const run = (tx: ReturnType<typeof fakeTx>) => acceptInTransitUnit(tx as never, input);

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(findOpenTransferLines).mockResolvedValue([]);
  jest.mocked(findOpenReturnLines).mockResolvedValue([]);
});

it("moves DIT to STK and settles the delivery", async () => {
  const tx = fakeTx();
  await run(tx);
  expect(tx.branchInventory.updateMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { tenantId: "t1", branchId: "b1", serialNumberId: "s1", statusCodeId: "dit" },
      data: expect.objectContaining({ statusCodeId: "stk" }),
    }),
  );
  expect(finalizeDeliveryIfSettled).toHaveBeenCalledWith(tx, "t1", "d1");
  expect(tx.serialNumberHistory.create).toHaveBeenCalled();
});

it("accepts a DIT unit that has no open delivery", async () => {
  const tx = fakeTx();
  tx.branchDelivery.findMany.mockResolvedValue([]);
  await run(tx);
  expect(tx.branchInventory.updateMany).toHaveBeenCalled();
  expect(finalizeDeliveryIfSettled).not.toHaveBeenCalled();
});

it.each([
  [
    "delivery unit transfer",
    () => jest.mocked(findOpenTransferLines).mockResolvedValue([{ serialNo: "SN1", transferNo: "UT-1" } as never]),
    "on transfer UT-1",
  ],
  [
    "reject request",
    () => jest.mocked(findOpenReturnLines).mockResolvedValue([{ serialNo: "SN1" } as never]),
    "on reject request",
  ],
])("blocks a unit held by a %s", async (_name, arrange, message) => {
  arrange();
  const tx = fakeTx();
  await expect(run(tx)).rejects.toThrow(message);
  expect(tx.branchInventory.updateMany).not.toHaveBeenCalled();
});

it("blocks a unit on a sent pull-out, but not one SAP redelivered", async () => {
  const tx = fakeTx();
  tx.branchPulloutLine.findFirst.mockResolvedValue({ id: "l1" });
  await expect(run(tx)).rejects.toThrow("pull-out");
  expect(tx.branchPulloutLine.findFirst).toHaveBeenCalledWith(
    expect.objectContaining({ where: expect.objectContaining({ redeliveryDeliveryId: null }) }),
  );
  expect(tx.branchInventory.updateMany).not.toHaveBeenCalled();
});

it("blocks a unit on an open branch transfer", async () => {
  const tx = fakeTx();
  tx.branchTransferLine.findFirst.mockResolvedValue({ transfer: { transferNo: "TR-9" } });
  await expect(run(tx)).rejects.toThrow("SN1 is on transfer TR-9");
  expect(tx.branchInventory.updateMany).not.toHaveBeenCalled();
});

it("fails when the unit is no longer in transit", async () => {
  const tx = fakeTx();
  tx.branchInventory.updateMany.mockResolvedValue({ count: 0 });
  await expect(run(tx)).rejects.toThrow("changed during processing");
});
