"use client";

import { createColumnHelper, type RowSelectionState } from "@tanstack/react-table";
import { CircleAlert, Loader2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { CreateOrderSetupDialog } from "@/app/(app)/orders/_components/create-order-form";
import { orderSetupHref } from "@/app/(app)/orders/_components/order-setup";
import {
  adminBulkCancelOrdersAction,
  approveOrderAction,
  deleteDraftOrderAction,
  listOrdersAction,
  rejectOrderAction,
  submitDraftOrderAction,
} from "@/features/orders/actions/order.actions";
import type { BranchOrderSource, BranchOrderStatus, BranchOrderType } from "@prisma/client";
import {
  canApproveOrder,
  isOrderPendingApproval,
} from "@/features/orders/constants/order-workflow";
import { holdsOrderStepForAnyType } from "@/features/orders/constants/order-step-permissions";
import { CheckSapNowButton } from "@/app/(app)/logistics/_components/check-sap-now-button";
import { OrderDetailsDialog } from "@/app/(app)/orders/_components/order-details-dialog";
import { SuggestedOrdersDialog } from "@/app/(app)/orders/_components/suggested-orders-dialog";
import {
  OrderWorkflowDialog,
  type OrderWorkflowLineAdjustment,
} from "@/app/(app)/orders/_components/order-workflow-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BRANCH_ORDER_STATUS_LABELS } from "@/features/orders/constants/order-status";
import { OrderTypeBadge } from "@/features/orders/components/order-type-badge";
import { StatusCodeBadge } from "@/features/reason-status/components/status-code-badge";
import {
  DEFAULT_TABLE_PAGE_SIZE,
  parseTablePageSize,
  type TablePageSize,
} from "@/components/data-table/table-page-size";
import { uniqueSearchSuggestions } from "@/components/data-table/table-search-bar";
import {
  DataTable,
  nextTableSort,
  type DataTableColumn,
  type DataTableFeatures,
} from "@/lib/data-table";
import { DeleteConfirmDialog } from "@/components/data-table/delete-confirm-dialog";
import { LoadingModal } from "@/components/ui/loading-modal";
import {
  formatOrderModeOfPayment,
  resolveOrderModeOfPayment,
  type OrderSapDocType,
} from "@/features/orders/constants/order-sap-doc-type";
import type { ModeOfPaymentKindValue } from "@/features/lookups/constants/mode-of-payment-kind";
import { ModeOfPaymentBadge } from "@/features/orders/components/mode-of-payment-badge";
import { SearchableSelect } from "@/components/ui/searchable-select";
import type { ManualSpecialTypeFilter } from "@/features/orders/lib/manual-special-order-scope";
import type { OrderEditEvent } from "@/features/orders/lib/order-edit-history";
import { describeSapOrderRejection } from "@/features/orders/lib/sap-order-rejection";
import { resolveOrderBrandId } from "@/features/orders/lib/open-branch-brand-order";

interface OrderRow {
  id: string;
  orderNumber: string;
  orderType: string;
  source?: BranchOrderSource;
  status: string;
  branchId: string;
  brandId?: string | null;
  notes?: string | null;
  customerRefNo?: string | null;
  attachments?: string[];
  spaRemarks?: string | null;
  updatedAt?: string | Date | null;
  createdAt?: string | Date | null;
  reviewSnapshot?: unknown;
  reviewSnapshotAt?: string | Date | null;
  sapDocType?: OrderSapDocType | null;
  sapDocNum?: number | null;
  sapDocNums?: number[];
  deliveryDueDate?: string | Date | null;
  modeOfPayment?: ModeOfPaymentRow | null;
  branch: {
    name: string;
    deliverySchedule?: unknown;
    dealer?: { modeOfPayment: ModeOfPaymentRow | null } | null;
  };
  createdBy: { name: string | null; email: string };
  /** Team Leaders of the branch, from AOR. Only the picked TL when the TL filter is on. */
  teamLeaders?: { id: string; name: string }[];
  details: {
    id: string;
    quantity: number;
    approvedQty?: number | null;
    remarks?: string | null;
    spRemarks?: string | null;
    poNumber?: string | null;
    specialInstructions?: string | null;
    model: { id: string; skuCode: string; name?: string; brandId?: string | null };
    /** False when this SKU is not on the branch shelf plan. */
    onPlanogram?: boolean;
  }[];
  approvalLevels?: {
    level: number;
    roleSlug: string;
    approvedAt?: string | Date | null;
    rejectedAt?: string | Date | null;
    comment?: string | null;
    approvedBy?: { name: string | null; email: string } | null;
  }[];
  /** Pending-order edits from the audit log, oldest first. */
  edits?: OrderEditEvent[];
}

interface ModeOfPaymentRow {
  name: string;
  kind?: ModeOfPaymentKindValue | null;
}

const orderColumn = createColumnHelper<DataTableFeatures, OrderRow>();

function orderRowModeOfPayment(order: OrderRow) {
  return resolveOrderModeOfPayment({
    orderModeOfPayment: order.modeOfPayment,
    dealerModeOfPayment: order.branch.dealer?.modeOfPayment,
  });
}

type OrderSortField = "orderNumber" | "branch" | "orderType" | "status" | "createdAt";
type OrderSortDir = "asc" | "desc";

interface OrdersTableProps {
  result: {
    items: OrderRow[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  viewerPermissions: string[];
  canEdit?: boolean;
  /** When set, list is type-scoped and create dialog locks this type. */
  fixedOrderType?: BranchOrderType;
  /** Combined Manual/Special list. Sent back to the server on the team-leader filter. */
  listFilter?: ManualSpecialTypeFilter;
  /** Manual/Special create is offered. The button opens the setup popup, then the create page. */
  createHref?: string | null;
  /** Create permission per row type. Falls back to `canEdit` when omitted. */
  createByType?: Partial<Record<BranchOrderType, boolean>>;
  /** Offers "Check SAP now" for Sales Orders made in SAP. */
  canCheckSap?: boolean;
  /** Suggested orders dialog type. Falls back to `fixedOrderType`. */
  suggestionOrderType?: BranchOrderType;
  /** Base path for pagination links (defaults to `/orders`). */
  basePath?: string;
  initialSort?: string;
  /** Active Team Leaders for the Orders filter. The dropdown is always shown. */
  teamLeaders?: { id: string; name: string }[];
  /** Brands for the filter that keeps orders with at least one line of that brand. */
  brands?: { id: string; name: string }[];
  initialSortDir?: string;
  /** Search term from the URL. The server filters on it, across every page. */
  initialQuery?: string;
}

const ORDER_APPROVE_FEED = [
  { atSecond: 0, label: "Recording approval", hint: "Saving your decision to the order." },
  { atSecond: 1, label: "Updating workflow status", hint: "Applying the next step in the chain." },
  { atSecond: 2, label: "Syncing logistics queue", hint: "Preparing fulfillment handoff when applicable." },
  { atSecond: 3, label: "Refreshing orders list" },
] as const;

const ORDER_REJECT_FEED = [
  { atSecond: 0, label: "Recording rejection", hint: "Saving your comment and status." },
  { atSecond: 1, label: "Updating order record" },
  { atSecond: 2, label: "Refreshing orders list" },
] as const;

/** Keep loading modal open until feed steps can play out (even if API is fast). */
function getMinLoadingDurationMs(feed: readonly { atSecond: number }[]): number {
  const lastAt = feed.reduce((max, item) => Math.max(max, item.atSecond), 0);
  return (lastAt + 2) * 1000;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Stored creator. Name when the account has one, otherwise the account email. */
function orderCreatorLabel(createdBy: OrderRow["createdBy"] | null | undefined): string {
  const name = createdBy?.name?.trim();
  if (name) return name;
  const email = createdBy?.email?.trim();
  return email || "—";
}

const ORDER_CREATED_DATE = new Intl.DateTimeFormat("en-PH", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "Asia/Manila",
});

const ORDER_CREATED_TIME = new Intl.DateTimeFormat("en-PH", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Manila",
});

function orderCreatedParts(
  value: string | Date | null | undefined,
): { date: string; time: string } | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return {
    date: ORDER_CREATED_DATE.format(date),
    time: ORDER_CREATED_TIME.format(date),
  };
}

/** Creator and timestamp in one narrow stack. Sorting stays on the timestamp. */
function OrderCreatedCell({
  createdBy,
  value,
}: {
  createdBy: OrderRow["createdBy"] | null | undefined;
  value: string | Date | null | undefined;
}) {
  const who = orderCreatorLabel(createdBy);
  const when = orderCreatedParts(value);
  const title = when ? `${who}, ${when.date} ${when.time}` : who;
  return (
    <div className="leading-tight" title={title}>
      <p className="truncate">{who}</p>
      {when ? (
        <>
          <p className="text-xs tabular-nums text-muted-foreground">{when.date}</p>
          <p className="text-xs tabular-nums text-muted-foreground">{when.time}</p>
        </>
      ) : null}
    </div>
  );
}

/**
 * List filters the URL keeps: Team Leader (`tl`), Manual/Special (`type`), brand (`brand`),
 * and the status KPI card (`status`).
 */
interface OrdersListFilters {
  teamLeaderId?: string | null;
  typeFilter?: string | null;
  brandId?: string | null;
  status?: string | null;
  q?: string | null;
}

const SEARCH_DEBOUNCE_MS = 350;

function buildOrdersHref(
  basePath: string,
  page: number,
  limit: number,
  sort?: string,
  sortDir?: string,
  filters: OrdersListFilters = {},
): string {
  const params = new URLSearchParams();
  if (page > 1) params.set("page", String(page));
  if (limit !== DEFAULT_TABLE_PAGE_SIZE) params.set("limit", String(limit));
  if (sort) params.set("sort", sort);
  if (sort && sortDir) params.set("dir", sortDir);
  if (filters.teamLeaderId) params.set("tl", filters.teamLeaderId);
  if (filters.typeFilter === "manual" || filters.typeFilter === "special") {
    params.set("type", filters.typeFilter);
  }
  if (filters.brandId) params.set("brand", filters.brandId);
  if (filters.status) params.set("status", filters.status);
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

function buildOrdersHrefWithTab(
  basePath: string,
  page: number,
  limit: number,
  sort?: string,
  sortDir?: string,
  tab?: string | null,
  filters: OrdersListFilters = {},
): string {
  const href = buildOrdersHref(basePath, page, limit, sort, sortDir, filters);
  if (!tab || tab === "orders") return href;
  const join = href.includes("?") ? "&" : "?";
  return `${href}${join}tab=${tab}`;
}

function rowCreatePermission(
  orderType: string,
  canEdit: boolean,
  createByType?: Partial<Record<BranchOrderType, boolean>>,
): boolean {
  if (!createByType) return canEdit;
  switch (orderType) {
    case "manual":
    case "special":
    case "auto_replenish":
      return Boolean(createByType[orderType]);
    default:
      return false;
  }
}

export function OrdersTable({
  result: serverResult,
  viewerPermissions,
  canEdit = false,
  canCheckSap = false,
  fixedOrderType,
  listFilter,
  createHref,
  createByType,
  suggestionOrderType,
  basePath = "/orders",
  initialSort = "",
  initialSortDir = "desc",
  teamLeaders = [],
  brands = [],
  initialQuery = "",
}: OrdersTableProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  /**
   * The filter reloads this table's page until `router.replace` brings the server
   * render back. That URL is what paging, sorting, and refresh keep.
   */
  const [filteredList, setFilteredList] = useState<{
    source: OrdersTableProps["result"];
    result: OrdersTableProps["result"];
  } | null>(null);
  const result =
    filteredList && filteredList.source === serverResult ? filteredList.result : serverResult;
  const [filtering, startFiltering] = useTransition();
  const filterRequest = useRef(0);
  /**
   * The Team Leader or brand just picked. It stays until the URL has the same
   * values. Clearing it sooner snaps the dropdown back to All, because Next.js
   * does not read a `pushState` URL.
   */
  const [pickedFilters, setPickedFilters] = useState<OrdersListFilters | null>(null);
  const [query, setQuery] = useState(initialQuery);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [workflowOrder, setWorkflowOrder] = useState<OrderRow | null>(null);
  const [sapRejection, setSapRejection] = useState<{ sapMessage: string | null } | null>(null);
  const [detailsOrderId, setDetailsOrderId] = useState<string | null>(null);
  const [draftToDelete, setDraftToDelete] = useState<OrderRow | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [bulkCancelOpen, setBulkCancelOpen] = useState(false);
  const [createSetupOpen, setCreateSetupOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [processingAction, setProcessingAction] = useState<"approve" | "reject" | null>(
    null,
  );
  const canCreateManual =
    createByType?.manual ?? (fixedOrderType === "manual" ? canEdit : false);
  const canCreateSpecial =
    createByType?.special ?? (fixedOrderType === "special" ? canEdit : false);
  const showCreateOrder = Boolean(createHref) || canCreateManual || canCreateSpecial;
  const suggestedType = suggestionOrderType ?? (canEdit ? fixedOrderType : undefined);
  const pageSize = parseTablePageSize(result.limit);
  const pageTab = searchParams.get("tab");
  const teamLeaderId = searchParams.get("tl") ?? "";
  const brandId = searchParams.get("brand") ?? "";
  const urlType = searchParams.get("type");
  const preservedType = urlType === "manual" || urlType === "special" ? urlType : null;
  const activeListFilter: ManualSpecialTypeFilter | undefined =
    listFilter === undefined ? undefined : preservedType ?? "all";
  const statusFilter = searchParams.get("status");
  const urlFilters: OrdersListFilters = {
    teamLeaderId,
    typeFilter: preservedType,
    brandId,
    status: statusFilter,
    q: query,
  };
  const pickedMatchesUrl =
    pickedFilters != null &&
    (pickedFilters.teamLeaderId ?? "") === teamLeaderId &&
    (pickedFilters.brandId ?? "") === brandId;
  if (pickedMatchesUrl) setPickedFilters(null);
  const listFilters = pickedMatchesUrl || pickedFilters === null ? urlFilters : pickedFilters;
  const teamLeaderOptions = useMemo(
    () => teamLeaders.map((leader) => ({ id: leader.id, label: leader.name })),
    [teamLeaders],
  );
  const brandOptions = useMemo(
    () => brands.map((brand) => ({ id: brand.id, label: brand.name })),
    [brands],
  );
  const sort = (searchParams.get("sort") ?? initialSort) || "";
  const sortDir = (
    (searchParams.get("dir") ?? initialSortDir) === "asc" ? "asc" : "desc"
  ) as OrderSortDir;

  useEffect(
    () => () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    },
    [],
  );

  function handlePageSizeChange(limit: TablePageSize) {
    router.push(
      buildOrdersHrefWithTab(
        basePath,
        1,
        limit,
        sort,
        sort ? sortDir : undefined,
        pageTab,
        listFilters,
      ),
    );
  }

  /**
   * A Team Leader covers more branches than one page holds, so the list is loaded
   * again. `router.replace` stores the pick where Next.js will read it, which keeps
   * paging, sorting, and refresh on that leader.
   */
  function handleListFilterChange(change: { teamLeaderId?: string; brandId?: string }) {
    const request = ++filterRequest.current;
    const next: OrdersListFilters = { ...listFilters, ...change };
    setPickedFilters(next);
    const href = buildOrdersHrefWithTab(
      basePath,
      1,
      pageSize,
      sort,
      sort ? sortDir : undefined,
      pageTab,
      next,
    );
    startFiltering(async () => {
      try {
        const nextResult = await listOrdersAction({
          page: 1,
          limit: pageSize,
          orderType: activeListFilter ? undefined : fixedOrderType,
          listFilter: activeListFilter,
          sort: sort || undefined,
          sortDir: sort ? sortDir : undefined,
          teamLeaderId: next.teamLeaderId || undefined,
          brandId: next.brandId || undefined,
          status: next.status || undefined,
          q: query,
        });
        // A later pick already replaced this one.
        if (request !== filterRequest.current) return;
        setFilteredList({ source: serverResult, result: nextResult });
        setRowSelection({});
        router.replace(href);
      } catch {
        if (request !== filterRequest.current) return;
        toast.error("Could not load orders. Try again.");
        setPickedFilters(null);
      }
    });
  }

  function toggleSort(field: OrderSortField) {
    const next = nextTableSort(field, sort, sortDir);
    router.push(
      buildOrdersHrefWithTab(
        basePath,
        1,
        pageSize,
        next.sort,
        next.dir,
        pageTab,
        listFilters,
      ),
    );
  }

  /** Searches every page on the server, so a branch on another page is still found. */
  function handleSearch(value: string) {
    setQuery(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      router.replace(
        buildOrdersHrefWithTab(basePath, 1, pageSize, sort, sort ? sortDir : undefined, pageTab, {
          ...listFilters,
          q: value,
        }),
      );
    }, SEARCH_DEBOUNCE_MS);
  }

  const suggestions = useMemo(
    () =>
      uniqueSearchSuggestions(
        result.items.map((o) => o.orderNumber),
        result.items.map((o) => o.branch.name),
        result.items.map((o) => o.status),
        result.items.map((o) => o.createdBy?.name),
        result.items.map((o) => o.createdBy?.email),
      ),
    [result.items],
  );

  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const detailsOrder = useMemo(
    () => result.items.find((item) => item.id === detailsOrderId) ?? null,
    [detailsOrderId, result.items],
  );
  const canBulkCancel = holdsOrderStepForAnyType(viewerPermissions, "force_cancel");
  const selectedOrderIds = useMemo(
    () => result.items.map((order) => order.id).filter((id) => rowSelection[id]),
    [result.items, rowSelection],
  );
  const selectedCount = selectedOrderIds.length;

  function handleApprove(input?: {
    comment?: string;
    lineAdjustments?: OrderWorkflowLineAdjustment[];
    deliveryDueDate?: string;
    expectedUpdatedAt?: string;
    reviewSnapshot?: {
      kind: "order-review-snapshot";
      version: 1;
    };
    sourceWarehouseId?: string;
  }) {
    if (!workflowOrder) return;
    setProcessingAction("approve");
    startTransition(async () => {
      const feed = ORDER_APPROVE_FEED;
      const minMs = getMinLoadingDurationMs(feed);
      const started = Date.now();
      const result = await approveOrderAction(workflowOrder.id, input);
      const waitMs = minMs - (Date.now() - started);
      if (waitMs > 0) await delay(waitMs);
      setProcessingAction(null);
      if ("sapRejected" in result && result.sapRejected) {
        setSapRejection({ sapMessage: result.sapMessage });
        if (result.updatedAt) {
          const updatedAt = result.updatedAt;
          setWorkflowOrder((current) => (current ? { ...current, updatedAt } : current));
        }
        router.refresh();
        return;
      }
      if (result.error) {
        toast.error(result.error);
        return;
      }
      const sapDocument = "sapDocument" in result ? result.sapDocument : null;
      if (sapDocument) {
        toast.success(`Approved. ${sapDocument.type} ${sapDocument.docNums.join(", ")} created in SAP`);
      } else {
        toast.success("Approval recorded");
      }
      setWorkflowOrder(null);
      router.refresh();
    });
  }

  function handleReject(comment?: string) {
    if (!workflowOrder) return;
    setProcessingAction("reject");
    startTransition(async () => {
      const feed = ORDER_REJECT_FEED;
      const minMs = getMinLoadingDurationMs(feed);
      const started = Date.now();
      const result = await rejectOrderAction(workflowOrder.id, comment);
      const waitMs = minMs - (Date.now() - started);
      if (waitMs > 0) await delay(waitMs);
      setProcessingAction(null);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Order rejected");
      setWorkflowOrder(null);
      router.refresh();
    });
  }

  const columns = useMemo(() => {
    const cols: DataTableColumn<OrderRow>[] = [
      orderColumn.display({
        id: "index",
        header: "#",
        enableSorting: false,
        cell: ({ row }) => row.index + 1,
        meta: { mobile: "detail", className: "tabular-nums text-muted-foreground" },
      }),
      orderColumn.accessor((row) => row.orderNumber, {
        id: "orderNumber",
        header: "ORDER #",
        enableSorting: true,
        meta: { className: "font-mono" },
      }),
      orderColumn.accessor((row) => row.branch.name, {
        id: "branch",
        header: "BRANCH",
        enableSorting: true,
        meta: { mobile: "detail" },
      }),
      orderColumn.display({
        id: "teamLeader",
        header: "TL name",
        enableSorting: false,
        cell: ({ row }) => {
          const names = (row.original.teamLeaders ?? []).map((leader) => leader.name);
          if (names.length === 0) return <span className="text-muted-foreground">—</span>;
          return (
            <span className="block truncate" title={names.join(", ")}>
              {names.join(", ")}
            </span>
          );
        },
        meta: { mobile: "detail", className: "max-w-44" },
      }),
      orderColumn.display({
        id: "orderType",
        header: "Type",
        enableSorting: true,
        cell: ({ row }) => <OrderTypeBadge orderType={row.original.orderType} />,
        meta: { mobile: "detail" },
      }),
      orderColumn.display({
        id: "modeOfPayment",
        header: "Mode of payment",
        enableSorting: false,
        cell: ({ row }) => (
          <ModeOfPaymentBadge modeOfPayment={orderRowModeOfPayment(row.original)} />
        ),
        meta: { mobile: "detail" },
      }),
      orderColumn.display({
        id: "status",
        header: "Status",
        enableSorting: true,
        cell: ({ row }) => (
          <StatusCodeBadge
            code={row.original.status}
            name={
              BRANCH_ORDER_STATUS_LABELS[row.original.status as BranchOrderStatus] ??
              row.original.status
            }
          />
        ),
      }),
      orderColumn.display({
        id: "createdAt",
        header: "Created",
        enableSorting: true,
        cell: ({ row }) => (
          <OrderCreatedCell createdBy={row.original.createdBy} value={row.original.createdAt} />
        ),
        meta: { mobile: "detail", wrap: true, className: "w-36 max-w-36" },
      }),
      orderColumn.display({
        id: "lines",
        header: "Lines",
        enableSorting: false,
        cell: ({ row }) => <OrderLinesCell details={row.original.details} />,
        meta: { mobile: "detail", detailFullWidth: true, className: "max-w-64" },
      }),
      orderColumn.display({
        id: "actions",
        header: "Actions",
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => {
          const order = row.original;
          return (
            <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
              {isOrderPendingApproval(order.status as BranchOrderStatus) ? (
                <OrderReviewButton
                  order={order}
                  viewerPermissions={viewerPermissions}
                  onReview={() => setWorkflowOrder(order)}
                />
              ) : null}
              {rowCreatePermission(order.orderType, canEdit, createByType) &&
              order.status === "draft" ? (
                <Button
                  size="sm"
                  className="shrink-0"
                  disabled={pending}
                  onClick={() => {
                    startTransition(async () => {
                      const result = await submitDraftOrderAction(order.id);
                      if ("error" in result && result.error) {
                        toast.error(result.error);
                        return;
                      }
                      toast.success("Submitted for review", {
                        description: draftSubmitDescription(order.orderType),
                      });
                      router.refresh();
                    });
                  }}
                >
                  Submit for review
                </Button>
              ) : null}
              {rowCreatePermission(order.orderType, canEdit, createByType) &&
              order.status === "draft" ? (
                <Button
                  size="sm"
                  variant="destructive"
                  className="shrink-0"
                  disabled={pending}
                  onClick={() => setDraftToDelete(order)}
                >
                  Delete
                </Button>
              ) : null}
              {showOrderViewDetails(order, viewerPermissions) ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="shrink-0"
                  onClick={() => setDetailsOrderId(order.id)}
                >
                  View details
                </Button>
              ) : null}
            </div>
          );
        },
        // Phones open the buttons from the row details so Order # and Status fit.
        meta: {
          mobile: "detail",
          detailFullWidth: true,
          align: "end",
          // Frozen on the right so View details stays in reach while the table scrolls sideways.
          className:
            "sticky right-0 w-px whitespace-nowrap bg-card [&:is(td)]:z-10 [&:is(td)]:shadow-[-6px_0_6px_-6px_rgb(0_0_0/0.15)]",
        },
      }),
    ];
    return cols;
  }, [canEdit, createByType, pending, router, viewerPermissions]);

  const sapRejectionCopy = sapRejection
    ? describeSapOrderRejection(sapRejection.sapMessage)
    : null;

  return (
    <>
      <DataTable
        data={result.items}
        columns={columns}
        loading={filtering}
        tableClassName="w-max min-w-full [&_td]:py-1.5 [&_th]:py-1.5"
        getRowId={(row) => row.id}
        manualSorting
        manualPagination
        enableSorting
        sorting={{
          sortKey: sort,
          sortDir,
          onSort: (columnId) => toggleSort(columnId as OrderSortField),
        }}
        // Selection only feeds Super Admin bulk cancel; other roles have nothing to do with it.
        enableRowSelection={canBulkCancel}
        rowSelection={rowSelection}
        onRowSelectionChange={setRowSelection}
        selectAllLabel="Select all orders"
        getSelectionLabel={(row) => `Select order ${row.orderNumber}`}
        stickyHeader
        search={{
          value: query,
          onChange: handleSearch,
          placeholder: "Search orders…",
          suggestions,
        }}
        pageSize={{ value: pageSize, onChange: handlePageSizeChange }}
        searchTrailing={
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              {/* After search, so the list opens over the toolbar instead of the Type column. */}
              {brandOptions.length > 0 || brandId ? (
                <SearchableSelect
                  id="orders-brand-filter"
                  options={brandOptions}
                  value={listFilters.brandId ?? ""}
                  onChange={(next) => handleListFilterChange({ brandId: next })}
                  placeholder="All brands"
                  searchPlaceholder="Search brands…"
                  emptyMessage="No brand matches."
                  allowClear
                  side="top"
                  align="end"
                  className="min-w-0 flex-1 basis-36 sm:w-44 sm:flex-none"
                />
              ) : null}
              <SearchableSelect
                id="orders-team-leader-filter"
                options={teamLeaderOptions}
                value={listFilters.teamLeaderId ?? ""}
                onChange={(next) => handleListFilterChange({ teamLeaderId: next })}
                placeholder="All team leaders"
                searchPlaceholder="Search team leaders…"
                emptyMessage="No team leader matches."
                allowClear
                side="top"
                align="end"
                className="min-w-0 flex-1 basis-36 sm:w-52 sm:flex-none"
              />
              {/* Always mounted so screen readers announce the change. */}
              <span
                role="status"
                aria-live="polite"
                className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground"
              >
                {filtering ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    <span>Loading orders…</span>
                  </>
                ) : null}
              </span>
          </div>
        }
        toolbarActions={
          <>
            {selectedCount > 0 ? (
              <>
                <Button variant="secondary" onClick={() => setRowSelection({})}>
                  {selectedCount} selected
                </Button>
                {canBulkCancel ? (
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={pending}
                    onClick={() => setBulkCancelOpen(true)}
                  >
                    Cancel selected
                  </Button>
                ) : null}
              </>
            ) : null}
            {canCheckSap ? <CheckSapNowButton size="default" /> : null}
            {suggestedType ? (
              <Button type="button" variant="outline" onClick={() => setSuggestionsOpen(true)}>
                Suggested orders
              </Button>
            ) : null}
            {showCreateOrder ? (
              <Button type="button" onClick={() => setCreateSetupOpen(true)}>
                Create order
              </Button>
            ) : null}
          </>
        }
        pagination={{
          total: result.total,
          page: result.page,
          totalPages: result.totalPages,
          itemLabel: "order",
          buildHref: (page) =>
            buildOrdersHrefWithTab(
              basePath,
              page,
              pageSize,
              sort,
              sort ? sortDir : undefined,
              pageTab,
              listFilters,
            ),
        }}
        empty={result.items.length === 0}
        emptyMessage={
          query.trim()
            ? "No orders match your search."
            : listFilters.status
              ? "No orders in this status."
              : listFilters.brandId
                ? "No orders with a line of this brand."
                : listFilters.teamLeaderId
                  ? "No orders from this team leader's branches."
                  : "No orders."
        }
      />
      {detailsOrder ? (
        <OrderDetailsDialog
          orderId={detailsOrder.id}
          orderNumber={detailsOrder.orderNumber}
          orderType={detailsOrder.orderType as BranchOrderType}
          branchId={detailsOrder.branchId}
          branchName={detailsOrder.branch.name}
          brandId={resolveOrderBrandId(
            detailsOrder.brandId,
            detailsOrder.details.map((d) => d.model.brandId),
          )}
          status={detailsOrder.status as BranchOrderStatus}
          notes={detailsOrder.notes}
          customerRefNo={detailsOrder.customerRefNo}
          attachments={detailsOrder.attachments ?? []}
          deliveryDueDate={detailsOrder.deliveryDueDate}
          createdByName={detailsOrder.createdBy.name ?? detailsOrder.createdBy.email}
          reviewSnapshot={detailsOrder.reviewSnapshot}
          reviewSnapshotAt={detailsOrder.reviewSnapshotAt}
          sapDocType={detailsOrder.sapDocType}
          sapDocNum={detailsOrder.sapDocNum}
          sapDocNums={detailsOrder.sapDocNums}
          modeOfPaymentLabel={formatOrderModeOfPayment({
            orderModeOfPayment: detailsOrder.modeOfPayment?.name ?? null,
            dealerModeOfPayment: detailsOrder.branch.dealer?.modeOfPayment?.name ?? null,
          })}
          lines={detailsOrder.details.map((d) => ({
            detailId: d.id,
            modelId: d.model.id,
            skuCode: d.model.skuCode,
            name: d.model.name,
            quantity: d.quantity,
            approvedQty: d.approvedQty,
            remarks: d.remarks,
            spRemarks: d.spRemarks,
            poNumber: d.poNumber,
          }))}
          approvalLevels={detailsOrder.approvalLevels}
          edits={detailsOrder.edits}
          permissions={viewerPermissions}
          hasCreatePermission={
            detailsOrder
              ? rowCreatePermission(detailsOrder.orderType, canEdit, createByType)
              : canEdit
          }
          open
          onOpenChange={(open) => {
            if (!open) setDetailsOrderId(null);
          }}
        />
      ) : null}
      {workflowOrder ? (
        <OrderWorkflowDialog
          orderId={workflowOrder.id}
          orderNumber={workflowOrder.orderNumber}
          orderType={workflowOrder.orderType as "auto_replenish" | "manual" | "special"}
          branchId={workflowOrder.branchId}
          branchName={workflowOrder.branch.name}
          orderBrandId={resolveOrderBrandId(
            workflowOrder.brandId,
            workflowOrder.details.map((d) => d.model.brandId),
          )}
          createdAt={workflowOrder.createdAt}
          updatedAt={workflowOrder.updatedAt}
          deliverySchedule={workflowOrder.branch.deliverySchedule}
          customerRefNo={workflowOrder.customerRefNo}
          attachments={workflowOrder.attachments ?? []}
          lines={workflowOrder.details.map((d) => ({
            detailId: d.id,
            modelId: d.model.id,
            skuCode: d.model.skuCode,
            quantity: d.quantity,
            remarks: d.remarks,
            spRemarks: d.spRemarks,
            poNumber: d.poNumber,
            specialInstructions: d.specialInstructions,
          }))}
          approvalLevels={workflowOrder.approvalLevels}
          edits={workflowOrder.edits}
          status={workflowOrder.status as BranchOrderStatus}
          open
          pending={pending}
          onOpenChange={() => {
            if (sapRejection) return;
            setWorkflowOrder(null);
          }}
          onApprove={handleApprove}
          onReject={handleReject}
        />
      ) : null}
      <AlertDialog
        open={sapRejection !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setSapRejection(null);
        }}
      >
        <AlertDialogContent
          className="z-[80] gap-0 sm:max-w-lg"
          overlayClassName="z-[80]"
        >
          <AlertDialogHeader className="space-y-4 text-left">
            <div className="flex items-center gap-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <CircleAlert className="size-4" aria-hidden />
              </span>
              <AlertDialogTitle className="text-base font-semibold leading-snug tracking-tight text-foreground sm:text-lg">
                This order could not be approved
              </AlertDialogTitle>
            </div>
            <AlertDialogDescription asChild className="text-foreground">
              <div className="space-y-4 text-left text-sm leading-relaxed">
                <p className="text-muted-foreground">
                  This order is still waiting for Supply Planning. It keeps the same order
                  number, so you do not need to create a new one.
                </p>
                <div className="rounded-lg border border-border/80 border-l-[3px] border-l-primary/70 bg-muted/40 px-3.5 py-3">
                  <p className="font-medium text-foreground">{sapRejectionCopy?.summary}</p>
                  {sapRejectionCopy?.detail ? (
                    <p className="mt-2 break-words text-xs leading-relaxed text-muted-foreground">
                      {sapRejectionCopy.detail}
                    </p>
                  ) : null}
                </div>
                <p className="text-foreground">{sapRejectionCopy?.nextStep}</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="-mx-4 mt-5 border-t px-4 pt-4 sm:-mx-6 sm:justify-end sm:px-6">
            <AlertDialogAction
              className="w-full sm:w-auto"
              onClick={() => setSapRejection(null)}
            >
              Back to the order
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {draftToDelete ? (
        <DeleteConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) setDraftToDelete(null);
          }}
          title="Delete draft order"
          description={`Discard unsubmitted draft ${draftToDelete.orderNumber}? This cannot be undone. Orders already submitted for review cannot be deleted — use Review to reject or cancel instead.`}
          pending={pending}
          confirmLabel="Discard draft"
          onConfirm={() => {
            const orderId = draftToDelete.id;
            startTransition(async () => {
              const result = await deleteDraftOrderAction(orderId);
              if ("error" in result && result.error) {
                toast.error(result.error);
                return;
              }
              toast.success("Draft discarded");
              setDraftToDelete(null);
              router.refresh();
            });
          }}
        />
      ) : null}
      {bulkCancelOpen ? (
        <DeleteConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open && !pending) setBulkCancelOpen(false);
          }}
          title="Cancel selected orders?"
          description={`This applies to ${selectedCount} selected order${selectedCount === 1 ? "" : "s"}. Unsubmitted drafts are discarded permanently. Pending orders are marked Cancelled and move to Order History. Approved, rejected, cancelled, or delivery-linked orders are skipped.`}
          pending={pending}
          confirmLabel="Cancel selected"
          onConfirm={() => {
            const orderIds = selectedOrderIds;
            if (orderIds.length === 0) return;
            startTransition(async () => {
              const result = await adminBulkCancelOrdersAction(orderIds);
              if (!("success" in result)) {
                toast.error(result.error);
                return;
              }
              const parts: string[] = [];
              if (result.discarded > 0) {
                parts.push(
                  `Discarded ${result.discarded} draft${result.discarded === 1 ? "" : "s"}`,
                );
              }
              if (result.cancelled > 0) {
                parts.push(
                  `Cancelled ${result.cancelled} order${result.cancelled === 1 ? "" : "s"}`,
                );
              }
              const summary = parts.join("; ");
              if (result.skipped.length > 0) {
                const skipDetail = result.skipped
                  .slice(0, 3)
                  .map((s) => `${s.orderNumber}: ${s.reason}`)
                  .join(" · ");
                const more =
                  result.skipped.length > 3
                    ? ` (+${result.skipped.length - 3} more)`
                    : "";
                toast.success(summary, {
                  description: `Skipped: ${skipDetail}${more}`,
                });
              } else {
                toast.success(summary);
              }
              setBulkCancelOpen(false);
              setRowSelection({});
              router.refresh();
            });
          }}
        />
      ) : null}
      {suggestionsOpen && suggestedType ? (
        <SuggestedOrdersDialog
          orderType={suggestedType}
          onClose={() => setSuggestionsOpen(false)}
        />
      ) : null}
      <CreateOrderSetupDialog
        open={createSetupOpen}
        canCreateManual={canCreateManual}
        canCreateSpecial={canCreateSpecial}
        onOpenChange={setCreateSetupOpen}
        onContinue={(choice) => {
          setCreateSetupOpen(false);
          router.push(orderSetupHref(choice));
        }}
      />
      <LoadingModal
        open={pending && processingAction !== null}
        title={
          processingAction === "reject" ? "Rejecting order" : "Processing approval"
        }
        description="Please wait while the order is saved."
        feedItems={
          processingAction === "reject" ? [...ORDER_REJECT_FEED] : [...ORDER_APPROVE_FEED]
        }
      />
    </>
  );
}

