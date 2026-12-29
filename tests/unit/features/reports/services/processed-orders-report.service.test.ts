jest.mock("@/lib/database/client", () => ({
  prisma: {},
}));

import { WORKBOOK_PROCESSED_ORDERS_HEADERS } from "@/features/reports/constants/report-headers";
import { emptyReportOrgColumns } from "@/features/reports/lib/report-org-columns";
import {
  processedOrderLineParts,
  processedOrderStatus,
  processedOrdersWorkbookCells,
  type ProcessedOrdersWorkbookSource,
} from "@/features/reports/services/processed-orders-report.service";

const SAP_HEADER = "SAP DOCUMENT ITR/SO";

function emptySource(): ProcessedOrdersWorkbookSource {
  return {
    processedAt: null,
    branchName: "",
    brandName: "",
    orderNumber: "BO-1",
    sapDocType: null,
    sapDocNum: null,
    sapDocRef: null,
    drNumber: "",
    drQty: null,
    status: "Approved",
    skuCode: "SKU-1",
    quantity: 1,
    approvedQty: 1,
    poNumber: null,
    notes: null,
    lineRemarks: null,
    lineSpRemarks: null,
    spaRemarks: null,
    createdBy: null,
    spaName: "",
    spaApprovedAt: null,
    deliveryDueDate: null,
    cbm: null,
    org: emptyReportOrgColumns(),
  };
}

function workbookRow(
  over: Partial<
    Pick<
      ProcessedOrdersWorkbookSource,
      | "sapDocType"
      | "sapDocNum"
      | "sapDocNums"
      | "sapDocRef"
      | "skuCode"
      | "poNumber"
      | "notes"
      | "lineRemarks"
      | "lineSpRemarks"
      | "spaRemarks"
      | "drNumber"
      | "drQty"
      | "status"
      | "processedAt"
      | "spaApprovedAt"
    >
  > = {},
): string[] {
  return processedOrdersWorkbookCells({
    processedAt: new Date("2026-12-01T00:00:00.000Z"),
    branchName: "Branch A",
    brandName: "Brand",
    orderNumber: "BO-1",
    sapDocType: null,
    sapDocNum: null,
    sapDocRef: null,
    drNumber: "",
    drQty: null,
    status: "Approved",
    skuCode: "SKU-1",
    quantity: 2,
    approvedQty: 1,
    poNumber: null,
    notes: "",
    lineRemarks: null,
    lineSpRemarks: null,
    spaRemarks: "",
    createdBy: null,
    spaName: "",
    spaApprovedAt: null,
    deliveryDueDate: null,
    cbm: null,
    org: { ...emptyReportOrgColumns(), dealerName: "Dealer" },
    ...over,
  });
}

describe("processed orders workbook SAP document", () => {
  const sapIndex = WORKBOOK_PROCESSED_ORDERS_HEADERS.indexOf(SAP_HEADER);

  it("prints SO 97580 after SO and stays blank when SAP has no document", () => {
    expect(sapIndex).toBe(WORKBOOK_PROCESSED_ORDERS_HEADERS.indexOf("SO") + 1);

    const posted = workbookRow({ sapDocType: "SO", sapDocNum: 97580 });
    expect(posted).toHaveLength(WORKBOOK_PROCESSED_ORDERS_HEADERS.length);
    expect(posted[sapIndex]).toBe("SO 97580");
    expect(posted[WORKBOOK_PROCESSED_ORDERS_HEADERS.indexOf("MODEL")]).toBe("SKU-1");

    expect(workbookRow()[sapIndex]).toBe("");
  });

  it("reads a sapDocRef shaped like SO-97580 and prefers sap fields when both exist", () => {
    expect(workbookRow({ sapDocRef: "SO-97580" })[sapIndex]).toBe("SO 97580");
    expect(workbookRow({ sapDocType: "ITR", sapDocNum: 12345, sapDocRef: "SO-97580" })[sapIndex]).toBe(
      "ITR 12345",
    );
    expect(workbookRow({ sapDocRef: "not-a-document" })[sapIndex]).toBe("");
  });

  it("lists every document of an order split at 30 units", () => {
    expect(workbookRow({ sapDocRef: "SO-101, 102" })[sapIndex]).toBe("SO 101, 102");
    const split = workbookRow({ sapDocType: "ITR", sapDocNum: 101, sapDocNums: [101, 102] });
    expect(split[sapIndex]).toBe("ITR 101, 102");
  });
});

