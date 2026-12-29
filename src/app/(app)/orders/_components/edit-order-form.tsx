"use client";

import { ChevronLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import type { BranchOrderStatus } from "@prisma/client";

import { AdditionalItemDialog } from "@/app/(app)/orders/_components/additional-item-dialog";
import { STICKY_ORDER_HEADER_CLASS } from "@/app/(app)/orders/_components/sticky-order-header";
import { useRequestWarehouseStock } from "@/app/(app)/orders/_components/use-order-warehouse-stock";
import {
  OrderWorksheet,
  OrderWorksheetAsideSummary,
} from "@/app/(app)/orders/_components/order-worksheet";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LoadingModal } from "@/components/ui/loading-modal";
import { formatPeso } from "@/utils/format-currency";
import {
  checkOrderWindowAction,
  updateOrderAction,
} from "@/features/orders/actions/order.actions";
import {
  getOrderWorksheetAction,
  listSpecialOrderModelsAction,
} from "@/features/orders/actions/order-worksheet.actions";
import { BRANCH_ORDER_TYPE_LABELS } from "@/features/orders/constants/order-status";
import {
  editOrderDrafts,
  editOrderHasNewExtraItem,
  editOrderLines,
  editOrderOverMaxQty,
  editSheetOrderType,
  editedOrderType,
} from "@/features/orders/lib/edit-order-lines";
import { worksheetFiguresForBrand } from "@/features/orders/lib/order-worksheet";
import { worksheetOrderTotals } from "@/features/orders/lib/order-worksheet-filters";
import { withRequestStock } from "@/features/orders/lib/order-warehouse-stock";
import { formatWorksheetCbm } from "@/features/orders/lib/order-worksheet-metrics";
import {
  EMPTY_WORKSHEET_DRAFT,
  projectWorksheetLines,
  type WorksheetDraftInput,
} from "@/features/orders/lib/order-worksheet-rows";
import { orderLinesChanged } from "@/features/orders/lib/special-order-classification";
import { linePoNumberOrNull } from "@/features/orders/lib/line-po-number";
import type { OrderWorksheetPayload } from "@/features/orders/types/order-analytics";

const SPECIAL_ORDER_NOTICE_CLASS =
  "rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950";

const BLOCK_CLASS =
  "rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-xs text-destructive";

/** Lines named on the save summary. The rest are a remaining count. */
const SAVE_PREVIEW_LIMIT = 8;

export interface EditOrderFormOrder {
  id: string;
  orderNumber: string;
  orderType: "manual" | "special";
  status: BranchOrderStatus;
  branchId: string;
  branchName: string;
  /** The one brand the order is for. Only its models are listed and can be added. */
  brandId: string | null;
  dealerName: string | null;
  paymentLabel: string | null;
  notes: string | null;
  createdByName: string;
  lines: {
    modelId: string;
    skuCode: string;
    quantity: number;
    note: string | null;
    poNumber: string | null;
  }[];
}

interface CatalogModel {
  id: string;
  skuCode: string;
  name: string;
  brandId: string | null;
  brandName: string | null;
}

function OrderReadout({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1.5 min-h-10 whitespace-pre-wrap break-words rounded-lg bg-muted/70 px-3 py-2.5 text-sm font-medium leading-5 text-foreground">
        {value}
      </p>
    </div>
  );
}

/**
 * Edit a Manual or Special order on the Create Order layout: the same models table with
 * stock, Max Qty, suggestion, and notes. Branch, dealer, payment, and brand stay as saved.
 */