interface OrderReviewButtonProps {
  order: OrderRow;
  viewerPermissions: string[];
  onReview: () => void;
}

function orderLineSummary(detail: OrderRow["details"][number]): string {
  const label = `${detail.model.skuCode}×${detail.quantity}`;
  return detail.onPlanogram === false ? `${label} (Not on Planogram)` : label;
}

function OrderLinesCell({ details }: { details: OrderRow["details"] }) {
  if (details.length === 0) return "—";
  const title = details.map(orderLineSummary).join(", ");
  return (
    <span className="block max-w-64 truncate" title={title}>
      {details.map((detail, index) => (
        <span key={detail.id}>
          {index > 0 ? ", " : null}
          {detail.model.skuCode}×{detail.quantity}
          {detail.onPlanogram === false ? (
            <Badge
              variant="outline"
              className="ml-1 border-amber-200 bg-amber-50 px-1.5 py-0 align-middle font-normal text-amber-800"
            >
              Not on Planogram
            </Badge>
          ) : null}
        </span>
      ))}
    </span>
  );
}

function draftSubmitDescription(orderType: string): string {
  if (orderType === "auto_replenish") {
    return "Team Leader can review this order now.";
  }
  return "Supply Planning can review this order now.";
}

/**
 * View details shows once this viewer no longer has Review on the row
 * (approved, rejected, cancelled, or any step past their review), including Order History.
 */
function showOrderViewDetails(order: OrderRow, viewerPermissions: string[]): boolean {
  const status = order.status as BranchOrderStatus;
  const orderType = order.orderType as BranchOrderType;
  const reviewShown =
    isOrderPendingApproval(status) && canApproveOrder(status, orderType, viewerPermissions);
  return !reviewShown;
}

function OrderReviewButton({ order, viewerPermissions, onReview }: OrderReviewButtonProps) {
  const status = order.status as BranchOrderStatus;
  const orderType = order.orderType as BranchOrderType;
  if (!canApproveOrder(status, orderType, viewerPermissions)) {
    return null;
  }

  return (
    <Button size="sm" variant="outline" className="shrink-0" onClick={onReview}>
      Review
    </Button>
  );
}

