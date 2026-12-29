"use client";

import type { BranchOrderStatus, BranchOrderType } from "@prisma/client";
import Link from "next/link";
import { useId, useMemo, useState, type ReactNode } from "react";

import {
  DocumentDetailBand,
  LogisticsHistoryBody,
  type LogisticsActivity,
} from "@/app/(app)/logistics/_components/logistics-detail-ui";
import { OrderAttachmentReview } from "@/app/(app)/orders/_components/order-attachment-review";
import { OrderHistoryLinesTable } from "@/app/(app)/orders/_components/order-history-lines-table";
import { OrderHistoryTracker } from "@/app/(app)/orders/_components/order-history-tracker";
import { OrderReviewLayout } from "@/app/(app)/orders/_components/order-review-layout";
import { useOrderWorksheet } from "@/app/(app)/orders/_components/use-order-worksheet";
import {
  RecordFieldGrid,
  RecordReadout,
  RecordSection,
  RecordSheet,
} from "@/components/record-section";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { OrderStatusBadge } from "@/features/orders/components/order-status-badge";
import {
  BRANCH_ORDER_STATUS_LABELS,
  BRANCH_ORDER_TYPE_LABELS,
} from "@/features/orders/constants/order-status";
import { getCurrentApproverLabel } from "@/features/orders/constants/order-workflow";
import {
  worksheetSummaryMode,
  type OrderReviewSnapshot,
} from "@/features/orders/lib/order-review-snapshot";
import { worksheetOrderTotals } from "@/features/orders/lib/order-worksheet-filters";
import { formatWorksheetCbm, worksheetLineCbm } from "@/features/orders/lib/order-worksheet-metrics";
import type { OrderTrackerNode } from "@/features/orders/lib/order-history-tracker";
import type { ApprovalTimelineSource } from "@/features/orders/lib/order-approval-timeline";
import type { OrderEditEvent } from "@/features/orders/lib/order-edit-history";
import {
  snapshotPlanningFigures,
  type OrderCreationSnapshot,
} from "@/features/orders/lib/order-creation-snapshot";
import type { OrderSapDocumentFields } from "@/features/orders/constants/order-sap-doc-type";
import type {
  OrderWorksheetLine,
  OrderWorksheetSummary,
} from "@/features/orders/types/order-analytics";
import { formatPeso } from "@/utils/format-currency";

export interface OrderRecordLine {
  id: string;
  modelId: string;
  skuCode: string;
  name: string;
  quantity: number;
  amount: number | null;
  unitCbm: number | null;
  note: string | null;
  spNote: string | null;
  /** Purchase order number for this model. Null when there is none. */
  poNumber?: string | null;
  /** Supply Planning text for the SAP row Special Instructions. */
  specialInstructions?: string | null;
  /** Supply Planning's approved qty. Null until the order is approved. */
  approvedQty?: number | null;
  /** On the branch planogram now. Omitted when unknown. */
  onPlanogram?: boolean;
}

/** Data for the read-only Review layout toggle. Pages without it show the record only. */
export interface OrderRecordReviewLayout {
  createdAt: string;
  approvalLevels: readonly ApprovalTimelineSource[];
  edits: readonly OrderEditEvent[];
  creationSnapshot: OrderCreationSnapshot | null;
}

export interface OrderOpenDeliveryLink {
  href: string;
  label: string;
}

interface OrderFigure {
  label: string;
  value: string;
  hint: string | null;
}

