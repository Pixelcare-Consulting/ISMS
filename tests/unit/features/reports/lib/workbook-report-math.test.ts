import { worksheetDii } from "@/features/orders/lib/order-worksheet";
import {
  WORKBOOK_AGEING_BUCKET_HEADERS,
  WORKBOOK_AGEING_BUCKETS,
  WORKBOOK_AGEING_DETAIL_HEADERS,
  WORKBOOK_AGEING_SUMMARY_LABELS,
  WORKBOOK_BRANCH_RETURN_HEADERS,
  WORKBOOK_CONSOLIDATED_DISCREPANCY_HEADERS,
  WORKBOOK_DAILY_STOCK_RANGE_METRICS,
  WORKBOOK_DII_HEADERS,
  WORKBOOK_DII_SUMMARY_LABELS,
  WORKBOOK_INVENTORY_DETAIL_HEADERS,
  WORKBOOK_MY_SALES_HEADERS,
  WORKBOOK_MY_SALES_TOTALS_HEADERS,
  WORKBOOK_PROCESSED_ORDERS_HEADERS,
  WORKBOOK_PULLOUT_HEADERS,
  WORKBOOK_SALES_HEADERS,
  WORKBOOK_SERVICE_RETURN_HEADERS,
  WORKBOOK_TRANSFER_HEADERS,
  WORKBOOK_VARIANCE_HEADERS,
} from "@/features/reports/constants/report-headers";
import {
  consolidatedHeaderCount,
  discrepancyCells,
  discrepancyHeaderCount,
} from "@/features/reports/lib/discrepancy-report-rows";
import {
  branchReturnRow,
  EMPTY_RETURN_REPLACEMENT,
  isServiceReturnRequest,
  pickLatestReplacement,
  serviceReturnRow,
  type ReturnReportOriginal,
} from "@/features/reports/lib/return-report-rows";
import {
  transferWorkbookCells,
  type TransferWorkbookLine,
} from "@/features/reports/lib/transfer-report-rows";
import {
  actualDii,
  ageingBucketIndex,
  branchesAtOrUnderTarget,
  diiVariance,
  formatCountAndPercent,
  inclusiveManilaDays,
  isConcessionModeOfPayment,
  requireBoundedReportRange,
  singleSharedTarget,
  summarizeAgeing,
} from "@/features/reports/lib/workbook-report-math";
import { buildCsvContent } from "@/lib/shared/csv";

const original: ReturnReportOriginal = {
  dealerName: "Dealer",
  branchName: "Branch",
  skuCode: "SKU-1",
  serialNo: "SN",
  modelPrice: "100.00",
  invoiceDate: "2026-01-01",
  invoiceNo: "SI-1",
  dealerRsNo: "RS",
  dateReturned: "2026-02-01",
  status: "Pending CS",
  dateCreated: "2026-02-02",
  createdBy: "Ana",
  serviceApprovalCode: "A1",
  problemDescription: "No power",
  typeName: "DOA",
  documentTypeName: "Service Return",
};

