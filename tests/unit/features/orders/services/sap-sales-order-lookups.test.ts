jest.mock("@/lib/database/client", () => ({ prisma: {} }));
jest.mock("@/features/sap/services/sap-service-layer-client", () => ({
  sapServiceLayerClient: { request: jest.fn() },
}));

import { findDeliveryNotesBySalesOrder, findSalesOrderStates } from "@/features/orders/services/sap-sales-order-import.service";
import { sapServiceLayerClient } from "@/features/sap/services/sap-service-layer-client";
import type { SapServiceLayerCredentials } from "@/features/sap/types/sap-service-layer";

const request = sapServiceLayerClient.request as jest.Mock;

it("looks up many SOs in batches of 20, so the request URL stays short", async () => {
  request.mockImplementation(async ({ path }) => {
    const entries = [...decodeURIComponent(path).matchAll(/DocEntry eq (\d+)/g)].map((m) => Number(m[1]));
    return {
      statusCode: 200,
      data: { value: entries.map((DocEntry) => ({ DocEntry, DocNum: DocEntry, DocumentStatus: "bost_Close" })) },
      rawBody: "",
      headers: {},
    };
  });
  const entries = Array.from({ length: 45 }, (_, i) => i + 1);

  const states = await findSalesOrderStates({} as SapServiceLayerCredentials, entries);

  expect(request).toHaveBeenCalledTimes(3);
  expect(states.size).toBe(45);
});

it("reads every page of DR lines, so no DR is missed", async () => {
  const row = (DocEntry: number, BaseEntry: number) => ({
    DeliveryNotes: { DocEntry },
    "DeliveryNotes/DocumentLines": { BaseEntry },
  });
  const nextLink = "$crossjoin(DeliveryNotes,DeliveryNotes/DocumentLines)?$skip=50";
  request.mockReset().mockImplementation(async ({ path }) => ({
    statusCode: 200,
    data: path.endsWith("$skip=50")
      ? { value: [row(902, 2)] }
      : { value: [row(900, 1), row(901, 1)], "odata.nextLink": nextLink },
    rawBody: "",
    headers: {},
  }));

  const drs = await findDeliveryNotesBySalesOrder({} as SapServiceLayerCredentials, [1, 2]);

  expect(drs).toEqual(
    new Map([
      [1, [900, 901]],
      [2, [902]],
    ]),
  );
});
