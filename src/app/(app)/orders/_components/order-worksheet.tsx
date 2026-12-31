"use client";

import { useTable } from "@tanstack/react-table";
import type { BranchOrderType } from "@prisma/client";
import { CircleHelp, Trash2 } from "lucide-react";
import {
  createContext,
  Fragment,
  useContext,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { InventoryStatusChips } from "@/app/(app)/orders/_components/inventory-status-chips";
import { WorksheetModelLabel } from "@/app/(app)/orders/_components/worksheet-model-label";
import { TablePagination } from "@/components/data-table/table-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  APPROVED_BEFORE_REVIEW_RECORD,
  type OrderReviewSnapshot,
} from "@/features/orders/lib/order-review-snapshot";
import {
  EMPTY_WORKSHEET_LINE_FILTER,
  paginateWorksheetLines,
  planogramBrandOptions,
  requestedLinesFirst,
  visibleWorksheetLines,
  WORKSHEET_PAGE_SIZE,
  worksheetLineTag,
  worksheetOrderTotals,
  worksheetRequestedFooter,
  worksheetTotalsLabel,
  type WorksheetLineFilter,
  type WorksheetLineTag,
  type WorksheetRequestedSections,
} from "@/features/orders/lib/order-worksheet-filters";
import {
  projectWorksheetLines,
  type ProjectedWorksheetLine,
  type WorksheetDraftInput,
} from "@/features/orders/lib/order-worksheet-rows";
import {
  worksheetBrandSalesQty,
  worksheetModelRate,
  type WorksheetPlanningFigures,
} from "@/features/orders/lib/order-worksheet";
import {
  formatWorksheetCbm,
  NO_PLANNING_SUGGESTION_MESSAGE,
  worksheetLineCbm,
} from "@/features/orders/lib/order-worksheet-metrics";
import { displayModelName, offShelfPlanLabel } from "@/features/orders/lib/worksheet-model-display";
import {
  linesBySeries,
  WORKSHEET_LINE_VIEWS,
  worksheetSeriesLabel,
  worksheetSeriesTotals,
  type WorksheetLineView,
  type WorksheetSeriesTotals,
} from "@/features/orders/lib/worksheet-series-view";
import {
  OFF_PLANOGRAM_SUGGESTION_REASON,
  type OrderAnalyticsBrand,
  type OrderWorksheetInventory,
  type OrderWorksheetLine,
  type OrderWorksheetSummary,
} from "@/features/orders/types/order-analytics";
import {
  SAP_LINE_PO_NUMBER_MAX,
  SAP_LINE_REMARKS_MAX,
  SAP_LINE_SPECIAL_INSTRUCTIONS_MAX,
} from "@/features/sap/constants/sap-line-fields";
import {
  type DataTableColumn,
  type DataTableColumnMeta,
  GlobalTableHead,
} from "@/lib/data-table";
import { dataTableFeatures } from "@/lib/data-table/data-table-features";
import { GlobalTableStickyContext } from "@/lib/data-table/sticky-context";
import { cn } from "@/utils/cn";
import { parseQtyInput, qtyInputValue } from "@/features/orders/lib/qty-input";
import { formatPeso } from "@/utils/format-currency";

/** Status chips already named in the stock list. */
const NAMED_STATUS_CODES = new Set(["STK", "DEF", "DIT"]);

/** Plain-language column help for branch staff and Supply Planning. */
const WORKSHEET_COLUMN_HELP = {
  model: "SKU or model code and name on this order.",
  onHand:
    "Branch stock in STK status. This includes STK units still pending defect inspection. Units on the way are not included.",
  suggestShelf:
    "Shelf gap. Max Qty minus units on hand. Max Qty is shown under the suggestion. This is not the planning forecast.",
  suggestPlan:
    "Comes from the released plan. This is the remaining Drop 1 for this branch and model after quantities already on a draft or order. When the model has a Max Qty, it is shown under the suggestion.",
  cbm: "Cubic meters for this line. When a quantity is entered, this is that quantity times the model's CBM. Otherwise it is the model's own CBM. 0.0000 means the model has no CBM.",
  requested: "Quantity the branch asked for. Zero means the row is not part of the order.",
  approved:
    "Quantity Supply Planning is allowing. It can be 0, lower, or higher than the request, up to the Whse qty when it is shown, and any model on the sheet can be approved.",
  approvedAmount: "Approved quantity times the price saved for this order.",
  note: "Remark from the person who created the order.",
  spNote:
    `Remark from Supply Planning for this line. Only filled while Supply Planning is reviewing. It is sent to the SAP row Remarks, which holds ${SAP_LINE_REMARKS_MAX} characters.`,
  poNumber:
    "The purchase order number for this model, sent on the SAP transfer or sales order. Leave it blank if there is none.",
  specialInstructions: `Sent to the SAP row Special Instructions, up to ${SAP_LINE_SPECIAL_INSTRUCTIONS_MAX} characters. Leave it blank if there are none.`,
  details:
    "Opens the rest of the stock picture, such as incoming, open orders, defective, and pull-out.",
  skuCode: "Model code on this order.",
  inventory:
    "Units at the branch by status. On-hand stock is always shown. Other statuses appear when the branch has them.",
  sales: "Units sold this month, up to today.",
  rate: "This model's sales this month divided by that brand's sales this month.",
  milQty: "Max Qty for this model.",
  order: "Quantity the branch asked for.",
  warehouseQty:
    "Units SAP has available in the picked source warehouse: in stock less committed. The approved quantity cannot be higher. Red means none, or less than the request.",
  spCbm: "Cubic meters for the quantity asked for. This is the model's CBM times that quantity.",
} as const;

export type OrderWorksheetColumnSet = "default" | "supply-planning";

const EMPTY_BRAND_SALES = new Map<string, number | null>();

export interface OrderWorksheetProps {
  lines: OrderWorksheetLine[];
  brands: OrderAnalyticsBrand[];
  drafts: Readonly<Record<string, WorksheetDraftInput | undefined>>;
  mode: "create" | "view" | "review";
  orderType: BranchOrderType;
  loading?: boolean;
  error?: string | null;
  summary: OrderWorksheetSummary | null;
  summaryMode: "current" | "snapshot" | "missing-snapshot";
  snapshot?: OrderReviewSnapshot | null;
  snapshotAtLabel?: string | null;
  showApprovedQty: boolean;
  /** History review sheet: approved quantity times the price saved on the order. */
  showApprovedAmount?: boolean;
  approvedQtyEditable: boolean;
  showSpRemarks: boolean;
  spRemarksEditable: boolean;
  onRequestedQtyChange?: (modelId: string, quantity: number) => void;
  onRemarksChange?: (modelId: string, remarks: string) => void;
  onApprovedQtyChange?: (modelId: string, quantity: number) => void;
  onSpRemarksChange?: (modelId: string, remarks: string) => void;
  onPoNumberChange?: (modelId: string, poNumber: string) => void;
  onSpecialInstructionsChange?: (modelId: string, specialInstructions: string) => void;
  onRemoveAdditional?: (modelId: string) => void;
  /** Create-mode control on the right of the filter row. Hidden on view and review. */
  filterAction?: ReactNode;
  footer?: ReactNode;
  /** Page layout renders DII, stock, and totals in the side card instead. */
  hideSummary?: boolean;
  /**
   * Supply Planning review uses the order-sheet columns.
   * Create, Team Leader review, and history stay on the default columns.
   */
  columnSet?: OrderWorksheetColumnSet;
  /**
   * When set, the brand filter belongs to the parent.
   * Supply Planning keeps it on the left rail. Create Order keeps it on the form so the
   * summary follows it. An empty string is all brands on review sheets.
   * The create list does not offer All brands.
   */
  brandId?: string;
  onBrandIdChange?: (brandId: string) => void;
  /** Month-to-date sales by brand, used for the rate column. Not stored on the line. */
  brandSalesQty?: ReadonlyMap<string, number | null>;
  /** Create and Edit: SAP could not be read, so no quantity is locked. */
  warehouseStockUnreadable?: boolean;
  /** Supply Planning review: the Whse qty column. Hidden when omitted. */
  warehouseQtyState?: "loading" | "ready";
}

export function OrderWorksheet({
  lines,
  brands,
  drafts,
  mode,
  orderType,
  loading = false,
  error = null,
  summary,
  summaryMode,
  snapshot = null,
  snapshotAtLabel = null,
  showApprovedQty,
  showApprovedAmount = false,
  approvedQtyEditable,
  showSpRemarks,
  spRemarksEditable,
  onRequestedQtyChange,
  onRemarksChange,
  onApprovedQtyChange,
  onSpRemarksChange,
  onPoNumberChange,
  onSpecialInstructionsChange,
  onRemoveAdditional,
  filterAction,
  footer,
  hideSummary = false,
  columnSet = "default",
  brandId: controlledBrandId,
  onBrandIdChange,
  brandSalesQty = EMPTY_BRAND_SALES,
  warehouseStockUnreadable = false,
  warehouseQtyState,
}: OrderWorksheetProps) {
  const [filter, setFilter] = useState<WorksheetLineFilter>(EMPTY_WORKSHEET_LINE_FILTER);
  const [page, setPage] = useState(1);
  const [lineView, setLineView] = useState<WorksheetLineView>("model");
  const brandControlled = controlledBrandId !== undefined;
  const brandId = brandControlled ? controlledBrandId : filter.brandId;
  const appliedFilter = useMemo(
    () => ({ ...filter, brandId }),
    [brandId, filter],
  );
  const applyFilter = (next: WorksheetLineFilter) => {
    setFilter(brandControlled ? { ...next, brandId: "" } : next);
    onBrandIdChange?.(next.brandId);
    setPage(1);
  };
  const projectionMode = mode === "create" ? "create" : "readonly";
  const storedRows = useMemo(
    () => projectWorksheetLines(lines, drafts, orderType, projectionMode),
    [lines, drafts, orderType, projectionMode],
  );
  const filteredRows = useMemo(
    () => visibleWorksheetLines(storedRows, appliedFilter),
    [appliedFilter, storedRows],
  );
  // Series view puts the models of each series together. Create and Supply Planning review only.
  const canSwitchView =
    mode === "create" || (mode === "review" && columnSet === "supply-planning");
  const seriesView = canSwitchView && lineView === "series";
  const changeLineView = (next: WorksheetLineView) => {
    setLineView(next);
    setPage(1);
  };
  const visibleRows = useMemo(
    () => (seriesView ? linesBySeries(filteredRows) : filteredRows),
    [filteredRows, seriesView],
  );
  const seriesTotals = useMemo(
    () => (seriesView ? worksheetSeriesTotals(visibleRows) : null),
    [seriesView, visibleRows],
  );
  // Supply Planning sees every model, so the requested ones are set apart from the rest.
  // Series view drops this split, which would cut a series in two.
  const sections = useMemo(
    () =>
      columnSet === "supply-planning" && !seriesView ? requestedLinesFirst(visibleRows) : null,
    [columnSet, seriesView, visibleRows],
  );
  const pageSlice = useMemo(
    () => paginateWorksheetLines(sections?.rows ?? visibleRows, page, WORKSHEET_PAGE_SIZE),
    [page, sections, visibleRows],
  );
  const totals = useMemo(
    () => worksheetOrderTotals(storedRows, { includeApproved: showApprovedQty }),
    [storedRows, showApprovedQty],
  );
  const requestedFooter = useMemo(
    () => worksheetRequestedFooter(visibleRows),
    [visibleRows],
  );
  const loadedBrandSalesQty = useMemo(() => worksheetBrandSalesQty(lines), [lines]);
  const grid = useMemo<WorksheetGridContextValue>(
    () => ({
      mode,
      orderType,
      approvedQtyEditable,
      spRemarksEditable,
      indexOffset: pageSlice.indexOffset,
      onRequestedQtyChange,
      onRemarksChange,
      onApprovedQtyChange,
      onSpRemarksChange,
      onPoNumberChange,
      onSpecialInstructionsChange,
      onRemoveAdditional,
      columnSet,
      brandSalesQty,
      warehouseQtyLoading: warehouseQtyState === "loading",
    }),
    [
      approvedQtyEditable,
      brandSalesQty,
      columnSet,
      mode,
      onApprovedQtyChange,
      onPoNumberChange,
      onRemarksChange,
      onRemoveAdditional,
      onRequestedQtyChange,
      onSpRemarksChange,
      onSpecialInstructionsChange,
      orderType,
      pageSlice.indexOffset,
      spRemarksEditable,
      warehouseQtyState,
    ],
  );
  const createBrands = useMemo(
    () => (mode === "create" ? planogramBrandOptions(brands, lines) : brands),
    [brands, lines, mode],
  );
  if (
    mode === "create" &&
    filter.brandId &&
    !createBrands.some((brand) => brand.id === filter.brandId)
  ) {
    setFilter((current) => (current.brandId ? { ...current, brandId: "" } : current));
  }
  const showWarehouseQty = warehouseQtyState !== undefined;
  const columns = useMemo(
    () =>
      worksheetColumns({
        showWarehouseQty,
        mode,
        orderType,
        showApprovedQty,
        showApprovedAmount,
        showSpRemarks,
        columnSet,
        approvedQtyEditable,
      }),
    [
      approvedQtyEditable,
      columnSet,
      mode,
      orderType,
      showApprovedAmount,
      showApprovedQty,
      showSpRemarks,
      showWarehouseQty,
    ],
  );

  if (mode === "create") {
    return (
      <CreateOrderLineList
        brands={createBrands}
        filter={appliedFilter}
        onFilterChange={applyFilter}
        loading={loading}
        error={error ?? null}
        lineCount={lines.length}
        visibleCount={visibleRows.length}
        rows={pageSlice.rows}
        indexOffset={pageSlice.indexOffset}
        page={pageSlice.page}
        totalPages={pageSlice.totalPages}
        total={pageSlice.total}
        footerLabel={worksheetTotalsLabel(requestedFooter.lineCount, requestedFooter.quantity)}
        onPageChange={setPage}
        orderType={orderType}
        onRequestedQtyChange={onRequestedQtyChange}
        onRemarksChange={onRemarksChange}
        onPoNumberChange={onPoNumberChange}
        onRemoveAdditional={onRemoveAdditional}
        brandSalesQty={loadedBrandSalesQty}
        filterAction={filterAction}
        lineView={lineView}
        onLineViewChange={changeLineView}
        seriesTotals={seriesTotals}
        summary={summary}
        summaryMode={summaryMode}
        snapshot={snapshot}
        snapshotAtLabel={snapshotAtLabel}
        totals={totals}
        showApprovedQty={showApprovedQty}
        hideSummary={hideSummary}
        footer={footer}
        stockNotice={requestStockNotice(visibleRows, warehouseStockUnreadable)}
      />
    );
  }

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
      {hideSummary ? null : (
        <WorksheetSummary
          mode={mode}
          summaryMode={summaryMode}
          summary={summary}
          snapshot={snapshot}
          snapshotAtLabel={snapshotAtLabel}
          totals={totals}
          showApprovedQty={showApprovedQty}
        />
      )}
      {error ? (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border bg-card">
        <WorksheetFilters
          filter={appliedFilter}
          brands={brands}
          hideBrandFilter={columnSet === "supply-planning"}
          onChange={applyFilter}
          action={
            canSwitchView ? (
              <WorksheetLineViewToggle value={lineView} onChange={changeLineView} />
            ) : null
          }
        />
        {loading && lines.length === 0 ? (
          <WorksheetSkeleton showApproved={showApprovedQty} showSpRemarks={showSpRemarks} />
        ) : visibleRows.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">
            {lines.length === 0
              ? "This branch has no models to order yet."
              : "No models match."}
          </p>
        ) : (
          <WorksheetGridContext.Provider value={grid}>
            <WorksheetLinesTable
              rows={pageSlice.rows}
              columns={columns}
              sections={sections}
              seriesTotals={seriesTotals}
              minWidth={
                columnSet === "supply-planning" ? (showWarehouseQty ? "96rem" : "91rem") : undefined
              }
            />
            <div className="shrink-0">
              <TablePagination
                page={pageSlice.page}
                totalPages={pageSlice.totalPages}
                total={pageSlice.total}
                label="model"
                summary={worksheetTotalsLabel(
                  requestedFooter.lineCount,
                  requestedFooter.quantity,
                )}
                onPageChange={setPage}
              />
            </div>
          </WorksheetGridContext.Provider>
        )}
      </div>
      {footer ? <div className="shrink-0">{footer}</div> : null}
    </div>
  );
}

