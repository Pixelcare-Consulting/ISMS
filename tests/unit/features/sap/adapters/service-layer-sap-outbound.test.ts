jest.mock("@/lib/auth/permissions", () => ({ hasPermission: jest.fn() }));
jest.mock("@/lib/auth", () => ({ auth: jest.fn() }));

jest.mock("@/lib/database/client", () => {
  const tx = {
    branchOrder: { update: jest.fn() },
    branchOrderDetail: { update: jest.fn() },
    branchDelivery: { findFirst: jest.fn(), update: jest.fn() },
  };
  return {
    mockTx: tx,
    prisma: {
      branchOrder: { findFirst: jest.fn() },
      branchDelivery: { findFirst: jest.fn() },
      deliveryTransfer: { findFirst: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
      deliveryReturnRequest: { findFirst: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
      $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    },
  };
});
jest.mock("@/features/audit/services/audit.service", () => ({
  auditService: { log: jest.fn() },
}));
jest.mock("@/features/sap/repositories/sap-integration.repository", () => ({
  sapIntegrationRepository: { markCompleted: jest.fn() },
}));
jest.mock("@/features/sap/services/sap-service-layer.service", () => ({
  sapServiceLayerService: { getCredentials: jest.fn() },
}));
jest.mock("@/features/orders/repositories/order.repository", () => ({
  orderRepository: { findSapRoutingContext: jest.fn() },
}));
jest.mock("@/features/logistics/services/logistics.service", () => ({
  logisticsService: { createDeliveryFromApprovedOrder: jest.fn() },
}));
jest.mock("@/features/reason-status/services/reason-status.service", () => ({
  reasonStatusService: { requireCodeId: jest.fn().mockResolvedValue("sc1") },
}));
jest.mock("@/features/logistics/services/delivery-return-completion", () => ({
  completeDeliveryReturn: jest.fn(),
}));
jest.mock("@/features/sap/services/sap-service-layer-client", () => ({
  sapServiceLayerClient: { request: jest.fn() },
}));
// The splitting is real; each document is "created" through the mocked postSapDocument.
jest.mock("@/features/sap/services/sap-order-documents", () => {
  const actual = jest.requireActual("@/features/sap/services/sap-order-documents");
  const documents = jest.requireMock("@/features/sap/services/sap-documents");
  return {
    ...actual,
    postSapOrderDocuments: jest.fn(async ({ creds, kind, ismsRef, lines, buildBody }) => {
      const posted = [];
      for (const part of actual.splitOrderLines(lines)) {
        posted.push({ ref: await documents.postSapDocument(creds, kind, ismsRef, buildBody(part)), lines: part });
      }
      return posted;
    }),
  };
});
jest.mock("@/features/sap/services/sap-documents", () => ({
  ...jest.requireActual("@/features/sap/services/sap-documents"),
  postSapDocument: jest.fn(),
}));

import * as dbClient from "@/lib/database/client";
import { mockSapOutbound } from "@/features/sap/adapters/mock-sap-outbound";
import { resolveSapOutboundPort } from "@/features/sap/adapters/resolve-sap-outbound";
import { serviceLayerSapOutbound } from "@/features/sap/adapters/service-layer-sap-outbound";
import { orderRepository } from "@/features/orders/repositories/order.repository";
import { logisticsService } from "@/features/logistics/services/logistics.service";
import { sapIntegrationRepository } from "@/features/sap/repositories/sap-integration.repository";
import { postSapDocument } from "@/features/sap/services/sap-documents";
import { completeDeliveryReturn } from "@/features/logistics/services/delivery-return-completion";
import { sapServiceLayerClient } from "@/features/sap/services/sap-service-layer-client";
import { sapServiceLayerService } from "@/features/sap/services/sap-service-layer.service";
import type { SapIntegrationJob } from "@prisma/client";

const mockTx = (dbClient as unknown as { mockTx: Record<string, Record<string, jest.Mock>> }).mockTx;
const mockPrisma = dbClient.prisma as unknown as { branchOrder: { findFirst: jest.Mock } };
const post = postSapDocument as jest.Mock;
const routingCtx = orderRepository.findSapRoutingContext as jest.Mock;
const createDelivery = logisticsService.createDeliveryFromApprovedOrder as jest.Mock;
const getCreds = sapServiceLayerService.getCredentials as jest.Mock;

const job = { id: "j1", referenceId: "o1" } as SapIntegrationJob;

function order(over: Record<string, unknown> = {}) {
  return {
    id: "o1",
    tenantId: "t1",
    orderNumber: "ORD-1",
    branchId: "b1",
    sapDocType: null,
    deliveryDueDate: new Date("2026-11-05T00:00:00Z"),
    branch: { name: "Branch One" },
    details: [
      { id: "d1", quantity: 5, approvedQty: 3, model: { skuCode: "SKU-A" } },
      { id: "d2", quantity: 2, approvedQty: 0, model: { skuCode: "SKU-B" } },
      { id: "d3", quantity: 4, approvedQty: null, model: { skuCode: "SKU-C" } },
    ],
    ...over,
  };
}

function ctx(kind: "CONSIGNMENT" | "OUTRIGHT" | null, storedCardCode: string | null = "C100") {
  return {
    storedCardCode,
    branch: {
      name: "Branch One",
      sapCode: "BR1",
      bpCode: null as string | null,
      primaryWarehouse: { id: "w1", code: "WH1" },
      dealer: { name: "Dealer", sapCode: "C100", modeOfPayment: { name: "MOP", kind } },
    },
    mainWarehouse: { id: "wm", code: "MAIN" },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  getCreds.mockResolvedValue({ id: "cfg" });
  mockTx.branchDelivery.findFirst.mockResolvedValue(null);
  createDelivery.mockResolvedValue({ id: "del1" });
});

describe("serviceLayerSapOutbound.createApprovedOrderDocument", () => {
  it("ITR job posts InventoryTransferRequests and stores line numbers", async () => {
    mockPrisma.branchOrder.findFirst.mockResolvedValue(order());
    routingCtx.mockResolvedValue(ctx("CONSIGNMENT"));
    post.mockResolvedValue({
      docEntry: 11,
      docNum: 501,
      docDate: "2026-10-21",
      displayNo: "501",
      lineNums: [0, 1],
    });

    const ref = await serviceLayerSapOutbound.createApprovedOrderDocument({
      tenantId: "t1",
      userId: "u1",
      job,
    });

    expect(ref).toBe("ITR-501");
    const [, kind, ismsRef, body] = post.mock.calls[0];
    expect(kind).toBe("ITR");
    expect(ismsRef).toBe("ORD-1");
    expect(JSON.stringify(body)).toContain("SKU-A");
    expect(JSON.stringify(body)).not.toContain("SKU-B");
    expect(mockTx.branchOrder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          sapDocType: "ITR",
          sapDocEntry: 11,
          sapDocNum: 501,
          sapDocRef: "ITR-501",
        }),
      }),
    );
    expect(mockTx.branchOrderDetail.update).toHaveBeenCalledTimes(2);
    expect(mockTx.branchOrderDetail.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "d1" }, data: { sapLineNum: 0 } }),
    );
    expect(mockTx.branchOrderDetail.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "d3" }, data: { sapLineNum: 1 } }),
    );
    expect(createDelivery).toHaveBeenCalledWith(
      "t1",
      "u1",
      expect.objectContaining({ id: "o1" }),
      expect.objectContaining({ sourceWarehouseId: "w1", tx: mockTx, statusCodeId: "sc1" }),
    );
    expect(sapIntegrationRepository.markCompleted).toHaveBeenCalledWith("j1", "ITR-501");
  });

  it("passes each line PO number into the SAP document and omits a blank one", async () => {
    mockPrisma.branchOrder.findFirst.mockResolvedValue(
      order({
        details: [
          { id: "d1", quantity: 1, approvedQty: 1, poNumber: " PO-9 ", model: { skuCode: "SKU-A" } },
          { id: "d2", quantity: 1, approvedQty: 1, poNumber: "  ", model: { skuCode: "SKU-B" } },
        ],
      }),
    );
    routingCtx.mockResolvedValue(ctx("CONSIGNMENT"));
    post.mockResolvedValue({
      docEntry: 11,
      docNum: 501,
      docDate: "2026-10-21",
      displayNo: "501",
      lineNums: [0, 1],
    });

    await serviceLayerSapOutbound.createApprovedOrderDocument({
      tenantId: "t1",
      userId: "u1",
      job,
    });

    const body = post.mock.calls[0][3] as {
      NumAtCard?: string;
      StockTransferLines: Record<string, unknown>[];
    };
    expect(body.StockTransferLines[0]).toMatchObject({
      ItemCode: "SKU-A",
      U_PO_Number: "PO-9",
      U_ISMS_PONum: "ORD-1",
    });
    expect(body.StockTransferLines[1]).not.toHaveProperty("U_PO_Number");
    expect(body.StockTransferLines[1]).toMatchObject({ U_ISMS_PONum: "ORD-1" });
    expect(body.NumAtCard).toBeUndefined();
  });

  it.each([
    ["SO", "OUTRIGHT", "DocumentLines", "REF-7"],
    ["ITR", "CONSIGNMENT", "StockTransferLines", undefined],
  ] as const)(
    "%s carries line remarks and special instructions, and Customer Ref. No. only on an SO",
    async (sapDocType, payment, linesField, numAtCard) => {
      mockPrisma.branchOrder.findFirst.mockResolvedValue(
        order({
          sapDocType,
          customerRefNo: " REF-7 ",
          details: [
            {
              id: "d1",
              quantity: 1,
              approvedQty: 1,
              spRemarks: "For display",
              specialInstructions: " Call first ",
              model: { skuCode: "SKU-A" },
            },
            { id: "d2", quantity: 1, approvedQty: 1, specialInstructions: " ", model: { skuCode: "SKU-B" } },
          ],
        }),
      );
      routingCtx.mockResolvedValue(ctx(payment));
      post.mockResolvedValue({
        docEntry: 11,
        docNum: 501,
        docDate: "2026-10-21",
        displayNo: "501",
        lineNums: [0, 1],
      });

      await serviceLayerSapOutbound.createApprovedOrderDocument({ tenantId: "t1", userId: "u1", job });

      const body = post.mock.calls[0][3] as Record<string, unknown>;
      const rows = body[linesField] as Record<string, unknown>[];
      expect(body.NumAtCard).toBe(numAtCard);
      expect(rows[0]).toMatchObject({ U_free_text: "For display", U_Special_Instructions: "Call first" });
      expect(rows[1]).not.toHaveProperty("U_Special_Instructions");
    },
  );

  it("SO job posts Orders with the CardCode stored at approval", async () => {
    mockPrisma.branchOrder.findFirst.mockResolvedValue(order({ sapDocType: "SO" }));
    routingCtx.mockResolvedValue(ctx("OUTRIGHT"));
    post.mockResolvedValue({
      docEntry: 22,
      docNum: 900,
      docDate: "2026-10-21",
      displayNo: "900",
      lineNums: [0, 1],
    });

    const ref = await serviceLayerSapOutbound.createApprovedOrderDocument({
      tenantId: "t1",
      job,
    });

    expect(ref).toBe("SO-900");
    const [, kind, , body] = post.mock.calls[0];
    expect(kind).toBe("SO");
    expect(body.CardCode).toBe("C100");
    expect(body.DocDueDate).toBe("2026-11-05");
  });

  it("keeps a stored SO type when the dealer's mode of payment changed after approval", async () => {
    mockPrisma.branchOrder.findFirst.mockResolvedValue(order({ sapDocType: "SO" }));
    // Dealer switched to consignment, then lost its type entirely: neither re-routes the order.
    for (const kind of ["CONSIGNMENT", null] as const) {
      post.mockClear();
      routingCtx.mockResolvedValue(ctx(kind));
      post.mockResolvedValue({ docEntry: 22, docNum: 900, docDate: "2026-10-21", displayNo: "900", lineNums: [0, 1] });
      await expect(
        serviceLayerSapOutbound.createApprovedOrderDocument({ tenantId: "t1", job }),
      ).resolves.toBe("SO-900");
      const [, docKind, , body] = post.mock.calls[0];
      expect(docKind).toBe("SO");
      expect(body.CardCode).toBe("C100");
    }
  });

  it("keeps a stored ITR type without reading the mode of payment", async () => {
    mockPrisma.branchOrder.findFirst.mockResolvedValue(order({ sapDocType: "ITR" }));
    routingCtx.mockResolvedValue(ctx(null));
    post.mockResolvedValue({ docEntry: 11, docNum: 501, docDate: "2026-10-21", displayNo: "501", lineNums: [0, 1] });
    await expect(serviceLayerSapOutbound.createApprovedOrderDocument({ tenantId: "t1", job })).resolves.toBe(
      "ITR-501",
    );
    expect(post.mock.calls[0][3]).toMatchObject({ FromWarehouse: "WH1", ToWarehouse: "BR1" });
  });

  it("refuses a stored SO with no stored CardCode and no branch BP Code", async () => {
    mockPrisma.branchOrder.findFirst.mockResolvedValue(order({ sapDocType: "SO" }));
    routingCtx.mockResolvedValue(ctx("OUTRIGHT", null));
    await expect(
      serviceLayerSapOutbound.createApprovedOrderDocument({ tenantId: "t1", job }),
    ).rejects.toThrow("Branch One has no BP Code.");
    expect(post).not.toHaveBeenCalled();
  });

  it("a stored SO with no stored CardCode bills the branch BP Code", async () => {
    mockPrisma.branchOrder.findFirst.mockResolvedValue(order({ sapDocType: "SO" }));
    const fallback = ctx("OUTRIGHT", null);
    fallback.branch.bpCode = "CBP1";
    routingCtx.mockResolvedValue(fallback);
    post.mockResolvedValue({ docEntry: 22, docNum: 900, docDate: "2026-10-21", displayNo: "900", lineNums: [0, 1] });
    await serviceLayerSapOutbound.createApprovedOrderDocument({ tenantId: "t1", job });
    expect(post.mock.calls[0][3].CardCode).toBe("CBP1");
  });

  it("job fails with routing message when dealer kind is missing", async () => {
    mockPrisma.branchOrder.findFirst.mockResolvedValue(order());
    routingCtx.mockResolvedValue(ctx(null));

    await expect(
      serviceLayerSapOutbound.createApprovedOrderDocument({ tenantId: "t1", job }),
    ).rejects.toThrow("has no type");
    expect(post).not.toHaveBeenCalled();
  });

  it("saves every document of an order over 30 units, and each line's first SAP line number", async () => {
    mockPrisma.branchOrder.findFirst.mockResolvedValue(
      order({
        details: [
          { id: "d1", quantity: 40, approvedQty: 40, model: { skuCode: "SKU-A" } },
          { id: "d3", quantity: 5, approvedQty: 5, model: { skuCode: "SKU-C" } },
        ],
      }),
    );
    routingCtx.mockResolvedValue(ctx("CONSIGNMENT"));
    post
      .mockResolvedValueOnce({ docEntry: 11, docNum: 501, docDate: "d", displayNo: "501", lineNums: [0] })
      .mockResolvedValueOnce({ docEntry: 12, docNum: 502, docDate: "d", displayNo: "502", lineNums: [0, 1] });

    await expect(
      serviceLayerSapOutbound.createApprovedOrderDocument({ tenantId: "t1", userId: "u1", job }),
    ).resolves.toBe("ITR-501, 502");

    expect(post).toHaveBeenCalledTimes(2);
    expect(mockTx.branchOrder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          sapDocType: "ITR",
          sapDocEntry: 11,
          sapDocNum: 501,
          sapDocEntries: [11, 12],
          sapDocNums: [501, 502],
          sapDocRef: "ITR-501, 502",
        },
      }),
    );
    expect(mockTx.branchOrderDetail.update.mock.calls.map(([args]) => [args.where.id, args.data.sapLineNum])).toEqual([
      ["d1", 0],
      ["d3", 1],
    ]);
    expect(createDelivery).toHaveBeenCalledTimes(1);
  });

  it("fails when Service Layer is not configured", async () => {
    getCreds.mockResolvedValue(null);
    await expect(
      serviceLayerSapOutbound.createApprovedOrderDocument({ tenantId: "t1", job }),
    ).rejects.toThrow("SAP Service Layer is not configured");
  });
});

