jest.mock("@/features/sap/services/sap-service-layer-client", () => ({
  sapServiceLayerClient: { request: jest.fn() },
}));

import {
  findOwnCommittedUnits,
  postSapOrderDocuments,
  SAP_ORDER_DOC_MAX_UNITS,
  splitOrderLines,
} from "@/features/sap/services/sap-order-documents";
import { sapServiceLayerClient } from "@/features/sap/services/sap-service-layer-client";
import type { SapServiceLayerCredentials } from "@/features/sap/types/sap-service-layer";

const request = sapServiceLayerClient.request as jest.Mock;
const creds = {} as SapServiceLayerCredentials;

type Line = { itemCode: string; quantity: number };

interface FakeDoc {
  DocEntry: number;
  DocNum: number;
  DocumentStatus: string;
  Cancelled: string;
  DocumentLines: { LineNum: number; ItemCode: string; Quantity: number }[];
}

/** An in-memory Orders / DeliveryNotes endpoint. */
function fakeSap(options: { existing?: FakeDoc[]; deliveryNotes?: number[]; failCreateAt?: number } = {}) {
  const docs: FakeDoc[] = [...(options.existing ?? [])];
  const closed: number[] = [];
  let creates = 0;
  const ok = (data: unknown) => ({ statusCode: 200, data, rawBody: "", headers: {} });

  request.mockImplementation(async ({ method, path, body }) => {
    if (method === "GET" && path.startsWith("/Orders?")) return ok({ value: docs });
    if (method === "GET" && path.startsWith("/DeliveryNotes?")) {
      return ok({ value: (options.deliveryNotes ?? []).map((DocEntry) => ({ DocEntry })) });
    }
    if (method === "POST" && path === "/Orders") {
      creates += 1;
      if (creates === options.failCreateAt) {
        return { statusCode: 400, data: null, rawBody: '{"error":{"message":{"value":"No stock"}}}', headers: {} };
      }
      const DocEntry = 100 + docs.length;
      const sent = body.DocumentLines as { ItemCode: string; Quantity: number }[];
      docs.push(doc(DocEntry, sent.map((line) => [line.ItemCode, line.Quantity])));
      return ok({ DocEntry });
    }
    const close = /^\/Orders\((\d+)\)\/Close$/.exec(path);
    if (method === "POST" && close) {
      const found = docs.find((d) => d.DocEntry === Number(close[1]))!;
      found.DocumentStatus = "bost_Close";
      closed.push(found.DocEntry);
      return ok(null);
    }
    const read = /^\/Orders\((\d+)\)/.exec(path);
    if (method === "GET" && read) return ok(docs.find((d) => d.DocEntry === Number(read[1])));
    throw new Error(`unexpected ${method} ${path}`);
  });
  return { docs, closed, creates: () => creates };
}

function doc(DocEntry: number, lines: [string, number][], over: Partial<FakeDoc> = {}): FakeDoc {
  return {
    DocEntry,
    DocNum: DocEntry + 5000,
    DocumentStatus: "bost_Open",
    Cancelled: "tNO",
    DocumentLines: lines.map(([ItemCode, Quantity], LineNum) => ({ LineNum, ItemCode, Quantity })),
    ...over,
  };
}

const buildBody = (lines: Line[]) => ({
  DocumentLines: lines.map((l) => ({ ItemCode: l.itemCode, Quantity: l.quantity })),
});

const post = (lines: Line[]) =>
  postSapOrderDocuments({ creds, kind: "SO", ismsRef: "ORD-1", lines, buildBody });

const quantities = (parts: Line[][]) => parts.map((part) => part.map((l) => `${l.itemCode}x${l.quantity}`));

beforeEach(() => jest.clearAllMocks());

describe("splitOrderLines", () => {
  it("limits a document to 30 units", () => {
    expect(SAP_ORDER_DOC_MAX_UNITS).toBe(30);
  });

  it("keeps an order of exactly 30 units in one document", () => {
    expect(quantities(splitOrderLines([{ itemCode: "A", quantity: 10 }, { itemCode: "B", quantity: 20 }]))).toEqual([
      ["Ax10", "Bx20"],
    ]);
  });

  it("fills each document to 30 and carries a model's remainder to the next", () => {
    expect(quantities(splitOrderLines([{ itemCode: "A", quantity: 40 }, { itemCode: "B", quantity: 25 }]))).toEqual([
      ["Ax30"],
      ["Ax10", "Bx20"],
      ["Bx5"],
    ]);
  });

  it("keeps the other fields of a split line", () => {
    const parts = splitOrderLines([{ id: "d1", itemCode: "A", quantity: 31 }]);
    expect(parts).toEqual([
      [{ id: "d1", itemCode: "A", quantity: 30 }],
      [{ id: "d1", itemCode: "A", quantity: 1 }],
    ]);
  });
});