function CreateOrderLineList({
  brands,
  filter,
  onFilterChange,
  loading,
  error,
  lineCount,
  visibleCount,
  rows,
  indexOffset,
  page,
  totalPages,
  total,
  footerLabel,
  onPageChange,
  orderType,
  onRequestedQtyChange,
  onRemarksChange,
  onPoNumberChange,
  onRemoveAdditional,
  brandSalesQty,
  filterAction,
  lineView,
  onLineViewChange,
  seriesTotals,
  summary,
  summaryMode,
  snapshot,
  snapshotAtLabel,
  totals,
  showApprovedQty,
  hideSummary,
  footer,
  stockNotice,
}: {
  brands: OrderAnalyticsBrand[];
  filter: WorksheetLineFilter;
  onFilterChange: (next: WorksheetLineFilter) => void;
  loading: boolean;
  error: string | null;
  lineCount: number;
  visibleCount: number;
  rows: ProjectedWorksheetLine[];
  /** 0-based start of this page in the filtered list. */
  indexOffset: number;
  page: number;
  totalPages: number;
  total: number;
  footerLabel: string;
  onPageChange: (page: number) => void;
  orderType: BranchOrderType;
  onRequestedQtyChange?: OrderWorksheetProps["onRequestedQtyChange"];
  onRemarksChange?: OrderWorksheetProps["onRemarksChange"];
  onPoNumberChange?: OrderWorksheetProps["onPoNumberChange"];
  onRemoveAdditional?: OrderWorksheetProps["onRemoveAdditional"];
  /** Month-to-date sales by brand, summed from the lines already loaded. */
  brandSalesQty: ReadonlyMap<string, number | null>;
  filterAction?: ReactNode;
  lineView: WorksheetLineView;
  onLineViewChange: (view: WorksheetLineView) => void;
  /** Series view only: totals per series, from every visible row. */
  seriesTotals: ReadonlyMap<string, WorksheetSeriesTotals> | null;
  summary: OrderWorksheetSummary | null;
  summaryMode: OrderWorksheetProps["summaryMode"];
  snapshot: OrderReviewSnapshot | null;
  snapshotAtLabel: string | null;
  totals: ReturnType<typeof worksheetOrderTotals>;
  showApprovedQty: boolean;
  hideSummary: boolean;
  footer?: ReactNode;
  stockNotice: string | null;
}) {
  const canRemove = Boolean(onRemoveAdditional);
  const removableIds = useMemo(
    () => (canRemove ? rows.map((row) => row.modelId) : []),
    [canRemove, rows],
  );
  const [selectionPage, setSelectionPage] = useState(page);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());
  if (selectionPage !== page) {
    setSelectionPage(page);
    setSelectedIds(new Set());
  }
  const selectedOnPage = removableIds.filter((id) => selectedIds.has(id));
  const allOnPageSelected =
    removableIds.length > 0 && selectedOnPage.length === removableIds.length;
  const headerChecked: boolean | "indeterminate" =
    allOnPageSelected || (selectedOnPage.length > 0 ? "indeterminate" : false);

  function togglePage(checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of removableIds) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function toggleRow(modelId: string, checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(modelId);
      else next.delete(modelId);
      return next;
    });
  }

  function removeSelected() {
    if (!onRemoveAdditional || selectedOnPage.length === 0) return;
    for (const id of selectedOnPage) onRemoveAdditional(id);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of selectedOnPage) next.delete(id);
      return next;
    });
  }

  const removeSelectedAction =
    selectedOnPage.length > 0 ? (
      <Button type="button" variant="destructive" size="sm" className="h-8" onClick={removeSelected}>
        Remove selected
      </Button>
    ) : null;

  return (
    <div className="flex min-h-0 min-w-0 flex-col gap-4">
      {hideSummary ? null : (
        <WorksheetSummary
          mode="create"
          summaryMode={summaryMode}
          summary={summary}
          snapshot={snapshot}
          snapshotAtLabel={snapshotAtLabel}
          totals={totals}
          showApprovedQty={showApprovedQty}
        />
      )}
      {error ? (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex min-h-0 min-w-0 flex-col">
        <CreateLineToolbar
          filter={filter}
          brands={brands}
          loading={loading}
          onChange={onFilterChange}
          view={<WorksheetLineViewToggle value={lineView} onChange={onLineViewChange} />}
          action={
            removeSelectedAction || filterAction ? (
              <>
                {removeSelectedAction}
                {filterAction}
              </>
            ) : undefined
          }
        />
        {stockNotice ? (
          <p className="pb-2 text-sm text-muted-foreground" role="status">
            {stockNotice}
          </p>
        ) : null}
        {loading && lineCount === 0 ? (
          <div className="min-w-0 overflow-x-auto">
            <CreateLineHeader
              showPoNumber={onPoNumberChange != null}
              showSelection={canRemove}
              checked={false}
              selectionDisabled
              onToggleAll={togglePage}
            />
            <CreateLinesSkeleton showPoNumber={onPoNumberChange != null} />
          </div>
        ) : visibleCount === 0 ? (
          <p className="py-8 text-sm text-muted-foreground">
            {lineCount === 0 ? "This branch has no models to order yet." : "No models match."}
          </p>
        ) : (
          <>
            <div className="min-w-0 overflow-x-auto">
              <CreateLineHeader
                showPoNumber={onPoNumberChange != null}
                showSelection={canRemove}
                checked={headerChecked}
                selectionDisabled={removableIds.length === 0}
                onToggleAll={togglePage}
              />
              <ul className="divide-y divide-border/60" aria-label="Models">
                  {rows.map((row, index) => {
                    const series = seriesTotals ? worksheetSeriesLabel(row) : null;
                    const previous = index > 0 ? rows[index - 1] : undefined;
                    const startsSeries =
                      series !== null && (!previous || worksheetSeriesLabel(previous) !== series);
                    return (
                      <Fragment key={row.modelId}>
                        {startsSeries ? (
                          <SeriesHeadingRow
                            label={series}
                            totals={seriesTotals?.get(series)}
                            showPoNumber={onPoNumberChange != null}
                          />
                        ) : null}
                        <CreateModelRow
                          row={row}
                          indexNo={indexOffset + index + 1}
                          orderType={orderType}
                          canRemove={canRemove}
                          selected={selectedIds.has(row.modelId)}
                          onSelectedChange={(checked) => toggleRow(row.modelId, checked)}
                          onRequestedQtyChange={onRequestedQtyChange}
                          onRemarksChange={onRemarksChange}
                          onPoNumberChange={onPoNumberChange}
                          onRemoveAdditional={onRemoveAdditional}
                          brandSalesQty={brandSalesQty}
                        />
                      </Fragment>
                    );
                  })}
              </ul>
            </div>
            <div className="shrink-0">
              <TablePagination
                page={page}
                totalPages={totalPages}
                total={total}
                label="model"
                summary={footerLabel}
                onPageChange={onPageChange}
              />
            </div>
          </>
        )}
      </div>
      {footer ? <div className="shrink-0">{footer}</div> : null}
    </div>
  );
}

/**
 * One dense row that stays inside the page width.
 * The model name takes leftover space and wraps. Other columns can shrink.
 * Order: No., checkbox, Model, Stock, Sales, Rate, Max Qty, Suggest, Qty, Note, PO#, CBM, Details, Remove.
 * PO# is there only when the sheet passes onPoNumberChange.
 */
const CREATE_LINE_GRID_BASE =
  "grid w-full min-w-0 items-center gap-x-1 sm:gap-x-2 [&>*]:min-w-0";
const CREATE_LINE_COLUMNS =
  "[grid-template-columns:1.5rem_1.25rem_minmax(4.5rem,1.8fr)_minmax(2.25rem,0.5fr)_minmax(0,0.55fr)_minmax(3.25rem,0.8fr)_minmax(0,0.65fr)_minmax(3rem,0.75fr)_minmax(2.25rem,0.72fr)_minmax(0,0.5fr)_minmax(2.75rem,0.7fr)_minmax(0,0.6fr)_1.5rem]";
const CREATE_LINE_COLUMNS_WITH_PO =
  "[grid-template-columns:1.5rem_1.25rem_minmax(4.5rem,1.8fr)_minmax(2.25rem,0.5fr)_minmax(0,0.55fr)_minmax(3.25rem,0.8fr)_minmax(0,0.65fr)_minmax(3rem,0.75fr)_minmax(2.25rem,0.72fr)_minmax(0,0.5fr)_minmax(5.5rem,1.1fr)_minmax(2.75rem,0.7fr)_minmax(0,0.6fr)_1.5rem]";

function createLineGrid(showPoNumber: boolean): string {
  return cn(CREATE_LINE_GRID_BASE, showPoNumber ? CREATE_LINE_COLUMNS_WITH_PO : CREATE_LINE_COLUMNS);
}

function CreateLineHeader({
  showPoNumber,
  showSelection,
  checked,
  selectionDisabled,
  onToggleAll,
}: {
  showPoNumber: boolean;
  showSelection: boolean;
  checked: boolean | "indeterminate";
  selectionDisabled: boolean;
  onToggleAll: (checked: boolean) => void;
}) {
  return (
    <div
      className={cn(
        createLineGrid(showPoNumber),
        "sticky top-0 z-10 hidden border-b border-border/70 bg-card pb-2 text-xs whitespace-normal text-muted-foreground md:grid",
      )}
    >
      <span className="text-center">No.</span>
      {showSelection ? (
        <Checkbox
          className="justify-self-center"
          checked={checked}
          disabled={selectionDisabled}
          onCheckedChange={(value) => onToggleAll(value === true)}
          aria-label="Select all models on this page"
        />
      ) : (
        <span />
      )}
      <span>Model</span>
      <span className="text-right">Stock</span>
      <span className="text-right">Sales</span>
      <span className="text-right">Rate</span>
      <span className="text-right">Max Qty</span>
      <span className="text-right">Suggest</span>
      <span className="text-center">Qty</span>
      <span />
      {showPoNumber ? <span title={WORKSHEET_COLUMN_HELP.poNumber}>PO#</span> : null}
      <span className="text-right">CBM</span>
      <span />
      <span />
    </div>
  );
}

function CreateLineToolbar({
  filter,
  brands,
  loading = false,
  onChange,
  view,
  action,
}: {
  filter: WorksheetLineFilter;
  brands: OrderAnalyticsBrand[];
  loading?: boolean;
  onChange: (next: WorksheetLineFilter) => void;
  /** Model or Series view switch. */
  view?: ReactNode;
  action?: ReactNode;
}) {
  const searchId = useId();
  const showBrandFilter = brands.length > 0 || loading;
  return (
    <div className="flex shrink-0 flex-col gap-2 py-1.5 sm:flex-row sm:flex-wrap sm:items-center">
      <Input
        id={searchId}
        aria-label="Search model code or name"
        value={filter.modelSearch}
        placeholder="Search model code or name"
        className="h-9 w-full min-w-0 flex-1 rounded-lg border-transparent bg-muted/70 shadow-none sm:max-w-md"
        onChange={(event) => onChange({ ...filter, modelSearch: event.target.value })}
      />
      {showBrandFilter ? (
        <SearchableSelect
          className="w-full sm:w-52"
          popoverClassName="z-[100]"
          options={brands.map((brand) => ({ id: brand.id, label: brand.name }))}
          value={filter.brandId}
          onChange={(brandId) => onChange({ ...filter, brandId })}
          disabled={brands.length === 0}
          placeholder="Brand"
          searchPlaceholder="Search brands…"
          emptyMessage="No brands on this planogram."
        />
      ) : null}
      <label className="flex h-9 shrink-0 items-center gap-2 text-sm whitespace-nowrap text-muted-foreground">
        <Checkbox
          checked={filter.orderedOnly}
          onCheckedChange={(checked) => onChange({ ...filter, orderedOnly: checked === true })}
        />
        With a quantity
      </label>
      {view}
      {action ? <div className="flex shrink-0 items-center gap-2 sm:ml-auto">{action}</div> : null}
    </div>
  );
}

function WorksheetLineViewToggle({
  value,
  onChange,
}: {
  value: WorksheetLineView;
  onChange: (view: WorksheetLineView) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="View"
      className="inline-flex h-9 shrink-0 items-center rounded-lg bg-muted/70 p-0.5"
    >
      {WORKSHEET_LINE_VIEWS.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            className={cn(
              "h-8 rounded-md px-3 text-sm font-medium transition-colors",
              active
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function seriesModelCountLabel(modelCount: number): string {
  return `${modelCount.toLocaleString()} ${modelCount === 1 ? "model" : "models"}`;
}

/** Create sheet heading. Stock and sales totals sit under the same columns as the model rows. */
function SeriesHeadingRow({
  label,
  totals,
  showPoNumber,
}: {
  label: string;
  totals: WorksheetSeriesTotals | undefined;
  showPoNumber: boolean;
}) {
  if (!totals) return null;
  const stock = formatQty(totals.stockQty);
  const sales = totals.salesQty == null ? "—" : formatQty(totals.salesQty);
  const counts = `${seriesModelCountLabel(totals.modelCount)} · Qty ${formatQty(totals.requestedQty)}`;
  return (
    <li className="bg-muted/50 py-1.5 text-sm">
      <div className="px-2 md:hidden">
        <p className="font-semibold">{label}</p>
        <p className="text-xs text-muted-foreground tabular-nums">
          Stock {stock} · Sales {sales} · {counts}
        </p>
      </div>
      <div className={cn(createLineGrid(showPoNumber), "hidden md:grid")}>
        <span className="col-[1/4] truncate pl-2 font-semibold" title={label}>
          {label}
        </span>
        <span
          className="truncate text-right font-semibold tabular-nums"
          title={`Total stock for ${label}`}
        >
          {stock}
        </span>
        <span
          className="truncate text-right font-semibold tabular-nums"
          title={`Total sales for ${label}`}
        >
          {sales}
        </span>
        <span className="col-[6/-1] truncate pr-2 text-right text-xs text-muted-foreground tabular-nums">
          {counts}
        </span>
      </div>
    </li>
  );
}

function CreateLinesSkeleton({ showPoNumber }: { showPoNumber: boolean }) {
  return (
    <div aria-busy="true" aria-label="Loading models" className="divide-y divide-border/60">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="py-2.5">
          <div className="space-y-2 md:hidden">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-48 max-w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="ml-auto h-11 w-24 rounded-lg" />
          </div>
          <div className={cn(createLineGrid(showPoNumber), "hidden md:grid")}>
          <Skeleton className="mx-auto h-4 w-4" />
          <Skeleton className="mx-auto size-4 rounded-sm" />
          <div className="min-w-0 space-y-1.5">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-44 max-w-full" />
          </div>
          <Skeleton className="ml-auto h-4 w-6" />
          <Skeleton className="ml-auto h-4 w-6" />
          <Skeleton className="ml-auto h-4 w-8" />
          <Skeleton className="ml-auto h-4 w-8" />
          <Skeleton className="ml-auto h-4 w-6" />
          <Skeleton className="mx-auto h-8 w-16 rounded-lg" />
          <span />
          {showPoNumber ? <Skeleton className="h-8 w-full rounded-lg" /> : null}
          <Skeleton className="ml-auto h-4 w-12" />
          <span />
          <span />
          </div>
        </div>
      ))}
    </div>
  );
}

function formatCreateSalesQty(row: ProjectedWorksheetLine): string {
  if (row.salesUnavailable || row.salesQty == null) return "—";
  return formatQty(row.salesQty);
}

/** Model month-to-date sales divided by that brand's month-to-date sales. */
function formatCreateModelRate(
  row: ProjectedWorksheetLine,
  brandSalesQty: ReadonlyMap<string, number | null>,
): string {
  const rate = worksheetModelRate(
    row.salesQty,
    row.salesUnavailable,
    brandSalesQty.get(row.brandId ?? "") ?? null,
  );
  if (rate == null) return "—";
  return `${(rate * 100).toFixed(1)}%`;
}

function CreateModelRow({
  row,
  indexNo,
  orderType,
  canRemove,
  selected,
  onSelectedChange,
  onRequestedQtyChange,
  onRemarksChange,
  onPoNumberChange,
  onRemoveAdditional,
  brandSalesQty,
}: {
  row: ProjectedWorksheetLine;
  indexNo: number;
  orderType: BranchOrderType;
  canRemove: boolean;
  selected: boolean;
  onSelectedChange: (checked: boolean) => void;
  onRequestedQtyChange?: OrderWorksheetProps["onRequestedQtyChange"];
  onRemarksChange?: OrderWorksheetProps["onRemarksChange"];
  onPoNumberChange?: OrderWorksheetProps["onPoNumberChange"];
  onRemoveAdditional?: OrderWorksheetProps["onRemoveAdditional"];
  brandSalesQty: ReadonlyMap<string, number | null>;
}) {
  const modelName = displayModelName(row.skuCode, row.name);
  const shelfMax = row.shelfMax == null ? "—" : formatQty(row.shelfMax);
  const sales = formatCreateSalesQty(row);
  const rate = formatCreateModelRate(row, brandSalesQty);
  const lineCbm = formatWorksheetCbm(worksheetLineCbm(row.requestedQty, row.cbm));
  const suggest = formatSuggestValue(row, orderType);

  return (
    <li className="py-2.5">
      <CreateModelCard
        row={row}
        indexNo={indexNo}
        modelName={modelName}
        orderType={orderType}
        canRemove={canRemove}
        selected={selected}
        onSelectedChange={onSelectedChange}
        stats={[
          { label: "Stock", value: formatQty(row.inventory.onHandQty) },
          { label: "Sales", value: sales },
          { label: "Rate", value: rate },
          { label: "Max", value: shelfMax },
          { label: "Suggest", value: suggest },
        ]}
        lineCbm={lineCbm}
        onRequestedQtyChange={onRequestedQtyChange}
        onRemarksChange={onRemarksChange}
        onPoNumberChange={onPoNumberChange}
        onRemoveAdditional={onRemoveAdditional}
      />
      <div className={cn(createLineGrid(onPoNumberChange != null), "hidden md:grid")}>
      <span className="text-center text-sm tabular-nums text-muted-foreground">{indexNo}</span>
      {canRemove ? (
        <Checkbox
          className="justify-self-center"
          checked={selected}
          onCheckedChange={(value) => onSelectedChange(value === true)}
          aria-label={`Select ${row.skuCode}`}
        />
      ) : (
        <span />
      )}
      <div className="min-w-0 space-y-1">
        <p className="break-words font-medium leading-5">{row.skuCode}</p>
        {modelName ? (
          <p className="break-words text-sm leading-5 text-muted-foreground">{modelName}</p>
        ) : null}
        <OffShelfMark onPlanogram={row.onPlanogram} />
      </div>
      <p
        className="truncate text-right text-sm tabular-nums"
        title={stockHoverTitle(row.inventory)}
      >
        {formatQty(row.inventory.onHandQty)}
      </p>
      <p
        className="truncate text-right text-sm tabular-nums"
        title={WORKSHEET_COLUMN_HELP.sales}
      >
        {sales}
      </p>
      <p
        className="truncate text-right text-sm tabular-nums"
        title={WORKSHEET_COLUMN_HELP.rate}
      >
        {rate}
      </p>
      <p className="truncate text-right text-sm tabular-nums" title={suggestHelp(orderType)}>
        {shelfMax}
      </p>
      <p
        className="truncate text-right text-sm tabular-nums"
        title={suggestionCaption(row, orderType)}
      >
        {suggest}
      </p>
      <RequestedCell
        row={row}
        mode="create"
        orderType={orderType}
        onRequestedQtyChange={onRequestedQtyChange}
        column
      />
      <CreateLineNote row={row} onRemarksChange={onRemarksChange} />
      {onPoNumberChange ? (
        <PoNumberCell
          row={row}
          editable
          disabled={!row.requestable && row.requestedQty < 1}
          onPoNumberChange={onPoNumberChange}
        />
      ) : null}
      <p
        className="truncate text-right text-sm tabular-nums text-foreground"
        title={WORKSHEET_COLUMN_HELP.cbm}
      >
        {lineCbm}
      </p>
      <LineDetails row={row} orderType={orderType} />
      {onRemoveAdditional ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-7 max-w-full justify-self-end text-muted-foreground hover:text-foreground"
          onClick={() => onRemoveAdditional(row.modelId)}
          aria-label={`Remove line ${row.skuCode}`}
        >
          <Trash2 className="size-4" />
        </Button>
      ) : (
        <span />
      )}
      </div>
    </li>
  );
}

/** Phone layout of one create row: the dense grid does not fit under 768px. */
function CreateModelCard({
  row,
  indexNo,
  modelName,
  orderType,
  canRemove,
  selected,
  onSelectedChange,
  stats,
  lineCbm,
  onRequestedQtyChange,
  onRemarksChange,
  onPoNumberChange,
  onRemoveAdditional,
}: {
  row: ProjectedWorksheetLine;
  indexNo: number;
  modelName: string;
  orderType: BranchOrderType;
  canRemove: boolean;
  selected: boolean;
  onSelectedChange: (checked: boolean) => void;
  stats: { label: string; value: string }[];
  lineCbm: string;
  onRequestedQtyChange?: OrderWorksheetProps["onRequestedQtyChange"];
  onRemarksChange?: OrderWorksheetProps["onRemarksChange"];
  onPoNumberChange?: OrderWorksheetProps["onPoNumberChange"];
  onRemoveAdditional?: OrderWorksheetProps["onRemoveAdditional"];
}) {
  const blocked = requestBlockedReason(row);
  return (
    <div className="space-y-2.5 md:hidden">
      <div className="flex items-start gap-2">
        {canRemove ? (
          <label className="-m-2.5 flex size-11 shrink-0 items-center justify-center">
            <Checkbox
              checked={selected}
              onCheckedChange={(value) => onSelectedChange(value === true)}
              aria-label={`Select ${row.skuCode}`}
            />
          </label>
        ) : null}
        <div className="min-w-0 flex-1">
          <p className="break-words font-medium leading-5">
            <span className="mr-1.5 text-sm font-normal tabular-nums text-muted-foreground">
              {indexNo}.
            </span>
            {row.skuCode}
          </p>
          {modelName ? (
            <p className="break-words text-sm leading-5 text-muted-foreground">{modelName}</p>
          ) : null}
          <OffShelfMark onPlanogram={row.onPlanogram} />
        </div>
        {onRemoveAdditional ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="-my-1.5 -mr-2 size-11 shrink-0 text-muted-foreground hover:text-foreground"
            onClick={() => onRemoveAdditional(row.modelId)}
            aria-label={`Remove line ${row.skuCode}`}
          >
            <Trash2 className="size-4" />
          </Button>
        ) : null}
      </div>
      <dl className="grid grid-cols-5 gap-1 rounded-lg bg-muted/60 px-2 py-1.5">
        {stats.map((stat) => (
          <div key={stat.label} className="min-w-0">
            <dt className="truncate text-[11px] leading-4 text-muted-foreground">{stat.label}</dt>
            <dd className="truncate text-sm font-medium leading-5 tabular-nums">{stat.value}</dd>
          </div>
        ))}
      </dl>
      {onPoNumberChange ? (
        <div className="flex items-center gap-2">
          <span className="shrink-0 text-sm text-muted-foreground">PO#</span>
          <div className="min-w-0 flex-1">
            <PoNumberCell
              row={row}
              editable
              disabled={!row.requestable && row.requestedQty < 1}
              inputClassName="h-11"
              onPoNumberChange={onPoNumberChange}
            />
          </div>
        </div>
      ) : null}
      <div className="flex items-center gap-1">
        <CreateLineNote
          row={row}
          onRemarksChange={onRemarksChange}
          buttonClassName="-ml-2 h-11 px-2 text-sm"
        />
        <LineDetails row={row} orderType={orderType} className="h-11 px-2 text-sm" />
        <span className="ml-auto min-w-0 truncate pr-1 text-right text-xs leading-4 text-muted-foreground tabular-nums">
          {blocked ?? `CBM ${lineCbm}`}
        </span>
        <RequestedCell
          row={row}
          mode="create"
          orderType={orderType}
          onRequestedQtyChange={onRequestedQtyChange}
          prominent
        />
      </div>
    </div>
  );
}

function LineNotePopover({
  skuCode,
  value,
  buttonLabel,
  label,
  help,
  placeholder = "Optional",
  triggerDisabled = false,
  fieldDisabled = false,
  lockedTitle,
  buttonClassName,
  onChange,
}: {
  skuCode: string;
  value: string;
  buttonLabel: string;
  label: string;
  help: string;
  placeholder?: string;
  /** Line cannot take a note, so the button stays closed. */
  triggerDisabled?: boolean;
  /** Note stays visible inside the popover, but cannot be edited. */
  fieldDisabled?: boolean;
  lockedTitle?: string;
  buttonClassName?: string;
  onChange?: (value: string) => void;
}) {
  const trimmed = value.trim();
  const hasNote = trimmed.length > 0;
  return (
    <Popover modal>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={triggerDisabled}
          className={cn(
            "h-7 px-2 text-xs font-normal",
            hasNote ? "text-primary" : "text-muted-foreground",
            buttonClassName,
          )}
          aria-label={label}
          title={lockedTitle ?? (hasNote ? trimmed : help)}
        >
          {buttonLabel}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={16} className="z-[100] w-72 space-y-2 p-3">
        <div>
          <p className="text-sm font-medium">{buttonLabel}</p>
          <p className="text-xs text-muted-foreground">{skuCode}</p>
        </div>
        <Textarea
          value={value}
          disabled={fieldDisabled || onChange == null}
          placeholder={onChange ? placeholder : "—"}
          rows={3}
          aria-label={label}
          title={lockedTitle}
          className="min-h-20 resize-none rounded-lg border-transparent bg-muted/70 shadow-none"
          onChange={(event) => onChange?.(event.target.value)}
        />
      </PopoverContent>
    </Popover>
  );
}

function CreateLineNote({
  row,
  onRemarksChange,
  buttonClassName = "max-w-full min-w-0 justify-self-end px-1",
}: {
  row: ProjectedWorksheetLine;
  onRemarksChange?: OrderWorksheetProps["onRemarksChange"];
  buttonClassName?: string;
}) {
  const disabled = !row.requestable && row.requestedQty < 1;
  return (
    <LineNotePopover
      skuCode={row.skuCode}
      value={row.remarks}
      buttonLabel="Note"
      label={`Requester remarks for ${row.skuCode}`}
      help={WORKSHEET_COLUMN_HELP.note}
      placeholder="Optional"
      triggerDisabled={disabled}
      fieldDisabled={disabled}
      buttonClassName={buttonClassName}
      onChange={(value) => onRemarksChange?.(row.modelId, value)}
    />
  );
}

function formatSuggestValue(row: ProjectedWorksheetLine, orderType: BranchOrderType): string {
  if (
    orderType === "auto_replenish" &&
    row.suggestionUnavailableReason === NO_PLANNING_SUGGESTION_MESSAGE
  ) {
    return NO_PLANNING_SUGGESTION_MESSAGE;
  }
  if (row.sugQty == null) return "—";
  return formatQty(row.sugQty);
}

interface WorksheetGridContextValue {
  mode: OrderWorksheetProps["mode"];
  orderType: BranchOrderType;
  columnSet: OrderWorksheetColumnSet;
  approvedQtyEditable: boolean;
  spRemarksEditable: boolean;
  /** 0-based start of this page in the filtered list. */
  indexOffset: number;
  brandSalesQty: ReadonlyMap<string, number | null>;
  /** SAP is still being read for the picked warehouse. */
  warehouseQtyLoading: boolean;
  onRequestedQtyChange?: OrderWorksheetProps["onRequestedQtyChange"];
  onRemarksChange?: OrderWorksheetProps["onRemarksChange"];
  onApprovedQtyChange?: OrderWorksheetProps["onApprovedQtyChange"];
  onSpRemarksChange?: OrderWorksheetProps["onSpRemarksChange"];
  onPoNumberChange?: OrderWorksheetProps["onPoNumberChange"];
  onSpecialInstructionsChange?: OrderWorksheetProps["onSpecialInstructionsChange"];
  onRemoveAdditional?: OrderWorksheetProps["onRemoveAdditional"];
}

const WorksheetGridContext = createContext<WorksheetGridContextValue | null>(null);

function useWorksheetGrid(): WorksheetGridContextValue {
  const value = useContext(WorksheetGridContext);
  if (!value) {
    throw new Error("Order worksheet cells rendered outside the sheet.");
  }
  return value;
}

interface WorksheetColumnInput {
  mode: OrderWorksheetProps["mode"];
  orderType: BranchOrderType;
  showApprovedQty: boolean;
  showApprovedAmount: boolean;
  showSpRemarks: boolean;
  columnSet: OrderWorksheetColumnSet;
  /** Approved is a field to type in, not plain text. */
  approvedQtyEditable?: boolean;
  showWarehouseQty: boolean;
}

/**
 * Help sits beside the label. Pointer and click events stay on the control so a
 * sortable header does not treat the question mark as a sort click.
 */
function WorksheetHeader({
  label,
  help,
  alignEnd = false,
  hideLabel = false,
}: {
  label: string;
  help: string;
  alignEnd?: boolean;
  hideLabel?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full flex-wrap items-center gap-0.5",
        alignEnd && "w-full justify-end",
      )}
    >
      <span className={hideLabel ? "sr-only" : undefined}>{label}</span>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className="inline-flex size-3.5 shrink-0 items-center justify-center rounded-full text-muted-foreground/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`About ${label}`}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            <CircleHelp className="size-3.5" aria-hidden />
          </button>
        </TooltipTrigger>
        <TooltipContent
          side="bottom"
          sideOffset={6}
          className="z-[100] max-w-64 text-left leading-relaxed"
        >
          {help}
        </TooltipContent>
      </Tooltip>
    </span>
  );
}

