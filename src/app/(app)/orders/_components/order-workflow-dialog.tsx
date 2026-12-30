"use client";

import { useMemo, useState } from "react";

import { OrderApprovalTimeline } from "@/app/(app)/orders/_components/order-approval-timeline";
import type { OrderEditEvent } from "@/features/orders/lib/order-edit-history";
import { OrderAttachmentReview } from "@/app/(app)/orders/_components/order-attachment-review";
import {
  defaultReviewBrandId,
  reviewBrandOptions,
  RailField,
  SupplyPlanningRail,
} from "@/app/(app)/orders/_components/supply-planning-rail";
import {
  OrderWorksheet,
  SupplyPlanningFigures,
} from "@/app/(app)/orders/_components/order-worksheet";
import { useOrderSourceWarehouses } from "@/app/(app)/orders/_components/use-order-source-warehouses";
import { useOrderWarehouseStock } from "@/app/(app)/orders/_components/use-order-warehouse-stock";
import { useOrderWorksheet } from "@/app/(app)/orders/_components/use-order-worksheet";
import { Button } from "@/components/ui/button";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Textarea } from "@/components/ui/textarea";
import { OrderStatusBadge } from "@/features/orders/components/order-status-badge";
import { BRANCH_ORDER_TYPE_LABELS } from "@/features/orders/constants/order-status";
import {
  getAfterApproveHint,
  getCurrentApproverLabel,
  isSupplyPlanningApprovalStep,
} from "@/features/orders/constants/order-workflow";
import type { ApprovalTimelineSource } from "@/features/orders/lib/order-approval-timeline";
import { worksheetLinesOnOrder } from "@/features/orders/lib/order-create-details";
import { checksWarehouseStock, withWarehouseQty } from "@/features/orders/lib/order-warehouse-stock";
import {
  worksheetBrandSalesQty,
  worksheetFiguresForBrand,
} from "@/features/orders/lib/order-worksheet";
import { worksheetOrderTotals } from "@/features/orders/lib/order-worksheet-filters";
import { buildOrderReviewSnapshot, type OrderReviewSnapshot } from "@/features/orders/lib/order-review-snapshot";
import { linePoNumberOrNull } from "@/features/orders/lib/line-po-number";
import {
  draftsForOrderLines,
  EMPTY_WORKSHEET_DRAFT,
  projectWorksheetLines,
  type WorksheetDraftInput,
} from "@/features/orders/lib/order-worksheet-rows";
import { getDeliveryDueDateWarning } from "@/features/orders/utils/delivery-schedule";
import {
  SAP_CUSTOMER_REF_NO_MAX,
  SAP_LINE_PO_NUMBER_MAX,
} from "@/features/sap/constants/sap-line-fields";
import type { BranchOrderStatus, BranchOrderType } from "@prisma/client";

/**
 * One approved line sent with the final approval: an order line by `detailId`, or a model
 * Supply Planning approved without a request by `modelId`.
 */
export type OrderWorkflowLineAdjustment =
  | ({ detailId: string } & OrderWorkflowLineChange)
  | ({ modelId: string } & OrderWorkflowLineChange);

interface OrderWorkflowLineChange {
  approvedQty: number;
  spRemarks?: string | null;
  poNumber?: string | null;
  specialInstructions?: string | null;
}

export interface OrderWorkflowLine {
  detailId: string;
  modelId: string;
  skuCode: string;
  quantity: number;
  remarks?: string | null;
  spRemarks?: string | null;
  poNumber?: string | null;
  specialInstructions?: string | null;
}

