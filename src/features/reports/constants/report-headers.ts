/**
 * Download columns for the 13 workbook reports. Those lists are the file
 * contract (docs/ISMS-v2 requiremetns-5-11-2026.xlsx).
 *
 * Stimulsoft previews keep the columns they have today. Sales, transfers,
 * processed orders, and the daily stock preview still read the unprefixed
 * lists below. The inventory preview still reads
 * `INVENTORY_REPORT_DETAIL_HEADERS` in utils/inventory-report-csv.ts.
 * Do not point a preview at a `WORKBOOK_*` list.
 */

export const SALES_REPORT_HEADERS = [
  "DATE",
  "TRANSACTION NO",
  "BRANCH",
  "STOCK SOURCE BRANCH",
  "SERIAL NO",
  "SKU",
  "MODEL",
  "PACKAGE",
  "SALE AMOUNT",
  "STATUS",
  "ATR STATUS",
  "RETURN STATUS",
  "CUSTOMER",
  "SI/TRANS",
  "PS NAME",
  "SALE TYPE",
  "PAYMENT TYPE",
  "DATE CREATED",
] as const;

export const TRANSFER_REPORT_HEADERS = [
  "TRANSFER NO",
  "FROM BRANCH",
  "TO BRANCH",
  "STATUS",
  "DATE",
  "NOTES",
] as const;

export const PROCESSED_ORDERS_REPORT_HEADERS = [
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
  "AREA",
  "REGION",
  "PROVINCE",
] as const;

export const DAILY_STOCK_REPORT_HEADERS = [
  "DATE",
  "BRANCH",
  "SKU",
  "MODEL NAME",
  "MAX QTY",
  "INV",
  "SOLD",
] as const;

/**
 * Org columns appended by processed orders, inventory, sales, ageing, and
 * pull-outs. `BRANCH STAUS` is the workbook spelling.
 * DII uses {@link DII_ORG_COLUMN_HEADERS} (no ASM, `BRANCH STATUS`).
 */