export function EditOrderForm({
  order,
  canAddExtraItems,
  canExceedMaxQty,
  backHref,
}: {
  order: EditOrderFormOrder;
  /** Additional item lists off-planogram models; it needs Special order create. */
  canAddExtraItems: boolean;
  /** A planogram row may go past Max Qty − STK; the order then saves as Special. */
  canExceedMaxQty: boolean;
  backHref: string;
}) {
  const router = useRouter();
  const allowLeave = useRef(false);
  const saveStarted = useRef(false);
  const [pending, startTransition] = useTransition();
  const [touched, setTouched] = useState(false);
  const [loadedWorksheet, setWorksheet] = useState<OrderWorksheetPayload | null>(null);
  const [worksheetError, setWorksheetError] = useState<string | null>(null);
  const [loadingWorksheet, setLoadingWorksheet] = useState(true);
  const [windowBlock, setWindowBlock] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, WorksheetDraftInput>>({});
  const [additionalIds, setAdditionalIds] = useState<string[]>([]);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  // Order lines that were removed and then put back through Additional item.
  const [restoredIds, setRestoredIds] = useState<string[]>([]);
  const [catalog, setCatalog] = useState<CatalogModel[]>([]);
  const [additionalOpen, setAdditionalOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [brandFilter, setBrandFilter] = useState(order.brandId ?? "");

  const orderModelIds = useMemo(() => order.lines.map((line) => line.modelId), [order.lines]);
  const loadIdsKey = [...orderModelIds, ...additionalIds].join("\n");

  useEffect(() => {
    let cancelled = false;
    const ids = loadIdsKey ? loadIdsKey.split("\n") : [];
    void (async () => {
      setLoadingWorksheet(true);
      setWorksheetError(null);
      const [windowRes, worksheetRes] = await Promise.all([
        checkOrderWindowAction(order.branchId, order.orderType),
        // The order's own type opens the worksheet, so a Manual-only editor can load it.
        getOrderWorksheetAction({
          branchId: order.branchId,
          brandId: order.brandId,
          orderType: order.orderType,
          existingModelIds: ids,
          excludeOrderId: order.id,
        }),
      ]);
      if (cancelled) return;
      setWindowBlock(windowRes.blocked ? windowRes.reason : null);
      if ("error" in worksheetRes) {
        toast.error(worksheetRes.error);
        setWorksheet(null);
        setWorksheetError(worksheetRes.error ?? "Could not load models for this order.");
        setLoadingWorksheet(false);
        return;
      }
      const payload = worksheetRes.data;
      setWorksheet(payload);
      setDrafts((prev) =>
        editOrderDrafts({
          worksheetLines: payload.lines,
          orderLines: order.lines,
          sheetType: order.orderType,
          previous: prev,
          additionalIds: new Set(ids.filter((id) => !orderModelIds.includes(id))),
        }),
      );
      setLoadingWorksheet(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [
    loadIdsKey,
    order.branchId,
    order.brandId,
    order.id,
    order.lines,
    order.orderType,
    order.status,
    orderModelIds,
  ]);

  useEffect(() => {
    if (!canAddExtraItems) return;
    let cancelled = false;
    void listSpecialOrderModelsAction().then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setCatalog(result.data);
    });
    return () => {
      cancelled = true;
    };
  }, [canAddExtraItems]);

  useEffect(() => {
    if (!touched) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (allowLeave.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [touched]);

  const requestStock = useRequestWarehouseStock({
    branchId: order.branchId,
    orderType: order.orderType,
    orderId: order.id,
  });
  // A pending order keeps what it already asked for when stock has since run out. Saving a
  // draft submits it, so its lines follow the same rule as a new order.
  const savedQty = useMemo(
    () =>
      new Map(
        order.status === "draft" ? [] : order.lines.map((line) => [line.modelId, line.quantity]),
      ),
    [order.lines, order.status],
  );
  const worksheet = useMemo(
    () =>
      loadedWorksheet && {
        ...loadedWorksheet,
        lines: withRequestStock(loadedWorksheet.lines, requestStock.inStockSkus, savedQty),
      },
    [loadedWorksheet, requestStock.inStockSkus, savedQty],
  );
  const sheetLines = useMemo(() => {
    if (!worksheet) return [];
    const removed = new Set(removedIds);
    return worksheet.lines.filter((line) => !removed.has(line.modelId));
  }, [removedIds, worksheet]);
  // Only the order's brand is offered. Older mixed orders keep the brand filter open.
  const brandOptions = useMemo(() => {
    const brands = worksheet?.brands ?? [];
    return order.brandId ? brands.filter((brand) => brand.id === order.brandId) : brands;
  }, [order.brandId, worksheet]);
  // A mixed-brand order (saved before one brand per order) starts on its first line's brand.
  const firstLineBrandId =
    worksheet?.lines.find((line) => orderModelIds.includes(line.modelId))?.brandId ?? "";
  const activeBrandId = order.brandId ?? (brandFilter || firstLineBrandId);

  // Models added through Additional item on this page, new or put back after removal.
  const extraIds = useMemo(
    () => new Set([...additionalIds, ...restoredIds]),
    [additionalIds, restoredIds],
  );
  // An extra item on the sheet makes the order Special, even at quantity 0: no suggestion
  // cap here and no Max Qty on save.
  const hasNewExtraItem = useMemo(
    () => editOrderHasNewExtraItem({ extraIds, removedIds: new Set(removedIds) }),
    [extraIds, removedIds],
  );
  const projectionType = editSheetOrderType(order.orderType, hasNewExtraItem, canExceedMaxQty);
  const projectedLines = useMemo(
    () => (worksheet ? projectWorksheetLines(sheetLines, drafts, projectionType, "create") : []),
    [drafts, projectionType, sheetLines, worksheet],
  );
  const saveLines = useMemo(
    () => editOrderLines(projectedLines, new Set(removedIds), extraIds),
    [extraIds, projectedLines, removedIds],
  );
  const linesChanged = orderLinesChanged(order.lines, saveLines);
  const overMaxQty = useMemo(() => editOrderOverMaxQty(projectedLines), [projectedLines]);
  const nextType = editedOrderType({
    orderType: order.orderType,
    status: order.status,
    hasNewExtraItem,
    overMaxQty,
  });
  const notesChanged = saveLines.some((line) => {
    const saved = order.lines.find((orderLine) => orderLine.modelId === line.modelId);
    return (saved?.note ?? null) !== line.remarks;
  });
  const poNumbersChanged = saveLines.some((line) => {
    const saved = order.lines.find((orderLine) => orderLine.modelId === line.modelId);
    return linePoNumberOrNull(saved?.poNumber) !== line.poNumber;
  });
  const asideTotals = useMemo(
    () => worksheetOrderTotals(projectedLines, { includeApproved: false }),
    [projectedLines],
  );
  const planningFigures = useMemo(() => {
    if (!worksheet || !activeBrandId) return null;
    return worksheetFiguresForBrand({
      lines: projectedLines.filter((line) => line.brandId === activeBrandId),
      brandId: activeBrandId,
      brandQuotas: worksheet.brandQuotas,
      daysElapsed: worksheet.summary.daysElapsed,
    });
  }, [activeBrandId, projectedLines, worksheet]);
  const saveQuantity = saveLines.reduce((sum, line) => sum + line.quantity, 0);
  const skuByModel = useMemo(
    () => new Map(projectedLines.map((line) => [line.modelId, line.skuCode])),
    [projectedLines],
  );

  const addableModels = useMemo(() => {
    const onSheet = new Set(sheetLines.map((line) => line.modelId));
    return catalog.filter(
      (model) =>
        !onSheet.has(model.id) && (!order.brandId || model.brandId === order.brandId),
    );
  }, [catalog, order.brandId, sheetLines]);

  function updateDraft(modelId: string, patch: Partial<WorksheetDraftInput>) {
    setTouched(true);
    setDrafts((prev) => ({
      ...prev,
      [modelId]: { ...(prev[modelId] ?? EMPTY_WORKSHEET_DRAFT), ...patch },
    }));
  }

  function addExtraItems(ids: string[]) {
    if (ids.length === 0) return;
    setTouched(true);
    const removed = new Set(removedIds);
    const restore = ids.filter((id) => removed.has(id));
    const toAdd = ids.filter((id) => !removed.has(id));
    if (restore.length > 0) {
      setRemovedIds((prev) => prev.filter((id) => !restore.includes(id)));
      setRestoredIds((prev) => [...new Set([...prev, ...restore])]);
    }
    setAdditionalIds((prev) => [...new Set([...prev, ...toAdd])]);
    setDrafts((prev) => {
      const next = { ...prev };
      for (const id of ids) {
        next[id] = { ...(next[id] ?? EMPTY_WORKSHEET_DRAFT), requestedQty: 1, additionalItem: true };
      }
      return next;
    });
  }

  function removeLine(modelId: string) {
    setTouched(true);
    if (additionalIds.includes(modelId)) {
      setAdditionalIds((prev) => prev.filter((id) => id !== modelId));
    } else {
      setRestoredIds((prev) => prev.filter((id) => id !== modelId));
      setRemovedIds((prev) => (prev.includes(modelId) ? prev : [...prev, modelId]));
    }
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[modelId];
      return next;
    });
  }

  function leave() {
    if (!touched) {
      allowLeave.current = true;
      router.push(backHref);
      return;
    }
    setLeaveOpen(true);
  }

  function save() {
    if (saveStarted.current || pending || saveLines.length === 0) return;
    saveStarted.current = true;
    startTransition(async () => {
      const result = await updateOrderAction(order.id, {
        details: saveLines.map((line) => ({
          modelId: line.modelId,
          quantity: line.quantity,
          remarks: line.remarks,
          poNumber: line.poNumber,
          additionalItem: line.additionalItem,
        })),
        // A quantity-0 extra item is not saved as a line but still makes the order Special.
        additionalItemOnSheet: hasNewExtraItem,
      });
      if (result.error) {
        saveStarted.current = false;
        toast.error(result.error);
        return;
      }
      toast.success(
        order.status === "draft"
          ? "Order updated and submitted for review."
          : result.orderType === "special" && order.orderType !== "special"
            ? "Order updated as a Special order. Still awaiting Supply Planning."
            : "Order updated. Still awaiting Supply Planning.",
      );
      allowLeave.current = true;
      router.push(`/orders/manual/submitted/${order.id}`);
      router.refresh();
    });
  }

  const nothingChanged = !linesChanged && !notesChanged && !poNumbersChanged;
  const saveDisabled =
    pending ||
    loadingWorksheet ||
    !worksheet ||
    windowBlock !== null ||
    saveLines.length === 0 ||
    nothingChanged;
  const editHint =
    order.status === "pending_sp"
      ? "You can adjust lines until Supply Planning approves or cancels."
      : "Saving submits the order for review.";
  const additionalItemAction = (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-8 px-2 font-medium text-primary hover:bg-primary/10 hover:text-primary"
      disabled={!canAddExtraItems || !worksheet || pending}
      title={
        canAddExtraItems
          ? "Add a model of this brand that is not on the planogram. The order becomes Special."
          : "You do not have permission to order an extra item."
      }
      onClick={() => setAdditionalOpen(true)}
    >
      Additional item
    </Button>
  );

  return (
    <div className="space-y-6">
      <div className={STICKY_ORDER_HEADER_CLASS}>
      <header className="flex flex-col gap-4 rounded-xl bg-sidebar px-5 py-5 text-sidebar-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Edit Order {order.orderNumber}
          </h1>
          <p className="mt-1 text-sm text-sidebar-muted">{editHint}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            className="inline-flex h-9 items-center gap-1 rounded-full bg-sidebar-accent px-3.5 text-sm font-medium text-sidebar-foreground transition-colors hover:bg-white/10 disabled:pointer-events-none disabled:opacity-50"
            disabled={pending}
            onClick={leave}
          >
            <ChevronLeft className="size-4" aria-hidden />
            Back to orders
          </button>
          <Button
            type="button"
            className="hidden md:inline-flex"
            disabled={saveDisabled}
            onClick={() => setSaveOpen(true)}
          >
            Save changes
          </Button>
        </div>
      </header>
      </div>
      <div className="rounded-xl border border-border/70 bg-card shadow-sm">
        <div className="space-y-8 p-4 sm:p-6">
          <section className="space-y-5">
            <div>
              <h2 className="text-base font-semibold text-foreground">Order</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Branch, payment, and brand stay as the order was submitted.
              </p>
            </div>
            <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
              <OrderReadout label="Mode of payment" value={order.paymentLabel ?? "Not set"} />
              <div className="min-w-0">
                <OrderReadout label="Order type" value={BRANCH_ORDER_TYPE_LABELS[nextType]} />
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  Set automatically from the lines you save.
                </p>
              </div>
              <OrderReadout label="Dealer" value={order.dealerName ?? "—"} />
              <OrderReadout label="Branch" value={order.branchName} />
              <OrderReadout label="Created by" value={order.createdByName} />
              <OrderReadout label="Note for this order" value={order.notes?.trim() || "—"} />
            </div>
            {windowBlock ? <p className={BLOCK_CLASS}>{windowBlock}</p> : null}
          </section>
          <section className="space-y-4 border-t border-border/70 pt-8">
            <div>
              <h2 className="text-base font-semibold text-foreground">Models</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Change quantities, remove models, or add models of this order&apos;s brand.
              </p>
            </div>
            {nextType === "special" && order.orderType !== "special" ? (
              <p className={SPECIAL_ORDER_NOTICE_CLASS}>
                {hasNewExtraItem
                  ? "Saving makes this a Special order."
                  : "A quantity above Max Qty makes this a Special order."}{" "}
                Supply Planning still approves or cancels it.
              </p>
            ) : null}
            <OrderWorksheet
              lines={sheetLines}
              brands={brandOptions}
              drafts={drafts}
              mode="create"
              orderType={projectionType}
              loading={loadingWorksheet}
              error={worksheetError}
              summary={worksheet?.summary ?? null}
              summaryMode="current"
              hideSummary
              brandId={activeBrandId}
              onBrandIdChange={(next) => {
                if (!order.brandId) setBrandFilter(next);
              }}
              filterAction={additionalItemAction}
              showApprovedQty={false}
              approvedQtyEditable={false}
              showSpRemarks={false}
              spRemarksEditable={false}
              onRequestedQtyChange={(modelId, quantity) =>
                updateDraft(modelId, {
                  requestedQty: Number.isFinite(quantity) ? Math.max(0, Math.floor(quantity)) : 0,
                })
              }
              onRemarksChange={(modelId, remarks) => updateDraft(modelId, { remarks })}
              onPoNumberChange={(modelId, poNumber) => updateDraft(modelId, { poNumber })}
              warehouseStockUnreadable={requestStock.unreadable}
              onRemoveAdditional={removeLine}
            />
            <div className="border-t border-border/70 pt-5">
              <OrderWorksheetAsideSummary
                summary={worksheet?.summary ?? null}
                figures={planningFigures}
                totals={asideTotals}
                loading={loadingWorksheet || (!worksheet && !worksheetError)}
              />
            </div>
          </section>
        </div>
      </div>
      <div className="sticky bottom-0 z-20 -mx-5 -mb-6 flex items-center gap-3 border-t border-border bg-card px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_12px_rgb(0_0_0/0.06)] sm:-mx-7 sm:px-7 md:hidden">
        <div className="min-w-0 flex-1 text-sm leading-5">
          <p className="truncate font-medium tabular-nums">
            {saveQuantity.toLocaleString()} {saveQuantity === 1 ? "unit" : "units"} ·{" "}
            {saveLines.length.toLocaleString()} {saveLines.length === 1 ? "model" : "models"}
          </p>
          <p className="truncate text-muted-foreground tabular-nums">
            {worksheet ? formatPeso(asideTotals.requestedAmount) : "Loading models…"}
          </p>
        </div>
        <Button
          type="button"
          className="h-11 shrink-0 px-6"
          disabled={saveDisabled}
          onClick={() => setSaveOpen(true)}
        >
          Save
        </Button>
      </div>
      {additionalOpen ? (
        <AdditionalItemDialog
          open
          models={addableModels}
          onOpenChange={setAdditionalOpen}
          onAdd={addExtraItems}
        />
      ) : null}
      <AlertDialog open={leaveOpen} onOpenChange={setLeaveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
            <AlertDialogDescription>
              Your changes to this order have not been saved. The order stays as it was.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                allowLeave.current = true;
                router.push(backHref);
              }}
            >
              Leave
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog
        open={saveOpen}
        onOpenChange={(open) => {
          if (!pending) setSaveOpen(open);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Save changes to {order.orderNumber}?</DialogTitle>
            <DialogDescription>{editHint}</DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Order type</dt>
            <dd className="font-medium">{BRANCH_ORDER_TYPE_LABELS[nextType]}</dd>
            <dt className="text-muted-foreground">Branch</dt>
            <dd className="min-w-0 break-words font-medium">{order.branchName}</dd>
            <dt className="text-muted-foreground">Models with a quantity</dt>
            <dd className="font-medium tabular-nums">{saveLines.length.toLocaleString()}</dd>
            <dt className="text-muted-foreground">Total quantity</dt>
            <dd className="font-medium tabular-nums">{saveQuantity.toLocaleString()}</dd>
            {worksheet ? (
              <>
                <dt className="text-muted-foreground">Requested value</dt>
                <dd className="font-medium tabular-nums">
                  {formatPeso(asideTotals.requestedAmount)}
                </dd>
                <dt className="text-muted-foreground">Total CBM</dt>
                <dd className="font-medium tabular-nums">
                  {formatWorksheetCbm(asideTotals.requestedCbm)}
                </dd>
              </>
            ) : null}
          </dl>
          <ul className="max-h-40 divide-y divide-border/60 overflow-y-auto text-sm">
            {saveLines.slice(0, SAVE_PREVIEW_LIMIT).map((line) => (
              <li key={line.modelId} className="flex items-center justify-between gap-3 py-1.5">
                <span className="min-w-0 truncate font-medium">
                  {skuByModel.get(line.modelId) ?? line.modelId}
                </span>
                <span className="shrink-0 tabular-nums">{line.quantity.toLocaleString()}</span>
              </li>
            ))}
          </ul>
          {saveLines.length > SAVE_PREVIEW_LIMIT ? (
            <p className="text-sm text-muted-foreground">
              and {(saveLines.length - SAVE_PREVIEW_LIMIT).toLocaleString()} more
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setSaveOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={saveDisabled}
              onClick={() => {
                setSaveOpen(false);
                save();
              }}
            >
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <LoadingModal
        open={pending}
        variant="minimal"
        title="Saving order"
        description="Please wait while we save the changes."
      />
    </div>
  );
}
