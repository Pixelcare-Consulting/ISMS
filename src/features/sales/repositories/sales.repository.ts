import { SERVICE_DOCUMENT_TYPE_NAMES } from "@/features/sales/constants/process-return";
import {
  salesListDetailWhere,
  type SaleDateRange,
} from "@/features/sales/constants/sales-list-status";
import { saleDetailReturnRequestsSelect, saleLineReturnRequestsSelect } from "@/features/sales/services/sale-return-requests";
import { teamLeaderRoleWhere } from "@/features/orders/repositories/order.repository";
import { prisma } from "@/lib/database/client";
import {
  resolvePagination,
  toPaginatedResult,
} from "@/lib/shared/pagination";
import type { AtrStatus, Prisma, ReturnActionType, ReturnRequestStatus } from "@prisma/client";

export type BranchReturnDocumentTypeScope = "branch" | "service";

/** Sold-branch AOR filter on a branch sale; null = every branch. */
export function saleBranchScopeWhere(
  branchIds: string[] | null,
): Prisma.BranchSalesTransactionWhereInput {
  return branchIds === null ? {} : { branchId: { in: branchIds } };
}

export function branchReturnDocumentTypeScopeWhere(
  scope: BranchReturnDocumentTypeScope | undefined,
): Prisma.BranchReturnRequestWhereInput {
  if (!scope) return {};

  const serviceNameFilter: Prisma.DocumentTypeWhereInput = {
    OR: SERVICE_DOCUMENT_TYPE_NAMES.map((prefix) => ({
      name: { startsWith: prefix, mode: "insensitive" as const },
    })),
  };

  if (scope === "service") {
    return {
      documentType: {
        is: serviceNameFilter,
      },
    };
  }

  return {
    OR: [
      { documentTypeId: null },
      {
        NOT: {
          documentType: {
            is: serviceNameFilter,
          },
        },
      },
    ],
  };
}

export type SalesListSort =
  | "transactionNo"
  | "date"
  | "branch"
  | "customer"
  | "amount"
  | "atrStatus"
  | "returnStatus";
export type SalesListSortDir = "asc" | "desc";

/** Sort keys for the Returns tab (one row per BranchReturnRequest). */
export type SalesReturnsListSort =
  | "transactionNo"
  | "date"
  | "branch"
  | "customer"
  | "amount"
  | "atrStatus"
  | "returnStatus"
  | "createdAt";

function salesDetailListOrderBy(sort?: {
  field?: SalesListSort;
  dir?: SalesListSortDir;
}): Prisma.BranchSalesTransactionDetailOrderByWithRelationInput[] {
  // No column chosen: transaction date, newest first — the Date header.
  const field = sort?.field ?? "date";
  const dir = sort?.field ? (sort.dir ?? "desc") : "desc";
  return [salesDetailPrismaOrderBy(field, dir), { createdAt: "asc" }];
}

function salesDetailPrismaOrderBy(
  field: SalesListSort,
  dir: SalesListSortDir,
): Prisma.BranchSalesTransactionDetailOrderByWithRelationInput {
  switch (field) {
    case "transactionNo":
      return { sale: { transactionNo: dir } };
    case "date":
      return { sale: { transactionDate: dir } };
    case "branch":
      return { sale: { branch: { name: dir } } };
    case "customer":
      return { sale: { customerName: dir } };
    case "amount":
      return { saleAmount: dir };
    case "atrStatus":
      return { sale: { atrStatus: dir } };
    case "returnStatus":
      return { sale: { returnRequest: { status: dir } } };
    default: {
      const _exhaustive: never = field;
      return _exhaustive;
    }
  }
}

function salesReturnPrismaOrderBy(
  field: SalesReturnsListSort,
  dir: SalesListSortDir,
): Prisma.BranchReturnRequestOrderByWithRelationInput {
  switch (field) {
    case "transactionNo":
      return { sale: { transactionNo: dir } };
    case "date":
      return { sale: { transactionDate: dir } };
    case "branch":
      return { sale: { branch: { name: dir } } };
    case "customer":
      return { sale: { customerName: dir } };
    case "amount":
      return { sale: { amount: dir } };
    case "atrStatus":
      return { sale: { atrStatus: dir } };
    case "returnStatus":
      return { status: dir };
    case "createdAt":
      return { createdAt: dir };
    default: {
      const _exhaustive: never = field;
      return _exhaustive;
    }
  }
}