function suggestHelp(orderType: BranchOrderType): string {
  switch (orderType) {
    case "auto_replenish":
      return WORKSHEET_COLUMN_HELP.suggestPlan;
    case "manual":
    case "special":
      return WORKSHEET_COLUMN_HELP.suggestShelf;
    default: {
      const _exhaustive: never = orderType;
      return _exhaustive;
    }
  }
}

/** Hug the line number (1, 2, 10). The rest of the sheet shares the width that remains. */
const INDEX_COLUMN_WIDTH = "2.75rem";

function shareWidth(weight: number, total: number): string {
  const share = total > 0 ? weight / total : 0;
  return `calc((100% - ${INDEX_COLUMN_WIDTH}) * ${share})`;
}

function worksheetColumns(input: WorksheetColumnInput): DataTableColumn<ProjectedWorksheetLine>[] {
  switch (input.columnSet) {
    case "supply-planning":
      return supplyPlanningColumns(input);
    case "default":
      return defaultWorksheetColumns(input);
    default: {
      const _exhaustive: never = input.columnSet;
      return _exhaustive;
    }
  }
}

/** Approved is left out when `showApprovedQty` is off, e.g. a history order not yet approved. */
function supplyPlanningColumns(
  input: Pick<
    WorksheetColumnInput,
    | "orderType"
    | "showApprovedQty"
    | "showApprovedAmount"
    | "approvedQtyEditable"
    | "showWarehouseQty"
  >,
): DataTableColumn<ProjectedWorksheetLine>[] {
  const { orderType } = input;
  const columns: DataTableColumn<ProjectedWorksheetLine>[] = [
    {
      id: "index",
      header: () => <span>No.</span>,
      meta: {
        width: INDEX_COLUMN_WIDTH,
        className: cn("whitespace-nowrap px-2 tabular-nums", SP_TEXT_CELL),
        headClassName: "whitespace-nowrap px-2",
      },
      cell: IndexColumnCell,
    },
    {
      id: "model",
      header: () => <WorksheetHeader label="SKU/Model" help={WORKSHEET_COLUMN_HELP.skuCode} />,
      meta: supplyPlanningColumn("8.5rem"),
      cell: SkuCodeColumnCell,
    },
    {
      id: "inventory",
      header: () => (
        <WorksheetHeader label="Inventory" help={WORKSHEET_COLUMN_HELP.inventory} />
      ),
      meta: supplyPlanningColumn("6.5rem"),
      cell: StackedInventoryColumnCell,
    },
    {
      id: "sales",
      header: () => (
        <WorksheetHeader label="Sales" help={WORKSHEET_COLUMN_HELP.sales} alignEnd />
      ),
      meta: supplyPlanningColumn("4.5rem", "end"),
      cell: SalesQtyColumnCell,
    },
    {
      id: "rate",
      header: () => <WorksheetHeader label="Rate" help={WORKSHEET_COLUMN_HELP.rate} alignEnd />,
      meta: supplyPlanningColumn("4.5rem", "end"),
      cell: RateColumnCell,
    },
    {
      id: "mil",
      header: () => (
        <WorksheetHeader label="MIL qty" help={WORKSHEET_COLUMN_HELP.milQty} alignEnd />
      ),
      meta: supplyPlanningColumn("4.75rem", "end"),
      cell: MilQtyColumnCell,
    },
    {
      id: "sug",
      header: () => (
        <WorksheetHeader label="Suggested qty" help={suggestHelp(orderType)} alignEnd />
      ),
      meta: supplyPlanningColumn("7.5rem", "end"),
      cell: SuggestedQtyColumnCell,
    },
    {
      id: "requested",
      header: () => <WorksheetHeader label="Order" help={WORKSHEET_COLUMN_HELP.order} alignEnd />,
      meta: supplyPlanningColumn("4.5rem", "end"),
      cell: RequestedColumnCell,
    },
    {
      id: "remarks",
      header: () => <WorksheetHeader label="Remarks" help={WORKSHEET_COLUMN_HELP.note} />,
      meta: supplyPlanningColumn("7rem"),
      cell: ReadOnlyRemarksColumnCell,
    },
    {
      id: "poNumber",
      header: () => <WorksheetHeader label="PO#" help={WORKSHEET_COLUMN_HELP.poNumber} />,
      meta: supplyPlanningColumn("6.75rem", undefined, "control"),
      cell: PoNumberColumnCell,
    },
    {
      id: "cbm",
      header: () => <WorksheetHeader label="CBM" help={WORKSHEET_COLUMN_HELP.spCbm} alignEnd />,
      meta: supplyPlanningColumn("5rem", "end"),
      cell: SupplyPlanningCbmColumnCell,
    },
  ];
  if (input.showWarehouseQty) {
    columns.push({
      id: "warehouseQty",
      header: () => (
        <WorksheetHeader label="Whse qty" help={WORKSHEET_COLUMN_HELP.warehouseQty} alignEnd />
      ),
      meta: supplyPlanningColumn("5rem", "end"),
      cell: WarehouseQtyColumnCell,
    });
  }
  if (input.showApprovedQty) {
    columns.push({
      id: "approved",
      header: () => (
        <WorksheetHeader label="Approved" help={WORKSHEET_COLUMN_HELP.approved} alignEnd />
      ),
      meta: supplyPlanningColumn("5.5rem", "end", input.approvedQtyEditable ? "control" : "text"),
      cell: ApprovedColumnCell,
    });
  }
  if (input.showApprovedQty && input.showApprovedAmount) {
    columns.push({
      id: "approvedAmount",
      header: () => (
        <WorksheetHeader
          label="Approved amount"
          help={WORKSHEET_COLUMN_HELP.approvedAmount}
          alignEnd
        />
      ),
      meta: supplyPlanningColumn("7.5rem", "end"),
      cell: ApprovedAmountColumnCell,
    });
  }
  columns.push({
    id: "spRemarks",
    header: () => <WorksheetHeader label="SP remarks" help={WORKSHEET_COLUMN_HELP.spNote} />,
    meta: supplyPlanningColumn("12rem", undefined, "control"),
    cell: SpRemarksColumnCell,
  });
  columns.push({
    id: "specialInstructions",
    header: () => (
      <WorksheetHeader
        label="Special instructions"
        help={WORKSHEET_COLUMN_HELP.specialInstructions}
      />
    ),
    meta: supplyPlanningColumn("12rem", undefined, "control"),
    cell: SpecialInstructionsColumnCell,
  });
  return columns;
}