describe("processed orders one SAP document per row", () => {
  const lines = [
    { id: "a", quantity: 20, approvedQty: 20 },
    { id: "b", quantity: 25, approvedQty: 15 },
    { id: "c", quantity: 5, approvedQty: 0 },
    { id: "d", quantity: 10, approvedQty: null },
  ];

  it("puts each line on its own ITR or SO, a straddling line on two rows", () => {
    const parts = processedOrderLineParts({ sapDocType: "SO", sapDocNum: 101, sapDocNums: [101, 102] }, lines);
    expect(parts.get("a")).toEqual([{ sapDocument: "SO 101", orderedQty: 20, approvedQty: 20 }]);
    expect(parts.get("b")).toEqual([
      { sapDocument: "SO 101", orderedQty: 25, approvedQty: 10 },
      { sapDocument: "SO 102", orderedQty: 0, approvedQty: 5 },
    ]);
    expect(parts.get("c")).toEqual([{ sapDocument: "", orderedQty: 5, approvedQty: 0 }]);
    expect(parts.get("d")).toEqual([{ sapDocument: "SO 102", orderedQty: 10, approvedQty: 10 }]);
  });

  it("keeps the order's document when there is one, or the split does not match", () => {
    const one = processedOrderLineParts({ sapDocType: "ITR", sapDocNum: 7 }, lines);
    expect(one.get("b")).toEqual([{ sapDocument: "ITR 7", orderedQty: 25, approvedQty: 15 }]);
    const mismatch = processedOrderLineParts({ sapDocType: "ITR", sapDocNum: 7, sapDocNums: [7, 8, 9] }, lines);
    expect(mismatch.get("a")?.[0]?.sapDocument).toBe("ITR 7, 8, 9");
  });

  it("prints the row's own document in the workbook", () => {
    const sapIndex = WORKBOOK_PROCESSED_ORDERS_HEADERS.indexOf(SAP_HEADER);
    const row = processedOrdersWorkbookCells({
      ...emptySource(),
      sapDocument: "SO 102",
      sapDocType: "SO",
      sapDocNum: 101,
      sapDocNums: [101, 102],
    });
    expect(row[sapIndex]).toBe("SO 102");
  });
});

describe("processed orders workbook delivery receipt", () => {
  const drIndex = WORKBOOK_PROCESSED_ORDERS_HEADERS.indexOf("DR NUMBER");
  const qtyIndex = WORKBOOK_PROCESSED_ORDERS_HEADERS.indexOf("DR QTY");

  it("prints the DR number and how many of this model arrived", () => {
    const row = workbookRow({ drNumber: "DR# 555", drQty: 2 });
    expect(row[drIndex]).toBe("DR# 555");
    expect(row[qtyIndex]).toBe("2");
  });

  it("leaves both blank until a DR number exists", () => {
    const row = workbookRow({ drNumber: "", drQty: null });
    expect(row[drIndex]).toBe("");
    expect(row[qtyIndex]).toBe("");
  });

  it("prints zero once a DR exists and none of this model arrived", () => {
    expect(workbookRow({ drNumber: "DR# 555", drQty: 0 })[qtyIndex]).toBe("0");
  });
});