interface OrderWorkflowDialogProps {
  orderId: string;
  orderNumber: string;
  orderType: BranchOrderType;
  branchId: string;
  branchName: string;
  /** Set when the order is for one brand: only that brand's models are shown. */
  orderBrandId?: string | null;
  createdAt?: string | Date | null;
  updatedAt?: string | Date | null;
  deliverySchedule?: unknown;
  /** Saved on an earlier approval SAP refused. */
  customerRefNo?: string | null;
  attachments: readonly string[];
  lines: OrderWorkflowLine[];
  approvalLevels?: readonly ApprovalTimelineSource[];
  /** Pending-order edits, shown in the approval history. */
  edits?: readonly OrderEditEvent[];
  status: BranchOrderStatus;
  open: boolean;
  pending?: boolean;
  onOpenChange: (open: boolean) => void;
  onApprove: (input?: {
    comment?: string;
    lineAdjustments?: OrderWorkflowLineAdjustment[];
    deliveryDueDate?: string;
    expectedUpdatedAt?: string;
    reviewSnapshot?: OrderReviewSnapshot;
    sourceWarehouseId?: string;
    customerRefNo?: string | null;
  }) => void;
  onReject: (comment?: string) => void;
}

/** "CODE · Name", with a Default badge on the branch's warehouse from master data. */
function sourceWarehouseOption(
  warehouse: { id: string; code: string; name: string },
  branchDefaultId: string | null,
) {
  const isDefault = warehouse.id === branchDefaultId;
  return {
    id: warehouse.id,
    label: `${warehouse.code} · ${warehouse.name}`,
    badge: isDefault ? "Default" : undefined,
    description: isDefault ? "Branch warehouse in master data" : undefined,
  };
}

function toIso(value: string | Date | null | undefined): string | undefined {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toISOString();
}

