jest.mock("@/lib/database/client", () => {
  const tx = {
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn(),
    branchDelivery: { findFirst: jest.fn(), update: jest.fn() },
    serialNumber: { findMany: jest.fn(), updateMany: jest.fn(), createMany: jest.fn() },
    productModel: { findMany: jest.fn() },
    branchInventory: { updateMany: jest.fn(), createMany: jest.fn() },
    warehouseInventory: { deleteMany: jest.fn() },
    branchDeliveryLine: { createMany: jest.fn() },
    branchPulloutLine: { findMany: jest.fn() },
    serviceCenterPulloutDetail: { findMany: jest.fn() },
    serialNumberHistory: { createMany: jest.fn() },
    reasonStatusCode: { findFirst: jest.fn() },
    deliverySapDocument: { upsert: jest.fn() },
    auditLog: { create: jest.fn() },
  };
  return {
    mockTx: tx,
    prisma: {
      branchDelivery: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        findFirstOrThrow: jest.fn(),
        updateMany: jest.fn(),
      },
      deliverySapDocument: {
        findMany: jest.fn(),
        updateMany: jest.fn(),
        create: jest.fn(),
        upsert: jest.fn(),
      },
      $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    },
  };
});
jest.mock("@/features/sap/services/sap-service-layer-client", () => ({
  sapServiceLayerClient: { request: jest.fn() },
}));
jest.mock("@/features/sap/services/sap-service-layer.service", () => ({
  sapServiceLayerService: { getCredentials: jest.fn() },
}));
jest.mock("@/features/sap/repositories/sap-sync-cursor.repository", () => ({
  sapSyncCursorRepository: { get: jest.fn(), advance: jest.fn(), recordError: jest.fn() },
}));
jest.mock("@/features/reason-status/services/reason-status.service", () => ({
  reasonStatusService: {
    requireCodeId: jest.fn(async (_t: string, _c: string, code: string) => `inv-${code}`),
  },
}));
jest.mock("@/features/logistics/services/sap-copy-to-follow.notifier", () => ({
  notifyCopyToAttention: jest.fn(async () => "none"),
}));
jest.mock("@/features/orders/services/sap-sales-order-import.service", () => ({
  importSapSalesOrders: jest.fn(async () => ({
    enabled: true,
    imported: 0,
    skipped: 0,
    skipReasons: [],
  })),
  findDeliveryNotesBySalesOrder: jest.fn(async () => new Map()),
  findSalesOrderStates: jest.fn(async () => new Map()),
}));
jest.mock("@/features/inventory/services/serial-placement", () => ({
  ...jest.requireActual("@/features/inventory/services/serial-placement"),
  loadCurrentPlacements: jest.fn(),
  lockSerialNumbers: jest.fn(),
  lockSerialRegistrations: jest.fn(),
}));

jest.mock("@/features/logistics/services/delivery-scope", () => ({ authorizeDeliveryScope: jest.fn() }));

import * as dbClient from "@/lib/database/client";
import { loadCurrentPlacements } from "@/features/inventory/services/serial-placement";
import { runSapCopyToFollow, syncDeliveryDrDetails } from "@/features/logistics/services/sap-copy-to-follow.service";
import {
  findDeliveryNotesBySalesOrder,
  findSalesOrderStates,
  importSapSalesOrders,
} from "@/features/orders/services/sap-sales-order-import.service";
import { sapSyncCursorRepository } from "@/features/sap/repositories/sap-sync-cursor.repository";
import { sapServiceLayerClient } from "@/features/sap/services/sap-service-layer-client";
import { sapServiceLayerService } from "@/features/sap/services/sap-service-layer.service";

type Mocks = Record<string, Record<string, jest.Mock>>;
const mockTx = (dbClient as unknown as { mockTx: Mocks }).mockTx;
const mockPrisma = dbClient.prisma as unknown as Mocks;
const request = sapServiceLayerClient.request as jest.Mock;
const cursor = sapSyncCursorRepository as unknown as Record<string, jest.Mock>;
const placements = loadCurrentPlacements as jest.Mock;

