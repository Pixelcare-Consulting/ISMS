jest.mock("@/features/sap/services/sap-service-layer-client", () => ({
  sapServiceLayerClient: { request: jest.fn() },
}));

import {
  buildItBody,
  buildItrBody,
  buildSoBody,
  fitSapText,
  buildReturnBody,
  deliveryReturnRemarks,
  postSapDocument,
  serviceCenterSoExtra,
} from "@/features/sap/services/sap-documents";
import { sapServiceLayerClient } from "@/features/sap/services/sap-service-layer-client";
import type { SapServiceLayerCredentials } from "@/features/sap/types/sap-service-layer";

const request = sapServiceLayerClient.request as jest.Mock;
const creds = {} as SapServiceLayerCredentials;

// Loose view of a built body so assertions can index into the line arrays.
type Body = Record<string, Record<string, unknown>[]> & Record<string, unknown>;

const res = (statusCode: number, data: unknown = {}, rawBody = JSON.stringify(data)) => ({
  statusCode,
  data,
  rawBody,
  headers: {},
});

describe("SAP document builders", () => {
  it("buildItBody puts serials on lines with InternalSerialNumber and base ITR refs", () => {
    const body = buildItBody({
      ismsRef: "TR-1",
      fromWhs: "A",
      toWhs: "B",
      baseItrEntry: 77,
      lines: [{ itemCode: "X", serialNos: ["SN1"], baseEntry: 77, baseLine: 0 }],
    }) as Body;
    expect(body.U_ISMS_PO_No).toBe("TR-1");
    expect(body.Comments).toBe("ISMS TR-1");
    const line = body.StockTransferLines[0];
    expect(line.SerialNumbers).toEqual([{ InternalSerialNumber: "SN1", Quantity: 1 }]);
    expect(line.Quantity).toBe(1);
    expect(line.BaseEntry).toBe(77);
    expect(line.BaseType).toBe("InventoryTransferRequest");
  });

  it("buildReturnBody is a standalone Return carrying the branch, Outright, ISMS ref and remarks per line", () => {
    const body = buildReturnBody({
      ismsRef: "RTN-1",
      cardCode: "C1",
      whs: "W",
      branchCode: "ABL003",
      branchName: "ABENSON LCC IRIGA BRANCH",
      lines: [{ itemCode: "X", serialNos: ["S1"], remarks: "Dent" }],
    }) as Body;
    expect(body.CardCode).toBe("C1");
    const line = body.DocumentLines[0];
    expect(line).not.toHaveProperty("BaseType");
    expect(line).not.toHaveProperty("BaseEntry");
    expect(line).toMatchObject({
      ItemCode: "X",
      WarehouseCode: "W",
      Quantity: 1,
      CostingCode2: "ABL003",
      CostingCode3: "OUTRIGHT",
      U_ISMS_PONum: "RTN-1",
      U_Branch_Namelong: "ABENSON LCC IRIGA BRANCH",
      U_free_text: "Dent",
    });
  });

  it("buildReturnBody for a service center leaves out an unset branch and adds the SO line fields", () => {
    const body = buildReturnBody({
      ismsRef: "SCRJ-1",
      cardCode: "C1",
      whs: "W",
      branchCode: null,
      branchName: "SC ONE",
      lines: [{ itemCode: "X", serialNos: ["S1"] }],
      extraLine: { CostingCode5: "SC01", ProjectCode: "P1" },
    }) as Body;
    const line = body.DocumentLines[0];
    expect(line).not.toHaveProperty("CostingCode2");
    expect(line).toMatchObject({ CostingCode3: "OUTRIGHT", CostingCode5: "SC01", ProjectCode: "P1" });
  });

  it("a delivery return names the original ITR / SO in Comments and keeps the ISMS ref as the key", () => {
    const remarks = deliveryReturnRemarks({ requestNo: "RTN-1", orderDocType: "SO", orderDocNum: 5512, reason: "Defective" });
    expect(remarks).toBe("Return of SO 5512 · ISMS RTN-1 · Defective");
    const body = buildItBody({
      ismsRef: "RTN-1",
      remarks: deliveryReturnRemarks({ requestNo: "RTN-1", orderDocType: "ITR", orderDocNum: 88, reason: "x".repeat(400) }),
      fromWhs: "A",
      toWhs: "B",
      lines: [{ itemCode: "X", serialNos: ["SN1"] }],
    }) as Body;
    expect(body.U_ISMS_PO_No).toBe("RTN-1");
    expect(String(body.Comments).startsWith("Return of ITR 88 · ISMS RTN-1")).toBe(true);
    expect(String(body.Comments).length).toBeLessThanOrEqual(254);
  });
});