describe("resolveSapOutboundPort", () => {
  const original = process.env.SAP_OUTBOUND_ADAPTER;
  afterEach(() => {
    if (original === undefined) delete process.env.SAP_OUTBOUND_ADAPTER;
    else process.env.SAP_OUTBOUND_ADAPTER = original;
  });

  it("defaults to service layer and honours SAP_OUTBOUND_ADAPTER=mock", () => {
    delete process.env.SAP_OUTBOUND_ADAPTER;
    expect(resolveSapOutboundPort()).toBe(serviceLayerSapOutbound);
    process.env.SAP_OUTBOUND_ADAPTER = "mock";
    expect(resolveSapOutboundPort()).toBe(mockSapOutbound);
  });
});

describe("serviceLayerSapOutbound.createDeliveryTransferDocument", () => {
  const transferJob = { id: "j9", referenceId: "tr1" } as SapIntegrationJob;
  const transferPrisma = dbClient.prisma as unknown as {
    deliveryTransfer: { findFirst: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
  };

  function transfer(over: Record<string, unknown> = {}) {
    return {
      transferNo: "UTR-1",
      status: "IN_TRANSIT",
      sapDocEntry: null,
      sapDocNo: null,
      releaseBranch: { sapCode: "BR1" },
      releaseWarehouse: null,
      receiveBranch: null,
      receiveWarehouse: { code: "MAIN" },
      lines: [
        { serialNumber: { serialNo: "SN2" }, model: { skuCode: "SKU-B" } },
        { serialNumber: { serialNo: "SN1" }, model: { skuCode: "SKU-A" } },
        { serialNumber: { serialNo: "SN3" }, model: { skuCode: "SKU-A" } },
      ],
      ...over,
    };
  }

  it("posts an IT from the release code to the receive code and saves the SAP number", async () => {
    transferPrisma.deliveryTransfer.findFirst.mockResolvedValue(transfer());
    post.mockResolvedValue({ docEntry: 31, docNum: 700, docDate: "2026-10-21", displayNo: "700", lineNums: [] });

    const ref = await serviceLayerSapOutbound.createDeliveryTransferDocument({
      tenantId: "t1",
      userId: "u1",
      job: transferJob,
    });

    expect(ref).toBe("IT-700");
    const [, kind, ismsRef, body] = post.mock.calls[0];
    expect(kind).toBe("IT");
    expect(ismsRef).toBe("UTR-1");
    expect(body).toMatchObject({ U_ISMS_PO_No: "UTR-1", FromWarehouse: "BR1", ToWarehouse: "MAIN" });
    const lines = (body as { StockTransferLines: Record<string, unknown>[] }).StockTransferLines;
    expect(lines.map((l) => [l.ItemCode, l.Quantity])).toEqual([
      ["SKU-A", 2],
      ["SKU-B", 1],
    ]);
    expect(lines[0]).not.toHaveProperty("BaseEntry");
    expect(transferPrisma.deliveryTransfer.update).toHaveBeenCalledWith({
      where: { id: "tr1" },
      data: { sapDocEntry: 31, sapDocNo: "700", sapDocDate: new Date("2026-10-21"), sapError: null },
    });
    expect(sapIntegrationRepository.markCompleted).toHaveBeenCalledWith("j9", "IT-700");
  });

  it("uses the warehouse code on release and the branch code on receive", async () => {
    transferPrisma.deliveryTransfer.findFirst.mockResolvedValue(
      transfer({
        releaseBranch: null,
        releaseWarehouse: { code: "WH2" },
        receiveBranch: { sapCode: "BR9" },
        receiveWarehouse: null,
      }),
    );
    post.mockResolvedValue({ docEntry: 1, docNum: 1, docDate: "2026-10-21", displayNo: "1", lineNums: [] });
    await serviceLayerSapOutbound.createDeliveryTransferDocument({ tenantId: "t1", job: transferJob });
    expect(post.mock.calls[0][3]).toMatchObject({ FromWarehouse: "WH2", ToWarehouse: "BR9" });
  });

  it("saves sapError on the transfer and rethrows when SAP refuses", async () => {
    transferPrisma.deliveryTransfer.findFirst.mockResolvedValue(transfer());
    post.mockRejectedValue(new Error("Serial SN1 not in BR1"));

    await expect(
      serviceLayerSapOutbound.createDeliveryTransferDocument({ tenantId: "t1", job: transferJob }),
    ).rejects.toThrow("Serial SN1 not in BR1");
    expect(transferPrisma.deliveryTransfer.updateMany).toHaveBeenCalledWith({
      where: { id: "tr1", tenantId: "t1", status: "IN_TRANSIT" },
      data: { sapError: "Serial SN1 not in BR1" },
    });
    expect(transferPrisma.deliveryTransfer.update).not.toHaveBeenCalled();
    expect(sapIntegrationRepository.markCompleted).not.toHaveBeenCalled();
  });
});

describe("serviceLayerSapOutbound.createDeliveryTransferDocument guards", () => {
  const transferJob = { id: "j9", referenceId: "tr1" } as SapIntegrationJob;
  const transferPrisma = dbClient.prisma as unknown as {
    deliveryTransfer: { findFirst: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
  };
  const base = {
    transferNo: "UTR-1",
    releaseBranch: { sapCode: "BR1" },
    releaseWarehouse: null,
    receiveBranch: null,
    receiveWarehouse: { code: "MAIN" },
    lines: [{ serialNumber: { serialNo: "SN1" }, model: { skuCode: "SKU-A" } }],
  };

  it("refuses a transfer that is not in transit (cancelled), without posting", async () => {
    transferPrisma.deliveryTransfer.findFirst.mockResolvedValue({
      ...base,
      status: "CANCELLED",
      sapDocEntry: null,
      sapDocNo: null,
    });
    await expect(
      serviceLayerSapOutbound.createDeliveryTransferDocument({ tenantId: "t1", job: transferJob }),
    ).rejects.toThrow("Only a unit transfer in transit can be posted to SAP");
    expect(post).not.toHaveBeenCalled();
    // The cancelled transfer is not marked as failed.
    expect(transferPrisma.deliveryTransfer.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "tr1", tenantId: "t1", status: "IN_TRANSIT" } }),
    );
  });

  it("marks the job done without re-posting when SAP already has the IT", async () => {
    transferPrisma.deliveryTransfer.findFirst.mockResolvedValue({
      ...base,
      status: "IN_TRANSIT",
      sapDocEntry: 31,
      sapDocNo: "700",
    });
    await expect(
      serviceLayerSapOutbound.createDeliveryTransferDocument({ tenantId: "t1", job: transferJob }),
    ).resolves.toBe("IT-700");
    expect(post).not.toHaveBeenCalled();
    expect(sapIntegrationRepository.markCompleted).toHaveBeenCalledWith("j9", "IT-700");
  });
});

