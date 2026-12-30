import {
  DAILY_STOCK_REPORT_HEADERS,
  PROCESSED_ORDERS_REPORT_HEADERS,
  SALES_REPORT_HEADERS,
  TRANSFER_REPORT_HEADERS,
} from "@/features/reports/constants/report-headers";
import {
  INVENTORY_REPORT_DETAIL_HEADERS,
  INVENTORY_REPORT_SUMMARY_HEADERS,
} from "@/features/reports/utils/inventory-report-csv";
import type { DatasetKey } from "@/features/reporting/datasets/dataset-catalog";

/**
 * Stimulsoft report layouts. Pure metadata shared by the template build
 * script (which turns each entry into an .mrt) and the report pages (title,
 * datasets to fetch, which filters to show).
 *
 * Reports the client already approved as CSV/Excel mirror those exports
 * exactly: same columns, order, header text and values (headers come from
 * the same constants the exports use). No grouping or totals are added.
 */

export interface ReportColumnSpec {
  /** Header text printed on the report. */
  header: string;
  /** Column name from DATASET_CATALOG[datasetKey]; omit for a column the export always leaves blank. */
  name?: string;
  /** Relative width; scaled to the printable page width. */
  weight: number;
  /** Adds a Sum() total in the section footer (number columns only). */
  total?: boolean;
}

export interface ReportSectionSpec {
  datasetKey: DatasetKey;
  heading?: string;
  columns: readonly ReportColumnSpec[];
  /** Groups rows under a header per distinct value of this column. */
  groupBy?: string;
  /** Column printed in the group header instead of the `groupBy` value (one per group). */
  groupLabel?: string;
  /** Starts the section on a new page (multi-section reports). */
  newPage?: boolean;
}

export type ReportFilterField = "dateRange" | "date" | "branch" | "sku" | "inventoryStatus";

export interface ReportDefinition {
  title: string;
  orientation: "PORTRAIT" | "LANDSCAPE";
  /** Body font size in points (default 8); wide reports go smaller so every column fits. */
  fontSize?: number;
  sections: readonly ReportSectionSpec[];
  filters: readonly ReportFilterField[];
}

/** Pairs each approved export header with its dataset column and print width. */
function columns(
  headers: readonly string[],
  specs: readonly Omit<ReportColumnSpec, "header">[],
): ReportColumnSpec[] {
  if (headers.length !== specs.length) {
    throw new Error(`Report columns (${specs.length}) don't match export headers (${headers.length})`);
  }
  return specs.map((spec, i) => ({ header: headers[i], ...spec }));
}