describe("buildItrBody", () => {
  const base = {
    ismsRef: "ITR#2026-10-94860",
    fromWhs: "FWH14P1F",
    toWhs: "ABL003",
    branchName: "ABENSON LCC IRIGA",
    lines: [{ itemCode: "55QUHW01", quantity: 1 }],
  };

  it("puts the order notes in Remarks and a readable Journal Remarks on the header", () => {
    const body = buildItrBody({ ...base, notes: "Deliver before the weekend sale." }) as Body;
    expect(body.U_ISMS_PO_No).toBe("ITR#2026-10-94860");
    expect(body.Comments).toBe("Deliver before the weekend sale.");
    expect(body.JournalMemo).toBe("ISMS ITR#2026-10-94860 · ABENSON LCC IRIGA");
  });

  it("sends the order's delivery due date, and leaves Due Date to SAP when there is none", () => {
    expect((buildItrBody({ ...base, dueDate: "2026-11-03" }) as Body).DueDate).toBe("2026-11-03");
    expect(buildItrBody({ ...base, dueDate: null })).not.toHaveProperty("DueDate");
    expect(buildItrBody(base)).not.toHaveProperty("DueDate");
  });

  it("falls back to the ISMS reference in Remarks when the order has no notes", () => {
    const body = buildItrBody({ ...base, notes: "  " }) as Body;
    expect(body.Comments).toBe("ISMS ITR#2026-10-94860");
  });

  it("stamps the order number and full branch name on every line, leaving Branch Name free for SAP users", () => {
    const body = buildItrBody({ ...base, branchName: "ABENSON ABREEZA DAVAO" }) as Body;
    expect(body.StockTransferLines[0]).toMatchObject({
      ItemCode: "55QUHW01",
      U_ISMS_PONum: "ITR#2026-10-94860",
      U_Branch_Namelong: "ABENSON ABREEZA DAVAO",
    });
    expect(body.StockTransferLines[0]).not.toHaveProperty("U_Branch_Name");
  });

  it("sends a line PO number and leaves a blank line without one", () => {
    const body = buildItrBody({
      ...base,
      lines: [
        { itemCode: "55QUHW01", quantity: 1, poNumber: " PO-100 " },
        { itemCode: "65UHD201", quantity: 2, poNumber: "   " },
      ],
    }) as Body;
    expect(body.StockTransferLines[0]).toMatchObject({
      U_PO_Number: "PO-100",
      U_ISMS_PONum: "ITR#2026-10-94860",
    });
    expect(body.StockTransferLines[1]).not.toHaveProperty("U_PO_Number");
    expect(body.StockTransferLines[1]).toMatchObject({ U_ISMS_PONum: "ITR#2026-10-94860" });
    expect(body).not.toHaveProperty("NumAtCard");
  });

  it("keeps long notes and journal remarks inside SAP's limits", () => {
    const body = buildItrBody({
      ...base,
      branchName: "A".repeat(60),
      notes: "x ".repeat(300),
    }) as Body;
    expect(String(body.Comments).length).toBeLessThanOrEqual(254);
    expect(String(body.JournalMemo).length).toBeLessThanOrEqual(50);
  });
});