function defaultWorksheetColumns(input: WorksheetColumnInput): DataTableColumn<ProjectedWorksheetLine>[] {
  const weights = [
    31,
    9,
    13,
    9,
    8,
    input.showApprovedQty ? 9 : 0,
    input.showSpRemarks ? 10 : 13,
    input.showSpRemarks ? 10 : 0,
    12,
    input.mode === "create" ? 5 : 0,
  ];
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const width = (index: number) => shareWidth(weights[index] ?? 0, total);
  const columns: DataTableColumn<ProjectedWorksheetLine>[] = [
    {
      id: "index",
      header: () => <span>No.</span>,
      meta: {
        width: INDEX_COLUMN_WIDTH,
        className: "whitespace-nowrap px-2 align-middle tabular-nums",
        headClassName: "whitespace-nowrap px-2",
      },
      cell: IndexColumnCell,
    },
    {
      id: "model",
      header: () => <WorksheetHeader label="SKU/Model" help={WORKSHEET_COLUMN_HELP.model} />,
      meta: fitColumn(width(0), undefined, "top"),
      cell: ModelColumnCell,
    },
    {
      id: "inventory",
      header: () => (
        <WorksheetHeader label="Branch Stock — STK" help={WORKSHEET_COLUMN_HELP.onHand} alignEnd />
      ),
      meta: fitColumn(width(1), "end"),
      cell: OnHandColumnCell,
    },
    {
      id: "sug",
      header: () => (
        <WorksheetHeader label="Suggest" help={suggestHelp(input.orderType)} alignEnd />
      ),
      meta: fitColumn(width(2), "end"),
      cell: SuggestColumnCell,
    },
    {
      id: "requested",
      header: () => (
        <WorksheetHeader
          label={input.mode === "create" ? "Qty" : "Requested"}
          help={WORKSHEET_COLUMN_HELP.requested}
          alignEnd
        />
      ),
      meta: fitColumn(width(3), "end"),
      cell: RequestedColumnCell,
    },
    {
      id: "cbm",
      header: () => <WorksheetHeader label="CBM" help={WORKSHEET_COLUMN_HELP.cbm} alignEnd />,
      meta: fitColumn(width(4), "end"),
      cell: CbmColumnCell,
    },
  ];

  if (input.showApprovedQty) {
    columns.push({
      id: "approved",
      header: () => (
        <WorksheetHeader label="Approved" help={WORKSHEET_COLUMN_HELP.approved} alignEnd />
      ),
      meta: fitColumn(width(5), "end"),
      cell: ApprovedColumnCell,
    });
  }

  columns.push({
    id: "remarks",
    header: () => (
      <WorksheetHeader label="Note" help={WORKSHEET_COLUMN_HELP.note} />
    ),
    meta: fitColumn(width(6)),
    cell: RemarksColumnCell,
  });

  if (input.showSpRemarks) {
    columns.push({
      id: "spRemarks",
      header: () => (
        <WorksheetHeader label="SP note" help={WORKSHEET_COLUMN_HELP.spNote} />
      ),
      meta: fitColumn(width(7)),
      cell: SpRemarksColumnCell,
    });
  }

  columns.push({
    id: "details",
      header: () => (
        <WorksheetHeader label="Details" help={WORKSHEET_COLUMN_HELP.details} />
      ),
    meta: fitColumn(width(8)),
    cell: DetailsColumnCell,
  });

  if (input.mode === "create") {
    columns.push({
      id: "remove",
      header: () => <span className="sr-only">Remove</span>,
      meta: fitColumn(width(9)),
      cell: RemoveColumnCell,
    });
  }

  return columns;
}