const COPIED_IT = {
  DocEntry: 491349,
  DocNum: 494398,
  DocDate: "2026-10-27T00:00:00Z",
  U_ISMS_PO_No: "ITR#2026-10-89938",
  ToWarehouse: "ABL003",
  StockTransferLines: [
    {
      ItemCode: "55QUHW01",
      BaseType: "InventoryTransferRequest",
      BaseEntry: 368865,
      SerialNumbers: [{ InternalSerialNumber: "SN1" }],
    },
  ],
};

const ok = (data: unknown) => ({ statusCode: 200, data, rawBody: JSON.stringify(data) });

/** SAP: one IT page with our IT and a foreign one, then empty; DRs always empty. */
function sapWith(itDoc: Record<string, unknown> = COPIED_IT) {
  let itPages = 0;
  request.mockImplementation(async ({ path }: { path: string }) => {
    if (path.startsWith("/StockTransfers(")) return ok(itDoc);
    if (path.startsWith("/StockTransfers?")) {
      itPages += 1;
      return ok({
        value:
          itPages === 1
            ? [
                { DocEntry: 491348, U_ISMS_PO_No: "UTR-MVKJ5R3V" },
                { DocEntry: 491349, U_ISMS_PO_No: "ITR#2026-10-89938" },
              ]
            : [],
      });
    }
    return ok({ value: [] });
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  (sapServiceLayerService.getCredentials as jest.Mock).mockResolvedValue({ id: "c1" });
  cursor.get.mockResolvedValue({ lastKey: "491300" });
  mockPrisma.deliverySapDocument.findMany.mockResolvedValue([]);
  mockPrisma.deliverySapDocument.updateMany.mockResolvedValue({ count: 0 });
  // Only the lookup by ISMS order number finds the open ITR delivery.
  mockPrisma.branchDelivery.findMany.mockImplementation(
    async ({ where }: { where: { order?: { orderNumber?: unknown } } }) =>
      where.order?.orderNumber
        ? [
            {
              id: "del1",
              order: { orderNumber: "ITR#2026-10-89938", sapDocType: "ITR", sapDocEntry: 368865 },
            },
          ]
        : [],
  );
  mockTx.branchDelivery.findFirst.mockResolvedValue({
    branchId: "b1",
    deliveryNo: "DEL-1",
    sapDocEntry: null,
    statusCode: { code: "approved" },
    lines: [],
  });
  mockTx.branchPulloutLine.findMany.mockResolvedValue([]);
  mockTx.serviceCenterPulloutDetail.findMany.mockResolvedValue([]);
  mockTx.serialNumber.findMany.mockResolvedValue([{ id: "s1", serialNo: "SN1", deletedAt: null }]);
  mockTx.reasonStatusCode.findFirst.mockResolvedValue({ id: "wf-pending" });
  // The serial sync already made it Stock at the source branch.
  placements.mockResolvedValue([
    {
      table: "branch",
      id: "bi1",
      serialNumberId: "s1",
      serialNo: "SN1",
      tenantId: "t1",
      place: "branch Source",
      branchId: "b-source",
      warehouseId: null,
      warehouseLocationId: null,
      serviceCenterId: null,
      serviceCenterLocationId: null,
      statusCode: "STK",
    },
  ]);
  mockTx.branchInventory.updateMany.mockResolvedValue({ count: 1 });
});

it("applies only the IT that belongs to an open ISMS delivery and moves the cursor past the page", async () => {
  sapWith();

  const result = await runSapCopyToFollow("t1");

  expect(result).toMatchObject({ applied: 1, failed: 0, flagged: 0, scanned: 2 });
  const listPath = decodeURIComponent(
    request.mock.calls.find(([arg]) => arg.path.startsWith("/StockTransfers?"))[0].path,
  );
  expect(listPath).toContain("U_ISMS_PO_No ne null and DocEntry gt 491300");
  // Only our document is read in full.
  const reads = request.mock.calls.filter(([arg]) => arg.path.startsWith("/StockTransfers("));
  expect(reads).toHaveLength(1);

  expect(mockTx.branchInventory.updateMany).toHaveBeenCalledWith({
    where: { id: { in: ["bi1"] }, statusCode: { code: { in: ["STK", "DIT", "PO"] } } },
    data: {
      branchId: "b1",
      statusCodeId: "inv-DIT",
      warehouseLocationId: null,
      statusUpdatedAt: expect.any(Date),
    },
  });
  expect(mockTx.branchDeliveryLine.createMany).toHaveBeenCalledWith({
    data: [{ deliveryId: "del1", serialNumberId: "s1", warehouseLocationFromId: null }],
    skipDuplicates: true,
  });
  expect(mockTx.branchDelivery.update).toHaveBeenCalledWith({
    where: { id: "del1" },
    data: {
      statusCodeId: "wf-pending",
      sapDocEntry: 491349,
      sapDocNo: "494398",
      drNo: null,
      drDate: new Date("2026-10-27"),
    },
  });
  expect(mockTx.serialNumber.updateMany).toHaveBeenCalledWith(
    expect.objectContaining({ data: expect.objectContaining({ sapWhsCode: "ABL003" }) }),
  );
  expect(mockTx.deliverySapDocument.upsert).toHaveBeenCalledWith(
    expect.objectContaining({
      create: expect.objectContaining({ docKind: "IT", docEntry: 491349, status: "APPLIED", serialCount: 1 }),
    }),
  );
  expect(cursor.advance).toHaveBeenCalledWith("t1", "copy-to-follow:it", "491349", 0);
});

it("does not read or apply a document it already recorded", async () => {
  sapWith();
  mockPrisma.deliverySapDocument.findMany.mockImplementation(async ({ where }: { where: { status?: string } }) =>
    where.status ? [] : [{ docEntry: 491349 }],
  );

  const result = await runSapCopyToFollow("t1");

  expect(result.applied).toBe(0);
  expect(request.mock.calls.some(([arg]) => arg.path.startsWith("/StockTransfers("))).toBe(false);
  expect(cursor.advance).toHaveBeenCalledWith("t1", "copy-to-follow:it", "491349", 0);
});

it("flags an IT copied from a different ITR without touching stock", async () => {
  sapWith({
    ...COPIED_IT,
    StockTransferLines: [{ ...COPIED_IT.StockTransferLines[0], BaseEntry: 1 }],
  });

  const result = await runSapCopyToFollow("t1");

  expect(result).toMatchObject({ applied: 0, flagged: 1 });
  expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  expect(mockPrisma.deliverySapDocument.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ docEntry: 491349, status: "FLAGGED", deliveryId: "del1" }),
  });
});