describe("buildSoBody", () => {
  it("carries the ITR's header text and order number, the Branch and Outright dimensions, and the full branch name", () => {
    const body = buildSoBody({
      ismsRef: "SO#2026-10-00034",
      cardCode: "C001",
      whs: "FWH14P1F",
      branchCode: "ABP001",
      dueDate: "2026-11-03",
      branchName: "ABENSON ABREEZA DAVAO",
      notes: "Rush for the mall sale.",
      lines: [{ itemCode: "55QUHW01", quantity: 2 }],
    }) as Body;
    expect(body).toMatchObject({
      U_ISMS_PO_No: "SO#2026-10-00034",
      Comments: "Rush for the mall sale.",
      JournalMemo: "ISMS SO#2026-10-00034 · ABENSON ABREEZA DAVAO",
      CardCode: "C001",
      DocDueDate: "2026-11-03",
    });
    expect(body.DocumentLines[0]).toEqual({
      ItemCode: "55QUHW01",
      Quantity: 2,
      WarehouseCode: "FWH14P1F",
      CostingCode2: "ABP001",
      CostingCode3: "OUTRIGHT",
      U_ISMS_PONum: "SO#2026-10-00034",
      U_Branch_Namelong: "ABENSON ABREEZA DAVAO",
    });
    expect(body.DocumentLines[0]).not.toHaveProperty("U_Branch_Name");
  });

  it("sends a line PO number and leaves a blank line without one", () => {
    const body = buildSoBody({
      ismsRef: "SO#2026-10-00034",
      cardCode: "C001",
      whs: "FWH14P1F",
      branchCode: "ABP001",
      dueDate: "2026-11-03",
      branchName: "ABENSON ABREEZA DAVAO",
      lines: [
        { itemCode: "55QUHW01", quantity: 1, poNumber: " PO-100 " },
        { itemCode: "65UHD201", quantity: 2, poNumber: null },
      ],
    }) as Body;
    expect(body.DocumentLines[0]).toMatchObject({
      U_PO_Number: "PO-100",
      U_ISMS_PONum: "SO#2026-10-00034",
    });
    expect(body.DocumentLines[1]).not.toHaveProperty("U_PO_Number");
    expect(body.DocumentLines[1]).toMatchObject({ U_ISMS_PONum: "SO#2026-10-00034" });
    expect(body).not.toHaveProperty("NumAtCard");
  });

  it("sends SP remarks to the row Remarks of an SO and an ITR, fitted to 30 characters", () => {
    const lines = [
      { itemCode: "55QUHW01", quantity: 1, remarks: " For display " },
      { itemCode: "65UHD201", quantity: 2, remarks: "x".repeat(40) },
      { itemCode: "75UHD201", quantity: 1, remarks: "  " },
    ];
    const common = { ismsRef: "SO#2026-10-00034", branchName: "ABENSON ABREEZA DAVAO", lines };
    const so = buildSoBody({
      ...common,
      cardCode: "C001",
      whs: "FWH14P1F",
      branchCode: "ABP001",
      dueDate: "2026-11-03",
    }) as Body;
    const itr = buildItrBody({ ...common, fromWhs: "FWH14P1F", toWhs: "ABP001" }) as Body;
    for (const rows of [so.DocumentLines, itr.StockTransferLines]) {
      expect(rows[0]).toMatchObject({ U_free_text: "For display" });
      expect(rows[1]).toMatchObject({ U_free_text: `${"x".repeat(29)}…` });
      expect(rows[2]).not.toHaveProperty("U_free_text");
    }
  });

  it("a service-center SO matches SO 25488: defaults, service center, project and PO", () => {
    const body = buildSoBody({
      ismsRef: "SCO-ABC",
      cardCode: "CELG004",
      whs: "FWH14P1F",
      branchCode: "ELG004",
      dueDate: "2026-10-30",
      branchName: "SC Makati",
      lines: [{ itemCode: "65UHD201", quantity: 1 }],
      extra: serviceCenterSoExtra({
        serviceCenterCode: "SC001",
        departmentCode: "CS",
        cogsBranchCode: "ELG004",
        projectCode: "DV",
        poNumber: " CSATR-3068 ",
      }),
    }) as Body;
    expect(body).toMatchObject({ CardCode: "CELG004", NumAtCard: "CSATR-3068" });
    expect(body.DocumentLines[0]).toMatchObject({
      WarehouseCode: "FWH14P1F",
      CostingCode: "CS",
      CostingCode2: "ELG004",
      CostingCode3: "OUTRIGHT",
      CostingCode5: "SC001",
      COGSCostingCode2: "ELG004",
      ProjectCode: "DV",
      U_PO_Number: "CSATR-3068",
    });
  });

  it("leaves unset service-center defaults to SAP", () => {
    const body = buildSoBody({
      ismsRef: "SCO-ABC",
      cardCode: "CELG004",
      whs: "FWH14P1F",
      branchCode: null,
      dueDate: "2026-10-30",
      branchName: "SC Makati",
      lines: [{ itemCode: "65UHD201", quantity: 1 }],
      extra: serviceCenterSoExtra({
        serviceCenterCode: "SC001",
        departmentCode: null,
        cogsBranchCode: null,
        projectCode: null,
        poNumber: null,
      }),
    }) as Body;
    expect(body.NumAtCard).toBeUndefined();
    const line = body.DocumentLines[0];
    for (const field of ["CostingCode", "CostingCode2", "COGSCostingCode2", "ProjectCode", "U_PO_Number"]) {
      expect(line).not.toHaveProperty(field);
    }
    expect(line).toMatchObject({ CostingCode5: "SC001", CostingCode3: "OUTRIGHT" });
  });
});

