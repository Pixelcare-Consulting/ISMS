"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { parseTablePageSize } from "@/components/data-table/table-page-size";
import { auditService } from "@/features/audit/services/audit.service";
import { aorService } from "@/features/aors/services/aor.service";
import { branchService } from "@/features/branches/services/branch.service";
import {
  isSalesBranchUnrestricted,
  resolveSalesBranchIdsForUser,
} from "@/features/sales/services/sales-scope";
import {
  recordReturnApproved,
  recordReturnEvaluated,
  recordReturnRejected,
  recordReturnRequested,
  type ReturnApprovalRef,
} from "@/features/inventory-approvals/services/return-approvals";
import {
  assertSerialSellableAtStockSource,
  assertSerialsSellableForSale,
  sellableStkDefectReportsFilter,
} from "@/features/inventory/services/inventory-sellable-guards";
import { statusUpdatedStamp } from "@/features/inventory/lib/status-updated-stamp";
import { inventoryRepository } from "@/features/inventory/repositories/inventory.repository";
import { wholeDaysBetween } from "@/features/inventory/utils/sku-series";
import {
  markSerialSoldFromStockSource,
  restoreSerialToStockSource,
} from "@/features/inventory/services/inventory-serial-moves";
import {
  assertExclusivePlacement,
  loadCurrentPlacements,
  lockSerialNumbers,
} from "@/features/inventory/services/serial-placement";
import {
  assertSaleSerialLinkRecord,
  claimToFollowSaleLine,
} from "@/features/sales/services/sale-serial-link";
import { reasonStatusService } from "@/features/reason-status/services/reason-status.service";
import { replacementContextRecord } from "@/features/serial-activity/lib/transaction-snapshot";
import {
  querySaleableSerials,
  resolveSaleableSerialPage,
  type SaleableSerialItem,
} from "@/features/sales/lib/saleable-serial-query";
import { salesRepository } from "@/features/sales/repositories/sales.repository";
import { salesKpiService } from "@/features/sales/services/sales-kpi.service";
import { parseReturnRequestStatus } from "@/features/returns/services/returns-kpi.service";
import {
  loadBranchTeamLeaderEmails,
  loadReturnTeamLeaderNames,
} from "@/features/returns/services/return-team-leaders";
import { toSaleDetailsPayload } from "@/features/sales/services/sale-details-payload";
import {
  saleLineModelText,
  serialModelText,
} from "@/features/sales/utils/replacement-unit-label";
import {
  listSalesLines,
  type SalesLineReader,
} from "@/features/sales/services/sales-list.service";
import type {
  SalesListSort,
  SalesListSortDir,
  SalesReturnsListSort,
} from "@/features/sales/repositories/sales.repository";
import {
  isPlaceholderSaleSerial,
  isToFollowSerial,
  RESERVED_SALE_NEEDS_REAL_SERIAL,
  TO_FOLLOW_SERIAL_ID,
  TO_FOLLOW_SERIAL_LABEL,
} from "@/features/sales/constants/to-follow-serial";
import {
  isAtrOdrfDownloadable,
  isDealerInitiatedDocumentTypeName,
  isServiceDocumentTypeName,
} from "@/features/sales/constants/process-return";
import {
  canRequestLineReturn,
  returnHistoryStatusLabel,
  returnHistoryStatusRef,
} from "@/features/sales/constants/return-history-status";
import {
  claimSaleReturnRequest,
  LINE_RETURN_IN_PROGRESS,
  settleSaleAtrAfterReturn,
} from "@/features/sales/services/sale-return-requests";
import {
  loadSalesAtrCodesByCode,
  resolveSalesAtrStatusCode,
} from "@/features/sales/utils/resolve-line-status";
import {
  atrOdrfControlNo,
  atrOdrfInventoryType,
  personWithEmail,
} from "@/features/sales/lib/atr-odrf-format";
import { atrOdrfSequence, generateAndStoreAtrOdrfPdf } from "@/features/sales/services/atr-odrf-pdf";
import { scServiceReturnService } from "@/features/service-center-ops/services/sc-service-return.service";
import {
  loadProcessReturnLookups,
  processReturnPayloadSchema,
  type ProcessReturnLookups,
  type ProcessReturnPayload,
} from "@/features/sales/services/process-return-input";
import { nextReplacementNo } from "@/features/sales/services/replacement-no";
import { resolveFirstPurchase } from "@/features/sales/services/replacement-first-purchase";
import {
  cancelBranchReturn,
  cancelReturnInputSchema,
  cancelSuccessMessage,
} from "@/features/sales/services/return-cancel";
import {
  holdCodeId,
  loadReturnReserveCodeIds,
  markSoldSerialReserved,
  restoreSerialAfterReturnReject,
  returnRequestHistoryDetails,
} from "@/features/sales/services/return-unit-hold";
import {
  assertSaleHeaderLookups,
  assertSaleLookups,
  DUPLICATE_SALE_SERIAL_ERROR,
  hasDuplicateSaleSerials,
  isSaleReserved,
  priceSaleDetails,
  realSaleSerialIds,
  resolveLineDeliveryEdit,
  resolveReservedToggle,
  resolveSaleEncodeStatusCodes,
  saleDetailRowData,
  saleDetailSchema,
  saleHeaderCreateData,
  saleHeaderFieldsSchema,
  saleHeaderUpdateData,
  toDateInputValue,
  updateSaleSerialSchema,
} from "@/features/sales/services/sale-encode";
import {
  SALES_ACCESS_PERMISSIONS,
  SALES_LIST_PERMISSIONS,
  SALES_LOOKUP_PERMISSIONS,
  SALE_ENCODE_PERMISSIONS,
  SALE_MASTER_LOOKUP_PERMISSIONS,
  SALES_UPDATE,
} from "@/features/sales/constants/sales-permissions";
import {
  RETURNS_APPROVE,
  RETURNS_APPROVALS_VIEW_PERMISSIONS,
  RETURNS_BRANCH_VIEW_PERMISSIONS,
  RETURNS_CANCEL,
  RETURNS_COMPLETE,
  RETURNS_EVALUATE,
  RETURNS_REQUEST,
  RETURNS_SERVICE_VIEW_PERMISSIONS,
  returnsRejectPermissions,
} from "@/features/returns/constants/returns-permissions";
import { capturesDeliveryReceipt } from "@/features/sales/utils/delivery-method";
import { modelOptionLabel } from "@/features/sales/utils/model-option-label";
import { saleHasOfficialSoldLine } from "@/features/sales/utils/sale-header-edit";
import { isSaleTransactionNo } from "@/features/sales/utils/sale-transaction-no";
import {
  parseSalesListFilters,
  type SalesListFilters,
} from "@/features/sales/utils/sales-list-filters";
import type { SaleDateRange } from "@/features/sales/constants/sales-list-status";
import {
  resolveSaleTransactionDate,
  resolveUnrestrictedSaleTransactionDate,
} from "@/features/sales/utils/transaction-date";
import {
  resolveModelPriceForSales,
  type ResolvedModelPrice,
} from "@/features/sales/services/model-price";
import {
  SALE_PROOF_MAX_FILES,
  serializeSaleProofPaths,
} from "@/features/sales/utils/sale-proof";
import { hasPermission, requireAnyPermission, requirePermission } from "@/lib/auth/permissions";
import { prisma } from "@/lib/database/client";
import type { Prisma } from "@/lib/database/generated/prisma/client";
import {
  parseListSearch,
  toPaginatedResult,
  type PaginatedResult,
} from "@/lib/shared/pagination";
import { getObjectStorage } from "@/lib/storage";

export type {
  ResolvedModelPrice,
  ResolvedModelPriceSource,
} from "@/features/sales/services/model-price";

export type { SaleStatusCodeRef } from "@/features/sales/utils/resolve-line-status";

/** Branch stock source: the sold branch, or an alternate branch saved on it. */
const branchStockSourceSchema = z.object({
  branchId: z.string().min(1),
  alternateBranchId: z.string().min(1),
});

/** Every sale header (create, edit, replacement invoice) needs a date. */
const requiredSaleTransactionDate = z
  .string()
  .trim()
  .min(1, "Transaction date is required");

/** Header-only edit (Accounting). Does not create/remove sale lines. */
const updateSaleHeaderSchema = saleHeaderFieldsSchema.extend({
  ...branchStockSourceSchema.shape,
  saleId: z.string().min(1),
  transactionDate: requiredSaleTransactionDate,
});

const createSaleContactNo = z
  .string()
  .trim()
  .min(1, "Contact number is required")
  .max(50);

/**
 * Create only requires contact. Header edits keep it optional so an older
 * sale with a blank contact can still be saved.
 */
const saleSchema = saleHeaderFieldsSchema.extend({
  ...branchStockSourceSchema.shape,
  contactNo: createSaleContactNo,
  transactionDate: requiredSaleTransactionDate,
  details: z.array(saleDetailSchema).min(1),
});

function requiredSaleFieldMessage(error: z.ZodError): string | null {
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (field !== "transactionDate" && field !== "contactNo") continue;
    if (issue.code === "too_big") continue;
    if (field === "transactionDate") return "Transaction date is required";
    return "Contact number is required";
  }
  return null;
}

const SALES_PROOF_PREFIX = "sales-proofs";

async function assertBranchInAor(
  tenantId: string,
  userId: string,
  branchId: string,
  permissions: string[] | undefined,
) {
  if (isSalesBranchUnrestricted(permissions)) return;

  const branchIds = await aorService.getBranchIdsForUser(tenantId, userId);
  if (!branchIds?.includes(branchId)) {
    throw new Error("Branch not in your area of responsibility");
  }
}

/** Stock source must itself be within the user's area of responsibility. */
/** Stock source may be an alternate warehouse of an AOR branch. */
async function assertStockLocationReadable(
  tenantId: string,
  userId: string,
  stockBranchId: string,
  permissions: string[] | undefined,
) {
  if (isSalesBranchUnrestricted(permissions)) return;

  const branchIds = await aorService.getBranchIdsForUser(tenantId, userId);
  if (branchIds?.includes(stockBranchId)) return;

  const alt = await prisma.alternateWarehouse.findFirst({
    where: {
      alternateBranchId: stockBranchId,
      branchId: { in: branchIds ?? [] },
      branch: { tenantId },
    },
    select: { id: true },
  });
  if (!alt) {
    throw new Error("Branch not in your area of responsibility");
  }
}

/**
 * Stock source may be the sold branch, or an alternate branch saved on it.
 */
async function assertValidStockSource(
  tenantId: string,
  soldBranchId: string,
  alternateBranchId: string,
) {
  if (alternateBranchId === soldBranchId) return;

  const alt = await prisma.alternateWarehouse.findFirst({
    where: {
      branchId: soldBranchId,
      alternateBranchId,
      branch: { tenantId },
      alternateBranch: { deletedAt: null, status: "active" },
    },
    select: { id: true },
  });
  if (!alt) {
    throw new Error(
      "Stock source must be the sold branch or one of its alternate branches",
    );
  }
}

const SALES_SORT_FIELDS = new Set<SalesListSort>([
  "transactionNo",
  "date",
  "branch",
  "customer",
  "amount",
  "atrStatus",
  "returnStatus",
]);

const SALES_RETURNS_SORT_FIELDS = new Set<SalesReturnsListSort>([
  "transactionNo",
  "date",
  "branch",
  "customer",
  "amount",
  "atrStatus",
  "returnStatus",
  "createdAt",
]);

function parseSalesSort(value?: string): SalesListSort | undefined {
  if (value && SALES_SORT_FIELDS.has(value as SalesListSort)) {
    return value as SalesListSort;
  }
  return undefined;
}

function parseSalesReturnsSort(value?: string): SalesReturnsListSort | undefined {
  if (value && SALES_RETURNS_SORT_FIELDS.has(value as SalesReturnsListSort)) {
    return value as SalesReturnsListSort;
  }
  return undefined;
}

function parseSalesSortDir(value?: string): SalesListSortDir | undefined {
  if (value === "asc" || value === "desc") return value;
  return undefined;
}

/** Sold branches this session may see; null = every branch. */
function salesBranchScopeForSession(session: {
  user: { tenantId: string; id: string; permissions?: string[] };
}) {
  return resolveSalesBranchIdsForUser(
    session.user.tenantId,
    session.user.id,
    session.user.permissions,
  );
}

/**
 * AOR scope narrowed by the list's Branch filter. A branch outside the viewer's AOR
 * lists nothing rather than widening the scope.
 */