const detailStatusCodeSelect = {
  statusCode: { select: { code: true, name: true, color: true } },
} as const;

/** Serial plus its model, so a replacement can show the original and the new unit. */
const replacementSerialSelect = {
  id: true,
  serialNo: true,
  model: {
    select: {
      skuCode: true,
      name: true,
      brand: { select: { name: true } },
    },
  },
} as const;

const saleReplacementPairSelect = {
  originalInvoiceNo: true,
  originalInvoiceDate: true,
  firstInvoiceDate: true,
  firstInvoiceNo: true,
  replacementInvoiceNo: true,
  originalSerialNumber: { select: replacementSerialSelect },
  replacementSerialNumber: { select: replacementSerialSelect },
  transactedAt: true,
  // Original sale: its date is the DOP when originalInvoiceDate was not stored.
  sale: { select: { transactionDate: true } },
} as const;

const salesDetailListInclude = {
  ...detailStatusCodeSelect,
  serialNumber: {
    select: {
      id: true,
      serialNo: true,
    },
  },
  packageType: { select: { id: true, name: true } },
  brand: { select: { id: true, name: true } },
  model: { select: { id: true, skuCode: true, name: true } },
  sale: {
    select: {
      id: true,
      transactionNo: true,
      transactionDate: true,
      customerName: true,
      atrStatus: true,
      branchId: true,
      alternateBranchId: true,
      branch: { select: { id: true, name: true } },
      stockSourceBranch: { select: { id: true, name: true } },
      returnRequest: {
        select: {
          id: true,
          status: true,
          saleDetailId: true,
          actionType: true,
          documentType: { select: { name: true } },
        },
      },
      returnRequests: saleLineReturnRequestsSelect,
      replacements: {
        orderBy: { createdAt: "asc" as const },
        select: saleReplacementPairSelect,
      },
    },
  },
} satisfies Prisma.BranchSalesTransactionDetailInclude;

const salesDetailStatusSourceSelect = {
  id: true,
  serialNumberId: true,
  saleAmount: true,
  amount: true,
  modelPrice: true,
  statusCode: { select: { code: true, name: true, color: true } },
  serialNumber: { select: { serialNo: true } },
  packageType: { select: { name: true } },
  brand: { select: { name: true } },
  model: { select: { skuCode: true, name: true } },
  sale: {
    select: {
      id: true,
      transactionNo: true,
      transactionDate: true,
      createdAt: true,
      customerName: true,
      atrStatus: true,
      branch: { select: { name: true } },
      stockSourceBranch: { select: { name: true } },
      returnRequest: {
        select: {
          status: true,
          saleDetailId: true,
          actionType: true,
          documentType: { select: { name: true } },
        },
      },
      returnRequests: saleLineReturnRequestsSelect,
    },
  },
} satisfies Prisma.BranchSalesTransactionDetailSelect;

type IssuedSaleRef = { id: string; branchId: string; transactionNo: string };

/**
 * A New Invoice replacement is recorded on the original sale. This finds the records that
 * issued the given units, so the new sale can show what it replaced and when.
 */
async function loadIssuingReplacements(
  tenantId: string,
  serialNumberIds: Array<string | null>,
) {
  const ids = serialNumberIds.filter((id): id is string => id !== null);
  const rows = ids.length
    ? await prisma.salesReplacement.findMany({
        where: { tenantId, replacementSerialNumberId: { in: ids } },
        orderBy: { createdAt: "asc" },
        select: { ...saleReplacementPairSelect, saleId: true, replacementBranchId: true },
      })
    : [];

  return (sale: IssuedSaleRef, saleSerialIds: Array<string | null>) =>
    rows.filter(
      (row) =>
        row.saleId !== sale.id &&
        row.replacementBranchId === sale.branchId &&
        row.replacementInvoiceNo?.trim() === sale.transactionNo.trim() &&
        saleSerialIds.includes(row.replacementSerialNumber?.id ?? null),
    );
}

