"use client";

import type { BranchOrderType } from "@prisma/client";
import { useMemo, useState } from "react";

import { OrderApprovalTimeline } from "@/app/(app)/orders/_components/order-approval-timeline";
import type { OrderEditEvent } from "@/features/orders/lib/order-edit-history";
import type { OrderRecordLine } from "@/app/(app)/orders/_components/order-history-sections";
import {
  OrderWorksheet,
  SupplyPlanningFigures,
} from "@/app/(app)/orders/_components/order-worksheet";
import {
  formatRequestAt,
  RailFact,
  defaultReviewBrandId,
  reviewBrandOptions,
  SupplyPlanningRail,
} from "@/app/(app)/orders/_components/supply-planning-rail";
import type { ApprovalTimelineSource } from "@/features/orders/lib/order-approval-timeline";
import {
  snapshotBrandSalesQty,
  snapshotPlanningFigures,
  worksheetLineFromSnapshot,
  type OrderCreationSnapshot,
} from "@/features/orders/lib/order-creation-snapshot";
import {
  worksheetBrandSalesQty,
  worksheetFiguresForBrand,
} from "@/features/orders/lib/order-worksheet";
import {
  draftsForOrderLines,
  projectWorksheetLines,
  type ProjectedWorksheetLine,
} from "@/features/orders/lib/order-worksheet-rows";
import type {
  OrderWorksheetLine,
  OrderWorksheetPayload,
} from "@/features/orders/types/order-analytics";

export interface OrderReviewLayoutWorksheet {
  payload: OrderWorksheetPayload | null;
  loading: boolean;
  error: string | null;
}

interface SheetLines {
  lines: OrderWorksheetLine[];
  /** Order lines with no saved copy, shown with current figures. */
  liveCount: number;
}

/**
 * Read-only Supply Planning review layout for Order History. An approval record shows the
 * figures from Supply Planning's approval. Older copies stay as saved when each line joined
 * the order. Lines without a saved copy fall back to the current worksheet. Quantities,
 * remarks and approvals come from the order lines.
 */
export function OrderReviewLayout({
  orderNumber,
  orderType,
  branchName,
  createdAt,
  deliveryDueLabel,
  customerRefNo,
  approvalLevels,
  edits,
  lines,
  snapshot,
  worksheet,
}: {
  orderNumber: string;
  orderType: BranchOrderType;
  branchName: string;
  createdAt: string | null;
  deliveryDueLabel: string | null;
  customerRefNo: string | null;
  approvalLevels: readonly ApprovalTimelineSource[];
  edits: readonly OrderEditEvent[];
  lines: readonly OrderRecordLine[];
  snapshot: OrderCreationSnapshot | null;
  worksheet: OrderReviewLayoutWorksheet;
}) {
  // null = untouched: follow the order's only brand. "" = the user chose All brands.
  const [brandChoice, setBrandChoice] = useState<string | null>(null);
  // Before Supply Planning decides, no line has an approved qty: hide it rather than
  // showing the request as approved.
  const hasApproval = lines.some((line) => line.approvedQty != null);
  const orderSources = useMemo(
    () =>
      lines.map((line) => ({
        modelId: line.modelId,
        quantity: line.quantity,
        remarks: line.note,
        spRemarks: line.spNote,
        poNumber: line.poNumber,
        specialInstructions: line.specialInstructions,
        approvedQty: line.approvedQty ?? null,
      })),
    [lines],
  );
  const sheet = useMemo(
    () => sheetLines(lines, snapshot, worksheet.payload),
    [lines, snapshot, worksheet.payload],
  );
  const drafts = useMemo(
    () => draftsForOrderLines(sheet.lines, orderSources),
    [orderSources, sheet.lines],
  );
  const brands = useMemo(() => reviewBrandOptions([], sheet.lines), [sheet.lines]);
  const brandId = brandChoice ?? defaultReviewBrandId(sheet.lines);
  const setBrandId = setBrandChoice;
  const brandSalesQty = useMemo(
    () =>
      snapshot
        ? snapshotBrandSalesQty(snapshot)
        : worksheetBrandSalesQty(worksheet.payload?.lines ?? []),
    [snapshot, worksheet.payload],
  );
  const figures = useMemo(() => {
    if (snapshot) {
      const rows = decidedRows(
        projectWorksheetLines(sheet.lines, drafts, orderType, "readonly"),
        hasApproval,
      );
      return snapshotPlanningFigures({ snapshot, rows, brandId });
    }
    const payload = worksheet.payload;
    if (!payload) return null;
    // Stock value and DII cover every model at the branch, as the Review modal does.
    const liveDrafts = draftsForOrderLines(payload.lines, orderSources);
    return worksheetFiguresForBrand({
      lines: decidedRows(
        projectWorksheetLines(payload.lines, liveDrafts, orderType, "readonly"),
        hasApproval,
      ),
      brandId,
      brandQuotas: payload.brandQuotas,
      daysElapsed: payload.summary.daysElapsed,
    });
  }, [brandId, drafts, hasApproval, orderSources, orderType, sheet.lines, snapshot, worksheet.payload]);

  const waitingForLive = sheet.liveCount > 0 || !snapshot;
  const loading = waitingForLive && worksheet.loading;
  const error = waitingForLive ? worksheet.error : null;

  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="flex flex-col xl:flex-row">
        <aside className="flex w-full shrink-0 flex-col gap-4 border-b px-4 py-4 sm:px-6 xl:w-80 xl:border-b-0 xl:border-r xl:px-5">
          <SupplyPlanningRail
            orderNumber={orderNumber}
            createdAt={createdAt}
            orderType={orderType}
            branchName={branchName}
            brands={brands}
            brandId={brandId}
            onBrandIdChange={setBrandId}
            frequencyCode={
              snapshot ? snapshot.deliveryFrequencyCode : (worksheet.payload?.deliveryFrequencyCode ?? null)
            }
          />
          <RailFact label="Delivery date">{deliveryDueLabel ?? "—"}</RailFact>
          <RailFact label="Customer ref. no.">{customerRefNo ?? "—"}</RailFact>
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">Approval history</p>
            <OrderApprovalTimeline
              id="order-record-review-history-list"
              orderType={orderType}
              levels={approvalLevels}
              edits={edits}
            />
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col gap-3 px-4 py-3 sm:px-6">
          <p className="text-sm text-muted-foreground">{figuresNotice(snapshot, sheet.liveCount)}</p>
          <SupplyPlanningFigures
            figures={figures}
            inventoryAsOf={snapshot?.inventoryAsOf ?? worksheet.payload?.summary.inventoryAsOf ?? null}
            loading={loading}
          />
          <OrderWorksheet
            lines={sheet.lines}
            brands={[]}
            drafts={drafts}
            mode="view"
            orderType={orderType}
            loading={loading}
            error={error}
            summary={null}
            summaryMode="current"
            hideSummary
            columnSet="supply-planning"
            brandId={brandId}
            brandSalesQty={brandSalesQty}
            showApprovedQty={hasApproval}
            showApprovedAmount={hasApproval}
            approvedQtyEditable={false}
            showSpRemarks
            spRemarksEditable={false}
          />
        </div>
      </div>
    </section>
  );
}