describe("DII math", () => {
  it("blanks actual DII when sales are zero and divides stock by daily sales otherwise", () => {
    const withSales = worksheetDii({
      inventoryAmount: 100,
      salesAmount: 50,
      salesUnavailable: false,
      daysElapsed: 10,
    });
    expect(withSales.computedDii).toBe(20);
    expect(actualDii(100, 50, 10)).toBe(withSales.computedDii);

    const noSales = worksheetDii({
      inventoryAmount: 100,
      salesAmount: 0,
      salesUnavailable: false,
      daysElapsed: 31,
    });
    expect(noSales.computedDii).toBeNull();
    expect(actualDii(100, 0, 31)).toBeNull();
  });

  it("uses a positive gap over target and zero when actual is at or under target", () => {
    expect(diiVariance(40, 30)).toBeCloseTo(10 / 30);
    expect(diiVariance(20, 30)).toBe(0);
    expect(diiVariance(30, 30)).toBe(0);
    expect(diiVariance(null, 30)).toBeNull();
    expect(diiVariance(10, null)).toBeNull();
    expect(diiVariance(5, 0)).toBeNull();
    expect(diiVariance(0, 0)).toBe(0);
  });

  it("keeps one shared target and blanks a mixed or incomplete set", () => {
    expect(singleSharedTarget([30, 30.04])).toBe(30);
    expect(singleSharedTarget([30, 45])).toBeNull();
    expect(singleSharedTarget([30, null])).toBe(30);
    expect(singleSharedTarget([30, null], true)).toBeNull();
  });

  it("counts branches at or under target only when both numbers exist", () => {
    const result = branchesAtOrUnderTarget([
      { actual: 10, target: 20 },
      { actual: 30, target: 20 },
      { actual: null, target: 10 },
      { actual: 5, target: null },
    ]);
    expect(result).toEqual({ count: 1, withTarget: 3 });
    expect(formatCountAndPercent(1, 3)).toBe("1 of 3 (33.3%)");
    expect(formatCountAndPercent(1, 4)).toBe("1 of 4 (25%)");
    expect(formatCountAndPercent(0, 0)).toBe("");
  });

  it("counts inclusive Manila days and rejects a reversed range", () => {
    expect(inclusiveManilaDays("2026-01-01", "2026-01-01")).toBe(1);
    expect(inclusiveManilaDays("2026-01-01", "2026-01-31")).toBe(31);
    expect(requireBoundedReportRange("2026-02-02", "2026-02-01").ok).toBe(false);
    expect(requireBoundedReportRange("", "2026-02-01").ok).toBe(false);
  });
});

describe("ageing summary", () => {
  it("treats concession by the mode of payment name", () => {
    expect(isConcessionModeOfPayment(" concess ")).toBe(true);
    expect(isConcessionModeOfPayment("CONCESSION")).toBe(false);
    expect(isConcessionModeOfPayment(null)).toBe(false);
  });

  it("buckets age and counts only days past 180 as ageing", () => {
    expect(ageingBucketIndex(0)).toBe(0);
    expect(ageingBucketIndex(30)).toBe(0);
    expect(ageingBucketIndex(31)).toBe(1);
    expect(ageingBucketIndex(90)).toBe(1);
    expect(ageingBucketIndex(91)).toBe(2);
    expect(ageingBucketIndex(180)).toBe(2);
    expect(ageingBucketIndex(181)).toBe(3);

    const summary = summarizeAgeing([
      { ageDays: 10, price: 100 },
      { ageDays: 200, price: 50 },
      { ageDays: 180, price: null },
    ]);
    expect(summary.qty).toBe(3);
    expect(summary.value).toBe(150);
    expect(summary.agingQty).toBe(1);
    expect(summary.agingValue).toBe(50);
    expect(summary.agingRatio).toBeCloseTo(50 / 150);
    expect(summary.averageAge).toBe(130);
    expect(summary.buckets.map((bucket) => bucket.count)).toEqual([1, 0, 1, 1]);
  });
});