describe("fitSapText", () => {
  it("collapses whitespace and only cuts when it must", () => {
    expect(fitSapText("  line one\n line   two ", 30)).toBe("line one line two");
    expect(fitSapText("abcdef", 4)).toBe("abc…");
  });
});

describe("postSapDocument", () => {
  beforeEach(() => request.mockReset());

  it("returns existing doc when U_ISMS_PO_No matches", async () => {
    request
      .mockResolvedValueOnce(res(200, { value: [{ DocEntry: 12 }] }))
      .mockResolvedValueOnce(
        res(200, {
          DocEntry: 12,
          DocNum: 100,
          DocDate: "2026-10-21T00:00:00Z",
          U_DR_NUMBER: null,
          DocumentLines: [{ LineNum: 0 }, { LineNum: 1 }],
        }),
      );
    const ref = await postSapDocument(creds, "SO", "O'1", {});
    expect(request.mock.calls.every(([c]) => c.method === "GET")).toBe(true);
    expect(request.mock.calls[0][0].path).toContain("O''1");
    expect(ref).toEqual({
      docEntry: 12,
      docNum: 100,
      docDate: "2026-10-21",
      displayNo: "100",
      lineNums: [0, 1],
    });
  });

  it("throws SAP's message on 400", async () => {
    request
      .mockResolvedValueOnce(res(200, { value: [] }))
      .mockResolvedValueOnce(res(400, {}, JSON.stringify({ error: { message: { value: "Item X not in stock" } } })));
    await expect(postSapDocument(creds, "IT", "T-1", {})).rejects.toThrow("Item X not in stock");
  });

  it("throws when the lookup fails instead of posting", async () => {
    request.mockResolvedValueOnce(res(500, {}, "boom"));
    await expect(postSapDocument(creds, "IT", "T-1", {})).rejects.toThrow("500");
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("throws when POST returns no DocEntry", async () => {
    request.mockResolvedValueOnce(res(200, { value: [] })).mockResolvedValueOnce(res(201, {}));
    await expect(postSapDocument(creds, "DR", "D-1", {})).rejects.toThrow(
      "succeeded but returned no document reference",
    );
  });

  it("displayNo prefers U_DR_NUMBER over DocNum", async () => {
    request
      .mockResolvedValueOnce(res(200, { value: [] }))
      .mockResolvedValueOnce(res(201, { DocEntry: 3 }))
      .mockResolvedValueOnce(
        res(200, {
          DocEntry: 3,
          DocNum: 44,
          DocDate: "2026-10-20",
          U_DR_NUMBER: " DR-0003 ",
          StockTransferLines: [{ LineNum: 0 }],
        }),
      );
    const ref = await postSapDocument(creds, "IT", "T-2", { a: 1 });
    expect(request.mock.calls[1][0]).toMatchObject({ method: "POST", path: "/StockTransfers" });
    expect(request.mock.calls[2][0].path).toContain("StockTransferLines");
    expect(ref.displayNo).toBe("DR-0003");
    expect(ref.docNum).toBe(44);
  });
});