/** Read-only open page. Approval actions stay on Review. */
export function OrderRecordPage({
  backHref,
  backLabel,
  context,
  orderId,
  orderNumber,
  orderType,
  status,
  branchId,
  dealerName,
  branchName,
  paymentLabel,
  sapDocument,
  createdByName,
  notes,
  customerRefNo = null,
  attachments,
  deliveryDueLabel = null,
  reviewSnapshot,
  steps,
  lines,
  history,
  delivery = null,
  actions = null,
  reviewLayout = null,
}: {
  backHref: string;
  backLabel: string;
  context: string;
  orderId: string;
  orderNumber: string;
  orderType: BranchOrderType;
  status: BranchOrderStatus;
  branchId: string;
  dealerName: string | null;
  branchName: string;
  paymentLabel: string | null;
  sapDocument: OrderSapDocumentFields;
  createdByName: string;
  notes: string | null;
  /** SAP Customer Ref. No. entered at approval. */
  customerRefNo?: string | null;
  attachments: string[];
  deliveryDueLabel?: string | null;
  reviewSnapshot: unknown;
  steps: OrderTrackerNode[];
  lines: OrderRecordLine[];
  history: LogisticsActivity[];
  delivery?: OrderOpenDeliveryLink | null;
  /** Header buttons, e.g. Supply Planning's Cancel on an approved order. */
  actions?: ReactNode;
  reviewLayout?: OrderRecordReviewLayout | null;
}) {
  const reviewToggleId = useId();
  // An approved order opens on the review sheet. The switch still reaches Progress and the short record.
  const [showReviewLayout, setShowReviewLayout] = useState(
    status === "approved" && reviewLayout != null,
  );
  const modelIds = useMemo(() => lines.map((line) => line.modelId), [lines]);
  const worksheet = useOrderWorksheet({
    enabled: branchId.length > 0,
    branchId,
    orderType,
    existingModelIds: modelIds,
    excludeOrderId: orderId,
  });
  const sheetByModel = useMemo(() => {
    const map = new Map<string, OrderWorksheetLine>();
    for (const line of worksheet.payload?.lines ?? []) map.set(line.modelId, line);
    return map;
  }, [worksheet.payload]);
  const creationSnapshot = reviewLayout?.creationSnapshot ?? null;
  const showApproval = status === "approved";
  const savedByModel = useMemo(() => {
    const map = new Map<string, OrderCreationSnapshot["lines"][number]>();
    for (const line of creationSnapshot?.lines ?? []) map.set(line.modelId, line);
    return map;
  }, [creationSnapshot]);
  const tableLines = useMemo(
    () =>
      lines.map((line) => {
        const saved = savedByModel.get(line.modelId);
        const approvedQty = line.approvedQty ?? null;
        return {
          id: line.id,
          skuCode: line.skuCode,
          name: line.name,
          quantity: line.quantity,
          amount: line.amount,
          // Saved at creation when the order has it; otherwise the planogram today.
          onPlanogram: saved ? saved.onPlanogram : line.onPlanogram,
          approvedQty: showApproval ? approvedQty : null,
          approvedAmount:
            showApproval && approvedQty != null && saved
              ? approvedQty * (Number.isFinite(saved.srp) ? saved.srp : 0)
              : null,
        };
      }),
    [lines, savedByModel, showApproval],
  );
  const figures = orderFigures({
    status,
    reviewSnapshot,
    summary: worksheet.payload?.summary ?? null,
    lines,
    sheetByModel,
    creationSnapshot,
  });
  const nextApprover = getCurrentApproverLabel(status, orderType).trim() || "—";
  const note = notes?.trim() ?? "";
  const deliveryLabel = delivery?.label.trim();

  return (
    <div className="space-y-6">
      <DocumentDetailBand
        backHref={backHref}
        backLabel={backLabel}
        title={orderNumber}
        statusLine={`${context} · ${BRANCH_ORDER_STATUS_LABELS[status]}`}
        actions={
          reviewLayout ? (
            <>
              <div className="flex h-9 items-center gap-2 rounded-full bg-sidebar-accent px-3.5">
                <Switch
                  id={reviewToggleId}
                  checked={showReviewLayout}
                  onCheckedChange={setShowReviewLayout}
                  className="data-[state=unchecked]:bg-white/25"
                />
                <Label
                  htmlFor={reviewToggleId}
                  className="cursor-pointer text-sm font-medium text-sidebar-foreground"
                >
                  Review layout
                </Label>
              </div>
              {actions}
            </>
          ) : (
            actions
          )
        }
      />

      {reviewLayout && showReviewLayout ? (
        <OrderReviewLayout
          orderNumber={orderNumber}
          orderType={orderType}
          branchName={branchName}
          createdAt={reviewLayout.createdAt}
          deliveryDueLabel={deliveryDueLabel}
          customerRefNo={customerRefNo}
          approvalLevels={reviewLayout.approvalLevels}
          edits={reviewLayout.edits}
          lines={lines}
          snapshot={reviewLayout.creationSnapshot}
          worksheet={worksheet}
        />
      ) : (
        <RecordSheet>
          <RecordSection title="Progress">
            <OrderHistoryTracker items={[...steps]} />
          </RecordSection>
          <RecordSection
            title="Order"
            description="Dealer, branch, payment, and approval for this order."
            divided
          >
            <RecordFieldGrid>
              <RecordReadout label="Type" value={BRANCH_ORDER_TYPE_LABELS[orderType]} />
              <RecordReadout label="Branch" value={branchName || "—"} />
              {dealerName ? <RecordReadout label="Dealer" value={dealerName} /> : null}
              <RecordReadout label="Status" value={<OrderStatusBadge status={status} />} />
              {paymentLabel ? (
                <RecordReadout label="Mode of payment" value={paymentLabel} />
              ) : null}
              <RecordReadout label="SAP document" value={sapDocument.type} />
              <RecordReadout
                label={sapDocument.numberLabel}
                value={<span className="font-mono tabular-nums">{sapDocument.number}</span>}
              />
              <RecordReadout label="Created by" value={createdByName || "—"} />
              <RecordReadout label="Next approver" value={nextApprover} />
              {deliveryDueLabel ? (
                <RecordReadout label="Delivery date" value={deliveryDueLabel} />
              ) : null}
              {customerRefNo ? (
                <RecordReadout label="Customer ref. no." value={customerRefNo} />
              ) : null}
              <RecordReadout
                label="Order notes"
                wide
                multiline
                value={note || "No order notes."}
              />
              <RecordReadout
                label="Attachments"
                wide
                value={<OrderAttachmentReview orderId={orderId} paths={attachments} />}
              />
              {figures.map((figure) => (
                <RecordReadout
                  key={figure.label}
                  label={figure.label}
                  value={figure.value}
                  hint={figure.hint}
                />
              ))}
            </RecordFieldGrid>
            {worksheet.loading && figures.length === 0 ? (
              <p className="text-sm text-muted-foreground">Loading stock and request totals…</p>
            ) : null}
            {worksheet.error && figures.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Stock and request totals are unavailable right now.
              </p>
            ) : null}
            {delivery && deliveryLabel ? (
              <p className="text-sm">
                <Link
                  href={delivery.href}
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  {deliveryLabel}
                </Link>
              </p>
            ) : null}
          </RecordSection>
          <RecordSection
            title="Models"
            description="Models and quantities on this order."
            divided
          >
            <OrderHistoryLinesTable lines={tableLines} showApproval={showApproval} />
          </RecordSection>
          <RecordSection title="Approval history" divided>
            <LogisticsHistoryBody groupByLabel={false} items={history} />
          </RecordSection>
        </RecordSheet>
      )}
    </div>
  );
}