describe("serviceLayerSapOutbound.createDeliveryReturnDocument", () => {
  const returnJob = { id: "j7", referenceId: "r1" } as SapIntegrationJob;
  const returnPrisma = dbClient.prisma as unknown as {
    deliveryReturnRequest: { findFirst: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
  };
  const slRequest = sapServiceLayerClient.request as jest.Mock;
  const complete = completeDeliveryReturn as jest.Mock;

  function returnRequest(sapDocType: "ITR" | "SO", over: Record<string, unknown> = {}) {
    return {
      requestNo: "RTN-1",
      status: "APPROVED",
      sapDocNo: null,
      lines: [
        { serialNumber: { serialNo: "SN1", model: { skuCode: "SKU-A" } } },
        { serialNumber: { serialNo: "SN2", model: { skuCode: "SKU-B" } } },
        { serialNumber: { serialNo: "SN3", model: { skuCode: "SKU-A" } } },
      ],
      delivery: {
        sapDocEntry: 44,
        drNo: "DR-44",
        sourceWarehouse: { code: "MAIN" },
        branch: { name: "Branch One", sapCode: "BR1" },
        order: { sapDocType, sapCardCode: sapDocType === "SO" ? "C001" : null },
      },
      ...over,
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    getCreds.mockResolvedValue({ id: "c1" });
    post.mockResolvedValue({ docEntry: 81, docNum: 900, docDate: "2026-10-21", displayNo: "900", lineNums: [] });
  });

  it("posts an IT from the branch back to the source warehouse for a consignment delivery", async () => {
    returnPrisma.deliveryReturnRequest.findFirst.mockResolvedValue(returnRequest("ITR"));

    const ref = await serviceLayerSapOutbound.createDeliveryReturnDocument({ tenantId: "t1", userId: "u2", job: returnJob });

    expect(ref).toBe("IT-900");
    const [, kind, ismsRef, body] = post.mock.calls[0];
    expect(kind).toBe("IT");
    expect(ismsRef).toBe("RTN-1");
    expect(body).toMatchObject({ U_ISMS_PO_No: "RTN-1", FromWarehouse: "BR1", ToWarehouse: "MAIN" });
    const lines = (body as { StockTransferLines: Record<string, unknown>[] }).StockTransferLines;
    expect(lines.map((l) => [l.ItemCode, l.Quantity])).toEqual([
      ["SKU-A", 2],
      ["SKU-B", 1],
    ]);
    expect(lines[0]).not.toHaveProperty("BaseEntry");
    expect(slRequest).not.toHaveBeenCalled();
    expect(returnPrisma.deliveryReturnRequest.update).toHaveBeenCalledWith({
      where: { id: "r1" },
      data: { sapDocEntry: 81, sapDocNo: "900", sapDocDate: new Date("2026-10-21"), sapError: null },
    });
    expect(complete).toHaveBeenCalledWith({ tenantId: "t1", userId: "u2", returnId: "r1", kind: "IT", sapDocNo: "900" });
    expect(sapIntegrationRepository.markCompleted).toHaveBeenCalledWith("j7", "IT-900");
    // The local move runs only after SAP has the document and the reference is saved.
    expect(returnPrisma.deliveryReturnRequest.update.mock.invocationCallOrder[0]).toBeLessThan(
      complete.mock.invocationCallOrder[0],
    );
  });

  it("posts a standalone Return for an outright delivery, with no DR lookup or base reference", async () => {
    returnPrisma.deliveryReturnRequest.findFirst.mockResolvedValue(returnRequest("SO"));

    const ref = await serviceLayerSapOutbound.createDeliveryReturnDocument({ tenantId: "t1", job: returnJob });

    expect(ref).toBe("RETURN-900");
    expect(slRequest).not.toHaveBeenCalled();
    const [, kind, , body] = post.mock.calls[0];
    expect(kind).toBe("RETURN");
    expect(body).toMatchObject({ U_ISMS_PO_No: "RTN-1", CardCode: "C001" });
    const lines = (body as { DocumentLines: Record<string, unknown>[] }).DocumentLines;
    expect(lines.map((l) => [l.ItemCode, l.Quantity, l.CostingCode2, l.CostingCode3, l.U_Branch_Namelong, l.U_Branch_Name, l.U_ISMS_PONum])).toEqual([
      ["SKU-A", 2, "BR1", "OUTRIGHT", "Branch One", undefined, "RTN-1"],
      ["SKU-B", 1, "BR1", "OUTRIGHT", "Branch One", undefined, "RTN-1"],
    ]);
    expect(lines.every((l) => !("BaseEntry" in l) && !("BaseType" in l))).toBe(true);
    expect(complete).toHaveBeenCalledWith(expect.objectContaining({ kind: "RETURN", sapDocNo: "900" }));
  });

  it("sends each unit's remarks as row Remarks and a plain Journal Remarks on the IT", async () => {
    returnPrisma.deliveryReturnRequest.findFirst.mockResolvedValue(
      returnRequest("ITR", {
        reason: "Damaged in transit",
        lines: [
          { remarks: "Cracked screen", serialNumber: { serialNo: "SN1", model: { skuCode: "SKU-A" } } },
          { remarks: "Damaged in transit", serialNumber: { serialNo: "SN2", model: { skuCode: "SKU-B" } } },
          { remarks: "Wrong model, should be the 65-inch unit", serialNumber: { serialNo: "SN3", model: { skuCode: "SKU-A" } } },
          { remarks: "Cracked screen", serialNumber: { serialNo: "SN4", model: { skuCode: "SKU-A" } } },
        ],
        delivery: { ...returnRequest("ITR").delivery, order: { sapDocType: "ITR", sapDocNum: 372656 } },
      }),
    );

    await serviceLayerSapOutbound.createDeliveryReturnDocument({ tenantId: "t1", job: returnJob });

    const body = post.mock.calls[0][3] as { JournalMemo: string; StockTransferLines: Record<string, unknown>[] };
    expect(body.JournalMemo).toBe("ISMS RTN-1 · Reject of ITR 372656");
    // Same item, same remarks share a line; a different remark gets its own line, cut to SAP's 30.
    expect(body.StockTransferLines.map((l) => [l.ItemCode, l.Quantity, l.U_free_text])).toEqual([
      ["SKU-A", 2, "Cracked screen"],
      ["SKU-A", 1, "Wrong model, should be the 65…"],
      ["SKU-B", 1, "Damaged in transit"],
    ]);
  });

  it("saves sapError on the request and rethrows when SAP refuses, without moving units", async () => {
    returnPrisma.deliveryReturnRequest.findFirst.mockResolvedValue(returnRequest("ITR"));
    post.mockRejectedValue(new Error("Serial SN1 not in BR1"));

    await expect(
      serviceLayerSapOutbound.createDeliveryReturnDocument({ tenantId: "t1", job: returnJob }),
    ).rejects.toThrow("Serial SN1 not in BR1");
    expect(returnPrisma.deliveryReturnRequest.updateMany).toHaveBeenCalledWith({
      where: { id: "r1", tenantId: "t1", status: "APPROVED" },
      data: { sapError: "Serial SN1 not in BR1" },
    });
    expect(returnPrisma.deliveryReturnRequest.update).not.toHaveBeenCalled();
    expect(complete).not.toHaveBeenCalled();
    expect(sapIntegrationRepository.markCompleted).not.toHaveBeenCalled();
  });

  it("says SAP posted when only the local move failed, and only touches an APPROVED request", async () => {
    returnPrisma.deliveryReturnRequest.findFirst.mockResolvedValue(returnRequest("ITR"));
    complete.mockRejectedValueOnce(new Error("Unit SN3 is on transfer UTR-9"));

    await expect(
      serviceLayerSapOutbound.createDeliveryReturnDocument({ tenantId: "t1", job: returnJob }),
    ).rejects.toThrow("SAP posted IT 900; moving units failed: Unit SN3 is on transfer UTR-9");
    expect(returnPrisma.deliveryReturnRequest.updateMany).toHaveBeenCalledWith({
      where: { id: "r1", tenantId: "t1", status: "APPROVED" },
      data: { sapError: "SAP posted IT 900; moving units failed: Unit SN3 is on transfer UTR-9" },
    });
    expect(sapIntegrationRepository.markCompleted).not.toHaveBeenCalled();
  });

  it("refuses a cancelled or undecided return without posting", async () => {
    for (const status of ["CANCELLED", "PENDING_APPROVAL"]) {
      returnPrisma.deliveryReturnRequest.findFirst.mockResolvedValue(returnRequest("ITR", { status }));
      await expect(
        serviceLayerSapOutbound.createDeliveryReturnDocument({ tenantId: "t1", job: returnJob }),
      ).rejects.toThrow("Only an approved return can be posted to SAP");
    }
    expect(post).not.toHaveBeenCalled();
    expect(complete).not.toHaveBeenCalled();
    expect(sapIntegrationRepository.markCompleted).not.toHaveBeenCalled();
  });

  it("marks the job done without posting or writing sapError for a completed request", async () => {
    returnPrisma.deliveryReturnRequest.findFirst.mockResolvedValue(
      returnRequest("SO", { status: "COMPLETED", sapDocNo: "900" }),
    );
    const ref = await serviceLayerSapOutbound.createDeliveryReturnDocument({ tenantId: "t1", job: returnJob });
    expect(ref).toBe("RETURN-900");
    expect(post).not.toHaveBeenCalled();
    expect(returnPrisma.deliveryReturnRequest.updateMany).not.toHaveBeenCalled();
    expect(sapIntegrationRepository.markCompleted).toHaveBeenCalledWith("j7", "RETURN-900");
  });
});