async function salesListBranchIds(
  session: { user: { tenantId: string; id: string; permissions?: string[] } },
  branchId: string | undefined,
): Promise<string[] | null> {
  const scope = await salesBranchScopeForSession(session);
  if (!branchId) return scope;
  if (scope !== null && !scope.includes(branchId)) return [];
  return [branchId];
}

/** Branch filter choices on the Sales list: the sold branches this viewer may see. */
export async function listSalesBranchOptionsAction(): Promise<Array<{ id: string; name: string }>> {
  const session = await requireAnyPermission([...SALES_LIST_PERMISSIONS]);
  const [scope, branches] = await Promise.all([
    salesBranchScopeForSession(session),
    branchService.listBranches(session.user.tenantId),
  ]);
  return branches
    .filter((branch) => scope === null || scope.includes(branch.id))
    .map((branch) => ({ id: branch.id, name: branch.name }));
}

export async function getSalesKpisAction(input: SalesListFilters & { q?: string } = {}) {
  const session = await requireAnyPermission([...SALES_LIST_PERMISSIONS]);
  const filters = parseSalesListFilters(input);
  const branchIds = await salesListBranchIds(session, filters.branch);
  return salesKpiService.getKpis(session.user.tenantId, branchIds, {
    q: input.q,
    saleDate: { from: filters.from, to: filters.to },
  });
}

/** Branch sale lines for the shared sales list, limited to the user's AOR branches. */
function branchSalesLineReader(
  tenantId: string,
  branchIds: string[] | null,
  saleDate: SaleDateRange,
): SalesLineReader<SalesListSort> {
  return {
    listLines: (pagination, sort) =>
      salesRepository.listDetailsForTenant(tenantId, branchIds, pagination, sort, saleDate),
    listStatusSources: (sort) =>
      salesRepository.listDetailStatusSources(tenantId, branchIds, sort, saleDate),
    listLinesByIds: (ids) => salesRepository.listDetailsByIds(tenantId, branchIds, ids),
  };
}

export async function listSalesAction(input?: SalesListFilters & {
  page?: number;
  limit?: number;
  sort?: string;
  sortDir?: string;
  /** Card filter. Same resolved status the table and cards show, via `?status=`. */
  status?: string;
  /** Same text as the sales table search box. */
  q?: string;
}) {
  const session = await requireAnyPermission([...SALES_LIST_PERMISSIONS]);
  const tenantId = session.user.tenantId;
  const filters = parseSalesListFilters(input ?? {});
  const branchIds = await salesListBranchIds(session, filters.branch);
  const saleDate = { from: filters.from, to: filters.to };
  return listSalesLines(branchSalesLineReader(tenantId, branchIds, saleDate), {
    tenantId,
    page: input?.page,
    limit: parseTablePageSize(input?.limit),
    sort: {
      field: parseSalesSort(input?.sort),
      dir: parseSalesSortDir(input?.sortDir),
    },
    status: input?.status,
    q: input?.q,
  });
}

/**
 * Branch returns list: one row per BranchReturnRequest with ATR / return status badges.
 * Branch tab (`all`): `returns.branch.view` / umbrella / legacy, every Document Type.
 * `branch` / `service` narrow to non-service or Service Return / Replacement Document Types.
 * Approvals queue (`statusIn`): evaluate / approve / complete (no separate approvals.view).
 */
export async function listSalesReturnsAction(input?: {
  page?: number;
  limit?: number;
  sort?: string;
  sortDir?: string;
  statusIn?: Array<"pending_cs" | "pending_tl" | "approved" | "rejected" | "cancelled" | "completed">;
  documentTypeScope?: "branch" | "service" | "all";
  /** Status KPI card filter (`?status=`). Narrows `statusIn`. */
  status?: string;
  /** Branch, customer, transaction, status, serial, or team leader. */
  q?: string;
}) {
  const forApprovalsQueue = Boolean(input?.statusIn?.length);
  const requestedScope = input?.documentTypeScope ?? "branch";
  const documentTypeScope =
    forApprovalsQueue || requestedScope === "all" ? undefined : requestedScope;
  const listPermissions = forApprovalsQueue
    ? [...RETURNS_APPROVALS_VIEW_PERMISSIONS]
    : documentTypeScope === "service"
      ? [...RETURNS_SERVICE_VIEW_PERMISSIONS]
      : [...RETURNS_BRANCH_VIEW_PERMISSIONS];
  const session = await requireAnyPermission(listPermissions);
  const branchIds = await salesBranchScopeForSession(session);
  const [result, salesAtrCodes] = await Promise.all([
    salesRepository.listReturnRequestsForTenant(
      session.user.tenantId,
      branchIds,
      {
        page: input?.page,
        limit: parseTablePageSize(input?.limit),
      },
      {
        field: parseSalesReturnsSort(input?.sort),
        dir: parseSalesSortDir(input?.sortDir),
      },
      {
        statusIn: input?.statusIn,
        documentTypeScope,
        status: parseReturnRequestStatus(input?.status),
        q: parseListSearch(input?.q),
      },
    ),
    loadSalesAtrCodesByCode(session.user.tenantId),
  ]);
  const teamLeadersByBranch = await loadReturnTeamLeaderNames(
    session.user.tenantId,
    result.items.map((row) => row.sale.branch.id),
  );

  return {
    ...result,
    items: result.items.map((row) => {
      const sale = row.sale;
      const linkedDetail = row.saleDetailId
        ? sale.details.find((d) => d.id === row.saleDetailId)
        : null;
      const displayDetail = linkedDetail ?? sale.details[0];
      const replacement = sale.replacements[0] ?? null;
      const replacementFinished =
        row.status === "completed" && (row.actionType ?? "return") === "replacement";
      const finishedOriginal = replacementFinished
        ? replacement?.originalSerialNumber ?? null
        : null;
      const finishedNew = replacementFinished
        ? replacement?.replacementSerialNumber ?? null
        : null;
      const saleLineSerial = displayDetail?.serialNumber?.serialNo ?? null;
      const origModelLabel = replacementFinished
        ? serialModelText(finishedOriginal)
        : saleLineModelText({
            brandName: displayDetail?.brand?.name,
            model: displayDetail?.model,
          });
      const origSerialNo = replacementFinished
        ? finishedOriginal?.serialNo ?? null
        : saleLineSerial;
      const newModelLabel = replacementFinished ? serialModelText(finishedNew) : null;
      const newSerialNo = replacementFinished ? finishedNew?.serialNo ?? null : null;
      const origSerialNos =
        replacementFinished || linkedDetail
          ? origSerialNo
            ? [origSerialNo]
            : []
          : sale.details
              .map((d) => d.serialNumber?.serialNo)
              .filter((v): v is string => Boolean(v));
      const origPrice =
        displayDetail?.modelPrice?.toString() ??
        displayDetail?.saleAmount?.toString() ??
        sale.amount.toString();

      return {
        id: row.id,
        returnRequestId: row.id,
        saleId: sale.id,
        transactionNo: sale.transactionNo,
        transactionDate: sale.transactionDate
          ? sale.transactionDate.toISOString()
          : null,
        // The customer the CSR entered in Process Return; other requests fall back to the sale's.
        customerName: row.customerDealerBranch?.trim() || sale.customerName,
        teamLeaderNames: teamLeadersByBranch.get(sale.branch.id) ?? [],
        amount: sale.amount.toString(),
        atrStatus: sale.atrStatus,
        atrStatusCode: resolveSalesAtrStatusCode(sale.atrStatus, salesAtrCodes),
        returnStatus: row.status,
        returnStatusCode:
          returnHistoryStatusRef(row.status, row.documentType?.name, row.actionType) ??
          resolveSalesAtrStatusCode(row.status, salesAtrCodes),
        actionType: row.actionType ?? "return",
        stockStatusCode: row.stockStatusCode ?? "STK",
        documentTypeName: row.documentType?.name ?? null,
        requestNotes: row.requestNotes,
        problemDescriptionText: row.problemDescriptionText,
        dealerRsNo: row.dealerRsNo,
        actualDateReturned: row.actualDateReturned
          ? row.actualDateReturned.toISOString()
          : null,
        atrOdrfPdfPath: row.atrOdrfPdfPath,
        hasAtrOdrfPdf: isAtrOdrfDownloadable(row),
        saleDetailId: row.saleDetailId,
        origModelLabel,
        origSerialNo: origSerialNo ?? origSerialNos[0] ?? null,
        origSerialNos,
        origPrice,
        newModelLabel,
        newSerialNo,
        replSerialNo: newSerialNo,
        replBranchName: replacement?.replacementBranch?.name ?? null,
        replAmount: replacement?.replacementAmount?.toString() ?? null,
        replInvoiceNo: replacement?.replacementInvoiceNo ?? null,
        createdAt: row.createdAt.toISOString(),
        branch: sale.branch,
      };
    }),
  };
}

/** Who may finish an approved replacement (Same Invoice or New Invoice): Returns Complete. */
const REPLACEMENT_COMPLETE_PERMISSIONS = [RETURNS_COMPLETE] as const;

export async function getSaleDetailsAction(saleId: string) {
  const session = await requireAnyPermission([
    ...SALES_ACCESS_PERMISSIONS,
    ...REPLACEMENT_COMPLETE_PERMISSIONS,
  ]);
  const sale = await salesRepository.findSaleDetailsForTenant(
    session.user.tenantId,
    await salesBranchScopeForSession(session),
    saleId,
  );
  if (!sale) {
    return { error: "Sale not found" as const };
  }
  return toSaleDetailsPayload(session.user.tenantId, sale);
}

export async function listPackageTypesForSalesAction() {
  const session = await requireAnyPermission([...SALE_MASTER_LOOKUP_PERMISSIONS]);
  const rows = await prisma.packageType.findMany({
    where: { tenantId: session.user.tenantId, recordStatus: "active" },
    select: { id: true, name: true, quantity: true },
    orderBy: { name: "asc" },
  });
  return rows;
}