it("records a sold serial as FAILED so the document is retried, not applied", async () => {
  sapWith();
  placements.mockResolvedValue([
    {
      table: "branch",
      id: "bi1",
      serialNumberId: "s1",
      serialNo: "SN1",
      tenantId: "t1",
      place: "branch Source (SLD)",
      branchId: "b-source",
      warehouseId: null,
      warehouseLocationId: null,
      serviceCenterId: null,
      serviceCenterLocationId: null,
      statusCode: "SLD",
    },
  ]);

  const result = await runSapCopyToFollow("t1");

  expect(result).toMatchObject({ applied: 0, failed: 1 });
  expect(mockTx.branchDeliveryLine.createMany).not.toHaveBeenCalled();
  expect(mockPrisma.deliverySapDocument.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ status: "FAILED", error: "SN1 is at branch Source (SLD) in ISMS" }),
  });
});

it("imports SAP-made Sales Orders, then follows their DRs by base SO", async () => {
  (importSapSalesOrders as jest.Mock).mockResolvedValue({
    enabled: true,
    imported: 1,
    skipped: 2,
    skipReasons: ["SO 1 has no lines"],
  });
  mockPrisma.branchDelivery.findMany.mockImplementation(
    async ({ where }: { where: { order?: { source?: string } } }) =>
      where.order?.source === "SAP"
        ? [{ id: "del-sap", order: { orderNumber: "SAP-SO-97557", sapDocType: "SO", sapDocEntry: 94001 } }]
        : [],
  );
  (findDeliveryNotesBySalesOrder as jest.Mock).mockResolvedValue(new Map([[94001, [175224]]]));
  request.mockImplementation(async ({ path }: { path: string }) =>
    path.startsWith("/DeliveryNotes(175224)")
      ? ok({ DocEntry: 175224, DocNum: 176438, Cancelled: "tYES", DocumentLines: [] })
      : ok({ value: [] }),
  );

  const result = await runSapCopyToFollow("t1");

  expect(result).toMatchObject({
    importedOrders: 1,
    soImportOff: false,
    skippedOrders: 2,
    skippedOrderReasons: ["SO 1 has no lines"],
    soImportError: null,
  });
  expect(findDeliveryNotesBySalesOrder).toHaveBeenCalledWith({ id: "c1" }, [94001]);
  expect(request).toHaveBeenCalledWith(expect.objectContaining({ path: "/DeliveryNotes(175224)" }));
  // The cancelled DR is flagged against the SAP order's delivery, like any other DR.
  expect(result.flagged).toBe(1);
  expect(mockPrisma.deliverySapDocument.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ deliveryId: "del-sap", docKind: "DR", docEntry: 175224, status: "FLAGGED" }),
  });
});