function orderFigures(input: {
  status: BranchOrderStatus;
  reviewSnapshot: unknown;
  summary: OrderWorksheetSummary | null;
  lines: readonly OrderRecordLine[];
  sheetByModel: ReadonlyMap<string, OrderWorksheetLine>;
  creationSnapshot: OrderCreationSnapshot | null;
}): OrderFigure[] {
  const choice = worksheetSummaryMode(input.status, input.reviewSnapshot);
  const approval = approvalRecordFigures(input.status, input.creationSnapshot, input.lines);
  if (choice.mode === "snapshot" && choice.snapshot) {
    return mergeApprovalFigures(approval, snapshotFigures(choice.snapshot));
  }

  const priced = pricedTotals(input.lines, input.sheetByModel);
  const figures: OrderFigure[] = [];
  if (choice.mode === "current" && input.summary) {
    const dii = formatDiiFigure(
      input.summary.computedDii,
      input.summary.diiUnavailableReason,
      input.summary.salesUnavailable,
    );
    figures.push({ label: "Computed DII", value: dii.value, hint: dii.hint });
    figures.push({
      label: "Stock value",
      value: formatPeso(input.summary.inventoryAmount),
      hint: null,
    });
  }
  if (priced.requested != null) {
    figures.push({ label: "Requested", value: formatPeso(priced.requested), hint: null });
  }
  if (priced.cbm != null) {
    figures.push({ label: "Total CBM", value: formatWorksheetCbm(priced.cbm), hint: null });
  }
  return mergeApprovalFigures(approval, figures);
}