describe("return and discrepancy columns", () => {
  it("splits service requests from branch requests", () => {
    expect(isServiceReturnRequest({ documentTypeName: "Branch Return", serviceCenterId: "sc-1" })).toBe(true);
    expect(isServiceReturnRequest({ documentTypeName: "Service Return", serviceCenterId: null })).toBe(true);
    expect(
      isServiceReturnRequest({ documentTypeName: "Service Replacement w/ Problem", serviceCenterId: null }),
    ).toBe(true);
    expect(isServiceReturnRequest({ documentTypeName: "Branch Return", serviceCenterId: null })).toBe(false);
    expect(isServiceReturnRequest({ documentTypeName: null, serviceCenterId: null })).toBe(false);
  });

  it("uses the replacement for the same serial and ignores another line", () => {
    const earlier = new Date("2026-01-01T00:00:00.000Z");
    const later = new Date("2026-02-01T00:00:00.000Z");
    const rows = [
      { id: "other", originalSerialNumberId: "sn-2", transactedAt: later, createdAt: later },
      { id: "match", originalSerialNumberId: "sn-1", transactedAt: earlier, createdAt: earlier },
    ];
    expect(pickLatestReplacement(rows, "sn-1")?.id).toBe("match");
    expect(pickLatestReplacement(rows, "sn-9")).toBeNull();
    expect(pickLatestReplacement(rows, null)?.id).toBe("other");
  });

  it("keeps service and branch rows aligned with the workbook headers", () => {
    expect(serviceReturnRow(original, "Center")).toHaveLength(WORKBOOK_SERVICE_RETURN_HEADERS.length);
    expect(serviceReturnRow(original, "Center").at(-1)).toBe("");
    expect(branchReturnRow(original, EMPTY_RETURN_REPLACEMENT)).toHaveLength(
      WORKBOOK_BRANCH_RETURN_HEADERS.length,
    );
    const branchRow = branchReturnRow(original, { ...EMPTY_RETURN_REPLACEMENT, skuCode: "SKU-2" });
    expect(branchRow[WORKBOOK_BRANCH_RETURN_HEADERS.indexOf("ORIG. SKU")]).toBe("SKU-1");
    expect(branchRow[WORKBOOK_BRANCH_RETURN_HEADERS.indexOf("REPLACEMENT SKU")]).toBe("SKU-2");
    expect(serviceReturnRow(original, "Center")).not.toContain("SKU-1");
  });

  it("uses the same ten discrepancy columns on both sheets", () => {
    const cells = discrepancyCells({
      branchName: "Branch",
      serialNo: "SN",
      modelName: "Model",
      ageingDays: 12,
      status: "STK",
      statusUponCount: "DU",
      remarks: "note",
      accountingRemarks: "acct",
      isVariance: "IN FILE AND IN STK",
      drDate: "2026-01-01",
    });
    expect(cells).toHaveLength(discrepancyHeaderCount());
    expect(consolidatedHeaderCount()).toBe(WORKBOOK_VARIANCE_HEADERS.length);
    expect(WORKBOOK_CONSOLIDATED_DISCREPANCY_HEADERS).toBe(WORKBOOK_VARIANCE_HEADERS);
    expect(cells[4]).toBe("STK");
    expect(cells[5]).toBe("DU");
    expect(cells[8]).toBe("IN FILE AND IN STK");
  });
});

const ORG_HEADERS = [
  "DEALER TYPE",
  "MODE OF PAYMENT",
  "AREA",
  "DEALER AREA",
  "BRANCH AREA",
  "REGION",
  "PROVINCE",
  "ASM",
  "AE",
  "TL",
  "SPA",
  "BRANCH STAUS",
] as const;

const DII_ORG_HEADERS = [
  "DEALER TYPE",
  "MODE OF PAYMENT",
  "AREA",
  "DEALER AREA",
  "BRANCH AREA",
  "REGION",
  "PROVINCE",
  "AE",
  "TL",
  "SPA",
  "BRANCH STATUS",
] as const;

function expectHeaders(actual: readonly string[], expected: readonly string[]): void {
  expect([...actual]).toEqual([...expected]);
  expect(actual.length).toBeGreaterThan(0);
}