describe("postSapOrderDocuments", () => {
  it("creates one document per 30 units and returns them in order", async () => {
    const sap = fakeSap();
    const posted = await post([{ itemCode: "A", quantity: 40 }, { itemCode: "B", quantity: 25 }]);

    expect(sap.creates()).toBe(3);
    expect(posted.map((p) => p.ref.docNum)).toEqual([5100, 5101, 5102]);
    expect(posted.map((p) => p.ref.docEntry)).toEqual([100, 101, 102]);
    expect(quantities(posted.map((p) => p.lines))).toEqual([["Ax30"], ["Ax10", "Bx20"], ["Bx5"]]);
  });

  it.each([1, 29, 30])("creates a single document for an order of %i units", async (quantity) => {
    const sap = fakeSap();
    const posted = await post([{ itemCode: "A", quantity }]);

    expect(sap.creates()).toBe(1);
    expect(sap.closed).toEqual([]);
    expect(posted).toHaveLength(1);
    expect(quantities([posted[0].lines])).toEqual([[`Ax${quantity}`]]);
  });

  it("creates a second document from the 31st unit", async () => {
    const sap = fakeSap();
    const posted = await post([{ itemCode: "A", quantity: 31 }]);

    expect(sap.creates()).toBe(2);
    expect(quantities(posted.map((p) => p.lines))).toEqual([["Ax30"], ["Ax1"]]);
  });

  it("closes the documents already created when SAP refuses a later one", async () => {
    const sap = fakeSap({ failCreateAt: 3 });

    await expect(post([{ itemCode: "A", quantity: 75 }])).rejects.toThrow("No stock");
    expect(sap.closed).toEqual([100, 101]);
  });

  it("reuses open documents an earlier attempt created, including identical ones", async () => {
    const sap = fakeSap({ existing: [doc(7, [["A", 30]]), doc(8, [["A", 30]])] });
    const posted = await post([{ itemCode: "A", quantity: 75 }]);

    expect(sap.creates()).toBe(1);
    expect(posted.map((p) => p.ref.docEntry)).toEqual([7, 8, 102]);
  });

  it("does not reuse a document that was closed or cancelled without being copied", async () => {
    const sap = fakeSap({
      existing: [
        doc(7, [["A", 5]], { DocumentStatus: "bost_Close" }),
        doc(8, [["A", 5]], { Cancelled: "tYES" }),
      ],
    });
    const posted = await post([{ itemCode: "A", quantity: 5 }]);

    expect(sap.creates()).toBe(1);
    expect(posted[0].ref.docEntry).toBe(102);
  });

  it("reuses a closed document when SAP already copied the order to a DR", async () => {
    const sap = fakeSap({ existing: [doc(7, [["A", 5]], { DocumentStatus: "bost_Close" })], deliveryNotes: [900] });
    const posted = await post([{ itemCode: "A", quantity: 5 }]);

    expect(sap.creates()).toBe(0);
    expect(posted[0].ref.docEntry).toBe(7);
  });

  it("closes an open leftover whose lines no longer match the order", async () => {
    const sap = fakeSap({ existing: [doc(7, [["A", 9]])] });
    const posted = await post([{ itemCode: "A", quantity: 5 }]);

    expect(sap.closed).toEqual([7]);
    expect(posted[0].ref.docEntry).toBe(101);
  });
});

describe("findOwnCommittedUnits", () => {
  it("adds up open documents that take from the warehouse", async () => {
    const line = (ItemCode: string, Quantity: number, over: object) => ({ ItemCode, Quantity, ...over });
    request.mockImplementation(async ({ path }) => ({
      statusCode: 200,
      rawBody: "",
      data: {
        value: path.startsWith("/Orders?")
          ? [
              { DocumentStatus: "bost_Open", DocumentLines: [line("A", 3, { WarehouseCode: "WP" }), line("A", 9, { WarehouseCode: "WX" })] },
              { DocumentStatus: "bost_Close", DocumentLines: [line("A", 5, { WarehouseCode: "WP" })] },
            ]
          : [
              {
                DocumentStatus: "bost_Open",
                StockTransferLines: [
                  line("A", 2, { FromWarehouseCode: "WP", WarehouseCode: "BR" }),
                  line("B", 4, { FromWarehouseCode: "WX", WarehouseCode: "WP" }),
                ],
              },
            ],
      },
    }));
    expect([...(await findOwnCommittedUnits(creds, "ORD-1", "WP"))]).toEqual([["A", 5]]);
  });
});