describe("processed orders status", () => {
  it("shows the order status until approval opens a delivery", () => {
    expect(processedOrderStatus("approved", null)).toBe("Approved");
  });

  it("shows the delivery status, named as in Status settings, once there is a delivery", () => {
    expect(processedOrderStatus("approved", { code: "pending", name: "Pending acceptance" })).toBe(
      "Pending acceptance",
    );
    expect(processedOrderStatus("approved", { code: "partial", name: " " })).toBe("partial");
  });

  it("prints STATUS right after DR QTY", () => {
    const statusIndex = WORKBOOK_PROCESSED_ORDERS_HEADERS.indexOf("STATUS");
    expect(statusIndex).toBe(WORKBOOK_PROCESSED_ORDERS_HEADERS.indexOf("DR QTY") + 1);
    expect(workbookRow({ status: "Accepted" })[statusIndex]).toBe("Accepted");
  });
});

describe("processed orders workbook PO number", () => {
  it("prints the line's PO number, and stays blank without one", () => {
    const poIndex = WORKBOOK_PROCESSED_ORDERS_HEADERS.indexOf("PO NUMBER");
    expect(workbookRow({ poNumber: "PO-77" })[poIndex]).toBe("PO-77");
    expect(workbookRow()[poIndex]).toBe("");
  });
});

describe("processed orders workbook order remarks", () => {
  const remarksIndex = WORKBOOK_PROCESSED_ORDERS_HEADERS.indexOf("ORDER REMARKS");
  const remarks = (notes: string | null, lineRemarks: string | null) =>
    workbookRow({ notes, lineRemarks })[remarksIndex];

  it("carries the line remarks, such as a dealer PO number", () => {
    expect(remarks(null, "PO 4500123")).toBe("PO 4500123");
  });

  it("keeps the order note, and shows both when both are filled", () => {
    expect(remarks("Deliver AM", null)).toBe("Deliver AM");
    expect(remarks("Deliver AM", "PO 4500123")).toBe("PO 4500123 | Deliver AM");
  });

  it("prints the same text once and stays blank when neither is filled", () => {
    expect(remarks("PO 4500123", " PO 4500123 ")).toBe("PO 4500123");
    expect(remarks("  ", null)).toBe("");
  });
});

describe("processed orders workbook SPA remarks", () => {
  const spaIndex = WORKBOOK_PROCESSED_ORDERS_HEADERS.indexOf("SPA REMARKS");
  const spa = (spaRemarks: string | null, lineSpRemarks: string | null) =>
    workbookRow({ spaRemarks, lineSpRemarks })[spaIndex];

  it("carries the SP note the SPA typed on the line", () => {
    expect(spa(null, "Short stock, 2 of 5")).toBe("Short stock, 2 of 5");
  });

  it("keeps the final approval comment, and shows both when both are filled", () => {
    expect(spa("Approved for Dec", null)).toBe("Approved for Dec");
    expect(spa("Approved for Dec", "Short stock")).toBe("Short stock | Approved for Dec");
  });

  it("prints the same text once and stays blank when neither is filled", () => {
    expect(spa("Short stock", " Short stock ")).toBe("Short stock");
    expect(spa("", "  ")).toBe("");
  });
});

describe("processed orders workbook dates", () => {
  const cell = (
    header: (typeof WORKBOOK_PROCESSED_ORDERS_HEADERS)[number],
    source: Parameters<typeof workbookRow>[0],
  ) =>
    workbookRow(source)[WORKBOOK_PROCESSED_ORDERS_HEADERS.indexOf(header)];

  it("prints the SPA approval time in Manila, not UTC", () => {
    // 10:11 AM Manila on Dec 17 is 02:11 UTC.
    const spaApprovedAt = new Date("2026-12-17T02:11:55.000Z");
    expect(cell("SPA DATETIME APPROVED", { spaApprovedAt })).toBe("2026-12-17 10:11");
  });

  it("puts an early-morning approval on the Manila day", () => {
    // 7:30 AM Manila on Dec 17 is still Dec 16 in UTC.
    const processedAt = new Date("2026-12-16T23:30:00.000Z");
    expect(cell("DATE PROCESSED", { processedAt })).toBe("2026-12-17");
    expect(cell("SPA DATETIME APPROVED", { processedAt })).toBe("2026-12-17 07:30");
  });
});