/**
 * Supply Planning sheet: every cell sits at the top of its row, and text is padded down so
 * its first line lines up with the text inside the PO# and Approved fields on the same row.
 */
const SP_TEXT_CELL = "align-top pt-3";
const SP_CONTROL_CELL = "align-top pt-1.5";

function supplyPlanningColumn(
  width: string,
  align?: DataTableColumnMeta["align"],
  content: "text" | "control" = "text",
): DataTableColumnMeta {
  return {
    width,
    align,
    className: cn(
      "min-w-0 overflow-visible whitespace-normal px-2",
      content === "control" ? SP_CONTROL_CELL : SP_TEXT_CELL,
    ),
    headClassName: "min-w-0 whitespace-normal px-2",
  };
}

function fitColumn(
  width: string,
  align?: DataTableColumnMeta["align"],
  vertical: "middle" | "top" = "middle",
): DataTableColumnMeta {
  return {
    width,
    align,
    className: cn(
      "min-w-0 overflow-visible whitespace-normal px-2",
      vertical === "top" ? "align-top" : "align-middle",
    ),
    headClassName: "min-w-0 whitespace-normal px-2",
  };
}

function worksheetRowId(row: ProjectedWorksheetLine): string {
  return row.modelId;
}

interface WorksheetBodyCellProps {
  row: { index: number; original: ProjectedWorksheetLine };
}

function IndexColumnCell({ row }: WorksheetBodyCellProps) {
  const { indexOffset } = useWorksheetGrid();
  return <span className="tabular-nums">{indexOffset + row.index + 1}</span>;
}

function ModelColumnCell({ row }: WorksheetBodyCellProps) {
  return <ModelCell row={row.original} />;
}

const LINE_TAG_CLASS: Record<WorksheetLineTag, string> = {
  Requested: "border-emerald-200 bg-emerald-50 text-emerald-800",
  Added: "border-sky-200 bg-sky-50 text-sky-800",
};

function OffShelfMark({ onPlanogram }: { onPlanogram: boolean }) {
  const label = offShelfPlanLabel(onPlanogram);
  if (!label) return null;
  return (
    <Badge
      variant="outline"
      className="border-amber-200 bg-amber-50 font-normal text-amber-800"
    >
      {label}
    </Badge>
  );
}

function SkuCodeColumnCell({ row }: WorksheetBodyCellProps) {
  const tag = worksheetLineTag(row.original);
  return (
    <div className="space-y-1">
      <p className="break-words font-medium">{row.original.skuCode}</p>
      <OffShelfMark onPlanogram={row.original.onPlanogram} />
      {tag ? (
        <Badge variant="outline" className={cn("font-normal", LINE_TAG_CLASS[tag])}>
          {tag}
        </Badge>
      ) : null}
    </div>
  );
}

function StackedInventoryColumnCell({ row }: WorksheetBodyCellProps) {
  return <InventoryStatusChips inventory={row.original.inventory.byStatus} stacked />;
}

function SalesQtyColumnCell({ row }: WorksheetBodyCellProps) {
  const line = row.original;
  if (line.salesUnavailable || line.salesQty == null) {
    return <span className="text-muted-foreground">N/A</span>;
  }
  return <span>{formatQty(line.salesQty)}</span>;
}

function RateColumnCell({ row }: WorksheetBodyCellProps) {
  const { brandSalesQty } = useWorksheetGrid();
  const line = row.original;
  const rate = worksheetModelRate(
    line.salesQty,
    line.salesUnavailable,
    brandSalesQty.get(line.brandId ?? "") ?? null,
  );
  if (rate == null) return <span className="text-muted-foreground">—</span>;
  return <span>{`${(rate * 100).toFixed(1)}%`}</span>;
}

function MilQtyColumnCell({ row }: WorksheetBodyCellProps) {
  const shelfMax = row.original.shelfMax;
  if (shelfMax == null) return <span className="text-muted-foreground">—</span>;
  return <span>{formatQty(shelfMax)}</span>;
}

function SuggestedQtyColumnCell({ row }: WorksheetBodyCellProps) {
  const { orderType } = useWorksheetGrid();
  return (
    <span title={suggestionCaption(row.original, orderType)}>
      {formatSuggestValue(row.original, orderType)}
    </span>
  );
}

function ReadOnlyRemarksColumnCell({ row }: WorksheetBodyCellProps) {
  return <RemarkText value={row.original.remarks} />;
}

function PoNumberColumnCell({ row }: WorksheetBodyCellProps) {
  const { spRemarksEditable, onPoNumberChange } = useWorksheetGrid();
  return (
    <PoNumberCell
      row={row.original}
      editable={spRemarksEditable}
      onPoNumberChange={onPoNumberChange}
    />
  );
}

function SpecialInstructionsColumnCell({ row }: WorksheetBodyCellProps) {
  const { spRemarksEditable, onSpecialInstructionsChange } = useWorksheetGrid();
  const { modelId, skuCode, specialInstructions } = row.original;
  if (!spRemarksEditable) return <RemarkText value={specialInstructions} />;
  return (
    <Input
      value={specialInstructions}
      maxLength={SAP_LINE_SPECIAL_INSTRUCTIONS_MAX}
      placeholder="Optional"
      aria-label={`Special instructions for ${skuCode}`}
      className="h-8 w-full min-w-0 px-2 text-sm"
      onChange={(event) => onSpecialInstructionsChange?.(modelId, event.target.value)}
    />
  );
}

