jest.mock("@/lib/database/client", () => {
  const tx = {
    serviceCenterDeliveryLine: { findMany: jest.fn().mockResolvedValue([]) },
    serviceCenterDelivery: { create: jest.fn().mockResolvedValue({ id: "d1" }) },
    serialNumberHistory: { createMany: jest.fn() },
    serialNumber: { updateMany: jest.fn() },
    auditLog: { create: jest.fn() },
  };
  return {
    mockTx: tx,
    prisma: {
      serviceCenterOrder: { findMany: jest.fn(), updateMany: jest.fn() },
      serviceCenterLocation: { findMany: jest.fn().mockResolvedValue([]) },
      serviceCenterDelivery: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    },
  };
});
jest.mock("@/features/sap/services/sap-service-layer-client", () => ({
  sapServiceLayerClient: { request: jest.fn() },
}));
jest.mock("@/features/sap/services/sap-service-layer.service", () => ({
  sapServiceLayerService: { getCredentials: jest.fn().mockResolvedValue({}) },
}));
jest.mock("@/features/reason-status/services/reason-status.service", () => ({
  reasonStatusService: { requireCodeId: jest.fn().mockResolvedValue("code") },
}));
jest.mock("@/features/orders/services/sap-sales-order-import.service", () => ({
  findDeliveryNotesBySalesOrder: jest.fn(),
  findSalesOrderStates: jest.fn(),
}));
jest.mock("@/features/logistics/services/sap-copy-to-follow.service", () => ({
  resolveSerials: jest.fn(async (_tx, _t, _doc, serialNos: string[]) => new Map(serialNos.map((s) => [s, `id-${s}`]))),
}));
jest.mock("@/features/inventory/services/serial-placement", () => ({
  deletePlacementRows: jest.fn(),
  findSentOnPullout: jest.fn(),
  loadCurrentPlacements: jest.fn(),
  lockSerialNumbers: jest.fn(),
}));
jest.mock("@/features/service-center-ops/services/service-center-placement", () => ({
  placeServiceCenterUnits: jest.fn(),
  SC_DR_TRANSACTION_OPTIONS: {},
}));

import * as dbClient from "@/lib/database/client";
import {
  findDeliveryNotesBySalesOrder,
  findSalesOrderStates,
} from "@/features/orders/services/sap-sales-order-import.service";
import { sapServiceLayerClient } from "@/features/sap/services/sap-service-layer-client";
import { checkScOrdersInSap } from "@/features/service-center-ordering/services/sc-order-sap-check.service";

type Mocks = Record<string, Record<string, jest.Mock>>;
const prisma = dbClient.prisma as unknown as Mocks;
const tx = (dbClient as unknown as { mockTx: Mocks }).mockTx;
const drsBySo = findDeliveryNotesBySalesOrder as jest.Mock;
const soStates = findSalesOrderStates as jest.Mock;
const request = sapServiceLayerClient.request as jest.Mock;

/** DR `entry` copied from SO `baseEntry`, shipping one serial. */
const deliveryNote = (entry: number, baseEntry: number) => ({
  DocEntry: entry,
  DocNum: entry,
  DocumentLines: [
    { ItemCode: "A", BaseType: 17, BaseEntry: baseEntry, SerialNumbers: [{ InternalSerialNumber: `SN${entry}` }] },
  ],
});

beforeEach(() => {
  jest.clearAllMocks();
  prisma.serviceCenterOrder.findMany.mockResolvedValue([
    {
      id: "o1",
      orderNumber: "SCO-1",
      serviceCenterId: "sc1",
      serviceCenterLocationId: null,
      sapDocEntry: 1,
      sapDocEntries: [1, 2],
    },
  ]);
  request.mockImplementation(async ({ path }) => {
    const entry = Number(/DeliveryNotes\((\d+)\)/.exec(path)![1]);
    return { statusCode: 200, data: deliveryNote(entry, entry - 900), rawBody: "", headers: {} };
  });
});

it("adds the DR of every SO, including SOs after the first", async () => {
  drsBySo.mockResolvedValue(new Map([[1, [901]], [2, [902]]]));
  soStates.mockResolvedValue(new Map([[1, { closed: true }], [2, { closed: true }]]));

  const result = await checkScOrdersInSap("t1", null, null);

  expect(result).toMatchObject({ deliveriesCreated: 2, serialCount: 2, problems: [] });
  expect(tx.serviceCenterDelivery.create).toHaveBeenCalledTimes(2);
  expect(drsBySo).toHaveBeenCalledWith(expect.anything(), [1, 2]);
  expect(prisma.serviceCenterOrder.updateMany).toHaveBeenCalledTimes(1);
});

it("keeps checking the order while one of its SOs is still open in SAP", async () => {
  drsBySo.mockResolvedValue(new Map([[1, [901]]]));
  soStates.mockResolvedValue(new Map([[1, { closed: true }], [2, { closed: false }]]));

  const result = await checkScOrdersInSap("t1", null, null);

  expect(result.deliveriesCreated).toBe(1);
  expect(prisma.serviceCenterOrder.updateMany).not.toHaveBeenCalled();
});
