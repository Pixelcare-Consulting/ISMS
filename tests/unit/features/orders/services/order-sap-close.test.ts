jest.mock("@/features/sap/services/sap-service-layer-client", () => ({
  sapServiceLayerClient: { request: jest.fn() },
}));
jest.mock("@/features/sap/services/sap-service-layer.service", () => ({
  sapServiceLayerService: { getCredentials: jest.fn().mockResolvedValue({}) },
}));
jest.mock("@/features/orders/services/sap-sales-order-import.service", () => ({
  findDeliveryNotesBySalesOrder: jest.fn(),
}));

import { closeOrderSapDocument } from "@/features/orders/services/order-sap-close";
import { findDeliveryNotesBySalesOrder } from "@/features/orders/services/sap-sales-order-import.service";
import { sapServiceLayerClient } from "@/features/sap/services/sap-service-layer-client";

const request = sapServiceLayerClient.request as jest.Mock;
const drsBySo = findDeliveryNotesBySalesOrder as jest.Mock;

const order = { type: "SO" as const, docEntries: [1, 2, 3], orderNumber: "ORD-1" };

/** SOs 1-3 (DocNum 101-103); `closed` ones are already closed. */
function fakeSap(closed: number[] = []) {
  const closeCalls: number[] = [];
  const ok = (data: unknown) => ({ statusCode: 200, data, rawBody: "", headers: {} });
  request.mockImplementation(async ({ method, path }) => {
    const close = /^\/Orders\((\d+)\)\/Close$/.exec(path);
    if (method === "POST" && close) {
      closeCalls.push(Number(close[1]));
      return ok(null);
    }
    const read = /^\/Orders\((\d+)\)$/.exec(path);
    if (read) {
      const entry = Number(read[1]);
      return ok({ DocNum: 100 + entry, DocumentStatus: closed.includes(entry) ? "bost_Close" : "bost_Open" });
    }
    if (path.startsWith("/DeliveryNotes?")) return ok({ value: [] });
    if (path === "/DeliveryNotes(900)") return ok({ DocNum: 7000 });
    throw new Error(`unexpected ${method} ${path}`);
  });
  return { closeCalls };
}

beforeEach(() => {
  jest.clearAllMocks();
  drsBySo.mockResolvedValue(new Map());
});

describe("closeOrderSapDocument with an order split across documents", () => {
  it("closes every document that is still open", async () => {
    const sap = fakeSap([2]);

    await expect(closeOrderSapDocument("t1", order)).resolves.toEqual({
      docNums: [101, 102, 103],
      closedNow: true,
    });
    expect(sap.closeCalls).toEqual([1, 3]);
  });

  it("closes nothing when any one of them was already copied to a DR", async () => {
    const sap = fakeSap();
    drsBySo.mockResolvedValue(new Map([[3, [900]]]));

    await expect(closeOrderSapDocument("t1", order)).rejects.toThrow(
      "SO 101, 102, 103 was already copied to DR 7000",
    );
    expect(sap.closeCalls).toEqual([]);
    expect(drsBySo).toHaveBeenCalledWith(expect.anything(), [1, 2, 3]);
  });
});