describe("workbook header order", () => {
  it("keeps processed orders in workbook order", () => {
    expectHeaders(WORKBOOK_PROCESSED_ORDERS_HEADERS, [
      "DATE PROCESSED",
      "DEALER NAME",
      "BRANCH NAME",
      "BRAND",
      "SO",
      "SAP DOCUMENT ITR/SO",
      "DR NUMBER",
      "DR QTY",
      "STATUS",
      "MODEL",
      "BRANCH ORDER",
      "APPROVED QTY",
      "PO NUMBER",
      "ORDER REMARKS",
      "SPA REMARKS",
      "LAST UPDATED BY",
      "SPA APPROVED BY",
      "SPA DATETIME APPROVED",
      "DELIVERY DUE DATE",
      "TOTAL CBM",
      ...ORG_HEADERS,
    ]);
  });

  it("keeps the 28 inventory detail columns", () => {
    expectHeaders(WORKBOOK_INVENTORY_DETAIL_HEADERS, [
      "DEALER NAME/ WAREHOUSE NAME",
      "BRANCH NAME / LOCATION NAME",
      ...ORG_HEADERS,
      "DR DATE",
      "DR NO",
      "BRAND",
      "ITEM/MODEL",
      "SERIAL NUMBER",
      "SYSTEM STATUS",
      "SYSTEM UPDATE",
      "AGEING",
      "P.COUNT/SIR RESULT",
      "P.COUNT/SIR DATE",
      "P.COUNT BY",
      "TL P.COUNT/SIR RESULT",
      "TL P.COUNT/SIR DATE",
      "TL P.COUNT BY",
    ]);
    expect(WORKBOOK_INVENTORY_DETAIL_HEADERS).toHaveLength(28);
  });

  it("keeps the sales columns, with SKU and model name separate", () => {
    expectHeaders(WORKBOOK_SALES_HEADERS, [
      "DEALER NAME",
      "BRANCH NAME",
      "SAP CODE",
      "BRAND",
      "DATE",
      "CUSTOMER NAME",
      "PS NAME",
      "SKU",
      "MODEL",
      "SERIAL NUMBER",
      "SI/TRANS NO.",
      "INFO SLIP/VSO/RR RELEASED",
      "RR RECEIVE/DELIVER",
      "SALE AMOUNT",
      "MODEL PRICE (PRICELIST)",
      "PAYMENT TYPE",
      "PACKAGE",
      "SALE TYPE",
      "PROMO TYPE",
      "DR NO",
      "STATUS",
      "DATE CREATED",
      "LAST UPDATED BY",
      "LAST UPDATED DATE",
      "PROOF",
      "DR DATE",
      "CUSTOMER DELIVERY METHOD",
      ...ORG_HEADERS,
    ]);
    expect(WORKBOOK_SALES_HEADERS).toHaveLength(39);
  });

  it("keeps the 16 transfer columns", () => {
    expectHeaders(WORKBOOK_TRANSFER_HEADERS, [
      "DATE",
      "DEALER FROM",
      "BRANCH FROM",
      "DEALER TO",
      "BRANCH TO",
      "TRANSFER DOC NUMBER",
      "MODEL",
      "SERIAL",
      "REMARKS",
      "STATUS",
      "REQUESTED BY",
      "DATETIME REQUESTED",
      "APPROVED BY",
      "DATETIME APPROVED",
      "ACCEPTED BY",
      "DATETIME ACCEPTED",
    ]);
    expect(WORKBOOK_TRANSFER_HEADERS).toHaveLength(16);
  });

  it("keeps the 10 variance and consolidated columns", () => {
    const varianceHeaders = [
      "BRANCH",
      "SERIAL NO",
      "SERIAL MODEL",
      "AGING",
      "STATUS",
      "STATUS UPON COUNT",
      "REMARKS",
      "ACCTG REMARKS",
      "IS VARIANCE",
      "DR UPLOAD DATE",
    ] as const;
    expectHeaders(WORKBOOK_VARIANCE_HEADERS, varianceHeaders);
    expectHeaders(WORKBOOK_CONSOLIDATED_DISCREPANCY_HEADERS, varianceHeaders);
    expect(WORKBOOK_VARIANCE_HEADERS).toHaveLength(10);
    expect(WORKBOOK_CONSOLIDATED_DISCREPANCY_HEADERS).toHaveLength(10);
    expect(WORKBOOK_CONSOLIDATED_DISCREPANCY_HEADERS).toBe(WORKBOOK_VARIANCE_HEADERS);
  });

  it("keeps the other workbook header lists non-empty and in order", () => {
    expectHeaders(WORKBOOK_DII_HEADERS, [
      "DEALER NAME",
      "BRANCH NAME",
      "END INV VALUE",
      "SALES VALUE",
      "ACTUAL DII",
      "TARGET DII",
      "VARIANCE",
      "BRAND",
      "SYSTEM STATUS",
      ...DII_ORG_HEADERS,
    ]);
    expectHeaders(WORKBOOK_DII_SUMMARY_LABELS, [
      "Overall DII",
      "Target DII",
      "Variance",
      "Branches at or under target",
    ]);
    expectHeaders(WORKBOOK_AGEING_SUMMARY_LABELS, [
      "1. Total Items in Inventory (QTY):",
      "2. Total Value of Inventory (SRP):",
      "3. Total Aging Items (>180 days) (QTY):",
      "4. Total Aging Items (>180 days) (PESO VALUE):",
      "5. % Aging (AGING VALUE / INVENTORY VALUE):",
      "6. Average Age (Days):",
    ]);
    expectHeaders(WORKBOOK_AGEING_BUCKET_HEADERS, [
      "Age Range (Days)",
      "Item Count",
      "% of Total",
      "Status",
    ]);
    expect(WORKBOOK_AGEING_BUCKETS.map((bucket) => [bucket.range, bucket.status])).toEqual([
      ["0 – 30", "Fresh"],
      ["31 – 90", "Normal"],
      ["91 – 180", "Slow Moving"],
      [">180", "Aging"],
    ]);
    expectHeaders(WORKBOOK_AGEING_DETAIL_HEADERS, [
      "DEALER NAME",
      "BRANCH NAME",
      "DR DATE",
      "DR NO",
      "BRAND",
      "MODEL",
      "SERIAL NUMBER",
      "AGEING",
      "MODEL PRICE",
      "STATUS",
      "DAYS UNTIL AGEING (180 DAYS - AGE)",
      ...ORG_HEADERS,
    ]);
    expect(WORKBOOK_AGEING_DETAIL_HEADERS).toHaveLength(23);
    expectHeaders(WORKBOOK_MY_SALES_HEADERS, [
      "STATUS",
      "DATE",
      "CUSTOMER NAME",
      "BRANCH NAME",
      "PS NAME",
      "BRAND",
      "MODEL",
      "SERIAL NUMBER",
      "SI NO",
      "INFO SLIP/VSO",
      "MODEL PRICE",
      "PAYMENT TYPE",
      "PACKAGE",
      "CUSTOMER DELIVERY METHOD",
    ]);
    expectHeaders(WORKBOOK_MY_SALES_TOTALS_HEADERS, ["MODEL", "QTY", "AMOUNT", "TOTAL"]);
    expectHeaders(WORKBOOK_SERVICE_RETURN_HEADERS, [
      "DEALER NAME",
      "BRANCH SOLD",
      "ORIG. SERIAL NUMBER",
      "ORIG. MODEL PRICE",
      "ORIG. INVOICE DATE",
      "ORIG. INVOICE NO.",
      "DEALER RS. NO",
      "ORIG UNIT DATE RETURNED",
      "STATUS",
      "DATE CREATED",
      "CREATED BY",
      "SERVICE APPROVAL CODE",
      "PROBLEM DESCRIPTION",
      "TYPE",
      "DOCUMENT TYPE",
      "SERVICE CENTER NAME",
      "TRADE IN AMOUNT",
    ]);
    expectHeaders(WORKBOOK_BRANCH_RETURN_HEADERS, [
      "DEALER NAME",
      "BRANCH SOLD",
      "ORIG. SKU",
      "ORIG. SERIAL NUMBER",
      "ORIG. MODEL PRICE",
      "ORIG. INVOICE DATE",
      "ORIG. INVOICE NO.",
      "DEALER RS. NO",
      "ORIG UNIT DATE RETURNED",
      "STATUS",
      "REPLACEMENT TRANSACTED DATE",
      "REPLACEMENT TRANSACTED BY",
      "REPLACEMENT DEALER",
      "REPLACEMENT BRANCH",
      "REPLACEMENT SKU",
      "REPLACEMENT SERIAL NUMBER",
      "REPLACEMENT AMOUNT",
      "REPLACEMENT INVOICE DATE",
      "REPLACEMENT INVOICE NO.",
      "DATE CREATED",
      "CREATED BY",
      "SERVICE APPROVAL CODE",
      "PROBLEM DESCRIPTION",
      "TYPE",
      "DOCUMENT TYPE",
    ]);
    expectHeaders(WORKBOOK_PULLOUT_HEADERS, [
      "DATE",
      "REASON/STATUS",
      "REASONS/STATUS CODES",
      "DEALER FROM",
      "BRANCH FROM",
      "RS NO.",
      "MODEL",
      "SERIAL",
      "SERIAL STATUS",
      "REMARKS",
      "PROBLEM DESCRIPTION",
      "CLASSIFICATION",
      "UNIT PACKING CONDITION",
      "ACCESSORY COMPLETENESS",
      "PULLOUT STATUS",
      "REQUESTED BY",
      "DATETIME REQUESTED",
      "APPROVED BY",
      "DATETIME APPROVED",
      "SCHEDULED BY",
      "DATETIME SCHEDULED",
      "DATETIME PULLED OUT",
      "WAYBILL NO",
      "COURIER",
      "ACTUAL SCHEDULED DATE",
      "SAP IT/RETURN NO.",
      "SAP DOC DATE",
      ...ORG_HEADERS,
    ]);
    expect([...WORKBOOK_DAILY_STOCK_RANGE_METRICS]).toEqual(["INV", "SOLD"]);
  });
});