export function OrderWorkflowDialog({
  orderId,
  orderNumber,
  orderType,
  branchId,
  branchName,
  orderBrandId = null,
  createdAt,
  updatedAt,
  deliverySchedule,
  customerRefNo = null,
  attachments,
  lines,
  approvalLevels = [],
  edits = [],
  status,
  open,
  pending,
  onOpenChange,
  onApprove,
  onReject,
}: OrderWorkflowDialogProps) {
  const [comment, setComment] = useState("");
  const [deliveryDueDate, setDeliveryDueDate] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<"approve" | "reject" | null>(null);
  const [drafts, setDrafts] = useState<Record<string, WorksheetDraftInput>>({});
  const [draftsForOrderId, setDraftsForOrderId] = useState<string | null>(null);
  // null = untouched: follow the order's only brand. "" = the user chose All brands.
  const [brandChoice, setBrandId] = useState<string | null>(null);
  const [brandForOrderId, setBrandForOrderId] = useState<string | null>(null);
  if (brandForOrderId !== orderId) {
    setBrandForOrderId(orderId);
    setBrandId(null);
  }
  const isSpFinalStep = isSupplyPlanningApprovalStep(status, orderType);
  const sourceWarehouses = useOrderSourceWarehouses({ enabled: open && isSpFinalStep, orderId });
  // null = untouched: the branch's source warehouse from master data.
  const [sourceWarehouseChoice, setSourceWarehouseChoice] = useState<string | null>(null);
  const [customerRefNoInput, setCustomerRefNoInput] = useState("");
  const [sourceForOrderId, setSourceForOrderId] = useState<string | null>(null);
  if (sourceForOrderId !== orderId) {
    setSourceForOrderId(orderId);
    setSourceWarehouseChoice(null);
    setCustomerRefNoInput(customerRefNo ?? "");
  }
  const sourceWarehouseId = sourceWarehouseChoice ?? sourceWarehouses.defaultId ?? "";
  const checksStock = isSpFinalStep && checksWarehouseStock(orderType);
  const warehouseStock = useOrderWarehouseStock({
    enabled: open && checksStock,
    orderId,
    warehouseId: sourceWarehouseId,
  });
  const stockLoading = checksStock && (sourceWarehouses.loading || warehouseStock.loading);
  const modelIds = useMemo(() => lines.map((line) => line.modelId), [lines]);
  const loadedWorksheet = useOrderWorksheet({
    enabled: open,
    branchId,
    orderType,
    brandId: orderBrandId,
    existingModelIds: modelIds,
    excludeOrderId: orderId,
  });
  // The picked warehouse's stock is on the lines, so the sheet, the figures and what is
  // approved all follow a change of source warehouse.
  const payload = useMemo(
    () =>
      loadedWorksheet.payload && {
        ...loadedWorksheet.payload,
        lines: withWarehouseQty(loadedWorksheet.payload.lines, warehouseStock.availableBySku),
      },
    [loadedWorksheet.payload, warehouseStock.availableBySku],
  );
  const worksheet = { ...loadedWorksheet, payload };
  const orderModelIds = useMemo(() => new Set(lines.map((line) => line.modelId)), [lines]);
  const orderSheetLines = useMemo(
    () => worksheetLinesOnOrder(worksheet.payload?.lines ?? [], orderModelIds),
    [orderModelIds, worksheet.payload],
  );
  const brandId = orderBrandId ?? brandChoice ?? defaultReviewBrandId(orderSheetLines);
  const reviewBrands = useMemo(
    () => {
      const options = reviewBrandOptions(
        worksheet.payload?.brands ?? [],
        worksheet.payload?.lines ?? [],
      );
      return orderBrandId ? options.filter((brand) => brand.id === orderBrandId) : options;
    },
    [orderBrandId, worksheet.payload],
  );
  const brandSalesQty = useMemo(
    () => worksheetBrandSalesQty(worksheet.payload?.lines ?? []),
    [worksheet.payload],
  );
  const planningFigures = useMemo(() => {
    if (!worksheet.payload) return null;
    const projected = projectWorksheetLines(
      worksheet.payload.lines,
      drafts,
      orderType,
      "readonly",
    );
    return worksheetFiguresForBrand({
      lines: projected,
      brandId,
      brandQuotas: worksheet.payload.brandQuotas,
      daysElapsed: worksheet.payload.summary.daysElapsed,
    });
  }, [brandId, drafts, orderType, worksheet.payload]);
  if (worksheet.payload && draftsForOrderId !== orderId) {
    setDraftsForOrderId(orderId);
    setDrafts(draftsForOrderLines(worksheet.payload.lines, lines));
  }

  const deliveryDueWarning = isSpFinalStep
    ? getDeliveryDueDateWarning(deliveryDueDate, deliverySchedule)
    : null;
  const currentApprover = getCurrentApproverLabel(status, orderType);
  const afterApprove = getAfterApproveHint(status, orderType);

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && pending) return;
    if (nextOpen) {
      setComment("");
      setDeliveryDueDate("");
      setActionError(null);
      setConfirmAction(null);
    }
    onOpenChange(nextOpen);
  }

  function submitApprove() {
    setActionError(null);
    if (isSpFinalStep && (worksheet.loading || !worksheet.payload)) {
      setActionError("Wait for the worksheet to load before approving.");
      setConfirmAction(null);
      return;
    }
    if (stockLoading) {
      setActionError("Wait for the warehouse stock to load before approving.");
      setConfirmAction(null);
      return;
    }
    if (isSpFinalStep && worksheet.error) {
      setActionError(worksheet.error);
      setConfirmAction(null);
      return;
    }

    const projected = worksheet.payload
      ? projectWorksheetLines(worksheet.payload.lines, drafts, orderType, "readonly")
      : [];
    if (isSpFinalStep && poNumbersTooLong(projected)) {
      setActionError(`PO# can be at most ${SAP_LINE_PO_NUMBER_MAX} characters.`);
      setConfirmAction(null);
      return;
    }
    const lineAdjustments = isSpFinalStep ? approvalAdjustments(lines, projected) : undefined;
    const reviewSnapshot =
      isSpFinalStep && worksheet.payload
        ? buildOrderReviewSnapshot(
            worksheet.payload.summary,
            worksheetOrderTotals(projected, { includeApproved: true }),
          )
        : undefined;

    onApprove({
      comment: comment || undefined,
      lineAdjustments,
      deliveryDueDate: isSpFinalStep && deliveryDueDate ? deliveryDueDate : undefined,
      expectedUpdatedAt: toIso(updatedAt),
      reviewSnapshot,
      sourceWarehouseId: isSpFinalStep && sourceWarehouseId ? sourceWarehouseId : undefined,
      customerRefNo: isSpFinalStep ? customerRefNoInput.trim() || null : undefined,
    });
  }

  function handleApprove() {
    if (isSpFinalStep) {
      const projected = worksheet.payload
        ? projectWorksheetLines(worksheet.payload.lines, drafts, orderType, "readonly")
        : [];
      if (poNumbersTooLong(projected)) {
        setActionError(`PO# can be at most ${SAP_LINE_PO_NUMBER_MAX} characters.`);
        return;
      }
    }
    setActionError(null);
    setConfirmAction("approve");
  }

  function submitReject() {
    setActionError(null);
    onReject(comment.trim());
  }

  function handleReject() {
    if (!comment.trim()) {
      setActionError(
        isSpFinalStep
          ? "Please add a comment before cancelling the request."
          : "Please add a rejection comment before rejecting.",
      );
      return;
    }
    setConfirmAction("reject");
  }

  function handleConfirmAction() {
    if (confirmAction === "approve") submitApprove();
    if (confirmAction === "reject") submitReject();
    setConfirmAction(null);
  }

  function updateDraft(modelId: string, patch: Partial<WorksheetDraftInput>) {
    setDrafts((prev) => ({
      ...prev,
      [modelId]: {
        ...EMPTY_WORKSHEET_DRAFT,
        ...prev[modelId],
        ...patch,
      },
    }));
  }

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="flex max-h-[calc(100svh-1rem)] w-[calc(100%-1rem)] max-w-90rem flex-col gap-0 overflow-hidden p-0 sm:max-w-[90rem] sm:p-0">
          <DialogHeader className="shrink-0 border-b px-4 py-4 sm:px-6">
            <DialogTitle>Review order {orderNumber}</DialogTitle>
            <DialogDescription className="max-w-3xl">
              {isSpFinalStep
                ? "Supply Planning approves the request or cancels it. Approval opens a delivery and does not move stock."
                : "Manual requests go to Supply Planning. Team Leaders may optionally edit before Supply Planning decides. Auto-replenish still needs Team Leader, then Supply Planning."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto xl:flex-row xl:overflow-hidden">
            <aside className="flex w-full shrink-0 flex-col gap-4 border-b px-4 py-4 sm:px-6 xl:w-80 xl:overflow-y-auto xl:border-b-0 xl:border-r xl:px-5">
              {isSpFinalStep ? (
                <SupplyPlanningRail
                  orderNumber={orderNumber}
                  createdAt={createdAt}
                  orderType={orderType}
                  branchName={branchName}
                  brands={reviewBrands}
                  brandId={brandId}
                  onBrandIdChange={setBrandId}
                  brandLocked={orderBrandId !== null}
                  frequencyCode={worksheet.payload?.deliveryFrequencyCode ?? null}
                  sourceWarehouse={
                    <RailField
                      label="Source warehouse"
                      htmlFor="review-source-warehouse"
                      hint={
                        sourceWarehouses.error ? (
                          <span className="text-destructive">{sourceWarehouses.error}</span>
                        ) : warehouseStock.status === "UNREADABLE" ? (
                          <span className="text-destructive">
                            SAP stock for this warehouse could not be read. Check it in SAP before
                            approving.
                          </span>
                        ) : (
                          "Defaults to the branch's warehouse in master data."
                        )
                      }
                    >
                      <SearchableSelect
                        id="review-source-warehouse"
                        ariaLabel="Source warehouse"
                        className="w-full"
                        popoverClassName="z-[100]"
                        options={sourceWarehouses.options.map((warehouse) =>
                          sourceWarehouseOption(warehouse, sourceWarehouses.branchDefaultId),
                        )}
                        value={sourceWarehouseId}
                        onChange={(id) => setSourceWarehouseChoice(id)}
                        disabled={pending || sourceWarehouses.loading || sourceWarehouses.options.length === 0}
                        placeholder={sourceWarehouses.loading ? "Loading…" : "Branch default"}
                        searchPlaceholder="Search warehouses…"
                        emptyMessage="No warehouses."
                      />
                    </RailField>
                  }
                />
              ) : (
                <>
                  <dl className="grid grid-cols-[4.75rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-sm">
                    <dt className="text-muted-foreground">Type</dt>
                    <dd className="min-w-0 break-words">
                      {BRANCH_ORDER_TYPE_LABELS[orderType] ?? orderType}
                    </dd>
                    <dt className="text-muted-foreground">Branch</dt>
                    <dd className="min-w-0 break-words">{branchName}</dd>
                    <dt className="text-muted-foreground">Status</dt>
                    <dd className="min-w-0">
                      <OrderStatusBadge status={status} />
                    </dd>
                    {currentApprover ? (
                      <>
                        <dt className="text-muted-foreground">Approver</dt>
                        <dd className="min-w-0 break-words">{currentApprover}</dd>
                      </>
                    ) : null}
                  </dl>
                  {afterApprove ? (
                    <p className="text-sm leading-relaxed text-muted-foreground">{afterApprove}</p>
                  ) : null}
                </>
              )}
              <div className="space-y-1.5 text-sm">
                <p className="font-medium">Attachments</p>
                <div>
                  <OrderAttachmentReview orderId={orderId} paths={attachments} />
                </div>
              </div>
              {isSpFinalStep ? (
                <div className="space-y-1.5">
                  <Label htmlFor="delivery-due">Delivery date (optional)</Label>
                  <Input
                    id="delivery-due"
                    type="date"
                    value={deliveryDueDate}
                    aria-describedby="delivery-due-hint"
                    onChange={(event) => setDeliveryDueDate(event.target.value)}
                  />
                  <p id="delivery-due-hint" className="text-xs leading-relaxed text-muted-foreground">
                    Sent to SAP as the Delivery Date on a Sales Order, or the Due Date on a transfer
                    request. If blank, a Sales Order uses today.
                  </p>
                  {deliveryDueWarning ? (
                    <p className="text-xs text-amber-600 dark:text-amber-500">{deliveryDueWarning}</p>
                  ) : null}
                </div>
              ) : null}
              {isSpFinalStep ? (
                <div className="space-y-1.5">
                  <Label htmlFor="customer-ref-no">Customer ref. no. (optional)</Label>
                  <Input
                    id="customer-ref-no"
                    value={customerRefNoInput}
                    maxLength={SAP_CUSTOMER_REF_NO_MAX}
                    disabled={pending}
                    aria-describedby="customer-ref-no-hint"
                    onChange={(event) => setCustomerRefNoInput(event.target.value)}
                  />
                  <p id="customer-ref-no-hint" className="text-xs leading-relaxed text-muted-foreground">
                    Sent to SAP on Sales Orders. Transfer requests do not have this field.
                  </p>
                </div>
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor="order-comment">Overall comment (optional)</Label>
                <Textarea
                  id="order-comment"
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  rows={4}
                  className="min-h-24"
                />
                <p className="text-xs leading-relaxed text-muted-foreground">
                  This comment stays on the order. Supply Planning enters line remarks in the SP
                  remarks column.
                </p>
                {actionError ? <p className="text-xs text-destructive">{actionError}</p> : null}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="order-review-history">Approval history</Label>
                <OrderApprovalTimeline
                  id="order-review-history"
                  orderType={orderType}
                  levels={approvalLevels}
                  edits={edits}
                />
              </div>
            </aside>
            <div className="flex min-h-[24rem] min-w-0 flex-1 flex-col gap-3 px-4 py-3 sm:px-6 xl:min-h-0 xl:overflow-hidden">
              {isSpFinalStep ? (
                <SupplyPlanningFigures
                  figures={planningFigures}
                  inventoryAsOf={worksheet.payload?.summary.inventoryAsOf ?? null}
                  loading={worksheet.loading}
                />
              ) : null}
              <OrderWorksheet
                lines={isSpFinalStep ? (worksheet.payload?.lines ?? []) : orderSheetLines}
                brands={worksheet.payload?.brands ?? []}
                drafts={drafts}
                mode="review"
                orderType={orderType}
                loading={worksheet.loading}
                error={worksheet.error}
                summary={worksheet.payload?.summary ?? null}
                summaryMode="current"
                hideSummary={isSpFinalStep}
                columnSet={isSpFinalStep ? "supply-planning" : "default"}
                brandId={isSpFinalStep ? brandId : undefined}
                brandSalesQty={isSpFinalStep ? brandSalesQty : undefined}
                showApprovedQty={isSpFinalStep}
                approvedQtyEditable={isSpFinalStep}
                showSpRemarks={isSpFinalStep}
                spRemarksEditable={isSpFinalStep}
                warehouseQtyState={
                  !checksStock || warehouseStock.status === "NOT_CONFIGURED"
                    ? undefined
                    : stockLoading
                      ? "loading"
                      : "ready"
                }
                onApprovedQtyChange={(modelId, quantity) =>
                  updateDraft(modelId, {
                    approvedQty: Number.isFinite(quantity) ? Math.floor(quantity) : null,
                  })
                }
                onSpRemarksChange={(modelId, spRemarks) => updateDraft(modelId, { spRemarks })}
                onPoNumberChange={(modelId, poNumber) => updateDraft(modelId, { poNumber })}
                onSpecialInstructionsChange={(modelId, specialInstructions) =>
                  updateDraft(modelId, { specialInstructions })
                }
              />
            </div>
          </div>
          <DialogFooter className="shrink-0 gap-2 border-t px-4 py-4 sm:justify-end sm:px-6">
            <Button variant="outline" disabled={pending} onClick={handleReject}>
              {isSpFinalStep ? "Cancel request" : "Reject"}
            </Button>
            <Button disabled={pending || stockLoading} onClick={handleApprove}>
              {pending
                ? "Saving…"
                : isSpFinalStep
                  ? "Approve"
                  : status === "pending_ps"
                    ? "Submit"
                    : "Approve"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={confirmAction !== null}
        onOpenChange={(nextOpen) => !nextOpen && setConfirmAction(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmAction === "approve"
                ? "Approve this order?"
                : isSpFinalStep
                  ? "Cancel this order request?"
                  : "Reject this order?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmAction === "approve"
                ? isSpFinalStep
                  ? "Approval opens a delivery for logistics. Warehouse and branch stock stay unchanged."
                  : "This sends the request to the next reviewer."
                : isSpFinalStep
                  ? "Supply Planning cancels the request. No delivery is created."
                  : "This rejects the order request."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={handleConfirmAction}
              className={
                confirmAction === "reject"
                  ? "bg-destructive text-white hover:bg-destructive/90"
                  : undefined
              }
            >
              {confirmAction === "approve"
                ? "Confirm approve"
                : isSpFinalStep
                  ? "Confirm cancel"
                  : "Confirm reject"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/**
 * What Supply Planning approves: every order line (0 drops it) plus any model approved
 * without a request. Rows with no request and no approval are left out.
 */
function poNumbersTooLong(projected: readonly { poNumber: string }[]): boolean {
  return projected.some((row) => row.poNumber.trim().length > SAP_LINE_PO_NUMBER_MAX);
}

function approvalAdjustments(
  orderLines: readonly OrderWorkflowLine[],
  projected: readonly {
    modelId: string;
    approvedQty: number | null;
    spRemarks: string;
    poNumber: string;
    specialInstructions: string;
  }[],
): OrderWorkflowLineAdjustment[] {
  const detailByModel = new Map(orderLines.map((line) => [line.modelId, line.detailId]));
  const adjustments: OrderWorkflowLineAdjustment[] = [];
  for (const row of projected) {
    const detailId = detailByModel.get(row.modelId);
    const approvedQty = row.approvedQty ?? 0;
    const spRemarks = row.spRemarks.trim() ? row.spRemarks.trim() : null;
    const poNumber = linePoNumberOrNull(row.poNumber);
    const specialInstructions = row.specialInstructions.trim() || null;
    const change = { approvedQty, spRemarks, poNumber, specialInstructions };
    if (detailId) adjustments.push({ detailId, ...change });
    else if (approvedQty > 0) adjustments.push({ modelId: row.modelId, ...change });
  }
  return adjustments;
}
