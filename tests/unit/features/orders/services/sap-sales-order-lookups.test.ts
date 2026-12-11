jest.mock("@/lib/database/client", () => ({ prisma: {} }));
jest.mock("@/features/sap/services/sap-service-layer-client", () => ({
  sapServiceLayerClient: { request: jest.fn() },
}));

import { findSalesOrderStates } from "@/features/orders/services/sap-sales-order-import.service";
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
