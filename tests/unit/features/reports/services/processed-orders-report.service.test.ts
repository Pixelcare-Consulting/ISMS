jest.mock("@/lib/database/client", () => ({
  prisma: {},
}));

import { WORKBOOK_PROCESSED_ORDERS_HEADERS } from "@/features/reports/constants/report-headers";
import { emptyReportOrgColumns } from "@/features/reports/lib/report-org-columns";
import {
  processedOrdersWorkbookCells,
  type ProcessedOrdersWorkbookSource,
} from "@/features/reports/services/processed-orders-report.service";

const SAP_HEADER = "SAP DOCUMENT ITR/SO";

function workbookRow(
  over: Partial<
    Pick<
      ProcessedOrdersWorkbookSource,
      "sapDocType" | "sapDocNum" | "sapDocNums" | "sapDocRef" | "skuCode" | "notes" | "lineRemarks"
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
    skuCode: "SKU-1",
    quantity: 2,
    approvedQty: 1,
    notes: "",
    lineRemarks: null,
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
    expect(posted[sapIndex + 1]).toBe("SKU-1");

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
