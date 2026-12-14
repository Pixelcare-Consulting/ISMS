const tx = {
  branchReturnRequest: { updateMany: jest.fn() },
  branchSalesTransaction: { update: jest.fn() },
  serialNumberHistory: { create: jest.fn() },
};

jest.mock("@/lib/database/client", () => ({
  prisma: {
    branchReturnRequest: { findFirst: jest.fn() },
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  },
}));
jest.mock("@/features/sales/services/sale-return-requests", () => ({
  settleSaleAtrAfterReturn: jest.fn().mockResolvedValue("open"),
}));
jest.mock("@/features/audit/services/audit.service", () => ({
  auditService: { log: jest.fn() },
}));
jest.mock("@/features/inventory-approvals/services/return-approvals", () => ({
  recordReturnCancelled: jest.fn(),
}));
jest.mock("@/features/sales/services/return-unit-hold", () => ({
  ...jest.requireActual("@/features/sales/services/return-unit-hold"),
  loadReturnReserveCodeIds: jest.fn(),
  restoreSerialAfterReturnReject: jest.fn(),
}));
jest.mock("@/features/service-center-ops/services/sc-service-return.service", () => ({
  scServiceReturnService: { findForBranchSale: jest.fn(), cancel: jest.fn() },
}));

import { recordReturnCancelled } from "@/features/inventory-approvals/services/return-approvals";
import {
  cancelBranchReturn,
  cancelReturnInputSchema,
  cancelSuccessMessage,
} from "@/features/sales/services/return-cancel";
import {
  loadReturnReserveCodeIds,
  restoreSerialAfterReturnReject,
} from "@/features/sales/services/return-unit-hold";
import { settleSaleAtrAfterReturn } from "@/features/sales/services/sale-return-requests";
import { scServiceReturnService } from "@/features/service-center-ops/services/sc-service-return.service";
import { prisma } from "@/lib/database/client";

const findRequest = prisma.branchReturnRequest.findFirst as jest.Mock;
const actor = { tenantId: "t1", userId: "u1" };
const codes = { sldCodeId: "sld", ofsCodeId: "ofs", rsvCodeId: "rsv", odrfCodeId: "odrf" };

function request(overrides: Record<string, unknown> = {}) {
  return {
    id: "rr1",
    status: "pending_tl",
    saleId: "sale1",
    actionType: "replacement",
    evaluatedAt: null,
    documentType: { name: "Dealer Initiated Replacement" },
    saleDetail: { serialNumberId: "sn1" },
    sale: { transactionNo: "TXN-1", branchId: "b1" },
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  tx.branchReturnRequest.updateMany.mockResolvedValue({ count: 1 });
  jest.mocked(loadReturnReserveCodeIds).mockResolvedValue(codes);
  jest.mocked(restoreSerialAfterReturnReject).mockResolvedValue({ serialNumberId: "sn1", restoredCode: "OFS" });
});

