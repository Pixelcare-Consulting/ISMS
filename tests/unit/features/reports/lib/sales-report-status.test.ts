import { SALES_REPORT_HEADERS, WORKBOOK_SALES_HEADERS } from "@/features/reports/constants/report-headers";
import {
  salesReportSerialText,
  salesReportStatusText,
  TO_FOLLOW_REPORT_LABEL,
} from "@/features/reports/lib/sales-report-status";
import { REPORT_DEFINITIONS } from "@/features/reporting/reports/report-definitions";

describe("sales report status and serial", () => {
  it("prints TO-FOLLOW when the serial was never saved", () => {
    expect(salesReportSerialText(null)).toBe(TO_FOLLOW_REPORT_LABEL);
    expect(salesReportSerialText("  ")).toBe(TO_FOLLOW_REPORT_LABEL);
    expect(salesReportSerialText("SN-1")).toBe("SN-1");
  });

  it("treats a blank status with no serial as TO-FOLLOW", () => {
    expect(
      salesReportStatusText({
        statusCode: null,
        statusName: null,
        serialNo: null,
        atrStatus: "open",
        hasCompletedReturn: false,
        replacementTransacted: false,
      }),
    ).toBe(TO_FOLLOW_REPORT_LABEL);
  });

  it("prints the stored to-follow name as TO-FOLLOW", () => {
    expect(
      salesReportStatusText({
        statusCode: "FW",
        statusName: "TO FOLLOW",
        serialNo: null,
        atrStatus: "open",
        hasCompletedReturn: false,
        replacementTransacted: false,
      }),
    ).toBe(TO_FOLLOW_REPORT_LABEL);
  });

  it("does not call a blank status TO-FOLLOW when the serial is already set", () => {
    expect(
      salesReportStatusText({
        statusCode: null,
        statusName: null,
        serialNo: "SN-9",
        atrStatus: "open",
        hasCompletedReturn: false,
        replacementTransacted: false,
      }),
    ).toBe("");
  });

  it("keeps a reserve sale with no serial as Reserve", () => {
    expect(
      salesReportStatusText({
        statusCode: null,
        statusName: null,
        serialNo: "",
        atrStatus: "reserve",
        hasCompletedReturn: false,
        replacementTransacted: false,
      }),
    ).toBe("Reserve");
  });

  it("keeps My Sales labels for sold, returned, and replaced lines", () => {
    expect(
      salesReportStatusText({
        statusCode: "SLD",
        statusName: "Sold",
        serialNo: "SN-1",
        atrStatus: "open",
        hasCompletedReturn: true,
        replacementTransacted: false,
      }),
    ).toBe("Returned");
    expect(
      salesReportStatusText({
        statusCode: "OFS",
        statusName: "Official Sold",
        serialNo: "SN-1",
        atrStatus: "closed",
        hasCompletedReturn: false,
        replacementTransacted: true,
      }),
    ).toBe("Replaced");
  });
});

describe("sales report columns", () => {
  it("splits SKU and model name, and prints the model price as the sale amount", () => {
    const preview = REPORT_DEFINITIONS.sales.sections[0]?.columns ?? [];
    expect(preview.map((column) => column.header)).toEqual([...SALES_REPORT_HEADERS]);
    expect(preview.find((column) => column.header === "SKU")?.name).toBe("skuCode");
    expect(preview.find((column) => column.header === "MODEL")?.name).toBe("model");
    expect(preview.find((column) => column.header === "SALE AMOUNT")?.name).toBe("modelPrice");
    expect(preview.find((column) => column.header === "PS NAME")?.name).toBe("psName");
    expect(preview.find((column) => column.header === "SALE TYPE")?.name).toBe("saleType");
    expect(preview.find((column) => column.header === "PAYMENT TYPE")?.name).toBe("paymentType");
    expect(preview.find((column) => column.header === "DATE CREATED")?.name).toBe("dateCreated");
    expect(preview.find((column) => column.header === "STATUS")?.name).toBe("lineStatus");
    expect(preview.find((column) => column.header === "SERIAL NO")?.name).toBe("serialLabel");

    const sku = WORKBOOK_SALES_HEADERS.indexOf("SKU");
    const model = WORKBOOK_SALES_HEADERS.indexOf("MODEL");
    expect(sku).toBeGreaterThanOrEqual(0);
    expect(model).toBe(sku + 1);
    expect(WORKBOOK_SALES_HEADERS).toContain("SALE AMOUNT");
    expect(WORKBOOK_SALES_HEADERS).toContain("MODEL PRICE (PRICELIST)");
    expect(WORKBOOK_SALES_HEADERS).toContain("PS NAME");
    expect(WORKBOOK_SALES_HEADERS).toContain("SALE TYPE");
    expect(WORKBOOK_SALES_HEADERS).toContain("PAYMENT TYPE");
    expect(WORKBOOK_SALES_HEADERS).toContain("DATE CREATED");
    expect([...WORKBOOK_SALES_HEADERS]).not.toContain("SALE AMOUNT (MANUAL INPUT)");
  });
});