function transferLine(serialNo: string, decision: string): TransferWorkbookLine {
  const accepted = decision.trim().toLowerCase() === "accepted";
  return {
    requestRemarks: "Handle with care",
    decision,
    decidedAt: accepted ? new Date("2026-03-05T01:02:03.000Z") : null,
    decidedBy: accepted ? { name: "Cara Diaz", email: "cara@example.com" } : null,
    serialNumber: {
      serialNo,
      model: { name: "Model A", skuCode: "SKU-A" },
    },
    transfer: {
      createdAt: new Date("2026-03-04T15:06:07.000Z"),
      transferNo: "TR-9",
      fromBranch: { name: "From Branch", dealer: { name: "From Dealer" } },
      toBranch: { name: "To Branch", dealer: { name: "To Dealer" } },
      statusCode: { code: "APR", name: "Approved" },
      createdBy: { name: "Ana Reyes", email: "ana@example.com" },
      approvalLevels: [
        {
          level: 1,
          approvedAt: new Date("2026-03-04T16:00:00.000Z"),
          approvedById: "approver-1",
        },
      ],
    },
  };
}

describe("transfer workbook rows", () => {
  it("writes one CSV row per line on the same transfer", () => {
    const approvers = new Map([["approver-1", { name: "Ben Cruz", email: "ben@example.com" }]]);
    const rows = [
      transferWorkbookCells(transferLine("SN-1", "Accepted"), approvers),
      transferWorkbookCells(transferLine("SN-2", "pending"), approvers),
    ];

    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveLength(WORKBOOK_TRANSFER_HEADERS.length);
    expect(rows[1]).toHaveLength(WORKBOOK_TRANSFER_HEADERS.length);
    expect(rows[0]?.[5]).toBe("TR-9");
    expect(rows[1]?.[5]).toBe("TR-9");
    expect(rows[0]?.[6]).toBe("SKU-A");
    expect(rows[1]?.[6]).toBe("SKU-A");
    expect(rows[0]?.[7]).toBe("SN-1");
    expect(rows[1]?.[7]).toBe("SN-2");
    expect(rows[0]?.[12]).toBe("Ben Cruz");
    expect(rows[0]?.[14]).toBe("Cara Diaz");
    expect(rows[1]?.[14]).toBe("");
    expect(rows[1]?.[15]).toBe("");

    const csv = buildCsvContent([...WORKBOOK_TRANSFER_HEADERS], rows);
    expect(csv.split("\r\n")).toHaveLength(3);
  });
});