/** Stays on the request; only Total CBM follows the approved qty. */
function SupplyPlanningCbmColumnCell({ row }: WorksheetBodyCellProps) {
  const quantity = row.original.requestedQty;
  const unit = Number.isFinite(row.original.cbm) ? row.original.cbm : 0;
  const total = Number.isFinite(quantity) && quantity > 0 ? quantity * unit : 0;
  return <>{formatWorksheetCbm(total)}</>;
}

function OnHandColumnCell({ row }: WorksheetBodyCellProps) {
  return <OnHandCell inventory={row.original.inventory} />;
}

function SuggestColumnCell({ row }: WorksheetBodyCellProps) {
  const { orderType } = useWorksheetGrid();
  return <SuggestCell row={row.original} orderType={orderType} />;
}

function RequestedColumnCell({ row }: WorksheetBodyCellProps) {
  const { mode, orderType, onRequestedQtyChange } = useWorksheetGrid();
  return (
    <RequestedCell
      row={row.original}
      mode={mode}
      orderType={orderType}
      onRequestedQtyChange={onRequestedQtyChange}
    />
  );
}

function CbmColumnCell({ row }: WorksheetBodyCellProps) {
  return (
    <>{formatWorksheetCbm(worksheetLineCbm(row.original.requestedQty, row.original.cbm))}</>
  );
}

function WarehouseQtyColumnCell({ row }: WorksheetBodyCellProps) {
  const { warehouseQtyLoading } = useWorksheetGrid();
  const { warehouseQty } = row.original;
  if (warehouseQtyLoading) return <Skeleton className="ml-auto h-4 w-8" />;
  if (warehouseQty == null) return <span className="text-muted-foreground">—</span>;
  return (
    <span className={warehouseQty === 0 || warehouseQty < row.original.requestedQty ? "font-medium text-destructive" : undefined}>
      {formatQty(warehouseQty)}
    </span>
  );
}

function ApprovedColumnCell({ row }: WorksheetBodyCellProps) {
  const { approvedQtyEditable, onApprovedQtyChange } = useWorksheetGrid();
  return (
    <ApprovedCell
      row={row.original}
      editable={approvedQtyEditable}
      onApprovedQtyChange={onApprovedQtyChange}
    />
  );
}

function ApprovedAmountColumnCell({ row }: WorksheetBodyCellProps) {
  const qty = row.original.approvedQty;
  const price = row.original.srp;
  if (qty == null || !Number.isFinite(qty)) return <span>—</span>;
  const amount = qty * (Number.isFinite(price) ? price : 0);
  return <span>{formatPeso(amount)}</span>;
}

function RemarksColumnCell({ row }: WorksheetBodyCellProps) {
  const { mode, onRemarksChange } = useWorksheetGrid();
  return (
    <RemarksCell row={row.original} mode={mode} onRemarksChange={onRemarksChange} />
  );
}

function SpRemarksColumnCell({ row }: WorksheetBodyCellProps) {
  const { columnSet, spRemarksEditable, onSpRemarksChange } = useWorksheetGrid();
  const buttonLabel = columnSet === "supply-planning" ? "SP remarks" : "SP note";
  return (
    <SpRemarksCell
      row={row.original}
      editable={spRemarksEditable}
      buttonLabel={buttonLabel}
      onSpRemarksChange={onSpRemarksChange}
    />
  );
}

function DetailsColumnCell({ row }: WorksheetBodyCellProps) {
  const { orderType } = useWorksheetGrid();
  return <LineDetails row={row.original} orderType={orderType} />;
}

function RemoveColumnCell({ row }: WorksheetBodyCellProps) {
  const { onRemoveAdditional } = useWorksheetGrid();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-8"
      onClick={() => onRemoveAdditional?.(row.original.modelId)}
      aria-label={`Remove line ${row.original.skuCode}`}
    >
      <Trash2 className="size-4" />
    </Button>
  );
}