/** Saved line when there is one, else the current worksheet line once it loads. */
function sheetLines(
  orderLines: readonly OrderRecordLine[],
  snapshot: OrderCreationSnapshot | null,
  payload: OrderWorksheetPayload | null,
): SheetLines {
  const saved = new Map(snapshot?.lines.map((line) => [line.modelId, line]) ?? []);
  const live = new Map(payload?.lines.map((line) => [line.modelId, line]) ?? []);
  const lines: OrderWorksheetLine[] = [];
  let liveCount = 0;
  for (const orderLine of orderLines) {
    const savedLine = saved.get(orderLine.modelId);
    if (savedLine) {
      lines.push(worksheetLineFromSnapshot(savedLine, orderLine.unitCbm));
      continue;
    }
    liveCount += 1;
    const liveLine = live.get(orderLine.modelId);
    if (liveLine) lines.push(liveLine);
  }
  return { lines, liveCount };
}

/** Clears the request-as-approved fallback until Supply Planning has decided. */
function decidedRows(
  rows: ProjectedWorksheetLine[],
  hasApproval: boolean,
): ProjectedWorksheetLine[] {
  return hasApproval ? rows : rows.map((row) => ({ ...row, approvedQty: null }));
}

function figuresNotice(snapshot: OrderCreationSnapshot | null, liveCount: number): string {
  if (!snapshot) {
    return "This order was saved before review figures were kept, so stock, sales, prices and quota below are current figures.";
  }
  const when = formatRequestAt(snapshot.capturedAt);
  // Orders approved before the approval record existed keep the copy they have.
  // This note must keep saying those figures are from when they were saved.
  const saved = snapshot.approvalRecord
    ? `Stock, sales, prices, and suggestions from Supply Planning's approval on ${when}. CBM uses each model's current CBM.`
    : `Stock, sales, prices, suggestions and quota as saved on ${when}. CBM uses each model's current CBM.`;
  if (liveCount === 0) return saved;
  const lineWord = liveCount === 1 ? "line has" : "lines have";
  return `${saved} ${liveCount} ${lineWord} no saved copy and show${liveCount === 1 ? "s" : ""} current figures.`;
}