async function withIssuingReplacements<
  T extends {
    serialNumberId: string | null;
    sale: IssuedSaleRef & {
      replacements: Array<Prisma.SalesReplacementGetPayload<{ select: typeof saleReplacementPairSelect }>>;
    };
  },
>(tenantId: string, lines: T[]): Promise<T[]> {
  const issuedBy = await loadIssuingReplacements(
    tenantId,
    lines.map((line) => line.serialNumberId),
  );
  return lines.map((line) => ({
    ...line,
    sale: {
      ...line.sale,
      replacements: [
        ...issuedBy(line.sale, [line.serialNumberId]),
        ...line.sale.replacements,
      ],
    },
  }));
}

const RETURN_STATUS_LABELS: Record<ReturnRequestStatus, string> = {
  pending_cs: "Pending CS",
  pending_tl: "Pending TL",
  approved: "Approved",
  rejected: "Rejected",
  completed: "Completed",
  pending_sc: "Pending SC",
  awaiting_stock: "Awaiting Stock",
  cancelled: "Cancelled",
};

const ATR_STATUS_LABELS: Record<AtrStatus, string> = {
  open: "Open",
  reserve: "Reserve",
  closed: "Closed",
};

const RETURN_ACTION_LABELS: Record<ReturnActionType, string> = {
  return: "Return",
  replacement: "Replacement",
};

function returnTextContains(q: string): { contains: string; mode: "insensitive" } {
  return { contains: q, mode: "insensitive" };
}

function matchingLabeled<T extends string>(labels: Record<T, string>, q: string): T[] {
  const needle = q.trim().toLowerCase();
  return (Object.keys(labels) as T[]).filter(
    (code) =>
      code.toLowerCase().includes(needle) ||
      code.replaceAll("_", " ").includes(needle) ||
      labels[code].toLowerCase().includes(needle),
  );
}

/** Branch, customer, transaction, status, serial, team leader, and the other visible text. */
function returnSearchWhere(tenantId: string, q: string): Prisma.BranchReturnRequestWhereInput {
  const contains = returnTextContains(q);
  const leader: Prisma.UserWhereInput = {
    deletedAt: null,
    disabledAt: null,
    OR: [{ name: contains }, { email: contains }],
    userRoles: { some: { role: teamLeaderRoleWhere(tenantId) } },
  };
  const statuses = matchingLabeled(RETURN_STATUS_LABELS, q);
  const atrStatuses = matchingLabeled(ATR_STATUS_LABELS, q);
  const actions = matchingLabeled(RETURN_ACTION_LABELS, q);
  return {
    OR: [
      { customerDealerBranch: contains },
      { problemDescriptionText: contains },
      { requestNotes: contains },
      { dealerRsNo: contains },
      { documentType: { name: contains } },
      ...(statuses.length > 0 ? [{ status: { in: statuses } }] : []),
      ...(actions.length > 0 ? [{ actionType: { in: actions } }] : []),
      {
        sale: {
          OR: [
            { transactionNo: contains },
            { customerName: contains },
            { branch: { name: contains } },
            { branch: { aors: { some: { status: "active", user: leader } } } },
            {
              branch: {
                deletedAt: null,
                status: "active",
                dealer: { aors: { some: { status: "active", user: leader } } },
              },
            },
            ...(atrStatuses.length > 0 ? [{ atrStatus: { in: atrStatuses } }] : []),
            {
              details: {
                some: {
                  OR: [
                    { serialNumber: { serialNo: contains } },
                    { model: { OR: [{ skuCode: contains }, { name: contains }] } },
                    { brand: { name: contains } },
                  ],
                },
              },
            },
            {
              replacements: {
                some: {
                  OR: [
                    { originalSerialNumber: { serialNo: contains } },
                    { replacementSerialNumber: { serialNo: contains } },
                    { replacementBranch: { name: contains } },
                  ],
                },
              },
            },
          ],
        },
      },
    ],
  };
}