export const REPORT_DEFINITIONS = {
  "processed-orders": {
    title: "Processed Orders",
    orientation: "LANDSCAPE",
    fontSize: 6,
    filters: ["dateRange"],
    sections: [
      {
        datasetKey: "processed_orders",
        columns: columns(PROCESSED_ORDERS_REPORT_HEADERS, [
          { name: "dateProcessed", weight: 6 },
          { name: "dealerName", weight: 8 },
          { name: "branch", weight: 9 },
          { name: "brand", weight: 6 },
          { name: "soNumber", weight: 7 },
          { name: "sapDocument", weight: 8 },
          { name: "drNumber", weight: 7 },
          { name: "drQty", weight: 4 },
          { name: "status", weight: 7 },
          { name: "skuCode", weight: 7 },
          { name: "orderedQty", weight: 4 },
          { name: "approvedQty", weight: 4 },
          { name: "poNumber", weight: 7 },
          { name: "orderRemarks", weight: 8 },
          { name: "spaRemarks", weight: 8 },
          { name: "lastUpdatedBy", weight: 7 },
          { name: "spaApprovedBy", weight: 7 },
          { name: "spaApprovedAt", weight: 8 },
          { name: "deliveryDueDate", weight: 6 },
          { name: "totalCbmText", weight: 5 },
          { name: "area", weight: 6 },
          { weight: 5 }, // REGION: blank in the export
          { weight: 5 }, // PROVINCE: blank in the export
        ]),
      },
    ],
  },
  // Not a client-approved export: its own layout, with totals.
  "order-summary": {
    title: "Order Summary",
    orientation: "LANDSCAPE",
    fontSize: 7,
    filters: ["dateRange"],
    sections: [
      {
        datasetKey: "order_summary",
        columns: [
          { header: "Status Date", name: "statusDate", weight: 10 },
          { header: "Created", name: "createdAt", weight: 10 },
          { header: "Order #", name: "orderNumber", weight: 12 },
          { header: "Source", name: "source", weight: 5 },
          { header: "Type", name: "orderType", weight: 6 },
          { header: "Branch", name: "branch", weight: 12 },
          { header: "Brand", name: "brand", weight: 7 },
          { header: "Status", name: "status", weight: 7 },
          { header: "Lines", name: "lineCount", weight: 4, total: true },
          { header: "Requested Qty", name: "requestedQty", weight: 8, total: true },
          { header: "Approved Qty", name: "approvedQty", weight: 7, total: true },
          { header: "Requested Amount", name: "requestedAmount", weight: 8, total: true },
          { header: "Approved Amount", name: "approvedAmount", weight: 7, total: true },
          { header: "Total CBM", name: "totalCbm", weight: 5, total: true },
          { header: "Created By", name: "createdBy", weight: 7 },
          { header: "SAP Document", name: "sapDocument", weight: 7 },
        ],
      },
    ],
  },
  // Each pull-out's line, then its units under it (Keanu, 2026-12-02).
  pullouts: {
    title: "Pull-outs",
    orientation: "LANDSCAPE",
    fontSize: 7,
    filters: ["dateRange"],
    sections: [
      {
        datasetKey: "pullouts",
        groupBy: "pulloutNo",
        groupLabel: "pulloutLabel",
        columns: [
          { header: "Serial No", name: "serialNo", weight: 10 },
          { header: "SKU", name: "skuCode", weight: 8 },
          { header: "Model", name: "model", weight: 12 },
          { header: "Condition", name: "condition", weight: 5 },
          { header: "Reason", name: "reason", weight: 8 },
          { header: "Problem Description", name: "problemDescription", weight: 12 },
          { header: "Classification", name: "classification", weight: 8 },
          { header: "Packing Condition", name: "packingCondition", weight: 9 },
          { header: "Accessory Completeness", name: "accessoryCompleteness", weight: 11 },
          { header: "Remarks", name: "remarks", weight: 10 },
          { header: "SAP Document", name: "sapDocument", weight: 7 },
          { header: "SAP Date", name: "sapDocDate", weight: 6 },
        ],
      },
    ],
  },
  "daily-stock": {
    title: "Daily Stock",
    orientation: "PORTRAIT",
    filters: ["date"],
    sections: [
      {
        datasetKey: "daily_stock",
        columns: columns(DAILY_STOCK_REPORT_HEADERS, [
          { name: "date", weight: 9 },
          { name: "branch", weight: 18 },
          { name: "skuCode", weight: 12 },
          { name: "model", weight: 22 },
          { name: "shelfMax", weight: 7 },
          { name: "invQty", weight: 6 },
          { name: "soldQty", weight: 6 },
        ]),
      },
    ],
  },
  transfers: {
    title: "Transfers",
    orientation: "PORTRAIT",
    filters: ["dateRange"],
    sections: [
      {
        datasetKey: "transfers",
        columns: columns(TRANSFER_REPORT_HEADERS, [
          { name: "transferNo", weight: 14 },
          { name: "fromBranch", weight: 18 },
          { name: "toBranch", weight: 18 },
          { name: "status", weight: 12 },
          { name: "date", weight: 10 },
          { name: "notes", weight: 20 },
        ]),
      },
    ],
  },
  sales: {
    title: "Sales & Returns",
    orientation: "LANDSCAPE",
    fontSize: 6,
    filters: ["dateRange", "branch"],
    sections: [
      {
        datasetKey: "sales_lines",
        columns: columns(SALES_REPORT_HEADERS, [
          { name: "date", weight: 6 },
          { name: "transactionNo", weight: 7 },
          { name: "branch", weight: 8 },
          { name: "stockSourceBranch", weight: 8 },
          { name: "serialLabel", weight: 8 },
          { name: "skuCode", weight: 7 },
          { name: "model", weight: 10 },
          { name: "packageType", weight: 5 },
          { name: "modelPrice", weight: 6 },
          { name: "lineStatus", weight: 6 },
          { name: "atrStatus", weight: 5 },
          { name: "returnStatus", weight: 6 },
          { name: "customer", weight: 7 },
          { name: "siTrans", weight: 6 },
          { name: "psName", weight: 7 },
          { name: "saleType", weight: 6 },
          { name: "paymentType", weight: 6 },
          { name: "dateCreated", weight: 6 },
        ]),
      },
    ],
  },
  inventory: {
    title: "Inventory",
    orientation: "LANDSCAPE",
    fontSize: 6,
    filters: ["dateRange", "branch", "sku", "inventoryStatus"],
    sections: [
      {
        datasetKey: "inventory_summary",
        heading: "SUMMARY",
        columns: columns(INVENTORY_REPORT_SUMMARY_HEADERS, [
          { name: "branch", weight: 24 },
          { name: "skuCode", weight: 16 },
          { name: "status", weight: 14 },
          { name: "qty", weight: 8 },
        ]),
      },
      {
        datasetKey: "inventory_detail",
        heading: "DETAIL",
        newPage: true,
        columns: columns(INVENTORY_REPORT_DETAIL_HEADERS, [
          { name: "dealer", weight: 9 },
          { name: "branch", weight: 9 },
          { name: "dealerType", weight: 6 },
          { name: "modeOfPayment", weight: 6 },
          { name: "area", weight: 6 },
          { name: "dealerArea", weight: 6 },
          { name: "branchArea", weight: 6 },
          { name: "serialNo", weight: 9 },
          { name: "skuCode", weight: 6 },
          { name: "model", weight: 10 },
          { name: "status", weight: 5 },
          { name: "drNo", weight: 6 },
          { name: "drDate", weight: 6 },
          { name: "agingDays", weight: 4 },
          { name: "countRemark", weight: 8 },
        ]),
      },
    ],
  },
  pcount: {
    title: "P-Count Sessions",
    orientation: "PORTRAIT",
    filters: ["dateRange", "branch"],
    sections: [
      {
        datasetKey: "pcount_sessions",
        groupBy: "branch",
        columns: [
          { header: "Closed", name: "closedAt", weight: 10 },
          { header: "Session", name: "sessionNo", weight: 14 },
          { header: "Created By", name: "createdBy", weight: 18 },
          { header: "Lines", name: "lineCount", weight: 8, total: true },
          { header: "Counted", name: "countedCount", weight: 8, total: true },
          { header: "Variances", name: "varianceCount", weight: 8, total: true },
        ],
      },
    ],
  },
} as const satisfies Record<string, ReportDefinition>;

export type ReportKey = keyof typeof REPORT_DEFINITIONS;

export function reportDatasetKeys(key: ReportKey): DatasetKey[] {
  return REPORT_DEFINITIONS[key].sections.map((s) => s.datasetKey);
}