function WorksheetLinesTable({
  rows,
  columns,
  sections = null,
  seriesTotals = null,
  minWidth,
}: {
  rows: ProjectedWorksheetLine[];
  columns: DataTableColumn<ProjectedWorksheetLine>[];
  sections?: WorksheetRequestedSections<ProjectedWorksheetLine> | null;
  /** Series view only. Rows arrive already grouped by series. */
  seriesTotals?: ReadonlyMap<string, WorksheetSeriesTotals> | null;
  minWidth?: string;
}) {
  const { approvedQtyEditable } = useWorksheetGrid();
  const table = useTable({
    features: dataTableFeatures,
    data: rows,
    columns,
    getRowId: worksheetRowId,
    manualSorting: true,
    manualPagination: true,
    autoResetPageIndex: false,
  });

  return (
    <TooltipProvider delayDuration={200}>
      <GlobalTableStickyContext.Provider value>
        <div
          className={cn(
            "min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain",
            minWidth ? "overflow-x-auto" : "overflow-x-hidden",
          )}
        >
          <table
            className="w-full table-fixed caption-bottom text-sm"
            style={minWidth ? { minWidth } : undefined}
          >
            <TableHeader>
              {table.getHeaderGroups().map((group) => (
                <TableRow key={group.id} className="hover:bg-transparent">
                  {group.headers.map((header) => {
                    const meta = header.column.columnDef.meta;
                    return (
                      <GlobalTableHead
                        key={header.id}
                        colSpan={header.colSpan}
                        style={meta?.width ? { width: meta.width } : undefined}
                        className={cn(
                          "h-auto min-h-9 bg-card px-2 py-1 align-middle text-xs font-medium normal-case tracking-normal text-muted-foreground",
                          meta?.align === "end" && "text-right",
                          meta?.headClassName,
                        )}
                      >
                        {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                      </GlobalTableHead>
                    );
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.map((row, position, pageRows) => {
                const requested = row.original.requestedQty >= 1;
                const previous = pageRows[position - 1]?.original;
                // Each page repeats the heading of the section it opens on.
                const opensSection =
                  sections !== null &&
                  (previous === undefined || previous.requestedQty >= 1 !== requested);
                const series = worksheetSeriesLabel(row.original);
                const openedSeries =
                  previous === undefined || worksheetSeriesLabel(previous) !== series
                    ? seriesTotals?.get(series)
                    : undefined;
                return (
                  <Fragment key={row.id}>
                    {opensSection ? (
                      <WorksheetSectionRow
                        requested={requested}
                        canAdd={approvedQtyEditable}
                        count={requested ? sections.requestedCount : sections.otherCount}
                        colSpan={columns.length}
                      />
                    ) : null}
                    {openedSeries ? (
                      <WorksheetSeriesRow
                        label={series}
                        totals={openedSeries}
                        colSpan={columns.length}
                      />
                    ) : null}
                    <TableRow>
                      {row.getVisibleCells().map((cell) => (
                        <TableCell
                          key={cell.id}
                          style={
                            cell.column.columnDef.meta?.width
                              ? { width: cell.column.columnDef.meta.width }
                              : undefined
                          }
                          className={bodyCellClass(cell.column.columnDef.meta)}
                        >
                          <table.FlexRender cell={cell} />
                        </TableCell>
                      ))}
                    </TableRow>
                  </Fragment>
                );
              })}
            </TableBody>
          </table>
        </div>
      </GlobalTableStickyContext.Provider>
    </TooltipProvider>
  );
}

function WorksheetSectionRow({
  requested,
  canAdd,
  count,
  colSpan,
}: {
  requested: boolean;
  /** Supply Planning can still approve more models. Off on read-only sheets. */
  canAdd: boolean;
  count: number;
  colSpan: number;
}) {
  return (
    <TableRow className="bg-muted hover:bg-muted">
      <th
        scope="colgroup"
        colSpan={colSpan}
        className="px-2 py-1.5 text-left text-xs font-semibold text-foreground"
      >
        {/* The sheet scrolls sideways on small screens; the heading stays in view. */}
        <span className="sticky left-2">
          {sectionTitle(requested, canAdd)} ({count.toLocaleString()})
          {requested || !canAdd ? null : (
            <span className="ml-2 font-normal">Enter an approved qty to add one to this order.</span>
          )}
        </span>
      </th>
    </TableRow>
  );
}

/** No. and SKU/Model hold the label; Inventory and Sales hold the totals. */
const SERIES_ROW_LEADING_COLUMNS = 4;

/** Supply Planning heading. Follows the first four columns of `supplyPlanningColumns`. */
function WorksheetSeriesRow({
  label,
  totals,
  colSpan,
}: {
  label: string;
  totals: WorksheetSeriesTotals;
  colSpan: number;
}) {
  return (
    <TableRow className="bg-muted text-xs hover:bg-muted">
      <th
        scope="rowgroup"
        colSpan={2}
        className="px-2 py-1.5 text-left font-semibold break-words text-foreground"
      >
        {label}
      </th>
      <TableCell className="px-2 py-1.5 font-semibold tabular-nums">
        STK {formatQty(totals.stockQty)}
      </TableCell>
      <TableCell className="px-2 py-1.5 text-right font-semibold tabular-nums">
        {totals.salesQty == null ? "N/A" : formatQty(totals.salesQty)}
      </TableCell>
      <TableCell
        colSpan={colSpan - SERIES_ROW_LEADING_COLUMNS}
        className="px-2 py-1.5 pl-6 text-muted-foreground tabular-nums"
      >
        {seriesModelCountLabel(totals.modelCount)} · Order qty {formatQty(totals.requestedQty)}
      </TableCell>
    </TableRow>
  );
}

function sectionTitle(requested: boolean, canAdd: boolean): string {
  if (requested) return "Requested";
  return canAdd ? "Other models" : "Added by Supply Planning";
}

function bodyCellClass(meta: DataTableColumnMeta | undefined): string {
  return cn(
    "px-2 py-1.5 align-middle",
    meta?.align === "end" && "text-right tabular-nums",
    meta?.className,
  );
}

function ModelCell({ row }: { row: ProjectedWorksheetLine }) {
  return (
    <div className="min-w-0 space-y-1">
      <WorksheetModelLabel skuCode={row.skuCode} name={row.name} />
      <OffShelfMark onPlanogram={row.onPlanogram} />
    </div>
  );
}

function ShelfMaxLine({ shelfMax }: { shelfMax: number | null }) {
  if (shelfMax == null) return null;
  return (
    <span className="block max-w-full text-right text-[11px] font-normal leading-tight whitespace-normal text-muted-foreground">
      Max Qty {formatQty(shelfMax)}
    </span>
  );
}

function SuggestCell({
  row,
  orderType,
}: {
  row: ProjectedWorksheetLine;
  orderType: BranchOrderType;
}) {
  const caption = suggestionCaption(row, orderType);
  const shelf = <ShelfMaxLine shelfMax={row.shelfMax} />;
  if (
    orderType === "auto_replenish" &&
    row.suggestionUnavailableReason === NO_PLANNING_SUGGESTION_MESSAGE
  ) {
    return (
      <span className="flex w-full min-w-0 flex-col items-end gap-1 text-right leading-tight">
        <span className="text-xs whitespace-normal text-muted-foreground">
          {NO_PLANNING_SUGGESTION_MESSAGE}
        </span>
        {shelf}
      </span>
    );
  }
  if (row.sugQty == null) {
    return (
      <span className="flex w-full min-w-0 flex-col items-end gap-1 leading-tight" title={caption}>
        <span className="text-muted-foreground">—</span>
        {shelf}
      </span>
    );
  }
  return (
    <span className="flex w-full min-w-0 flex-col items-end gap-1 leading-tight" title={caption}>
      <span className={cn("tabular-nums", row.sugQty === 0 && "text-muted-foreground")}>
        {formatQty(row.sugQty)}
      </span>
      {shelf}
    </span>
  );
}

function OnHandCell({ inventory }: { inventory: OrderWorksheetInventory }) {
  return <span title={stockHoverTitle(inventory)}>{formatQty(inventory.onHandQty)}</span>;
}

function stockHoverTitle(inventory: OrderWorksheetInventory): string {
  return [
    `Branch Stock — STK ${formatQty(inventory.onHandQty)}`,
    `Available to sell ${formatQty(inventory.availableToSellQty)}`,
    `Defective ${formatQty(inventory.defectiveQty)}`,
    `Awaiting pull-out ${formatQty(inventory.awaitingPulloutQty)}`,
    `Incoming to Branch — DIT ${formatQty(inventory.transitIncomingQty)}`,
    `In transit, going out ${formatQty(inventory.transitOutgoingQty)}`,
    `In transit, not classified ${formatQty(inventory.transitUnclassifiedQty)}`,
  ].join(", ");
}

function LineDetails({
  row,
  orderType,
  className,
}: {
  row: ProjectedWorksheetLine;
  orderType: BranchOrderType;
  className?: string;
}) {
  const inventory = row.inventory;
  const extra = inventory.byStatus.filter(
    (status) => status.count > 0 && !NAMED_STATUS_CODES.has(status.code),
  );
  const source = row.additionalItem
    ? "Added for this order"
    : row.onPlanogram
      ? "On the planogram"
      : "Not on the planogram";

  return (
    <Popover modal>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={cn(
            "h-7 max-w-full min-w-0 justify-self-end px-1 text-xs font-normal text-muted-foreground",
            className,
          )}
          aria-label={`Details for ${row.skuCode}`}
        >
          Details
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={16}
        className="z-[100] max-h-[min(70svh,var(--radix-popover-content-available-height))] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto p-0"
      >
        <div className="border-b px-3 py-2.5">
          <p className="font-medium">{row.skuCode}</p>
          <p className="text-sm text-muted-foreground">{row.name}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {source}
            {row.brandName ? ` · ${row.brandName}` : ""}
          </p>
        </div>
        <div className="space-y-3 px-3 py-2.5">
          <DetailList
            title="Stock"
            rows={[
              { label: "Branch Stock — STK", value: formatQty(inventory.onHandQty) },
              { label: "Available to sell", value: formatQty(inventory.availableToSellQty) },
              { label: "Defective", value: formatQty(inventory.defectiveQty) },
              { label: "Awaiting pull-out", value: formatQty(inventory.awaitingPulloutQty) },
              { label: "Incoming to Branch — DIT", value: formatQty(inventory.transitIncomingQty) },
              { label: "In transit, going out", value: formatQty(inventory.transitOutgoingQty) },
              {
                label: "In transit, not classified",
                value: formatQty(inventory.transitUnclassifiedQty),
              },
              ...extra.map((status) => ({
                label: status.code,
                value: formatQty(status.count),
              })),
            ]}
          />
          <DetailList
            title="Orders"
            rows={[
              { label: "Sold", value: formatCount(row.salesQty, row.salesUnavailable) },
              { label: "Incoming", value: formatQty(row.incomingQty) },
              { label: "Open orders", value: formatQty(row.outstandingOrderQty) },
            ]}
          />
          {row.remarks.trim() ? (
            <p className="text-sm whitespace-pre-wrap">
              <span className="text-muted-foreground">Note. </span>
              {row.remarks.trim()}
            </p>
          ) : null}
          {row.spRemarks.trim() ? (
            <p className="text-sm whitespace-pre-wrap">
              <span className="text-muted-foreground">SP note. </span>
              {row.spRemarks.trim()}
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">{suggestionCaption(row, orderType)}</p>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function DetailList({
  title,
  rows,
}: {
  title: string;
  rows: { label: string; value: string }[];
}) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-muted-foreground">{title}</p>
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 text-sm">
        {rows.map((row) => (
          <div key={row.label} className="contents">
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd
              className={cn(
                "text-right tabular-nums",
                (row.value === "0" || row.value === "N/A") && "text-muted-foreground",
              )}
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function RequestedCell({
  row,
  mode,
  orderType,
  onRequestedQtyChange,
  prominent = false,
  column = false,
}: {
  row: ProjectedWorksheetLine;
  mode: OrderWorksheetProps["mode"];
  orderType: BranchOrderType;
  onRequestedQtyChange?: OrderWorksheetProps["onRequestedQtyChange"];
  /** Larger quantity field. The review table keeps the compact field. */
  prominent?: boolean;
  /** Create-mode column: a short field centered under Qty. */
  column?: boolean;
}) {
  if (mode !== "create") {
    return <span>{formatQty(row.requestedQty)}</span>;
  }
  const blockedReason = requestBlockedReason(row);
  return (
    <Input
      type="number"
      size={4}
      min={0}
      max={orderType === "manual" && row.sugQty != null ? row.sugQty : undefined}
      disabled={!row.requestable}
      className={cn(
        column
          ? "h-8 w-full min-w-0 max-w-full justify-self-center rounded-lg border-transparent bg-muted px-1 text-center text-sm tabular-nums shadow-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          : prominent
            ? "h-11 w-20 shrink-0 text-center text-base font-medium tabular-nums"
            : "ml-auto h-8 w-full min-w-0 text-right",
        !row.requestable && "bg-muted",
      )}
      value={qtyInputValue(row.requestedQty)}
      placeholder="0"
      inputMode="numeric"
      title={blockedReason}
      aria-label={`Requested quantity for ${row.skuCode}`}
      onChange={(event) => onRequestedQtyChange?.(row.modelId, parseQtyInput(event.target.value))}
    />
  );
}

/** Why a create row cannot take a quantity, or undefined when it can. */
function requestBlockedReason(row: ProjectedWorksheetLine): string | undefined {
  if (row.requestable) return undefined;
  if (row.outOfStock) return "No warehouse stock";
  return row.onPlanogram && row.sugQty === 0 ? "At Max Qty" : "Not available to order";
}

/** Line above the create list. Names no quantity: requesters must not see warehouse stock. */
function requestStockNotice(
  rows: readonly ProjectedWorksheetLine[],
  unreadable: boolean,
): string | null {
  if (unreadable) {
    return "Warehouse stock could not be checked. You can still order; Supply Planning reviews stock before approving.";
  }
  return rows.some((row) => row.outOfStock)
    ? "Quantity is locked on models with no warehouse stock."
    : null;
}

function ApprovedCell({
  row,
  editable,
  onApprovedQtyChange,
}: {
  row: ProjectedWorksheetLine;
  editable: boolean;
  onApprovedQtyChange?: OrderWorksheetProps["onApprovedQtyChange"];
}) {
  if (!editable) {
    return <span>{row.approvedQty == null ? "—" : formatQty(row.approvedQty)}</span>;
  }
  return (
    <Input
      type="number"
      size={4}
      min={0}
      max={row.warehouseQty}
      step={1}
      disabled={row.outOfStock}
      title={row.outOfStock ? "No stock in the source warehouse" : undefined}
      className={cn("ml-auto h-8 w-full min-w-0 text-right", row.outOfStock && "bg-muted")}
      value={row.approvedQty == null ? "" : qtyInputValue(row.approvedQty)}
      placeholder="0"
      inputMode="numeric"
      aria-label={`Approved quantity for ${row.skuCode}`}
      onChange={(event) => onApprovedQtyChange?.(row.modelId, parseQtyInput(event.target.value))}
    />
  );
}

function RemarksCell({
  row,
  mode,
  onRemarksChange,
}: {
  row: ProjectedWorksheetLine;
  mode: OrderWorksheetProps["mode"];
  onRemarksChange?: OrderWorksheetProps["onRemarksChange"];
}) {
  switch (mode) {
    case "view":
      return <RemarkText value={row.remarks} />;
    case "review":
      return (
        <LineNotePopover
          skuCode={row.skuCode}
          value={row.remarks}
          buttonLabel="Note"
          label={`Requester remarks for ${row.skuCode}`}
          help={WORKSHEET_COLUMN_HELP.note}
          buttonClassName="whitespace-nowrap"
        />
      );
    case "create":
      return (
        <LineNotePopover
          skuCode={row.skuCode}
          value={row.remarks}
          buttonLabel="Note"
          label={`Requester remarks for ${row.skuCode}`}
          help={WORKSHEET_COLUMN_HELP.note}
          placeholder="Optional"
          triggerDisabled={!row.requestable && row.requestedQty < 1}
          fieldDisabled={!row.requestable && row.requestedQty < 1}
          onChange={(value) => onRemarksChange?.(row.modelId, value)}
        />
      );
    default: {
      const _exhaustive: never = mode;
      return _exhaustive;
    }
  }
}

function PoNumberCell({
  row,
  editable,
  disabled = false,
  inputClassName,
  onPoNumberChange,
}: {
  row: ProjectedWorksheetLine;
  editable: boolean;
  /** The line cannot be ordered, so it cannot take a PO number. */
  disabled?: boolean;
  inputClassName?: string;
  onPoNumberChange?: OrderWorksheetProps["onPoNumberChange"];
}) {
  const value = row.poNumber;
  const tooLong = value.trim().length > SAP_LINE_PO_NUMBER_MAX;
  if (!editable) return <RemarkText value={value} />;
  return (
    <div className="space-y-1">
      <Input
        value={value}
        disabled={disabled}
        maxLength={SAP_LINE_PO_NUMBER_MAX}
        placeholder="Optional"
        aria-label={`PO number for ${row.skuCode}`}
        aria-invalid={tooLong || undefined}
        className={cn("h-8 w-full min-w-0 px-2 text-sm", inputClassName)}
        onChange={(event) => onPoNumberChange?.(row.modelId, event.target.value)}
      />
      {tooLong ? (
        <p className="text-xs text-destructive">
          PO# can be at most {SAP_LINE_PO_NUMBER_MAX} characters.
        </p>
      ) : null}
    </div>
  );
}

function SpRemarksCell({
  row,
  editable,
  buttonLabel = "SP note",
  onSpRemarksChange,
}: {
  row: ProjectedWorksheetLine;
  editable: boolean;
  buttonLabel?: string;
  onSpRemarksChange?: OrderWorksheetProps["onSpRemarksChange"];
}) {
  if (!editable) return <RemarkText value={row.spRemarks} />;
  // Typed in place and read in full: long remarks grow up to a few lines, then scroll.
  return (
    <Textarea
      value={row.spRemarks}
      rows={2}
      placeholder="Optional"
      aria-label={`${buttonLabel} for ${row.skuCode}`}
      className="field-sizing-content max-h-28 min-h-9 resize-none overflow-y-auto px-2 py-1.5 text-sm"
      onChange={(event) => onSpRemarksChange?.(row.modelId, event.target.value)}
    />
  );
}

function WorksheetFilters({
  filter,
  brands,
  hideBrandFilter = false,
  onChange,
  action,
}: {
  filter: WorksheetLineFilter;
  brands: OrderAnalyticsBrand[];
  hideBrandFilter?: boolean;
  onChange: (next: WorksheetLineFilter) => void;
  action?: ReactNode;
}) {
  const searchId = useId();
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-muted/20 px-3 py-2">
      <Input
        id={searchId}
        aria-label="Search model code or name"
        value={filter.modelSearch}
        placeholder="Search model code or name"
        className="h-8 w-full min-w-0 bg-card sm:w-64"
        onChange={(event) => onChange({ ...filter, modelSearch: event.target.value })}
      />
      {hideBrandFilter || brands.length === 0 ? null : (
        <SearchableSelect
          className="w-full sm:w-52"
          popoverClassName="z-[100]"
          options={brands.map((brand) => ({ id: brand.id, label: brand.name }))}
          value={filter.brandId}
          onChange={(brandId) => onChange({ ...filter, brandId })}
          allowClear
          placeholder="All brands"
          searchPlaceholder="Search brands…"
        />
      )}
      <label className="flex h-8 items-center gap-2 px-1 text-sm whitespace-nowrap text-muted-foreground">
        <Checkbox
          checked={filter.orderedOnly}
          onCheckedChange={(checked) => onChange({ ...filter, orderedOnly: checked === true })}
        />
        With a quantity
      </label>
      {action ? <div className="ml-auto shrink-0">{action}</div> : null}
    </div>
  );
}

export function SupplyPlanningFigures({
  figures,
  inventoryAsOf,
  loading = false,
}: {
  figures: WorksheetPlanningFigures | null;
  inventoryAsOf: string | null;
  loading?: boolean;
}) {
  if (!figures) {
    return (
      <p className="text-sm text-muted-foreground">
        {loading ? "Loading planning figures…" : "Planning figures appear with the worksheet."}
      </p>
    );
  }

  const dii = formatDii(figures.computedDii, figures.diiUnavailableReason, figures.salesUnavailable);
  const counted = inventoryAsOf ? formatAsOf(inventoryAsOf) : "N/A";
  const countedHint = counted === "N/A" ? null : `Counted ${counted}`;

  const cards: { label: string; value: string; hint: string | null }[] = [
    {
      label: "Branch quota",
      value: figures.quotaQty == null ? "—" : formatQty(figures.quotaQty),
      hint: "This month",
    },
    { label: "Computed DII", value: dii.value, hint: dii.hint },
    { label: "Target DII", value: formatTargetDii(figures.targetDiiDays), hint: "Branch quota" },
    {
      label: "Inventory amount",
      value: formatPeso(figures.inventoryAmount),
      hint: countedHint,
    },
    {
      label: "Approved order amount",
      value: formatPeso(figures.approvedOrderAmount),
      hint: null,
    },
    {
      label: "Total inventory amount",
      value: formatPeso(figures.totalInventoryAmount),
      hint: null,
    },
    {
      label: "Total CBM",
      value: formatWorksheetCbm(figures.totalCbm),
      hint: null,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 2xl:grid-cols-7">
      {cards.map((card) => (
        <div key={card.label} className="min-w-0 rounded-lg border bg-card px-3 py-2">
          <p className="text-xs text-muted-foreground">{card.label}</p>
          <p className="truncate text-base font-semibold tabular-nums tracking-tight" title={card.value}>
            {card.value}
          </p>
          {card.hint ? (
            <p className="text-xs leading-snug text-muted-foreground">{card.hint}</p>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** Branch Quotas Target DII in days, or "—" when the brand has none. */
function formatTargetDii(days: number | null | undefined): string {
  if (days == null || !Number.isFinite(days)) return "—";
  const rounded = Number.isInteger(days) ? String(days) : days.toFixed(1);
  return `${rounded} days`;
}

function WorksheetSummary({
  mode,
  summaryMode,
  summary,
  snapshot,
  snapshotAtLabel,
  totals,
  showApprovedQty,
}: {
  mode: OrderWorksheetProps["mode"];
  summaryMode: OrderWorksheetProps["summaryMode"];
  summary: OrderWorksheetSummary | null;
  snapshot: OrderReviewSnapshot | null;
  snapshotAtLabel: string | null;
  totals: ReturnType<typeof worksheetOrderTotals>;
  showApprovedQty: boolean;
}) {
  if (summaryMode === "missing-snapshot") {
    return (
      <div className="space-y-1">
        <SummaryStrip
          dii={{ value: "N/A", hint: null }}
          stockValue="N/A"
          stockHint={null}
          totals={totals}
          showApprovedQty={showApprovedQty}
          compact
        />
        <p className="text-sm text-muted-foreground">{APPROVED_BEFORE_REVIEW_RECORD}</p>
      </div>
    );
  }

  const source = summaryMode === "snapshot" ? snapshot : summary;
  if (!source) {
    return <p className="text-sm text-muted-foreground">Loading worksheet summary…</p>;
  }

  const diiBase = formatDii(source.computedDii, source.diiUnavailableReason, source.salesUnavailable);
  const counted = formatAsOf(source.inventoryAsOf);
  const sentence = summarySentence(mode, summaryMode, snapshotAtLabel);
  const countedHint = counted === "N/A" ? null : `Counted ${counted}`;

  return (
    <div className="space-y-1">
      <SummaryStrip
        dii={{
          value: diiBase.value,
          hint: diiBase.hint ?? plainSalesPeriod(source.salesPeriodLabel),
        }}
        targetDii={summaryMode === "snapshot" ? undefined : formatTargetDii(summary?.targetDiiDays)}
        stockValue={formatPeso(source.inventoryAmount)}
        stockHint={countedHint}
        totals={totals}
        showApprovedQty={showApprovedQty}
        compact
      />
      {sentence ? (
        <p className={cn("text-muted-foreground", mode === "create" ? "text-sm" : "text-xs")}>
          {sentence}
        </p>
      ) : null}
    </div>
  );
}

export function OrderWorksheetAsideSummary({
  summary,
  figures,
  totals,
  loading = false,
}: {
  summary: OrderWorksheetSummary | null;
  /** DII and stock for the selected brand. Totals stay on the whole order. */
  figures: WorksheetPlanningFigures | null;
  totals: ReturnType<typeof worksheetOrderTotals>;
  loading?: boolean;
}) {
  if (!summary || !figures) {
    return (
      <p className="text-right text-sm text-muted-foreground">
        {loading ? "Loading stock and totals…" : "Stock and totals appear after a branch is selected."}
      </p>
    );
  }

  const dii = formatDii(figures.computedDii, figures.diiUnavailableReason, figures.salesUnavailable);
  const counted = formatAsOf(summary.inventoryAsOf);
  const countedHint = counted === "N/A" ? null : `Counted ${counted}`;
  const diiHint = dii.hint ?? plainSalesPeriod(summary.salesPeriodLabel);
  const sentence = summarySentence("create", "current", null);
  const rows: { label: string; value: string; hint: string | null; strong?: boolean }[] = [
    { label: "Computed DII", value: dii.value, hint: diiHint },
    { label: "Target DII", value: formatTargetDii(figures.targetDiiDays), hint: "Branch quota" },
    { label: "Stock value", value: formatPeso(figures.inventoryAmount), hint: countedHint },
    {
      label: "Requested value",
      value: formatPeso(totals.requestedAmount),
      hint: null,
      strong: true,
    },
    { label: "Total CBM", value: formatWorksheetCbm(totals.requestedCbm), hint: null },
  ];

  return (
    <div className="flex justify-end">
      <div className="w-full max-w-sm space-y-3">
        <dl className="space-y-2.5">
          {rows.map((row) => (
            <div key={row.label} className="flex items-start justify-between gap-8">
              <dt
                className={cn(
                  "min-w-0 text-sm",
                  row.strong ? "font-medium text-foreground" : "text-muted-foreground",
                )}
              >
                {row.label}
                {row.hint ? (
                  <span className="mt-0.5 block text-xs font-normal leading-snug text-muted-foreground">
                    {row.hint}
                  </span>
                ) : null}
              </dt>
              <dd
                className={cn(
                  "shrink-0 text-right tabular-nums text-foreground",
                  row.strong ? "text-base font-semibold" : "text-sm",
                )}
              >
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
        {sentence ? (
          <p className="text-xs leading-relaxed text-muted-foreground">{sentence}</p>
        ) : null}
      </div>
    </div>
  );
}

function summarySentence(
  mode: OrderWorksheetProps["mode"],
  summaryMode: OrderWorksheetProps["summaryMode"],
  snapshotAtLabel: string | null,
): string | null {
  if (summaryMode === "snapshot") {
    return snapshotAtLabel
      ? `These totals were saved when the order was approved on ${snapshotAtLabel}. Stock in the list is today's count.`
      : "These totals were saved when the order was approved. Stock in the list is today's count.";
  }
  switch (mode) {
    case "create":
    case "review":
    case "view":
      return "Stock in this list is what the branch has today.";
    default: {
      const _exhaustive: never = mode;
      return _exhaustive;
    }
  }
}

function SummaryStrip({
  dii,
  targetDii,
  stockValue,
  stockHint,
  totals,
  showApprovedQty,
  fullFigures = false,
  compact = false,
}: {
  dii?: { value: string; hint: string | null };
  /** Formatted Target DII; omitted where the figure is not known (saved review records). */
  targetDii?: string;
  stockValue?: string;
  stockHint?: string | null;
  totals: ReturnType<typeof worksheetOrderTotals>;
  showApprovedQty: boolean;
  fullFigures?: boolean;
  compact?: boolean;
}) {
  return (
    <div
      className={
        fullFigures
          ? "flex flex-wrap items-start gap-x-10 gap-y-4"
          : compact
            ? "flex flex-wrap items-start gap-x-6 gap-y-3"
            : cn(
                "grid items-start gap-x-8 gap-y-3",
                showApprovedQty ? "grid-cols-2 sm:grid-cols-3 xl:grid-cols-5" : "grid-cols-2 sm:grid-cols-4",
              )
      }
    >
      {dii ? (
        <SummaryStat label="Computed DII" value={dii.value} hint={dii.hint} full={fullFigures} compact={compact} />
      ) : null}
      {targetDii ? (
        <SummaryStat label="Target DII" value={targetDii} full={fullFigures} compact={compact} />
      ) : null}
      {stockValue ? (
        <SummaryStat
          label={fullFigures ? "Stock value at selling price" : "Stock value"}
          value={stockValue}
          hint={stockHint}
          full={fullFigures}
          compact={compact}
        />
      ) : null}
      <SummaryStat
        label="Requested"
        value={formatPeso(totals.requestedAmount)}
        full={fullFigures}
        compact={compact}
      />
      <SummaryStat
        label="Total CBM"
        value={formatWorksheetCbm(totals.requestedCbm)}
        full={fullFigures}
        compact={compact}
      />
      {showApprovedQty ? (
        <SummaryStat
          label="Approved"
          value={formatPeso(totals.approvedAmount)}
          hint={`CBM ${totals.approvedCbm.toFixed(4)}`}
          full={fullFigures}
          compact={compact}
        />
      ) : null}
    </div>
  );
}

function SummaryStat({
  label,
  value,
  hint,
  full = false,
  compact = false,
}: {
  label: string;
  value: string;
  hint?: string | null;
  full?: boolean;
  compact?: boolean;
}) {
  return (
    <div className={full || compact ? "shrink-0" : "min-w-0"}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={cn(
          "font-semibold tabular-nums tracking-tight",
          compact ? "whitespace-nowrap text-base" : "text-2xl",
          full && "whitespace-nowrap",
          !full && !compact && "truncate",
        )}
        title={full || compact ? undefined : value}
      >
        {value}
      </p>
      {hint ? (
        <p
          className={cn(
            "text-xs text-muted-foreground",
            compact && "max-w-44 whitespace-normal leading-snug",
            full && "whitespace-normal",
            !full && !compact && "truncate",
          )}
          title={full || compact ? undefined : hint}
        >
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function RemarkText({ value }: { value: string }) {
  const trimmed = value.trim();
  if (!trimmed) return <span className="text-muted-foreground">—</span>;
  return (
    <p className="max-h-28 overflow-y-auto break-words whitespace-pre-wrap font-normal">{trimmed}</p>
  );
}

function shelfSuggestionCaption(row: ProjectedWorksheetLine): string {
  const shelf = row.shelfMax == null ? "no Max Qty" : `Max Qty ${formatQty(row.shelfMax)}`;
  const formula = `Suggestion uses ${shelf} minus units on hand. Incoming and open orders are not subtracted.`;
  if (row.sugQty != null) return formula;
  const why =
    row.suggestionUnavailableReason === OFF_PLANOGRAM_SUGGESTION_REASON
      ? "This model is not on the planogram."
      : (row.suggestionUnavailableReason ?? "No suggestion for this model.");
  return `${why} ${formula}`;
}

function suggestionCaption(row: ProjectedWorksheetLine, orderType: BranchOrderType): string {
  switch (orderType) {
    case "auto_replenish":
      if (row.suggestionUnavailableReason === NO_PLANNING_SUGGESTION_MESSAGE) {
        return NO_PLANNING_SUGGESTION_MESSAGE;
      }
      return "This comes from the released plan. It is the remaining Drop 1 after quantities already on a draft or order.";
    case "manual":
    case "special":
      return shelfSuggestionCaption(row);
    default: {
      const _exhaustive: never = orderType;
      return _exhaustive;
    }
  }
}

function formatQty(value: number): string {
  return value.toLocaleString();
}


function formatCount(value: number | null, unavailable: boolean): string {
  if (unavailable || value == null) return "N/A";
  return formatQty(value);
}

function formatDii(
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

function plainSalesPeriod(label: string): string | null {
  const plain = label.replace(/\s*\([^)]*\)\s*$/, "").trim();
  return plain.length > 0 ? plain : null;
}

function formatAsOf(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "N/A";
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function WorksheetSkeleton({
  showApproved,
  showSpRemarks,
}: {
  showApproved: boolean;
  showSpRemarks: boolean;
}) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading order worksheet"
      className="space-y-2 p-3"
    >
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="flex gap-2">
          <Skeleton className="h-8 flex-1" />
          <Skeleton className="h-8 w-16" />
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-8 w-20" />
          <Skeleton className="h-8 w-20" />
          {showApproved ? <Skeleton className="h-8 w-20" /> : null}
          {showSpRemarks ? <Skeleton className="h-8 w-28" /> : null}
        </div>
      ))}
    </div>
  );
}