export const salesRepository = {
  /**
   * One list row per transaction detail (serial line), newest transaction date first by default.
   * Sold / Official Sold / TO FOLLOW, plus open and finished returns so a line
   * can show its Sales & ATR step, Returned, or Replaced.
   */
  async listDetailsForTenant(
    tenantId: string,
    branchIds: string[] | null,
    pagination?: { page?: number; limit?: number },
    sort?: { field?: SalesListSort; dir?: SalesListSortDir },
    saleDate?: SaleDateRange,
  ) {
    const { limit, page, skip } = resolvePagination(pagination);
    const where = salesListDetailWhere(tenantId, {
      includeReturnHistory: true,
      branchIds,
      saleDate,
    });
    const orderBy = salesDetailListOrderBy(sort);

    const [items, total] = await Promise.all([
      prisma.branchSalesTransactionDetail.findMany({
        where,
        include: salesDetailListInclude,
        orderBy,
        skip,
        take: limit,
      }),
      prisma.branchSalesTransactionDetail.count({ where }),
    ]);

    return toPaginatedResult(
      await withIssuingReplacements(tenantId, items),
      total,
      page,
      limit,
    );
  },

  /**
   * Every sales-list line, in list order, with only the fields STATUS needs.
   * Callers resolve the Sales & ATR step, Returned, or Replaced before counting or filtering.
   */
  listDetailStatusSources(
    tenantId: string,
    branchIds: string[] | null,
    sort?: { field?: SalesListSort; dir?: SalesListSortDir },
    saleDate?: SaleDateRange,
  ) {
    return prisma.branchSalesTransactionDetail.findMany({
      where: salesListDetailWhere(tenantId, { includeReturnHistory: true, branchIds, saleDate }),
      select: salesDetailStatusSourceSelect,
      orderBy: salesDetailListOrderBy(sort),
    });
  },

  /** Full list rows for an already ordered page of detail ids. */
  async listDetailsByIds(tenantId: string, branchIds: string[] | null, ids: string[]) {
    if (ids.length === 0) return [];
    const items = await prisma.branchSalesTransactionDetail.findMany({
      where: {
        id: { in: ids },
        sale: { tenantId, ...saleBranchScopeWhere(branchIds) },
      },
      include: salesDetailListInclude,
    });
    const order = new Map(ids.map((id, index) => [id, index]));
    return withIssuingReplacements(
      tenantId,
      items.sort(
        (left, right) => (order.get(left.id) ?? 0) - (order.get(right.id) ?? 0),
      ),
    );
  },

  /**
   * One list row per branch return request (sale + return pipeline grain).
   * Includes all statuses so the Returns tab is a full ledger.
   */
  async listReturnRequestsForTenant(
    tenantId: string,
    branchIds: string[] | null,
    pagination?: { page?: number; limit?: number },
    sort?: { field?: SalesReturnsListSort; dir?: SalesListSortDir },
    options?: {
      statusIn?: ReturnRequestStatus[];
      documentTypeScope?: BranchReturnDocumentTypeScope;
      /** Status KPI card filter. Narrows `statusIn`; never widens it. */
      status?: ReturnRequestStatus;
      /** Branch, customer, transaction, status, serial, or team leader. */
      q?: string;
    },
  ) {
    const { limit, page, skip } = resolvePagination(pagination);
    const where: Prisma.BranchReturnRequestWhereInput = {
      tenantId,
      ...(branchIds === null ? {} : { sale: saleBranchScopeWhere(branchIds) }),
      AND: [
        options?.statusIn?.length ? { status: { in: options.statusIn } } : {},
        options?.status ? { status: options.status } : {},
        options?.q ? returnSearchWhere(tenantId, options.q) : {},
      ],
      ...branchReturnDocumentTypeScopeWhere(options?.documentTypeScope),
    };
    const orderBy = sort?.field
      ? [
          salesReturnPrismaOrderBy(sort.field, sort.dir ?? "desc"),
          { createdAt: "desc" as const },
        ]
      : [{ createdAt: "desc" as const }];

    const [items, total] = await Promise.all([
      prisma.branchReturnRequest.findMany({
        where,
        select: {
          id: true,
          status: true,
          actionType: true,
          stockStatusCode: true,
          requestNotes: true,
          problemDescriptionText: true,
          dealerRsNo: true,
          actualDateReturned: true,
          atrOdrfPdfPath: true,
          saleDetailId: true,
          customerDealerBranch: true,
          createdAt: true,
          documentType: { select: { id: true, name: true } },
          sale: {
            select: {
              id: true,
              transactionNo: true,
              transactionDate: true,
              customerName: true,
              amount: true,
              atrStatus: true,
              branch: { select: { id: true, name: true } },
              details: {
                orderBy: { createdAt: "asc" as const },
                select: {
                  id: true,
                  saleAmount: true,
                  modelPrice: true,
                  brand: { select: { name: true } },
                  model: { select: { skuCode: true, name: true } },
                  serialNumber: { select: { id: true, serialNo: true } },
                },
              },
              replacements: {
                orderBy: { createdAt: "desc" as const },
                take: 1,
                select: {
                  replacementNo: true,
                  replacementAmount: true,
                  replacementInvoiceNo: true,
                  replacementInvoiceDate: true,
                  replacementBranch: { select: { id: true, name: true } },
                  originalSerialNumber: { select: replacementSerialSelect },
                  replacementSerialNumber: { select: replacementSerialSelect },
                },
              },
            },
          },
        },
        orderBy,
        skip,
        take: limit,
      }),
      prisma.branchReturnRequest.count({ where }),
    ]);

    return toPaginatedResult(items, total, page, limit);
  },

  /**
   * Full sale header + all detail lines for the View details dialog.
   */
  async findSaleDetailsForTenant(tenantId: string, branchIds: string[] | null, saleId: string) {
    const sale = await prisma.branchSalesTransaction.findFirst({
      where: { id: saleId, tenantId, ...saleBranchScopeWhere(branchIds) },
      select: {
        id: true,
        branchId: true,
        alternateBranchId: true,
        paymentTypeId: true,
        saleTypeId: true,
        customerDeliveryMethodId: true,
        transactionNo: true,
        transactionDate: true,
        customerName: true,
        contactNo: true,
        siTrans: true,
        infoSlipVsoRrReleased: true,
        rrReceiveDeliver: true,
        atrStatus: true,
        notes: true,
        proof: true,
        amount: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        stockSourceBranch: { select: { id: true, name: true } },
        paymentType: { select: { id: true, name: true } },
        saleType: { select: { id: true, name: true } },
        customerDeliveryMethod: { select: { id: true, name: true } },
        returnRequest: {
          select: {
            id: true,
            status: true,
            saleDetailId: true,
            actionType: true,
            stockStatusCode: true,
            atrOdrfPdfPath: true,
            serviceModelId: true,
            serviceModel: { select: { skuCode: true, name: true } },
            documentType: { select: { name: true } },
          },
        },
        returnRequests: saleDetailReturnRequestsSelect,
        createdBy: { select: { name: true, email: true } },
        replacements: {
          orderBy: { createdAt: "asc" as const },
          select: saleReplacementPairSelect,
        },
        details: {
          orderBy: { createdAt: "asc" as const },
          select: {
            id: true,
            serialNumberId: true,
            modelId: true,
            saleAmount: true,
            amount: true,
            modelPrice: true,
            deliveryNo: true,
            deliveryDate: true,
            ...detailStatusCodeSelect,
            packageType: { select: { name: true } },
            brand: { select: { name: true } },
            model: { select: { id: true, skuCode: true, name: true } },
            serialNumber: {
              select: {
                id: true,
                serialNo: true,
              },
            },
          },
        },
      },
    });
    if (!sale) return null;

    const serialIds = sale.details.map((detail) => detail.serialNumberId);
    const issuedBy = await loadIssuingReplacements(tenantId, serialIds);
    return { ...sale, replacements: [...issuedBy(sale, serialIds), ...sale.replacements] };
  },
};