export async function listPaymentTypesForSalesAction() {
  const session = await requireAnyPermission([
    ...SALE_MASTER_LOOKUP_PERMISSIONS,
    ...REPLACEMENT_COMPLETE_PERMISSIONS,
  ]);
  return prisma.paymentType.findMany({
    where: { tenantId: session.user.tenantId, recordStatus: "active" },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

export async function listSaleTypesForSalesAction() {
  const session = await requireAnyPermission([
    ...SALE_MASTER_LOOKUP_PERMISSIONS,
    ...REPLACEMENT_COMPLETE_PERMISSIONS,
  ]);
  return prisma.saleType.findMany({
    where: { tenantId: session.user.tenantId, recordStatus: "active" },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

export async function listCustomerDeliveryMethodsForSalesAction() {
  const session = await requireAnyPermission([
    ...SALE_MASTER_LOOKUP_PERMISSIONS,
    ...REPLACEMENT_COMPLETE_PERMISSIONS,
  ]);
  return prisma.customerDeliveryMethod.findMany({
    where: { tenantId: session.user.tenantId, recordStatus: "active" },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

export async function listPromoTypesForSalesAction() {
  const session = await requireAnyPermission([...SALE_MASTER_LOOKUP_PERMISSIONS]);
  return prisma.promoType.findMany({
    where: { tenantId: session.user.tenantId, recordStatus: "active" },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

export async function listBrandsForSalesAction() {
  const session = await requireAnyPermission([...SALE_MASTER_LOOKUP_PERMISSIONS]);
  return prisma.brand.findMany({
    where: { tenantId: session.user.tenantId },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

/** AOR-scoped sold branches for encode / header edit. */
export async function listBranchesForSalesAction() {
  const session = await requireAnyPermission([...SALES_LOOKUP_PERMISSIONS]);
  if (isSalesBranchUnrestricted(session.user.permissions)) {
    return prisma.branch.findMany({
      where: {
        tenantId: session.user.tenantId,
        deletedAt: null,
        status: "active",
      },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
  }

  const aors = await aorService.listAorsForUser(
    session.user.tenantId,
    session.user.id,
  );
  const byId = new Map<string, string>();
  for (const aor of aors) {
    if (aor.branch?.id) {
      byId.set(aor.branch.id, aor.branch.name);
    }
  }
  return [...byId.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function listStockSourceBranchesForSalesAction(branchId: string) {
  const session = await requireAnyPermission([...SALES_LOOKUP_PERMISSIONS]);
  await assertBranchInAor(
    session.user.tenantId,
    session.user.id,
    branchId,
    session.user.permissions,
  );

  const tenantId = session.user.tenantId;

  const branch = await prisma.branch.findFirst({
    where: { id: branchId, tenantId, deletedAt: null },
    select: {
      id: true,
      name: true,
      alternateWarehouses: {
        select: {
          alternateBranch: {
            select: { id: true, name: true, status: true, deletedAt: true },
          },
        },
      },
    },
  });
  if (!branch) return [];

  // Sold branch, plus only the alternate branches saved on that branch.
  const byId = new Map<string, string>();
  byId.set(branch.id, branch.name);

  for (const row of branch.alternateWarehouses) {
    const alt = row.alternateBranch;
    if (alt.id === branch.id) continue;
    if (alt.deletedAt || alt.status !== "active") continue;
    byId.set(alt.id, `${alt.name} (alternate)`);
  }

  const candidateIds = [...byId.keys()];
  const stkCodeId = await reasonStatusService.requireCodeId(
    tenantId,
    "inventory_system",
    "STK",
  );
  // Only offer stock sources that actually hold sellable serials (plus sold branch for TO-FOLLOW).
  const stocked = await prisma.branchInventory.groupBy({
    by: ["branchId"],
    where: {
      tenantId,
      branchId: { in: candidateIds },
      statusCodeId: stkCodeId,
      defectReports: sellableStkDefectReportsFilter,
    },
    _count: { id: true },
  });
  const stockedIds = new Set(stocked.map((row) => row.branchId));

  const options = [...byId.entries()]
    .filter(([id]) => id === branch.id || stockedIds.has(id))
    .map(([id, name]) => ({ id, name }));

  // Sold branch first, then alphabetical.
  options.sort((a, b) => {
    if (a.id === branch.id) return -1;
    if (b.id === branch.id) return 1;
    return a.name.localeCompare(b.name);
  });
  return options;
}

export async function listModelsForSalesAction(brandId?: string) {
  const session = await requireAnyPermission([...SALE_MASTER_LOOKUP_PERMISSIONS]);
  const rows = await prisma.productModel.findMany({
    where: {
      tenantId: session.user.tenantId,
      status: "active",
      ...(brandId ? { brandId } : {}),
    },
    select: { id: true, skuCode: true, name: true, srp: true, brandId: true },
    orderBy: { skuCode: "asc" },
    take: 500,
  });
  return rows.map((r) => ({
    id: r.id,
    skuCode: r.skuCode,
    name: r.name,
    brandId: r.brandId,
    srp: r.srp != null ? r.srp.toString() : null,
  }));
}

/**
 * Resolve Model price for a sales detail set (see resolveModelPriceForSales).
 */
export async function resolveModelPriceForSalesAction(input: {
  modelId: string;
  packageTypeId?: string;
  /** YYYY-MM-DD (or ISO); price list window uses this calendar day. */
  transactionDate?: string;
}): Promise<ResolvedModelPrice | null> {
  const session = await requireAnyPermission([...SALE_ENCODE_PERMISSIONS]);
  const asOf = input.transactionDate
    ? new Date(input.transactionDate)
    : new Date();
  const asOfValid = Number.isNaN(asOf.getTime()) ? new Date() : asOf;
  return resolveModelPriceForSales(
    session.user.tenantId,
    input.modelId,
    input.packageTypeId,
    asOfValid,
  );
}

export type ListSaleableSerialsInput = {
  branchId: string;
  /** Required for a non-empty page. Missing model returns an empty page. */
  modelId?: string;
  search?: string;
  page?: number;
  limit?: number;
};

export async function listSaleableSerialsAction(
  input: ListSaleableSerialsInput,
): Promise<PaginatedResult<SaleableSerialItem>> {
  const session = await requirePermission("sales.create");
  const branchId = input.branchId.trim();
  await assertStockLocationReadable(
    session.user.tenantId,
    session.user.id,
    branchId,
    session.user.permissions,
  );

  const modelId = input.modelId?.trim() ?? "";
  if (!modelId) {
    const page = resolveSaleableSerialPage(input);
    return toPaginatedResult<SaleableSerialItem>([], 0, page.page, page.limit);
  }

  const stkCodeId = await reasonStatusService.requireCodeId(
    session.user.tenantId,
    "inventory_system",
    "STK",
  );

  return querySaleableSerials(prisma, {
    tenantId: session.user.tenantId,
    stockBranchId: branchId,
    modelId,
    search: input.search,
    page: input.page,
    limit: input.limit,
    stkCodeId,
  });
}

/** Sellable units older than this many whole days count as aged. */
const MODEL_AGING_DR_DAYS = 30;
const MODEL_AGING_LOOKUP_CHUNK = 500;

/** One sellable serial that is over the aging threshold. */
export type AgingSellableSerial = {
  id: string;
  ageDays: number;
  /** True when age is counted from a delivery-receipt date. */
  fromDrDate: boolean;
};

function emptyAgingSellableStock(): {
  count: number;
  serials: AgingSellableSerial[];
} {
  return { count: 0, serials: [] };
}

/** Sellable rows older than 30 whole days, aged from the delivery receipt or the day added. */
async function agedSellableSerials(
  tenantId: string,
  rows: readonly { serialNumberId: string; createdAt: Date }[],
): Promise<AgingSellableSerial[]> {
  const addedAtBySerial = new Map<string, Date>();
  for (const row of rows) {
    const current = addedAtBySerial.get(row.serialNumberId);
    if (!current || row.createdAt.getTime() < current.getTime()) {
      addedAtBySerial.set(row.serialNumberId, row.createdAt);
    }
  }

  const serialNumberIds = [...addedAtBySerial.keys()];
  if (serialNumberIds.length === 0) return [];

  const serials: AgingSellableSerial[] = [];
  for (let i = 0; i < serialNumberIds.length; i += MODEL_AGING_LOOKUP_CHUNK) {
    const chunk = serialNumberIds.slice(i, i + MODEL_AGING_LOOKUP_CHUNK);
    const deliveries = await inventoryRepository.findLatestDeliveryReceipts(
      tenantId,
      chunk,
    );
    const deliveryBySerial = new Map(
      deliveries.map((receipt) => [receipt.serialNumberId, receipt] as const),
    );
    for (const serialNumberId of chunk) {
      const deliveryDate =
        deliveryBySerial.get(serialNumberId)?.deliveryDate ?? null;
      const fromDrDate = deliveryDate != null;
      const agingAnchor = fromDrDate
        ? deliveryDate
        : addedAtBySerial.get(serialNumberId);
      if (!agingAnchor) continue;
      const ageDays = wholeDaysBetween(agingAnchor);
      if (ageDays > MODEL_AGING_DR_DAYS) {
        serials.push({ id: serialNumberId, ageDays, fromDrDate });
      }
    }
  }

  return serials;
}

/**
 * Sellable STK serials of one model at the stock source that are over 30 days
 * old. Age is the delivery-receipt date, or the day the unit was added
 * (`createdAt`) when that date is blank — the same anchor Branch Inventory
 * shows. A serial with no DR date still counts once that fallback age is over
 * 30 days. `serials` lists each aged unit so the line form can mark it.
 */
export async function countAgingSellableStockAction(input: {
  branchId: string;
  modelId: string;
}): Promise<{ count: number; serials: AgingSellableSerial[] }> {
  const session = await requirePermission("sales.create");
  const branchId = input.branchId.trim();
  const modelId = input.modelId.trim();
  if (!branchId || !modelId) return emptyAgingSellableStock();

  await assertStockLocationReadable(
    session.user.tenantId,
    session.user.id,
    branchId,
    session.user.permissions,
  );

  const stkCodeId = await reasonStatusService.requireCodeId(
    session.user.tenantId,
    "inventory_system",
    "STK",
  );

  const rows = await prisma.branchInventory.findMany({
    where: {
      tenantId: session.user.tenantId,
      branchId,
      statusCodeId: stkCodeId,
      defectReports: sellableStkDefectReportsFilter,
      serialNumber: { modelId },
    },
    select: { serialNumberId: true, createdAt: true },
  });

  const serials = await agedSellableSerials(session.user.tenantId, rows);
  return { count: serials.length, serials };
}

export async function uploadSaleProofAction(formData: FormData) {
  const session = await requireAnyPermission([
    ...SALE_MASTER_LOOKUP_PERMISSIONS,
    ...REPLACEMENT_COMPLETE_PERMISSIONS,
  ]);
  try {
    const files = formData
      .getAll("proof")
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);
    if (files.length === 0) {
      return { error: "No file selected" as const };
    }

    const storage = await getObjectStorage();
    const paths: string[] = [];
    for (const file of files) {
      const fileId = crypto.randomUUID();
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `${SALES_PROOF_PREFIX}/tenants/${session.user.tenantId}/${fileId}-${safeName}`;
      const buffer = Buffer.from(await file.arrayBuffer());
      await storage.upload({
        path: storagePath,
        body: buffer,
        contentType: file.type || "application/octet-stream",
      });
      paths.push(storagePath);
    }

    return {
      success: true as const,
      path: paths[0]!,
      paths,
    };
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to upload proof",
    };
  }
}

export async function createSaleAction(input: unknown) {
  const session = await requirePermission("sales.create");
  const parsed = saleSchema.safeParse(input);
  if (!parsed.success) {
    return { error: requiredSaleFieldMessage(parsed.error) ?? "Invalid sale" };
  }
  const tenantId = session.user.tenantId;

  try {
    await assertBranchInAor(
      tenantId,
      session.user.id,
      parsed.data.branchId,
      session.user.permissions,
    );
    await assertValidStockSource(
      tenantId,
      parsed.data.branchId,
      parsed.data.alternateBranchId,
    );
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Access denied" };
  }

  const resolvedDate = resolveSaleTransactionDate(parsed.data.transactionDate);
  if ("error" in resolvedDate) return { error: resolvedDate.error };
  const transactionDate = resolvedDate.date;

  const details = await priceSaleDetails(tenantId, parsed.data.details, transactionDate);
  // TO-FOLLOW is not a stock unit — only real ids must be unique in one sale.
  const realSerialIds = realSaleSerialIds(details);
  if (hasDuplicateSaleSerials(realSerialIds)) {
    return { error: DUPLICATE_SALE_SERIAL_ERROR };
  }

  const taken = await prisma.branchSalesTransaction.findFirst({
    where: {
      tenantId,
      branchId: parsed.data.branchId,
      transactionNo: parsed.data.transactionNo,
    },
    select: { id: true },
  });
  if (taken) {
    return {
      error:
        "Transaction number already used on this branch. Enter a different number.",
    };
  }

  const stockBranchId = parsed.data.alternateBranchId;
  const hasToFollow = details.some((d) => isToFollowSerial(d.serialNumberId));
  if (parsed.data.reserved && hasToFollow) {
    return { error: RESERVED_SALE_NEEDS_REAL_SERIAL };
  }
  // Skip inventory status lookups when every line is TO-FOLLOW (no inventory move).
  const { stkCodeId, targetStatusCodeId, fwCodeId } =
    await resolveSaleEncodeStatusCodes(tenantId, {
      hasRealSerials: realSerialIds.length > 0,
      hasToFollow,
      reserved: Boolean(parsed.data.reserved),
    });

  if (stkCodeId) {
    try {
      await assertSerialsSellableForSale(
        tenantId,
        details
          .filter((detail) => !isToFollowSerial(detail.serialNumberId))
          .map((detail) => ({
            serialNumberId: detail.serialNumberId,
            stockBranchId,
            expectedModelId: detail.modelId,
          })),
        stkCodeId,
      );
    } catch (e) {
      return {
        error: e instanceof Error ? e.message : "Serial is not sellable",
      };
    }
  }

  let row;
  try {
    row = await prisma.$transaction(async (tx) => {
      const { deliveryMethodName } = await assertSaleLookups(
        tx,
        tenantId,
        parsed.data,
        details,
      );

      const realDetails = details.filter((detail) => !isToFollowSerial(detail.serialNumberId));
      if (realDetails.length > 0) {
        await lockSerialNumbers(
          tx,
          realDetails.map((detail) => detail.serialNumberId),
        );
        for (const detail of realDetails) {
          await assertSaleSerialLinkRecord(tx, {
            tenantId,
            saleBranchId: parsed.data.branchId,
            stockBranchId,
            detailModelId: detail.modelId,
            detailBrandId: detail.brandId,
            serialNumberId: detail.serialNumberId,
          });
        }
      }

      // Pickup sales never produce a delivery receipt — drop anything the
      // client sent rather than trusting the form to have hidden the fields.
      const keepsDeliveryReceipt = capturesDeliveryReceipt(deliveryMethodName);

      const created = await tx.branchSalesTransaction.create({
        data: {
          tenantId,
          branchId: parsed.data.branchId,
          alternateBranchId: stockBranchId,
          ...saleHeaderCreateData(parsed.data, {
            transactionDate,
            details,
            createdById: session.user.id,
          }),
        },
      });

      for (const detail of details) {
        if (isToFollowSerial(detail.serialNumberId)) {
          // TO-FOLLOW: keep the sale line, leave serial null, do not touch inventory.
          await tx.branchSalesTransactionDetail.create({
            data: {
              salesId: created.id,
              ...saleDetailRowData(detail, {
                serialNumberId: null,
                statusCodeId: fwCodeId,
                keepsDeliveryReceipt,
              }),
            },
          });
          continue;
        }

        // Real serial: STK at stock source → SLD/RSV at sold branch (relocate if alternate).
        if (!stkCodeId || !targetStatusCodeId) {
          throw new Error("Inventory status codes are not configured");
        }
        await markSerialSoldFromStockSource(tx, {
          tenantId,
          serialNumberId: detail.serialNumberId,
          stockBranchId,
          soldBranchId: parsed.data.branchId,
          stkCodeId,
          targetStatusCodeId,
          updatedById: session.user.id,
          expectedModelId: detail.modelId,
        });

        await tx.branchSalesTransactionDetail.create({
          data: {
            salesId: created.id,
            ...saleDetailRowData(detail, {
              serialNumberId: detail.serialNumberId,
              statusCodeId: targetStatusCodeId,
              keepsDeliveryReceipt,
            }),
          },
        });
      }

      return created;
    });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to record sale" };
  }

  await auditService.log({
    tenantId,
    userId: session.user.id,
    action: parsed.data.reserved ? "sale.reserved" : "sale.created",
    entityType: "BranchSalesTransaction",
    entityId: row.id,
    metadata: {
      transactionNo: row.transactionNo,
      reserved: Boolean(parsed.data.reserved),
      detailCount: details.length,
      toFollowCount: details.filter((d) => isToFollowSerial(d.serialNumberId)).length,
      placeholder: TO_FOLLOW_SERIAL_ID,
      stockSourceBranchId: stockBranchId,
    },
  });

  revalidatePath("/sales");
  revalidatePath("/sales/new");
  revalidatePath("/inventory");
  return { success: true as const };
}

export async function listProcessReturnLookupsAction(): Promise<ProcessReturnLookups> {
  const session = await requirePermission(RETURNS_REQUEST);
  return loadProcessReturnLookups(session.user.tenantId);
}

export type { ProcessReturnPayload };

/** A Service Return / Replacement sent to a service center changes branch and SC pages. */
function revalidateServiceReturnSent() {
  revalidatePath("/sales");
  revalidatePath("/returns");
  revalidatePath("/inventory");
  revalidatePath("/service-centers/returns");
  revalidatePath("/service-centers/inventory");
}

export async function requestReturnAction(
  saleId: string,
  payload: ProcessReturnPayload | string,
) {
  const session = await requirePermission(RETURNS_REQUEST);

  // Legacy callers may still pass a free-text reason string — reject with guidance.
  if (typeof payload === "string") {
    return {
      error:
        "Process Return requires document type, stock status, and problem description" as const,
    };
  }

  const parsed = processReturnPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return { error: "Invalid process return details" as const };
  }
  const data = parsed.data;

  const documentType = await prisma.documentType.findFirst({
    where: {
      id: data.documentTypeId,
      tenantId: session.user.tenantId,
      recordStatus: "active",
    },
    select: { id: true, name: true },
  });
  if (!documentType) {
    return { error: "Document type not found or inactive" as const };
  }

  // Service Return / Replacement goes to the chosen service center (Process V-b): the sale is
  // copied there and the service center finishes it in SC Returns.
  if (isServiceDocumentTypeName(documentType.name)) {
    try {
      const sent = await scServiceReturnService.requestFromBranchSale(
        {
          tenantId: session.user.tenantId,
          userId: session.user.id,
          name: session.user.name?.trim() || session.user.email || session.user.id,
        },
        { saleId, payload: data },
      );
      revalidateServiceReturnSent();
      return { success: true as const, returnRequestId: sent.branchReturnRequestId };
    } catch (e) {
      return { error: e instanceof Error ? e.message : "Could not request the return" };
    }
  }

  // The model picked for the replacement unit; the Replace Stock dialog preselects it.
  const replacementModelId =
    data.actionType === "replacement" ? data.serviceModelId?.trim() || null : null;
  let replacementModel: { id: string; skuCode: string; name: string } | null = null;
  if (replacementModelId) {
    replacementModel = await prisma.productModel.findFirst({
      where: { id: replacementModelId, tenantId: session.user.tenantId, status: "active" },
      select: { id: true, skuCode: true, name: true },
    });
    if (!replacementModel) {
      return { error: "Replacement model not found or inactive" as const };
    }
  }

  const problems = await prisma.problemDescription.findMany({
    where: {
      tenantId: session.user.tenantId,
      recordStatus: "active",
      id: { in: data.problemDescriptionIds },
    },
    select: { id: true, name: true },
  });
  if (problems.length === 0) {
    return { error: "Select at least one problem description" as const };
  }
  // Preserve UI selection order for joined text + primary FK.
  const problemById = new Map(problems.map((p) => [p.id, p]));
  const orderedProblems = data.problemDescriptionIds
    .map((id) => problemById.get(id))
    .filter((p): p is { id: string; name: string } => Boolean(p));
  if (orderedProblems.length === 0) {
    return { error: "Select at least one problem description" as const };
  }
  const problemDescriptionText = orderedProblems.map((p) => p.name).join("; ");
  const problemDescriptionId = orderedProblems[0]!.id;

  const sale = await prisma.branchSalesTransaction.findFirst({
    where: { id: saleId, tenantId: session.user.tenantId },
    select: {
      id: true,
      branchId: true,
      transactionNo: true,
      transactionDate: true,
      customerName: true,
      contactNo: true,
      siTrans: true,
      atrStatus: true,
      notes: true,
      branch: { select: { name: true, address: true } },
      returnRequests: { select: { status: true, saleDetailId: true, returnedSerialNumberId: true } },
      details: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          saleAmount: true,
          amount: true,
          serialNumberId: true,
          model: { select: { skuCode: true, name: true } },
          serialNumber: { select: { serialNo: true } },
        },
      },
    },
  });
  if (!sale) return { error: "Sale not found" as const };

  const targetDetail = sale.details.find((d) => d.id === data.saleDetailId);
  if (!targetDetail) {
    return { error: "Selected sale line does not belong to this transaction" as const };
  }
  if (!canRequestLineReturn(sale.returnRequests, targetDetail)) {
    return { error: "This item is already returned or replaced, or has no serial yet" as const };
  }

  const summaryNote = `[${data.actionType === "replacement" ? "Replacement" : "Return"} requested] ${targetDetail.serialNumber?.serialNo ? `SN ${targetDetail.serialNumber.serialNo} · ` : ""}${documentType.name} · ${data.stockStatusCode} · ${problemDescriptionText}`;
  const needsTeamLeader = isDealerInitiatedDocumentTypeName(documentType.name);
  const requestedAt = new Date();
  const reserveCodes = targetDetail.serialNumberId
    ? await loadReturnReserveCodeIds(session.user.tenantId)
    : null;
  if (targetDetail.serialNumberId && (!reserveCodes || !holdCodeId("RSV", reserveCodes))) {
    return {
      error: "Sold, Official Sold, and Reserved are not ready for this return" as const,
    };
  }

  const created = await prisma.$transaction(async (tx) => {
    const returnRequest = await tx.branchReturnRequest.create({
      data: {
        tenantId: session.user.tenantId,
        saleId,
        saleDetailId: targetDetail.id,
        returnedSerialNumberId: targetDetail.serialNumberId,
        requestedById: session.user.id,
        ...(needsTeamLeader
          ? { status: "pending_tl" as const }
          : {
              status: "approved" as const,
              approvedById: session.user.id,
              approvedAt: requestedAt,
            }),
        actionType: data.actionType,
        stockStatusCode: data.stockStatusCode,
        documentTypeId: documentType.id,
        serviceModelId: replacementModelId,
        problemDescriptionId,
        problemDescriptionText,
        requestNotes: problemDescriptionText,
      },
      select: { id: true, createdAt: true },
    });

    await claimSaleReturnRequest(tx, {
      saleId,
      saleDetailId: targetDetail.id,
      requestId: returnRequest.id,
      summaryNote,
    });
    if (needsTeamLeader) {
      await recordReturnRequested(
        tx,
        {
          tenantId: session.user.tenantId,
          sourceType: "SALES_RETURN",
          sourceId: returnRequest.id,
          sourceNo: sale.transactionNo,
          serialNumberId: targetDetail.serialNumberId,
        },
        { requestedById: session.user.id, problemDescription: problemDescriptionText },
        "TL_APPROVAL",
      );
    }

    if (targetDetail.serialNumberId && reserveCodes) {
      const priorStatus = await markSoldSerialReserved(tx, {
        tenantId: session.user.tenantId,
        userId: session.user.id,
        soldBranchId: sale.branchId,
        serialNumberId: targetDetail.serialNumberId,
        codes: reserveCodes,
        holdCode: "RSV",
      });
      const actionLabel = data.actionType === "replacement" ? "Replacement" : "Return";
      const replacementContext =
        data.actionType === "replacement"
          ? replacementContextRecord({
              transactionNo: sale.transactionNo,
              transactionDate: sale.transactionDate,
              transactionAmount: targetDetail.saleAmount ?? targetDetail.amount,
              customerName: sale.customerName,
              customerNumber: sale.contactNo,
              returnedSerialNo: targetDetail.serialNumber?.serialNo,
            })
          : null;
      await tx.serialNumberHistory.create({
        data: {
          tenantId: session.user.tenantId,
          serialNumberId: targetDetail.serialNumberId,
          txnType: data.actionType === "replacement" ? "replacement" : "return",
          details: returnRequestHistoryDetails(
            actionLabel,
            sale.transactionNo,
            returnRequest.id,
            priorStatus,
          ),
          status: returnHistoryStatusLabel(false, data.actionType),
          createdById: session.user.id,
          ...(replacementContext ? { context: replacementContext } : {}),
        },
      });
    }

    return returnRequest;
  }).catch((error: unknown) => {
    // Another request on this same line got in first.
    if (error instanceof Error && error.message === LINE_RETURN_IN_PROGRESS) return null;
    throw error;
  });
  if (!created) return { error: LINE_RETURN_IN_PROGRESS };

  // Best-effort ATR/ODRF PDF — return still succeeds if PDF generation fails.
  let atrOdrfPdfPath: string | null = null;
  try {
    const [requester, teamLeaderEmails] = await Promise.all([
      prisma.user.findFirst({
        where: { id: session.user.id },
        select: { name: true, email: true },
      }),
      loadBranchTeamLeaderEmails(session.user.tenantId, sale.branchId),
    ]);

    const sequence = await atrOdrfSequence({
      tenantId: session.user.tenantId,
      createdAt: created.createdAt,
      source: "branch",
    });
    const requesterEmail = requester?.email ?? null;
    atrOdrfPdfPath = await generateAndStoreAtrOdrfPdf({
      tenantId: session.user.tenantId,
      returnRequestId: created.id,
      data: {
        form: "ATR",
        actionType: data.actionType,
        controlNo: atrOdrfControlNo(created.createdAt, sequence),
        issuedAt: created.createdAt,
        branchName: sale.branch.name,
        branchAddress: sale.branch.address,
        attention: teamLeaderEmails ?? personWithEmail(requester?.name, requesterEmail),
        customerName: sale.customerName,
        customerContactNo: sale.contactNo,
        authorizedReceiver: sale.customerName,
        purchaseDate: sale.transactionDate,
        purchaseInvoiceNo: sale.siTrans?.trim() || sale.transactionNo,
        returnedModel: targetDetail.model,
        returnedSerialNo: targetDetail.serialNumber?.serialNo ?? TO_FOLLOW_SERIAL_LABEL,
        replacementModel,
        natureOfTransaction: data.actionType === "replacement" ? "Replacement" : "Return",
        inventoryType: atrOdrfInventoryType(data.stockStatusCode),
        refContractPo: sale.transactionNo,
        specialInstructions: data.actionType === "replacement" ? "NEW" : null,
        preparedBy: requesterEmail,
        // A Team Leader approves dealer-initiated requests later; the rest are approved on request.
        approvedBy: needsTeamLeader ? null : requesterEmail,
      },
    });

    await prisma.branchReturnRequest.update({
      where: { id: created.id },
      data: { atrOdrfPdfPath },
    });
  } catch {
    // Keep the return request even when PDF storage fails.
  }

  await auditService.log({
    tenantId: session.user.tenantId,
    userId: session.user.id,
    action: "sale.return_requested",
    entityType: "BranchSalesTransaction",
    entityId: saleId,
    metadata: {
      transactionNo: sale.transactionNo,
      atrStatus: "reserve",
      status: needsTeamLeader ? "pending_tl" : "approved",
      actionType: data.actionType,
      stockStatusCode: data.stockStatusCode,
      documentTypeId: documentType.id,
      saleDetailId: targetDetail.id,
      returnRequestId: created.id,
      hasAtrOdrfPdf: Boolean(atrOdrfPdfPath),
    },
  });

  revalidatePath("/sales");
  revalidatePath("/returns");
  revalidatePath("/inventory");
  return { success: true as const, returnRequestId: created.id };
}

type RestoreInventoryTx = Pick<
  Prisma.TransactionClient,
  | "branchInventory"
  | "serialNumberHistory"
  | "$queryRaw"
  | "warehouseInventory"
  | "serviceCenterInventory"
>;

/**
 * Restore original sold serials to STK/DEF at the **branch sold** (`sale.branchId`).
 * Never lands inventory on alternateBranchId. Writes SerialNumberHistory rows.
 */
async function restoreOriginalSerialsAtBranchSold(
  tx: RestoreInventoryTx,
  input: {
    tenantId: string;
    userId: string;
    soldBranchId: string;
    /** Used only to locate legacy inventory rows that never relocated. */
    stockBranchId: string;
    serialNumberIds: string[];
    restoreStatusCodeId: string;
    restoreStatusCode: "STK" | "DEF";
    soldStatusCodeIds: string[];
    historyTxnType: "return" | "replacement";
    historyDetails: string;
    /** Sale status label (Returned, Replaced, or the service label). Not the stock code. */
    historyStatus: string;
    /** Copied sale facts for a replacement. Returns leave this unset. */
    historyContext?: Record<string, string>;
  },
): Promise<number> {
  const now = new Date();
  const historyRows: Array<{
    tenantId: string;
    serialNumberId: string;
    txnType: "return" | "replacement";
    details: string;
    status: string;
    createdById: string;
    createdAt: Date;
    context?: Record<string, string>;
  }> = [];

  for (const serialNumberId of input.serialNumberIds) {
    const restored = await restoreSerialToStockSource(tx, {
      tenantId: input.tenantId,
      serialNumberId,
      stockBranchId: input.stockBranchId,
      soldBranchId: input.soldBranchId,
      stkCodeId: input.restoreStatusCodeId,
      soldStatusCodeIds: input.soldStatusCodeIds,
      updatedById: input.userId,
      restoreToBranchId: input.soldBranchId,
    });

    if (restored == null) {
      const occupied = await loadCurrentPlacements(tx, [serialNumberId]);
      const branchRows = occupied.filter((row) => row.table === "branch");
      if (occupied.some((row) => row.table !== "branch") || branchRows.length > 1) {
        assertExclusivePlacement({ placements: occupied, replacingIds: [] });
      }
      assertExclusivePlacement({
        placements: occupied,
        replacingIds: branchRows.map((row) => row.id),
      });
      const existing = branchRows[0];
      if (existing) {
        await tx.branchInventory.update({
          where: { id: existing.id },
          data: {
            branchId: input.soldBranchId,
            statusCodeId: input.restoreStatusCodeId,
            updatedById: input.userId,
            ...statusUpdatedStamp(existing.statusCode, input.restoreStatusCode),
          },
        });
      } else {
        await tx.branchInventory.create({
          data: {
            tenantId: input.tenantId,
            branchId: input.soldBranchId,
            serialNumberId,
            statusCodeId: input.restoreStatusCodeId,
            updatedById: input.userId,
          },
        });
      }
    }

    historyRows.push({
      tenantId: input.tenantId,
      serialNumberId,
      txnType: input.historyTxnType,
      details: input.historyDetails,
      status: input.historyStatus,
      createdById: input.userId,
      createdAt: now,
      ...(input.historyContext ? { context: input.historyContext } : {}),
    });
  }

  if (historyRows.length > 0) {
    await tx.serialNumberHistory.createMany({ data: historyRows });
  }

  return historyRows.length;
}

async function restoreReturnInventory(input: {
  tenantId: string;
  userId: string;
  returnRequestId: string;
  stockStatusCode: "STK" | "DEF";
  sale: {
    id: string;
    transactionNo: string;
    branchId: string;
    alternateBranchId: string | null;
    details: { id: string; serialNumberId: string | null }[];
  };
  /** When set, restore only this sale line's serial (legacy null → first serial). */
  saleDetailId?: string | null;
  historyStatus: string;
}) {
  const statusCode = input.stockStatusCode === "DEF" ? "DEF" : "STK";
  const statusCodeId = await reasonStatusService.requireCodeId(
    input.tenantId,
    "inventory_system",
    statusCode,
  );
  const sldCodeId = await reasonStatusService.requireCodeId(
    input.tenantId,
    "inventory_system",
    "SLD",
  );
  const rsvCodeId = await reasonStatusService.requireCodeId(
    input.tenantId,
    "inventory_system",
    "RSV",
  );
  const ofsCodeId = await reasonStatusService.requireCodeId(
    input.tenantId,
    "inventory_system",
    "OFS",
  );

  const soldBranchId = input.sale.branchId;
  const stockBranchId = input.sale.alternateBranchId ?? input.sale.branchId;

  const scopedDetails = input.saleDetailId
    ? input.sale.details.filter((d) => d.id === input.saleDetailId)
    : input.sale.details;
  const targetDetail =
    scopedDetails.find((d) => d.serialNumberId) ?? scopedDetails[0] ?? null;
  // Legacy requests without saleDetailId: restore the first linked serial only —
  // never rewrite sibling package lines.
  const serialIds = targetDetail?.serialNumberId
    ? [targetDetail.serialNumberId]
    : [];

  if (serialIds.length === 0) {
    return {
      error:
        "Cannot restore stock — this sale has no linked serial numbers. Check the sale details or contact support.",
    } as const;
  }

  await prisma.$transaction(async (tx) => {
    await restoreOriginalSerialsAtBranchSold(tx, {
      tenantId: input.tenantId,
      userId: input.userId,
      soldBranchId,
      stockBranchId,
      serialNumberIds: serialIds,
      restoreStatusCodeId: statusCodeId,
      restoreStatusCode: statusCode,
      soldStatusCodeIds: [sldCodeId, rsvCodeId, ofsCodeId],
      historyTxnType: "return",
      historyDetails: `Return ${input.sale.transactionNo} → ${statusCode} at branch sold (request ${input.returnRequestId})`,
      historyStatus: input.historyStatus,
    });
    await tx.branchReturnRequest.update({
      where: { id: input.returnRequestId },
      data: { status: "completed", completedAt: new Date() },
    });
    await settleSaleAtrAfterReturn(tx, input.sale.id);
  });

  return { success: true as const, restoredSerialCount: serialIds.length, statusCode };
}

/** Same unit as the restore path: the targeted line, or a legacy request's first linked serial. */
async function salesReturnApproval(
  tenantId: string,
  request: { id: string; saleId: string; saleDetailId: string | null; sale: { transactionNo: string } },
): Promise<ReturnApprovalRef> {
  const detail = await prisma.branchSalesTransactionDetail.findFirst({
    where: {
      salesId: request.saleId,
      serialNumberId: { not: null },
      ...(request.saleDetailId ? { id: request.saleDetailId } : {}),
    },
    orderBy: { createdAt: "asc" },
    select: { serialNumberId: true },
  });
  return {
    tenantId,
    sourceType: "SALES_RETURN",
    sourceId: request.id,
    sourceNo: request.sale.transactionNo,
    serialNumberId: detail?.serialNumberId ?? null,
  };
}

export async function evaluateReturnAction(returnRequestId: string, notes?: string) {
  const session = await requirePermission(RETURNS_EVALUATE);
  const row = await prisma.branchReturnRequest.findFirst({
    where: { id: returnRequestId, tenantId: session.user.tenantId },
    select: {
      id: true,
      status: true,
      saleId: true,
      saleDetailId: true,
      sale: { select: { transactionNo: true } },
      documentType: { select: { name: true } },
    },
  });
  if (!row || row.status !== "pending_cs") {
    return { error: "Return request not found or not pending CS evaluation" };
  }

  const needsTl = isDealerInitiatedDocumentTypeName(row.documentType?.name);
  const now = new Date();
  const approval = await salesReturnApproval(session.user.tenantId, row);

  await prisma.$transaction(async (tx) => {
    await tx.branchReturnRequest.update({
      where: { id: returnRequestId },
      data: needsTl
        ? {
            status: "pending_tl",
            evaluatedById: session.user.id,
            evaluatedAt: now,
            evaluationNotes: notes,
          }
        : {
            // Non-dealer types skip TL — CS evaluate lands directly on approved.
            status: "approved",
            evaluatedById: session.user.id,
            evaluatedAt: now,
            evaluationNotes: notes,
            approvedById: session.user.id,
            approvedAt: now,
          },
    });
    await recordReturnEvaluated(tx, approval, {
      decidedById: session.user.id,
      remarks: notes,
      needsTl,
    });
  });

  await auditService.log({
    tenantId: session.user.tenantId,
    userId: session.user.id,
    action: "return.evaluated",
    entityType: "BranchReturnRequest",
    entityId: returnRequestId,
    metadata: {
      nextStatus: needsTl ? "pending_tl" : "approved",
      documentTypeName: row.documentType?.name ?? null,
    },
  });

  revalidatePath("/sales");
  revalidatePath("/returns");
  return { success: true as const };
}

export async function approveReturnAction(returnRequestId: string) {
  const session = await requirePermission(RETURNS_APPROVE);
  const row = await prisma.branchReturnRequest.findFirst({
    where: { id: returnRequestId, tenantId: session.user.tenantId },
    include: { sale: { select: { transactionNo: true } } },
  });
  if (!row || row.status !== "pending_tl") {
    return { error: "Return request not found or not pending TL approval" };
  }

  const approval = await salesReturnApproval(session.user.tenantId, row);
  await prisma.$transaction(async (tx) => {
    await tx.branchReturnRequest.update({
      where: { id: returnRequestId },
      data: {
        status: "approved",
        approvedById: session.user.id,
        approvedAt: new Date(),
      },
    });
    await recordReturnApproved(tx, approval, session.user.id);
  });

  await auditService.log({
    tenantId: session.user.tenantId,
    userId: session.user.id,
    action: "return.approved",
    entityType: "BranchReturnRequest",
    entityId: returnRequestId,
  });

  revalidatePath("/sales");
  revalidatePath("/returns");
  return { success: true as const };
}

export async function rejectReturnAction(returnRequestId: string, notes?: string) {
  const session = await requireAnyPermission([RETURNS_EVALUATE, RETURNS_APPROVE]);
  const row = await prisma.branchReturnRequest.findFirst({
    where: { id: returnRequestId, tenantId: session.user.tenantId },
    include: { sale: true },
  });
  if (!row || !["pending_cs", "pending_tl"].includes(row.status)) {
    return { error: "Return request cannot be rejected" };
  }

  const allowed = returnsRejectPermissions(row.status);
  if (!allowed.some((slug) => hasPermission(session.user.permissions, slug))) {
    return { error: "You do not have permission to reject this return" };
  }

  const approval = await salesReturnApproval(session.user.tenantId, row);
  const reserveCodes = await loadReturnReserveCodeIds(session.user.tenantId);
  await prisma.$transaction(async (tx) => {
    await tx.branchReturnRequest.update({
      where: { id: returnRequestId },
      data: { status: "rejected", evaluationNotes: notes ?? row.evaluationNotes },
    });
    await settleSaleAtrAfterReturn(tx, row.saleId);
    if (reserveCodes) {
      await restoreSerialAfterReturnReject(tx, {
        tenantId: session.user.tenantId,
        userId: session.user.id,
        soldBranchId: row.sale.branchId,
        returnRequestId,
        codes: reserveCodes,
        holdCode: "RSV",
      });
    }
    await recordReturnRejected(tx, approval, {
      fromStatus: row.status,
      decidedById: session.user.id,
      remarks: notes,
    });
  });

  await auditService.log({
    tenantId: session.user.tenantId,
    userId: session.user.id,
    action: "return.rejected",
    entityType: "BranchReturnRequest",
    entityId: returnRequestId,
  });

  revalidatePath("/sales");
  revalidatePath("/returns");
  revalidatePath("/inventory");
  return { success: true as const };
}

/**
 * Cancel a branch Return / Replacement at any step before it is completed (Returns → Cancel
 * checkbox only). The unit gets its prior status back and the sale reopens; a Service Return /
 * Replacement at a service center is cancelled there, with its special order and SAP SO.
 */
export async function cancelReturnAction(input: unknown) {
  const session = await requirePermission(RETURNS_CANCEL);
  const parsed = cancelReturnInputSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    const result = await cancelBranchReturn(
      { tenantId: session.user.tenantId, userId: session.user.id },
      parsed.data,
    );
    revalidateServiceReturnSent();
    revalidatePath("/service-centers/orders");
    return {
      success: true as const,
      message: cancelSuccessMessage(result.path === "service_center" ? result.specialOrder : { kind: "none" }),
    };
  } catch (e) {
    // A special order's SO may already be closed in SAP; reload so the screen shows it.
    revalidateServiceReturnSent();
    return { error: e instanceof Error ? e.message : "Could not cancel the return" };
  }
}

export async function completeReturnRestoreAction(returnRequestId: string) {
  const session = await requirePermission(RETURNS_COMPLETE);
  const row = await prisma.branchReturnRequest.findFirst({
    where: { id: returnRequestId, tenantId: session.user.tenantId },
    select: {
      id: true,
      status: true,
      actionType: true,
      stockStatusCode: true,
      saleDetailId: true,
      documentType: { select: { name: true } },
      sale: {
        select: {
          id: true,
          transactionNo: true,
          branchId: true,
          alternateBranchId: true,
          details: { select: { id: true, serialNumberId: true } },
        },
      },
    },
  });
  if (!row || row.status !== "approved") {
    return { error: "Return must be approved before inventory restore" };
  }
  // Replacement path finishes via Same/New Invoice — not plain restore.
  if (row.actionType === "replacement") {
    return {
      error:
        "This request is a Replacement — complete it with Same Invoice or New Invoice from Returns",
    };
  }

  const stockStatusCode =
    row.stockStatusCode === "DEF" ? ("DEF" as const) : ("STK" as const);

  const restored = await restoreReturnInventory({
    tenantId: session.user.tenantId,
    userId: session.user.id,
    returnRequestId,
    stockStatusCode,
    sale: row.sale,
    saleDetailId: row.saleDetailId,
    historyStatus: returnHistoryStatusLabel(
      isServiceDocumentTypeName(row.documentType?.name),
      row.actionType,
    ),
  });
  if ("error" in restored) return restored;

  await auditService.log({
    tenantId: session.user.tenantId,
    userId: session.user.id,
    action: "return.completed",
    entityType: "BranchReturnRequest",
    entityId: returnRequestId,
    metadata: {
      transactionNo: row.sale.transactionNo,
      restoredSerialCount: restored.restoredSerialCount,
      stockStatusCode: restored.statusCode,
    },
  });

  revalidatePath("/sales");
  revalidatePath("/returns");
  revalidatePath("/inventory");
  return { success: true as const };
}

const replacementSameInvoiceSchema = z.object({
  returnRequestId: z.string().min(1),
  modelId: z.string().min(1),
  replacementSerialNumberId: z.string().min(1),
});

const replacementNewInvoiceSchema = z.object({
  returnRequestId: z.string().min(1),
  transactionNo: z
    .string()
    .trim()
    .min(1)
    .refine(isSaleTransactionNo, "Invalid transaction number"),
  transactionDate: requiredSaleTransactionDate,
  modelId: z.string().min(1),
  replacementSerialNumberId: z.string().min(1),
  customerName: z.string().trim().min(1),
  contactNo: z.string().trim().max(50).optional(),
  paymentTypeId: z.string().min(1),
  saleTypeId: z.string().min(1),
  customerDeliveryMethodId: z.string().min(1),
  infoSlipVsoRrReleased: z.string().trim().optional(),
  rrReceiveDeliver: z.string().trim().optional(),
  proof: z.array(z.string().trim().min(1)).max(SALE_PROOF_MAX_FILES).optional(),
});

type ReplacementNewInvoiceHeader = {
  customerName: string;
  contactNo: string | null;
  paymentTypeId: string;
  saleTypeId: string;
  customerDeliveryMethodId: string;
  infoSlipVsoRrReleased: string | null;
  rrReceiveDeliver: string | null;
  proof: string[];
};

async function completeReplacementCore(input: {
  session: {
    user: { id: string; tenantId: string };
  };
  returnRequestId: string;
  modelId: string;
  replacementSerialNumberId: string;
  invoiceNo: string | null;
  invoiceDate: Date | null;
  mode: "same_invoice" | "new_invoice";
  /** Edited header for New Invoice. Ignored for Same Invoice. */
  newInvoiceHeader?: ReplacementNewInvoiceHeader;
}) {
  const tenantId = input.session.user.tenantId;
  const userId = input.session.user.id;

  const row = await prisma.branchReturnRequest.findFirst({
    where: {
      id: input.returnRequestId,
      tenantId,
    },
    select: {
      id: true,
      status: true,
      actionType: true,
      stockStatusCode: true,
      saleDetailId: true,
      documentType: { select: { name: true } },
      sale: {
        select: {
          id: true,
          transactionNo: true,
          transactionDate: true,
          branchId: true,
          alternateBranchId: true,
          paymentTypeId: true,
          saleTypeId: true,
          customerDeliveryMethodId: true,
          customerName: true,
          contactNo: true,
          siTrans: true,
          infoSlipVsoRrReleased: true,
          rrReceiveDeliver: true,
          proof: true,
          amount: true,
          modelPrice: true,
          branch: { select: { dealerId: true } },
          details: {
            select: {
              id: true,
              serialNumberId: true,
              modelId: true,
              packageTypeId: true,
              brandId: true,
              promoTypeId: true,
              modelPrice: true,
              saleAmount: true,
              amount: true,
              deliveryNo: true,
              serialNumber: { select: { serialNo: true } },
              deliveryDate: true,
              statusCodeId: true,
            },
          },
        },
      },
    },
  });

  if (!row || row.status !== "approved") {
    return { error: "Replacement must be approved before completing" as const };
  }
  if ((row.actionType ?? "return") !== "replacement") {
    return {
      error: "This request is a Return — use Return Stock instead" as const,
    };
  }

  const soldBranchId = row.sale.branchId;
  const stockBranchId = row.sale.alternateBranchId ?? row.sale.branchId;
  const stockStatusCode =
    row.stockStatusCode === "DEF" ? ("DEF" as const) : ("STK" as const);

  const stkCodeId = await reasonStatusService.requireCodeId(
    tenantId,
    "inventory_system",
    "STK",
  );
  const sldCodeId = await reasonStatusService.requireCodeId(
    tenantId,
    "inventory_system",
    "SLD",
  );
  const rsvCodeId = await reasonStatusService.requireCodeId(
    tenantId,
    "inventory_system",
    "RSV",
  );
  const ofsCodeId = await reasonStatusService.requireCodeId(
    tenantId,
    "inventory_system",
    "OFS",
  );
  const restoreCodeId = await reasonStatusService.requireCodeId(
    tenantId,
    "inventory_system",
    stockStatusCode,
  );

  const replacementInv = await prisma.branchInventory.findFirst({
    where: {
      tenantId,
      branchId: soldBranchId,
      statusCodeId: stkCodeId,
      serialNumberId: input.replacementSerialNumberId,
      serialNumber: { modelId: input.modelId },
    },
    select: {
      id: true,
      serialNumberId: true,
      serialNumber: {
        select: {
          id: true,
          serialNo: true,
          modelId: true,
          model: { select: { id: true, brandId: true, skuCode: true, name: true } },
        },
      },
    },
  });
  if (!replacementInv) {
    return {
      error:
        "Replacement serial must be active STK stock for the selected model at the sold branch" as const,
    };
  }

  try {
    await assertSerialSellableAtStockSource(prisma, {
      tenantId,
      serialNumberId: replacementInv.serialNumberId,
      stockBranchId: soldBranchId,
      stkCodeId,
      expectedModelId: input.modelId,
    });
  } catch (e) {
    return {
      error:
        e instanceof Error
          ? e.message
          : "Replacement serial is not sellable",
    };
  }

  const scopedDetails = row.saleDetailId
    ? row.sale.details.filter((d) => d.id === row.saleDetailId)
    : row.sale.details;
  const targetDetail =
    scopedDetails.find((d) => d.serialNumberId) ??
    scopedDetails[0] ??
    (row.saleDetailId
      ? null
      : row.sale.details.find((d) => d.serialNumberId) ??
        row.sale.details[0] ??
        null);
  const originalSerialId = targetDetail?.serialNumberId ?? null;
  const originalPriceRaw =
    targetDetail?.modelPrice ??
    targetDetail?.saleAmount ??
    targetDetail?.amount ??
    row.sale.amount;
  const originalPrice =
    originalPriceRaw != null ? Number(originalPriceRaw.toString()) : 0;

  // Only restore / rewrite the targeted line's serial — never sibling package SNs.
  const originalSerialIds = originalSerialId ? [originalSerialId] : [];
  if (originalSerialIds.length === 0) {
    return {
      error:
        "Cannot complete replacement — this sale has no linked serial numbers" as const,
    };
  }

  const priceAsOf =
    input.mode === "new_invoice"
      ? (input.invoiceDate ?? undefined)
      : (row.sale.transactionDate ?? undefined);
  const resolvedPrice = await resolveModelPriceForSales(
    tenantId,
    input.modelId,
    targetDetail?.packageTypeId ?? undefined,
    priceAsOf,
  );
  const replacementModelPrice = resolvedPrice?.amount ?? originalPrice;

  let validatedNewHeader: ReplacementNewInvoiceHeader | null = null;
  if (input.mode === "new_invoice") {
    const newTrnNo = input.invoiceNo?.trim();
    const header = input.newInvoiceHeader;
    if (!newTrnNo || !header?.customerName.trim()) {
      return { error: "New invoice requires a transaction number and customer name" as const };
    }
    if (!header.paymentTypeId || !header.saleTypeId || !header.customerDeliveryMethodId) {
      return { error: "New invoice requires payment type, sale type, and delivery method" as const };
    }
    const taken = await prisma.branchSalesTransaction.findFirst({
      where: {
        tenantId,
        branchId: soldBranchId,
        transactionNo: newTrnNo,
      },
      select: { id: true },
    });
    if (taken) {
      return {
        error:
          "Transaction number already used on this branch. Enter a different number." as const,
      };
    }
    const [payment, saleType, delivery] = await Promise.all([
      prisma.paymentType.findFirst({
        where: { id: header.paymentTypeId, tenantId },
        select: { id: true },
      }),
      prisma.saleType.findFirst({
        where: { id: header.saleTypeId, tenantId },
        select: { id: true },
      }),
      prisma.customerDeliveryMethod.findFirst({
        where: { id: header.customerDeliveryMethodId, tenantId },
        select: { id: true },
      }),
    ]);
    if (!payment) return { error: "Payment type not found" as const };
    if (!saleType) return { error: "Sale type not found" as const };
    if (!delivery) return { error: "Customer delivery method not found" as const };
    validatedNewHeader = {
      customerName: header.customerName.trim(),
      contactNo: header.contactNo?.trim() || null,
      paymentTypeId: header.paymentTypeId,
      saleTypeId: header.saleTypeId,
      customerDeliveryMethodId: header.customerDeliveryMethodId,
      infoSlipVsoRrReleased: header.infoSlipVsoRrReleased?.trim() || null,
      rrReceiveDeliver: header.rrReceiveDeliver?.trim() || null,
      proof: serializeSaleProofPaths(header.proof),
    };
  }

  let newSaleId: string | null = null;

  try {
    await prisma.$transaction(async (tx) => {
      await lockSerialNumbers(tx, [
        ...originalSerialIds,
        replacementInv.serialNumberId,
      ]);
      await assertSaleSerialLinkRecord(tx, {
        tenantId,
        saleBranchId: soldBranchId,
        stockBranchId: soldBranchId,
        detailModelId: input.modelId,
        detailBrandId:
          replacementInv.serialNumber.model.brandId ?? targetDetail?.brandId ?? null,
        serialNumberId: replacementInv.serialNumberId,
      });

      // 1) Restore original SN(s) → STK/DEF at branch sold + history.
      await restoreOriginalSerialsAtBranchSold(tx, {
        tenantId,
        userId,
        soldBranchId,
        stockBranchId,
        serialNumberIds: originalSerialIds,
        restoreStatusCodeId: restoreCodeId,
        restoreStatusCode: stockStatusCode,
        soldStatusCodeIds: [sldCodeId, rsvCodeId, ofsCodeId],
        historyTxnType: "replacement",
        historyDetails: `Replacement ${row.sale.transactionNo} → ${stockStatusCode} at branch sold (request ${input.returnRequestId})`,
        historyStatus: returnHistoryStatusLabel(
          isServiceDocumentTypeName(row.documentType?.name),
          row.actionType,
        ),
        historyContext: replacementContextRecord({
          transactionNo: row.sale.transactionNo,
          transactionDate: row.sale.transactionDate,
          transactionAmount:
            targetDetail?.saleAmount ?? targetDetail?.amount ?? targetDetail?.modelPrice,
          customerName: row.sale.customerName,
          customerNumber: row.sale.contactNo,
          returnedSerialNo: targetDetail?.serialNumber?.serialNo,
          replacedSerialNo: replacementInv.serialNumber.serialNo,
        }),
      });

      const replacementInvoiceNo =
        input.mode === "new_invoice"
          ? (input.invoiceNo?.trim() ?? row.sale.transactionNo)
          : row.sale.transactionNo;
      const replacementInvoiceDate =
        input.mode === "new_invoice"
          ? input.invoiceDate
          : (row.sale.transactionDate ?? new Date());

      if (input.mode === "same_invoice") {
        if (!targetDetail) {
          throw new Error("Sale has no detail line to update for same-invoice replacement");
        }
        await tx.branchSalesTransactionDetail.update({
          where: { id: targetDetail.id },
          data: {
            modelId: input.modelId,
            brandId:
              replacementInv.serialNumber.model.brandId ?? targetDetail.brandId,
            serialNumberId: replacementInv.serialNumberId,
            statusCodeId: sldCodeId,
            modelPrice: replacementModelPrice,
            saleAmount: replacementModelPrice,
            amount: replacementModelPrice,
          },
        });

        // Roll up header amounts from details when this was the priced line.
        const remainingDetails = row.sale.details.filter((d) => d.id !== targetDetail.id);
        const headerAmount =
          remainingDetails.reduce((sum, d) => {
            const line =
              d.saleAmount ?? d.amount ?? d.modelPrice ?? 0;
            return sum + Number(line.toString());
          }, 0) + replacementModelPrice;
        await tx.branchSalesTransaction.update({
          where: { id: row.sale.id },
          data: {
            modelPrice: replacementModelPrice,
            amount: headerAmount,
          },
        });
      } else {
        if (!validatedNewHeader) {
          throw new Error("New invoice header is required");
        }
        const header = validatedNewHeader;
        // Branches stay on the original sale. Stock is still STK at branch sold.
        const created = await tx.branchSalesTransaction.create({
          data: {
            tenantId,
            branchId: soldBranchId,
            alternateBranchId: stockBranchId,
            paymentTypeId: header.paymentTypeId,
            saleTypeId: header.saleTypeId,
            customerDeliveryMethodId: header.customerDeliveryMethodId,
            transactionNo: replacementInvoiceNo,
            transactionDate: replacementInvoiceDate,
            customerName: header.customerName,
            contactNo: header.contactNo,
            siTrans: replacementInvoiceNo,
            infoSlipVsoRrReleased: header.infoSlipVsoRrReleased,
            rrReceiveDeliver: header.rrReceiveDeliver,
            proof: header.proof,
            amount: replacementModelPrice,
            modelPrice: replacementModelPrice,
            atrStatus: "open",
            createdById: userId,
          },
        });
        newSaleId = created.id;

        await tx.branchSalesTransactionDetail.create({
          data: {
            salesId: created.id,
            packageTypeId: targetDetail?.packageTypeId ?? null,
            brandId:
              replacementInv.serialNumber.model.brandId ??
              targetDetail?.brandId ??
              null,
            promoTypeId: targetDetail?.promoTypeId ?? null,
            modelId: input.modelId,
            serialNumberId: replacementInv.serialNumberId,
            statusCodeId: sldCodeId,
            saleAmount: replacementModelPrice,
            modelPrice: replacementModelPrice,
            amount: replacementModelPrice,
            deliveryNo: targetDetail?.deliveryNo ?? null,
            deliveryDate: targetDetail?.deliveryDate ?? null,
          },
        });
      }

      // 2) Consume replacement SN: STK → SLD at sold branch.
      await markSerialSoldFromStockSource(tx, {
        tenantId,
        serialNumberId: replacementInv.serialNumberId,
        stockBranchId: soldBranchId,
        soldBranchId,
        stkCodeId,
        targetStatusCodeId: sldCodeId,
        updatedById: userId,
        expectedModelId: input.modelId,
      });

      await tx.serialNumberHistory.create({
        data: {
          tenantId,
          serialNumberId: replacementInv.serialNumberId,
          txnType: "replacement",
          details:
            input.mode === "same_invoice"
              ? `Replacement sold on same invoice ${row.sale.transactionNo}`
              : `Replacement sold on new invoice ${replacementInvoiceNo}`,
          status: "SLD",
          createdById: userId,
          context: replacementContextRecord({
            transactionNo: replacementInvoiceNo,
            transactionDate: replacementInvoiceDate,
            transactionAmount: replacementModelPrice,
            customerName:
              input.mode === "new_invoice"
                ? validatedNewHeader?.customerName
                : row.sale.customerName,
            customerNumber:
              input.mode === "new_invoice"
                ? validatedNewHeader?.contactNo
                : row.sale.contactNo,
            returnedSerialNo: targetDetail?.serialNumber?.serialNo,
            replacedSerialNo: replacementInv.serialNumber.serialNo,
          }),
        },
      });

      const replacementNo = await nextReplacementNo(tenantId, tx);
      const firstPurchase = await resolveFirstPurchase(tx, {
        tenantId,
        originalSerialNumberId: originalSerialId,
        sale: row.sale,
      });
      await tx.salesReplacement.create({
        data: {
          tenantId,
          saleId: row.sale.id,
          replacementNo,
          originalSerialNumberId: originalSerialId,
          originalModelPrice: originalPrice,
          originalInvoiceDate: row.sale.transactionDate,
          originalInvoiceNo: row.sale.transactionNo,
          ...firstPurchase,
          replacementSerialNumberId: replacementInv.serialNumberId,
          replacementDealerId: row.sale.branch.dealerId ?? null,
          replacementBranchId: soldBranchId,
          replacementAmount: replacementModelPrice,
          replacementModelPrice,
          replacementInvoiceDate,
          replacementInvoiceNo,
          transactedById: userId,
          transactedAt: new Date(),
        },
      });

      await tx.branchReturnRequest.update({
        where: { id: input.returnRequestId },
        data: { status: "completed", completedAt: new Date() },
      });
      // Closed once every line is done; other lines stay returnable otherwise.
      await settleSaleAtrAfterReturn(tx, row.sale.id);
    });
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to complete replacement",
    } as const;
  }

  await auditService.log({
    tenantId,
    userId,
    action: "return.replacement_completed",
    entityType: "BranchReturnRequest",
    entityId: input.returnRequestId,
    metadata: {
      mode: input.mode,
      transactionNo: row.sale.transactionNo,
      replacementSerialNumberId: replacementInv.serialNumberId,
      replacementModelPrice,
      stockStatusCode,
      newSaleId,
    },
  });

  revalidatePath("/sales");
  revalidatePath("/returns");
  revalidatePath("/inventory");
  return { success: true as const };
}

export async function listReplacementLookupsAction(branchId: string, modelId?: string) {
  const session = await requireAnyPermission([...REPLACEMENT_COMPLETE_PERMISSIONS]);

  const stkCodeId = await reasonStatusService.requireCodeId(
    session.user.tenantId,
    "inventory_system",
    "STK",
  );

  const [models, serialRows] = await Promise.all([
    prisma.productModel.findMany({
      where: {
        tenantId: session.user.tenantId,
        status: "active",
        serialNumbers: {
          some: {
            branchInventories: {
              some: {
                tenantId: session.user.tenantId,
                branchId,
                statusCodeId: stkCodeId,
              },
            },
          },
        },
      },
      select: { id: true, skuCode: true, name: true },
      orderBy: { skuCode: "asc" },
      take: 1000,
    }),
    modelId
      ? prisma.branchInventory.findMany({
          where: {
            tenantId: session.user.tenantId,
            branchId,
            statusCodeId: stkCodeId,
            serialNumber: { modelId },
          },
          include: {
            serialNumber: {
              select: {
                id: true,
                serialNo: true,
                modelId: true,
              },
            },
          },
          orderBy: { serialNumber: { serialNo: "asc" } },
          take: 500,
        })
      : Promise.resolve([]),
  ]);

  const agedSerials = await agedSellableSerials(
    session.user.tenantId,
    serialRows.map((row) => ({
      serialNumberId: row.serialNumber.id,
      createdAt: row.createdAt,
    })),
  );

  return {
    models: models.map((m) => ({ id: m.id, name: modelOptionLabel(m) })),
    serials: serialRows.map((r) => ({
      id: r.serialNumber.id,
      serialNo: r.serialNumber.serialNo,
      modelId: r.serialNumber.modelId,
    })),
    agedSerials,
  };
}

export async function completeReplacementSameInvoiceAction(input: unknown) {
  const session = await requireAnyPermission([...REPLACEMENT_COMPLETE_PERMISSIONS]);
  const parsed = replacementSameInvoiceSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid same-invoice replacement" as const };

  return completeReplacementCore({
    session,
    returnRequestId: parsed.data.returnRequestId,
    modelId: parsed.data.modelId,
    replacementSerialNumberId: parsed.data.replacementSerialNumberId,
    invoiceNo: null,
    invoiceDate: null,
    mode: "same_invoice",
  });
}

export async function completeReplacementNewInvoiceAction(input: unknown) {
  const session = await requireAnyPermission([...REPLACEMENT_COMPLETE_PERMISSIONS]);
  const parsed = replacementNewInvoiceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error:
        requiredSaleFieldMessage(parsed.error) ?? "Invalid new-invoice replacement",
    };
  }

  // Return / replace new invoice has no date range restriction.
  const resolvedDate = resolveUnrestrictedSaleTransactionDate(
    parsed.data.transactionDate,
  );
  if ("error" in resolvedDate) return { error: resolvedDate.error };
  const invoiceDate = resolvedDate.date;

  return completeReplacementCore({
    session,
    returnRequestId: parsed.data.returnRequestId,
    modelId: parsed.data.modelId,
    replacementSerialNumberId: parsed.data.replacementSerialNumberId,
    invoiceNo: parsed.data.transactionNo.trim(),
    invoiceDate,
    mode: "new_invoice",
    newInvoiceHeader: {
      customerName: parsed.data.customerName,
      contactNo: parsed.data.contactNo?.trim() || null,
      paymentTypeId: parsed.data.paymentTypeId,
      saleTypeId: parsed.data.saleTypeId,
      customerDeliveryMethodId: parsed.data.customerDeliveryMethodId,
      infoSlipVsoRrReleased: parsed.data.infoSlipVsoRrReleased?.trim() || null,
      rrReceiveDeliver: parsed.data.rrReceiveDeliver?.trim() || null,
      proof: parsed.data.proof ?? [],
    },
  });
}

/**
 * Accounting header edit — updates BranchSalesTransaction fields only.
 * Branch / stock-source changes are blocked when any line has a real serial.
 * Reserved toggles SLD ↔ RSV on eligible detail + inventory rows.
 */
export async function updateSaleHeaderAction(input: unknown) {
  const session = await requirePermission(SALES_UPDATE);
  const parsed = updateSaleHeaderSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: requiredSaleFieldMessage(parsed.error) ?? "Invalid sale header update",
    };
  }

  const data = parsed.data;
  const sale = await prisma.branchSalesTransaction.findFirst({
    where: { id: data.saleId, tenantId: session.user.tenantId },
    select: {
      id: true,
      branchId: true,
      alternateBranchId: true,
      transactionNo: true,
      transactionDate: true,
      details: {
        select: {
          id: true,
          serialNumberId: true,
          statusCode: { select: { id: true, code: true } },
        },
      },
    },
  });
  if (!sale) return { error: "Sale not found" as const };

  if (saleHasOfficialSoldLine(sale.details)) {
    return {
      error: "Official Sold sales cannot have their header edited" as const,
    };
  }

  try {
    await assertBranchInAor(
      session.user.tenantId,
      session.user.id,
      data.branchId,
      session.user.permissions,
    );
    await assertValidStockSource(
      session.user.tenantId,
      data.branchId,
      data.alternateBranchId,
    );
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Access denied" };
  }

  const hasRealSerials = sale.details.some((d) => d.serialNumberId);
  if (
    hasRealSerials &&
    (data.branchId !== sale.branchId ||
      data.alternateBranchId !== (sale.alternateBranchId ?? sale.branchId))
  ) {
    return {
      error:
        "Branch and stock source can only change when every line is still TO-FOLLOW",
    };
  }

  const resolvedDate = resolveSaleTransactionDate(
    data.transactionDate,
    toDateInputValue(sale.transactionDate),
  );
  if ("error" in resolvedDate) return { error: resolvedDate.error };
  const transactionDate = resolvedDate.date;

  if (data.transactionNo !== sale.transactionNo) {
    const taken = await prisma.branchSalesTransaction.findFirst({
      where: {
        tenantId: session.user.tenantId,
        branchId: data.branchId,
        transactionNo: data.transactionNo,
        NOT: { id: sale.id },
      },
      select: { id: true },
    });
    if (taken) {
      return {
        error:
          "Transaction number already used on this branch. Enter a different number.",
      };
    }
  }

  try {
    await assertSaleHeaderLookups(prisma, session.user.tenantId, data);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Invalid sale header" };
  }

  const currentlyReserved = isSaleReserved(sale.details);
  const nextReserved = data.reserved;
  if (
    nextReserved === true &&
    sale.details.some((line) => isPlaceholderSaleSerial(line.serialNumberId))
  ) {
    return { error: RESERVED_SALE_NEEDS_REAL_SERIAL };
  }
  const reservedToggle = resolveReservedToggle(sale.details, nextReserved);

  try {
    await prisma.$transaction(async (tx) => {
      await tx.branchSalesTransaction.update({
        where: { id: sale.id },
        data: {
          branchId: data.branchId,
          alternateBranchId: data.alternateBranchId,
          ...saleHeaderUpdateData(data, transactionDate),
        },
      });

      if (reservedToggle) {
        const [fromCodeId, toCodeId] = await Promise.all([
          reasonStatusService.requireCodeId(
            session.user.tenantId,
            "inventory_system",
            reservedToggle.fromCode,
          ),
          reasonStatusService.requireCodeId(
            session.user.tenantId,
            "inventory_system",
            reservedToggle.toCode,
          ),
        ]);

        for (const line of reservedToggle.lines) {
          await tx.branchSalesTransactionDetail.update({
            where: { id: line.id },
            data: { statusCodeId: toCodeId },
          });
          await tx.branchInventory.updateMany({
            where: {
              tenantId: session.user.tenantId,
              serialNumberId: line.serialNumberId,
              statusCodeId: fromCodeId,
            },
            data: {
              statusCodeId: toCodeId,
              updatedById: session.user.id,
              ...statusUpdatedStamp(fromCodeId, toCodeId),
            },
          });
        }
      }
    });
  } catch (e) {
    return {
      error: e instanceof Error ? e.message : "Failed to update sale header",
    };
  }

  await auditService.log({
    tenantId: session.user.tenantId,
    userId: session.user.id,
    action: "sale.header_updated",
    entityType: "BranchSalesTransaction",
    entityId: sale.id,
    metadata: {
      transactionNo: data.transactionNo,
      previousTransactionNo: sale.transactionNo,
      reserved: nextReserved ?? currentlyReserved,
    },
  });

  revalidatePath("/sales");
  revalidatePath("/inventory");
  return { success: true as const };
}

/**
 * Replace one sale-detail serial (per-line Edit). Defaults to the first detail
 * when detailId is omitted. Restores the old unit to STK at the stock source
 * (moving back from the sold branch when relocate encode applied), then marks
 * the new unit STK → SLD/RSV at the sold branch via the same helper as encode.
 *
 * Also carries the line's delivery receipt: a TO-FOLLOW unit usually learns its
 * DR at the same moment it learns its serial, so both settle in one write.
 * Only TO-FOLLOW lines (null serial) may be edited.
 */
export async function updateSaleSerialAction(input: unknown) {
  const session = await requirePermission("sales.create");
  const parsed = updateSaleSerialSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid sale line update" };

  const { saleId, detailId, serialNumberId } = parsed.data;
  const nextIsToFollow = isToFollowSerial(serialNumberId);
  const nextSerialId = nextIsToFollow ? null : serialNumberId;

  const sale = await prisma.branchSalesTransaction.findFirst({
    where: { id: saleId, tenantId: session.user.tenantId },
    select: {
      id: true,
      transactionNo: true,
      branchId: true,
      alternateBranchId: true,
      customerDeliveryMethod: { select: { name: true } },
      details: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          modelId: true,
          brandId: true,
          serialNumberId: true,
          deliveryNo: true,
          deliveryDate: true,
          statusCode: { select: { code: true } },
        },
      },
    },
  });
  if (!sale) return { error: "Sale not found" };
  if (sale.details.length === 0) return { error: "Sale has no detail lines" };

  try {
    await assertBranchInAor(
      session.user.tenantId,
      session.user.id,
      sale.branchId,
      session.user.permissions,
    );
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Access denied" };
  }

  const soldBranchId = sale.branchId;
  const stockBranchId = sale.alternateBranchId ?? sale.branchId;
  const targetDetail = detailId
    ? sale.details.find((d) => d.id === detailId)
    : sale.details[0];
  if (!targetDetail) return { error: "Sale detail line not found" };

  const reservedSale = isSaleReserved(sale.details);
  // A reserved sale, or a line already at RSV, cannot go back to the placeholder.
  if (
    nextIsToFollow &&
    (reservedSale || targetDetail.statusCode?.code === "RSV")
  ) {
    return { error: RESERVED_SALE_NEEDS_REAL_SERIAL };
  }

  // Line Edit is only for pending TO-FOLLOW placeholders — not real serials.
  if (targetDetail.serialNumberId) {
    return {
      error: "Only TO-FOLLOW sale lines can be edited",
    };
  }

  const { deliveryNo, deliveryDate, changed: deliveryChanged } =
    resolveLineDeliveryEdit({
      deliveryMethodName: sale.customerDeliveryMethod?.name,
      submitted: parsed.data,
      current: targetDetail,
    });
  const oldSerialId = targetDetail.serialNumberId;

  // Serial unchanged: skip the inventory dance, but still persist a DR edit.
  if (oldSerialId === nextSerialId) {
    if (!deliveryChanged) return { success: true as const };

    await prisma.branchSalesTransactionDetail.update({
      where: { id: targetDetail.id },
      data: { deliveryNo, deliveryDate },
    });

    await auditService.log({
      tenantId: session.user.tenantId,
      userId: session.user.id,
      action: "sale.delivery_updated",
      entityType: "BranchSalesTransaction",
      entityId: sale.id,
      metadata: {
        transactionNo: sale.transactionNo,
        detailId: targetDetail.id,
        deliveryNo: deliveryNo ?? null,
        deliveryDate: toDateInputValue(deliveryDate),
      },
    });

    revalidatePath("/sales");
    return { success: true as const };
  }

  const stkCodeId = await reasonStatusService.requireCodeId(
    session.user.tenantId,
    "inventory_system",
    "STK",
  );
  const sldCodeId = await reasonStatusService.requireCodeId(
    session.user.tenantId,
    "inventory_system",
    "SLD",
  );
  const rsvCodeId = await reasonStatusService.requireCodeId(
    session.user.tenantId,
    "inventory_system",
    "RSV",
  );

  if (nextSerialId) {
    try {
      await assertSerialSellableAtStockSource(prisma, {
        tenantId: session.user.tenantId,
        serialNumberId: nextSerialId,
        stockBranchId,
        stkCodeId,
        expectedModelId: targetDetail.modelId ?? undefined,
      });
    } catch (e) {
      return {
        error: e instanceof Error ? e.message : "Serial is not sellable",
      };
    }
  }

  try {
    await prisma.$transaction(async (tx) => {
      let soldStatusCodeId = reservedSale ? rsvCodeId : sldCodeId;

      if (nextSerialId) {
        if (!targetDetail.modelId) {
          throw new Error("Choose a model before assigning a serial.");
        }
        await lockSerialNumbers(tx, [nextSerialId]);
        await assertSaleSerialLinkRecord(tx, {
          tenantId: session.user.tenantId,
          saleBranchId: soldBranchId,
          stockBranchId,
          detailModelId: targetDetail.modelId,
          detailBrandId: targetDetail.brandId,
          serialNumberId: nextSerialId,
        });
      }

      // Put the previous unit back to STK at stock source (sold branch first, then legacy).
      if (oldSerialId) {
        const previousStatusCodeId = await restoreSerialToStockSource(tx, {
          tenantId: session.user.tenantId,
          serialNumberId: oldSerialId,
          stockBranchId,
          soldBranchId,
          stkCodeId,
          soldStatusCodeIds: [sldCodeId, rsvCodeId],
          updatedById: session.user.id,
        });
        if (previousStatusCodeId === rsvCodeId) {
          soldStatusCodeId = rsvCodeId;
        }
      }

      if (!nextSerialId) {
        throw new Error("Choose a serial for this to-follow line.");
      }

      await claimToFollowSaleLine(tx.branchSalesTransactionDetail, {
        detailId: targetDetail.id,
        saleId: sale.id,
        serialNumberId: nextSerialId,
        statusCodeId: soldStatusCodeId,
        deliveryNo,
        deliveryDate,
      });

      // Inventory consume commits only after this line was claimed.
      await markSerialSoldFromStockSource(tx, {
        tenantId: session.user.tenantId,
        serialNumberId: nextSerialId,
        stockBranchId,
        soldBranchId,
        stkCodeId,
        targetStatusCodeId: soldStatusCodeId,
        updatedById: session.user.id,
        expectedModelId: targetDetail.modelId ?? undefined,
      });
    });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Failed to update serial" };
  }

  await auditService.log({
    tenantId: session.user.tenantId,
    userId: session.user.id,
    action: "sale.serial_updated",
    entityType: "BranchSalesTransaction",
    entityId: sale.id,
    metadata: {
      transactionNo: sale.transactionNo,
      detailId: targetDetail.id,
      fromSerialId: oldSerialId,
      toSerialId: nextSerialId,
      toFollow: nextIsToFollow,
      stockSourceBranchId: stockBranchId,
      deliveryNo: deliveryNo ?? null,
      deliveryDate: toDateInputValue(deliveryDate),
    },
  });

  revalidatePath("/sales");
  revalidatePath("/inventory");
  return { success: true as const };
}

export async function listStkSerialsForBranchAction(branchId: string) {
  const session = await requireAnyPermission(["logistics.manage", "sales.create"]);

  const stkCodeId = await reasonStatusService.requireCodeId(
    session.user.tenantId,
    "inventory_system",
    "STK",
  );

  const rows = await prisma.branchInventory.findMany({
    where: {
      tenantId: session.user.tenantId,
      branchId,
      statusCodeId: stkCodeId,
    },
    include: {
      serialNumber: {
        select: {
          id: true,
          serialNo: true,
          model: { select: { skuCode: true, name: true } },
        },
      },
    },
    orderBy: { serialNumber: { serialNo: "asc" } },
    take: 200,
  });

  return rows.map((r) => ({
    id: r.serialNumber.id,
    serialNo: r.serialNumber.serialNo,
    skuCode: r.serialNumber.model.skuCode,
    modelName: r.serialNumber.model.name,
  }));
}