it("flags a SAP-made SO closed without a DR once, so logistics can close the order", async () => {
  mockPrisma.branchDelivery.findMany.mockImplementation(
    async ({ where }: { where: { order?: { source?: string } } }) =>
      where.order?.source === "SAP"
        ? [
            { id: "del-closed", order: { orderNumber: "SAP-SO-1", sapDocType: "SO", sapDocEntry: 501 } },
            { id: "del-open", order: { orderNumber: "SAP-SO-2", sapDocType: "SO", sapDocEntry: 502 } },
            { id: "del-known", order: { orderNumber: "SAP-SO-3", sapDocType: "SO", sapDocEntry: 503 } },
          ]
        : [],
  );
  (findDeliveryNotesBySalesOrder as jest.Mock).mockResolvedValue(new Map());
  mockPrisma.deliverySapDocument.findMany.mockImplementation(async ({ where }: { where: { docKind?: string } }) =>
    where.docKind === "SO" ? [{ docEntry: 503 }] : [],
  );
  (findSalesOrderStates as jest.Mock).mockResolvedValue(
    new Map([
      [501, { docNum: 97001, closed: true, cancelled: false }],
      [502, { docNum: 97002, closed: false, cancelled: false }],
    ]),
  );
  request.mockResolvedValue(ok({ value: [] }));

  await runSapCopyToFollow("t1");

  expect(findSalesOrderStates).toHaveBeenCalledWith({ id: "c1" }, [501, 502]);
  expect(mockPrisma.deliverySapDocument.upsert).toHaveBeenCalledTimes(1);
  expect(mockPrisma.deliverySapDocument.upsert).toHaveBeenCalledWith(
    expect.objectContaining({
      create: expect.objectContaining({
        deliveryId: "del-closed",
        docKind: "SO",
        docEntry: 501,
        displayNo: "97001",
        status: "FLAGGED",
        error: expect.stringContaining("SO 97001 was closed in SAP without a DR"),
      }),
      update: {},
    }),
  );
});

it("tells the caller when Sales Orders are not imported, or could not be read", async () => {
  (importSapSalesOrders as jest.Mock).mockResolvedValueOnce({
    enabled: false,
    imported: 0,
    skipped: 0,
    skipReasons: [],
  });
  expect((await runSapCopyToFollow("t1")).soImportOff).toBe(true);

  (importSapSalesOrders as jest.Mock).mockRejectedValueOnce(new Error("SAP is down"));
  expect(await runSapCopyToFollow("t1")).toMatchObject({
    soImportOff: false,
    soImportError: "SAP is down",
  });
});