/** Inventory, approved order, and total from the saved copy. Empty unless the order is approved and a copy exists. */
function approvalRecordFigures(
  status: BranchOrderStatus,
  snapshot: OrderCreationSnapshot | null,
  lines: readonly OrderRecordLine[],
): OrderFigure[] {
  if (status !== "approved" || !snapshot) return [];
  const saved = new Map(snapshot.lines.map((line) => [line.modelId, line]));
  const rows = [];
  for (const line of lines) {
    const savedLine = saved.get(line.modelId);
    if (!savedLine || line.approvedQty == null) continue;
    rows.push({
      brandId: savedLine.brandId,
      srp: savedLine.srp,
      cbm: line.unitCbm ?? 0,
      requestedQty: line.quantity,
      approvedQty: line.approvedQty,
    });
  }
  const planning = snapshotPlanningFigures({ snapshot, rows, brandId: "" });
  const hint = snapshot.approvalRecord
    ? "From Supply Planning's approval"
    : "From when this order was saved";
  return [
    { label: "Inventory amount", value: formatPeso(planning.inventoryAmount), hint },
    {
      label: "Approved order amount",
      value: formatPeso(planning.approvedOrderAmount),
      hint: null,
    },
    {
      label: "Total inventory amount",
      value: formatPeso(planning.totalInventoryAmount),
      hint: null,
    },
  ];
}

/** Puts the three approval amounts first and drops the live stock figure so it is not shown twice. */
function mergeApprovalFigures(approval: OrderFigure[], figures: OrderFigure[]): OrderFigure[] {
  if (approval.length === 0) return figures;
  return [...approval, ...figures.filter((figure) => figure.label !== "Stock value")];
}

function snapshotFigures(snapshot: OrderReviewSnapshot): OrderFigure[] {
  const dii = formatDiiFigure(
    snapshot.computedDii,
    snapshot.diiUnavailableReason,
    snapshot.salesUnavailable,
  );
  return [
    { label: "Computed DII", value: dii.value, hint: dii.hint },
    { label: "Stock value", value: formatPeso(snapshot.inventoryAmount), hint: null },
    { label: "Requested", value: formatPeso(snapshot.requestedAmount), hint: null },
    { label: "Total CBM", value: formatWorksheetCbm(snapshot.requestedCbm), hint: null },
  ];
}

function pricedTotals(
  lines: readonly OrderRecordLine[],
  sheetByModel: ReadonlyMap<string, OrderWorksheetLine>,
): { requested: number | null; cbm: number | null } {
  if (lines.length === 0) return { requested: null, cbm: null };
  const fromSheet = sheetTotals(lines, sheetByModel);
  if (fromSheet) return fromSheet;
  const requested = lines.every((line) => line.amount != null)
    ? lines.reduce((sum, line) => sum + (line.amount ?? 0), 0)
    : null;
  const cbm = lines.every((line) => line.unitCbm != null)
    ? lines.reduce((sum, line) => sum + worksheetLineCbm(line.quantity, line.unitCbm ?? 0), 0)
    : null;
  return { requested, cbm };
}

function sheetTotals(
  lines: readonly OrderRecordLine[],
  sheetByModel: ReadonlyMap<string, OrderWorksheetLine>,
): { requested: number; cbm: number } | null {
  const priced = [];
  for (const line of lines) {
    const sheet = sheetByModel.get(line.modelId);
    if (!sheet) return null;
    priced.push({
      requestedQty: line.quantity,
      approvedQty: null,
      srp: sheet.srp,
      cbm: sheet.cbm,
    });
  }
  const totals = worksheetOrderTotals(priced);
  return { requested: totals.requestedAmount, cbm: totals.requestedCbm };
}

function formatDiiFigure(
  computed: number | null,
  reason: string | null,
  salesUnavailable: boolean,
): { value: string; hint: string | null } {
  if (salesUnavailable) {
    return { value: "N/A", hint: "Sales are unavailable for this period." };
  }
  if (computed == null || !Number.isFinite(computed)) {
    return { value: "N/A", hint: reason };
  }
  return { value: computed.toFixed(1), hint: null };
}