describe("cancelBranchReturn", () => {
  it("cancels an open request, restores the unit's prior status and reopens the sale", async () => {
    findRequest.mockResolvedValue(request());

    const result = await cancelBranchReturn(actor, { returnRequestId: "rr1", reason: "  Wrong unit  " });

    expect(result).toEqual({ path: "branch", restoredCode: "OFS" });
    expect(tx.branchReturnRequest.updateMany).toHaveBeenCalledWith({
      where: { id: "rr1", tenantId: "t1", status: "pending_tl" },
      data: expect.objectContaining({ status: "cancelled", cancelledById: "u1", cancelReason: "Wrong unit" }),
    });
    expect(settleSaleAtrAfterReturn).toHaveBeenCalledWith(tx, "sale1");
    expect(restoreSerialAfterReturnReject).toHaveBeenCalledWith(tx, {
      tenantId: "t1",
      userId: "u1",
      soldBranchId: "b1",
      returnRequestId: "rr1",
      codes,
      holdCode: "RSV",
    });
    expect(tx.serialNumberHistory.create).toHaveBeenCalledWith({
      data: {
        tenantId: "t1",
        serialNumberId: "sn1",
        txnType: "replacement",
        details: "Replacement cancelled on TXN-1: Wrong unit (request rr1)",
        status: "Official Sold",
        createdById: "u1",
      },
    });
    expect(recordReturnCancelled).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ sourceType: "SALES_RETURN", sourceId: "rr1", serialNumberId: "sn1" }),
      { step: "TL_APPROVAL", decidedById: "u1", remarks: "Wrong unit" },
    );
  });

  it("cancels an approved request too", async () => {
    findRequest.mockResolvedValue(request({ status: "approved" }));

    await cancelBranchReturn(actor, { returnRequestId: "rr1", reason: "Customer changed mind" });

    expect(tx.branchReturnRequest.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "rr1", tenantId: "t1", status: "approved" } }),
    );
  });

  it("has no approval step to close for a type approved at request time", async () => {
    findRequest.mockResolvedValue(
      request({ status: "approved", documentType: { name: "Branch Return" }, evaluatedAt: null }),
    );

    await cancelBranchReturn(actor, { returnRequestId: "rr1", reason: "Duplicate" });

    expect(recordReturnCancelled).toHaveBeenCalledWith(tx, expect.anything(), {
      step: null,
      decidedById: "u1",
      remarks: "Duplicate",
    });
  });

  it("still logs the cancel on the serial when the request never held the unit", async () => {
    findRequest.mockResolvedValue(request({ actionType: "return" }));
    jest.mocked(restoreSerialAfterReturnReject).mockResolvedValue(null);

    const result = await cancelBranchReturn(actor, { returnRequestId: "rr1", reason: "Duplicate" });

    expect(result).toEqual({ path: "branch", restoredCode: null });
    expect(tx.serialNumberHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        serialNumberId: "sn1",
        txnType: "return",
        details: "Return cancelled on TXN-1: Duplicate (request rr1)",
        status: null,
      }),
    });
  });

  it("logs nothing for a TO-FOLLOW line with no serial", async () => {
    findRequest.mockResolvedValue(request({ saleDetail: { serialNumberId: null } }));
    jest.mocked(restoreSerialAfterReturnReject).mockResolvedValue(null);

    await cancelBranchReturn(actor, { returnRequestId: "rr1", reason: "Duplicate" });

    expect(tx.serialNumberHistory.create).not.toHaveBeenCalled();
  });

  it("refuses a completed request", async () => {
    findRequest.mockResolvedValue(request({ status: "completed" }));

    await expect(cancelBranchReturn(actor, { returnRequestId: "rr1", reason: "Late" })).rejects.toThrow(
      "already completed",
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each(["rejected", "cancelled"])("refuses a %s request", async (status) => {
    findRequest.mockResolvedValue(request({ status }));

    await expect(cancelBranchReturn(actor, { returnRequestId: "rr1", reason: "Late" })).rejects.toThrow(
      "already closed",
    );
  });

  it("fails when someone moved the request meanwhile", async () => {
    findRequest.mockResolvedValue(request());
    tx.branchReturnRequest.updateMany.mockResolvedValue({ count: 0 });

    await expect(cancelBranchReturn(actor, { returnRequestId: "rr1", reason: "x" })).rejects.toThrow(
      "Refresh and try again",
    );
  });

  it.each(["pending_sc", "awaiting_stock"])(
    "cancels a service request at %s through the service center process",
    async (status) => {
      findRequest.mockResolvedValue(request({ status }));
      jest.mocked(scServiceReturnService.findForBranchSale).mockResolvedValue({ id: "sc-rr1" });
      jest.mocked(scServiceReturnService.cancel).mockResolvedValue({
        specialOrder: { kind: "sap_closed", orderNumber: "SCO-1", sapSoNum: "501" },
      });

      const result = await cancelBranchReturn(actor, { returnRequestId: "rr1", reason: "Not needed" });

      expect(scServiceReturnService.cancel).toHaveBeenCalledWith(
        { tenantId: "t1", userId: "u1", scopedServiceCenterIds: null },
        { returnRequestId: "sc-rr1", reason: "Not needed" },
      );
      expect(result).toEqual({
        path: "service_center",
        specialOrder: { kind: "sap_closed", orderNumber: "SCO-1", sapSoNum: "501" },
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    },
  );

  it("requires a reason", async () => {
    await expect(cancelBranchReturn(actor, { returnRequestId: "rr1", reason: "   " })).rejects.toThrow(
      "reason",
    );
    expect(findRequest).not.toHaveBeenCalled();
  });
});

describe("cancelReturnInputSchema", () => {
  it("trims the reason and rejects an empty one", () => {
    expect(cancelReturnInputSchema.parse({ returnRequestId: "rr1", reason: " ok " }).reason).toBe("ok");
    expect(cancelReturnInputSchema.safeParse({ returnRequestId: "rr1", reason: "  " }).success).toBe(false);
  });
});

describe("cancelSuccessMessage", () => {
  it("names the special order and the closed SAP SO", () => {
    expect(cancelSuccessMessage({ kind: "none" })).not.toContain("Special order");
    expect(cancelSuccessMessage({ kind: "pending", orderNumber: "SCO-1" })).toContain(
      "Special order SCO-1 was cancelled.",
    );
    expect(cancelSuccessMessage({ kind: "sap_closed", orderNumber: "SCO-1", sapSoNum: "501" })).toContain(
      "SAP SO 501 closed",
    );
  });
});