it("fills a missing DR# from DCS Remarks typed after the IT was followed", async () => {
  cursor.get.mockResolvedValue({ lastKey: "491400" });
  mockPrisma.branchDelivery.findMany.mockImplementation(async ({ where }: { where: { OR?: unknown; updatedAt?: unknown } }) =>
    // Open deliveries are read with no age limit; settled ones carry an updatedAt window.
    where.OR && !where.updatedAt
      ? [
          { id: "del1", sapDocEntry: 491349 },
          { id: "del2", sapDocEntry: 491350 },
        ]
      : [],
  );
  mockPrisma.branchDelivery.updateMany.mockResolvedValue({ count: 1 });
  request.mockImplementation(async ({ path }: { path: string }) =>
    path.includes("U_DcsRemarks")
      ? ok({
          value: [
            { DocEntry: 491349, U_DcsRemarks: "DR# 555" },
            { DocEntry: 491350, U_DcsRemarks: null },
          ],
        })
      : ok({ value: [] }),
  );

  await runSapCopyToFollow("t1");

  const refresh = request.mock.calls.find(([arg]) => String(arg.path).includes("U_DcsRemarks"))?.[0];
  expect(decodeURIComponent(refresh.path)).toContain("DocEntry eq 491349 or DocEntry eq 491350");
  expect(mockPrisma.branchDelivery.updateMany).toHaveBeenCalledTimes(1);
  expect(mockPrisma.branchDelivery.updateMany).toHaveBeenCalledWith({
    where: { id: "del1", tenantId: "t1", drNo: null },
    data: { drNo: "DR# 555" },
  });
});

it("syncs one delivery's blank DR number and date from its IT", async () => {
  mockPrisma.branchDelivery.findFirst.mockResolvedValue({
    id: "del1",
    branchId: "b1",
    sourceWarehouseId: null,
    sapDocEntry: 491349,
    order: { sapDocType: "ITR" },
  });
  const filled = { drNo: "DR# 555", drDate: new Date("2026-11-04") };
  mockPrisma.branchDelivery.findFirstOrThrow.mockResolvedValue(filled);
  mockPrisma.branchDelivery.updateMany.mockResolvedValue({ count: 1 });
  request.mockResolvedValue(
    ok({ value: [{ DocEntry: 491349, DocDate: "2026-11-04T00:00:00Z", U_DcsRemarks: "DR# 555" }] }),
  );

  await expect(syncDeliveryDrDetails({ tenantId: "t1", userId: "u1", permissions: [] }, "del1")).resolves.toEqual(filled);

  expect(request).toHaveBeenCalledTimes(1);
  expect(mockPrisma.branchDelivery.updateMany.mock.calls.map(([arg]) => arg)).toEqual([
    { where: { id: "del1", tenantId: "t1", drNo: null }, data: { drNo: "DR# 555" } },
    { where: { id: "del1", tenantId: "t1", drDate: null }, data: { drDate: new Date("2026-11-04") } },
  ]);
});

it("starts from a date on the first run and does nothing when no delivery waits on SAP", async () => {
  sapWith();
  cursor.get.mockResolvedValue({ lastKey: null });
  mockPrisma.branchDelivery.findFirst.mockResolvedValue(null);

  const result = await runSapCopyToFollow("t1");

  expect(result.scanned).toBe(0);
  expect(request).not.toHaveBeenCalled();
});

it("records the delivery's own ISMS-posted IT without moving stock or changing the delivery", async () => {
  sapWith();
  mockTx.branchDelivery.findFirst.mockResolvedValue({
    branchId: "b1",
    deliveryNo: "DEL-1",
    sapDocEntry: 491349,
    statusCode: { code: "accepted" },
    lines: [{ serialNumberId: "s1" }],
  });

  const result = await runSapCopyToFollow("t1");

  expect(result.applied).toBe(1);
  expect(mockTx.branchInventory.updateMany).not.toHaveBeenCalled();
  expect(mockTx.branchDelivery.update).not.toHaveBeenCalled();
  expect(mockTx.auditLog.create).not.toHaveBeenCalled();
  expect(mockTx.deliverySapDocument.upsert).toHaveBeenCalledWith(
    expect.objectContaining({ create: expect.objectContaining({ status: "APPLIED", serialCount: 0 }) }),
  );
});