export const REPORT_ORG_COLUMN_HEADERS = [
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

/** DII org columns. ASM is omitted. The status header is spelled BRANCH STATUS. */
export const DII_ORG_COLUMN_HEADERS = [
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

const PROCESSED_ORDERS_LEAD_HEADERS = [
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
] as const;

export const WORKBOOK_PROCESSED_ORDERS_HEADERS = [
  ...PROCESSED_ORDERS_LEAD_HEADERS,
  ...REPORT_ORG_COLUMN_HEADERS,
] as const;

const INVENTORY_LEAD_HEADERS = [
  "DEALER NAME/ WAREHOUSE NAME",
  "BRANCH NAME / LOCATION NAME",
] as const;

const INVENTORY_TAIL_HEADERS = [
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
] as const;

export const WORKBOOK_INVENTORY_DETAIL_HEADERS = [
  ...INVENTORY_LEAD_HEADERS,
  ...REPORT_ORG_COLUMN_HEADERS,
  ...INVENTORY_TAIL_HEADERS,
] as const;

const DII_LEAD_HEADERS = [
  "DEALER NAME",
  "BRANCH NAME",
  "END INV VALUE",
  "SALES VALUE",
  "ACTUAL DII",
  "TARGET DII",
  "VARIANCE",
  "BRAND",
  "SYSTEM STATUS",
] as const;

export const WORKBOOK_DII_HEADERS = [
  ...DII_LEAD_HEADERS,
  ...DII_ORG_COLUMN_HEADERS,
] as const;

/** Lines above the DII table. Target stays blank unless one target applies. */
export const WORKBOOK_DII_SUMMARY_LABELS = [
  "Overall DII",
  "Target DII",
  "Variance",
  "Branches at or under target",
] as const;

export const WORKBOOK_AGEING_SUMMARY_LABELS = [
  "1. Total Items in Inventory (QTY):",
  "2. Total Value of Inventory (SRP):",
  "3. Total Aging Items (>180 days) (QTY):",
  "4. Total Aging Items (>180 days) (PESO VALUE):",
  "5. % Aging (AGING VALUE / INVENTORY VALUE):",
  "6. Average Age (Days):",
] as const;

export const WORKBOOK_AGEING_BUCKET_HEADERS = [
  "Age Range (Days)",
  "Item Count",
  "% of Total",
  "Status",
] as const;

/** En dash (U+2013) matches the Ageing sheet. */
export const WORKBOOK_AGEING_BUCKETS = [
  { range: "0 – 30", status: "Fresh" },
  { range: "31 – 90", status: "Normal" },
  { range: "91 – 180", status: "Slow Moving" },
  { range: ">180", status: "Aging" },
] as const;

const AGEING_LEAD_HEADERS = [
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
] as const;

export const WORKBOOK_AGEING_DETAIL_HEADERS = [
  ...AGEING_LEAD_HEADERS,
  ...REPORT_ORG_COLUMN_HEADERS,
] as const;

export const WORKBOOK_MY_SALES_HEADERS = [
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
] as const;

export const WORKBOOK_MY_SALES_TOTALS_HEADERS = [
  "MODEL",
  "QTY",
  "AMOUNT",
  "TOTAL",
] as const;

const SALES_LEAD_HEADERS = [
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
] as const;

export const WORKBOOK_SALES_HEADERS = [
  ...SALES_LEAD_HEADERS,
  ...REPORT_ORG_COLUMN_HEADERS,
] as const;

export const WORKBOOK_SERVICE_RETURN_HEADERS = [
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
] as const;

export const WORKBOOK_BRANCH_RETURN_HEADERS = [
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
] as const;

export const WORKBOOK_TRANSFER_HEADERS = [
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
] as const;

const PULLOUT_LEAD_HEADERS = [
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
] as const;

export const WORKBOOK_PULLOUT_HEADERS = [
  ...PULLOUT_LEAD_HEADERS,
  ...REPORT_ORG_COLUMN_HEADERS,
] as const;

export const WORKBOOK_VARIANCE_HEADERS = [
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

/** Same ten columns as the variance sheet, one row per closed count line. */
export const WORKBOOK_CONSOLIDATED_DISCREPANCY_HEADERS = WORKBOOK_VARIANCE_HEADERS;

/** Sheet title. Model codes (one day) or dates (a range) are the other columns. */
export const WORKBOOK_DAILY_STOCK_TITLE = "DAILY STOCK MONITORING";

/**
 * First row of the daily stock file. On-hand is not stored per day, so the
 * file must not be read as a full history.
 */
export const WORKBOOK_DAILY_STOCK_HISTORY_NOTE =
  "On-hand (INV) is today's stock only. For any earlier day, INV is blank and that day is not counted as out of stock. SOLD is filled for every day in the range.";

export const WORKBOOK_DAILY_STOCK_INV_SUFFIX = "(INV)";
export const WORKBOOK_DAILY_STOCK_SOLD_SUFFIX = "(SOLD)";

/** Range layout writes one of these on each model row. Dates follow as columns. */
export const WORKBOOK_DAILY_STOCK_RANGE_METRICS = ["INV", "SOLD"] as const;

export const WORKBOOK_DAILY_STOCK_OOS_DAY_COUNT_HEADER = "OOS DAY COUNT";

export type DailyStockMetric = (typeof WORKBOOK_DAILY_STOCK_RANGE_METRICS)[number];

/** One-day layout: `Branch name (INV)` and `Branch name (SOLD)`. */
export function dailyStockSingleDayRowLabel(branchName: string, metric: DailyStockMetric): string {
  switch (metric) {
    case "INV":
      return `${branchName} ${WORKBOOK_DAILY_STOCK_INV_SUFFIX}`;
    case "SOLD":
      return `${branchName} ${WORKBOOK_DAILY_STOCK_SOLD_SUFFIX}`;
    default: {
      const unreachable: never = metric;
      return unreachable;
    }
  }
}