it("applies the next document of a split order after every unit of the first was rejected", async () => {
  sapWith();
  mockPrisma.branchDelivery.findMany.mockImplementation(
    async ({ where }: { where: { order?: { orderNumber?: unknown } } }) =>
      where.order?.orderNumber
        ? [
            {
              id: "del1",
              order: {
                orderNumber: "ITR#2026-10-89938",
                sapDocType: "ITR",
                sapDocEntry: 368800,
                sapDocEntries: [368800, 368865],
              },
            },
          ]
        : [],
  );
  mockTx.branchDelivery.findFirst.mockResolvedValue({
    branchId: "b1",
    deliveryNo: "DEL-1",
    sapDocEntry: 491000,
    statusCode: { code: "rejected" },
    lines: [{ serialNumberId: "returned-1" }],
  });

  const result = await runSapCopyToFollow("t1");

  expect(result).toMatchObject({ applied: 1, flagged: 0 });
  const lookup = mockPrisma.branchDelivery.findMany.mock.calls.find(([arg]) => arg.where.order?.orderNumber)![0];
  expect(lookup.where.OR).toContainEqual({
    statusCode: { code: "rejected" },
    lines: { some: {} },
    order: { sapDocEntries: { isEmpty: false } },
  });
});

it("still ignores a rejected delivery of an order that was not split", async () => {
  sapWith();
  mockPrisma.branchDelivery.findMany.mockImplementation(
    async ({ where }: { where: { order?: { orderNumber?: unknown } } }) =>
      where.order?.orderNumber
        ? [
            {
              id: "del1",
              statusCode: { code: "rejected" },
              order: {
                orderNumber: "ITR#2026-10-89938",
                sapDocType: "ITR",
                sapDocEntry: 368865,
                sapDocEntries: [368865],
              },
            },
          ]
        : [],
  );

  const result = await runSapCopyToFollow("t1");

  expect(result).toMatchObject({ applied: 0, failed: 0, flagged: 0 });
  expect(mockPrisma.deliverySapDocument.create).not.toHaveBeenCalled();
  expect(request.mock.calls.filter(([arg]) => arg.path.startsWith("/StockTransfers("))).toHaveLength(0);
});

it("adds all four documents of a split order to the one delivery in a single run", async () => {
  const baseEntries = [368865, 368866, 368867, 368868];
  let pages = 0;
  request.mockImplementation(async ({ path }: { path: string }) => {
    const read = /^\/StockTransfers\((\d+)\)/.exec(path);
    if (read) {
      const index = Number(read[1]) - 491401;
      return ok({
        ...COPIED_IT,
        DocEntry: Number(read[1]),
        StockTransferLines: [{ ...COPIED_IT.StockTransferLines[0], BaseEntry: baseEntries[index] }],
      });
    }
    if (path.startsWith("/StockTransfers?") && pages++ === 0) {
      return ok({ value: baseEntries.map((_, i) => ({ DocEntry: 491401 + i, U_ISMS_PO_No: "ITR#2026-10-89938" })) });
    }
    return ok({ value: [] });
  });
  mockPrisma.branchDelivery.findMany.mockImplementation(
    async ({ where }: { where: { order?: { orderNumber?: unknown } } }) =>
      where.order?.orderNumber
        ? [
            {
              id: "del1",
              statusCode: { code: "approved" },
              order: {
                orderNumber: "ITR#2026-10-89938",
                sapDocType: "ITR",
                sapDocEntry: baseEntries[0],
                sapDocEntries: baseEntries,
              },
            },
          ]
        : [],
  );

  const result = await runSapCopyToFollow("t1");

  expect(result).toMatchObject({ applied: 4, failed: 0, flagged: 0 });
  const deliveryIds = mockTx.deliverySapDocument.upsert.mock.calls.map(([arg]) => arg.create.deliveryId);
  expect(deliveryIds).toEqual(["del1", "del1", "del1", "del1"]);
});
