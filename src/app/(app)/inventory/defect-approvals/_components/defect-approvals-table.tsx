"use client";

import { createColumnHelper, type RowSelectionState } from "@tanstack/react-table";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { TableSelectionBadge } from "@/components/data-table/table-selection-badge";
import {
  DEFAULT_TABLE_PAGE_SIZE,
  parseTablePageSize,
  type TablePageSize,
} from "@/components/data-table/table-page-size";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  approveInventoryDefectAction,
  rejectInventoryDefectAction,
} from "@/features/inventory/actions/defect.actions";
import {
  DataTable,
  type DataTableColumn,
  type DataTableFeatures,
} from "@/lib/data-table";
import { cn } from "@/utils/cn";

export interface PendingDefectApprovalRow {
  id: string;
  reason: string;
  remarks: string | null;
  reportedAt: string;
  branch: { id: string; name: string; sapCode: string | null };
  serialNumber: {
    id: string;
    serialNo: string;
    model: { skuCode: string; name: string };
  };
  photos: Array<{ id: string; fileName: string; url: string }>;
}

interface DefectApprovalsTableProps {
  result: {
    items: PendingDefectApprovalRow[];
    total: number;
    page: number;
    limit: number;
  };
}

type PictureFilter = "all" | "with" | "without";
type DecisionKind = "approve" | "reject";

interface PendingDecision {
  kind: DecisionKind;
  ids: string[];
}

type ReportSelection = RowSelectionState;

const NO_DEFECT_PICTURE = "No picture was attached";
const SEARCH_PLACEHOLDER = "Search serial, branch, model, or defect";

/**
 * Phone rows leave table layout so remarks and pictures cannot squeeze the
 * serial into one letter per line. The serial stays on one line, the branch
 * wraps on words, and the two buttons stay on the row. The details chevron
 * holds the rest.
 */
const PHONE_DEFECT_TABLE_CLASS =
  "w-full max-md:block max-md:[&_thead]:block max-md:[&_thead]:w-full max-md:[&_tbody]:block max-md:[&_tbody]:w-full max-md:[&_tr]:flex max-md:[&_tr]:w-full max-md:[&_tr]:items-start";

const INDEX_COLUMN_CLASS = "w-10 shrink-0 whitespace-nowrap tabular-nums text-muted-foreground";
const SERIAL_COLUMN_CLASS = "min-w-[8rem] max-md:shrink-0 font-mono";
const BRANCH_COLUMN_CLASS = "max-md:min-w-[5.5rem] max-md:flex-1";
const DECISION_COLUMN_CLASS = "w-auto shrink-0 whitespace-nowrap";

const approvalColumn = createColumnHelper<DataTableFeatures, PendingDefectApprovalRow>();

function queueHref(page: number, limit: number): string {
  const params = new URLSearchParams();
  if (page > 1) params.set("page", String(page));
  if (limit !== DEFAULT_TABLE_PAGE_SIZE) params.set("limit", String(limit));
  const query = params.toString();
  return query ? `/inventory/defect-approvals?${query}` : "/inventory/defect-approvals";
}

function formatRequestedDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-PH", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function modelLabel(model: { name: string; skuCode: string }): string {
  const name = model.name.trim();
  const sku = model.skuCode.trim();
  if (!name) return sku || "—";
  if (!sku || sku === name) return name;
  return `${name} / ${sku}`;
}

function searchText(row: PendingDefectApprovalRow): string {
  return [
    row.serialNumber.serialNo,
    row.branch.name,
    row.branch.sapCode ?? "",
    row.serialNumber.model.name,
    row.serialNumber.model.skuCode,
    row.reason,
    row.remarks ?? "",
  ]
    .join(" ")
    .toLowerCase();
}

function matchesPicture(row: PendingDefectApprovalRow, filter: PictureFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "with":
      return row.photos.length > 0;
    case "without":
      return row.photos.length === 0;
    default: {
      const exhaustive: never = filter;
      return exhaustive;
    }
  }
}

function decisionQuestion(kind: DecisionKind, count: number): string {
  const noun = count === 1 ? "this defect report" : "these defect reports";
  switch (kind) {
    case "approve":
      return `Are you sure you want to approve ${noun}?`;
    case "reject":
      return `Are you sure you want to reject ${noun}?`;
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

function decisionDetail(kind: DecisionKind): string {
  switch (kind) {
    case "approve":
      return "Approve marks the unit defective.";
    case "reject":
      return "Reject leaves the unit as it is. A reason is required.";
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

function ReportedDefectCell({
  reason,
  remarks,
}: {
  reason: string;
  remarks: string | null;
}) {
  const note = remarks?.trim();
  return (
    <div className="min-w-0 space-y-1">
      <p className="whitespace-normal break-words">{reason}</p>
      {note ? (
        <p className="whitespace-normal break-words text-muted-foreground">{note}</p>
      ) : null}
    </div>
  );
}

function DefectApprovalPhotos({ photos }: { photos: PendingDefectApprovalRow["photos"] }) {
  if (photos.length === 0) {
    return <p className="text-sm text-muted-foreground">{NO_DEFECT_PICTURE}</p>;
  }
  return (
    <ul className="flex flex-wrap gap-2">
      {photos.map((photo) => (
        <li key={photo.id}>
          <a
            href={photo.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex"
          >
            <Image
              src={photo.url}
              alt={photo.fileName}
              width={48}
              height={48}
              unoptimized
              className="h-12 w-12 rounded-md border object-cover"
            />
          </a>
        </li>
      ))}
    </ul>
  );
}

function PictureFilterCards({
  total,
  withPicture,
  withoutPicture,
  filter,
  onSelect,
}: {
  total: number;
  withPicture: number;
  withoutPicture: number;
  filter: PictureFilter;
  onSelect: (next: PictureFilter) => void;
}) {
  const loadedCount = withPicture + withoutPicture;
  const pictureCountsAreThisPage = total !== loadedCount;
  const cards: Array<{ key: PictureFilter; label: string; value: number; hint?: string }> = [
    { key: "all", label: "All pending", value: total },
    {
      key: "with",
      label: "With a picture",
      value: withPicture,
      hint: pictureCountsAreThisPage ? "On this page" : undefined,
    },
    {
      key: "without",
      label: "Without a picture",
      value: withoutPicture,
      hint: pictureCountsAreThisPage ? "On this page" : undefined,
    },
  ];

  return (
    <div className="responsive-card-grid">
      {cards.map((card) => {
        const selected = filter === card.key;
        return (
          <button
            key={card.key}
            type="button"
            aria-pressed={selected}
            onClick={() => onSelect(card.key)}
            className={cn(
              "min-w-0 rounded-xl border bg-card p-3 text-left shadow-sm transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-4",
              selected && "ring-2 ring-primary",
            )}
          >
            <p className="text-sm leading-snug text-muted-foreground">{card.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{card.value.toLocaleString()}</p>
            {card.hint ? <p className="mt-1 text-xs text-muted-foreground">{card.hint}</p> : null}
          </button>
        );
      })}
    </div>
  );
}

export function DefectApprovalsTable({ result }: DefectApprovalsTableProps) {
  const router = useRouter();
  const [deciding, setDeciding] = useState(false);
  const [query, setQuery] = useState("");
  const [pictureFilter, setPictureFilter] = useState<PictureFilter>("all");
  const [rowSelection, setRowSelection] = useState<ReportSelection>({});
  const [pendingDecision, setPendingDecision] = useState<PendingDecision | null>(null);
  const [decisionRemarks, setDecisionRemarks] = useState("");
  const pageSize = parseTablePageSize(result.limit);
  const totalPages = Math.max(1, Math.ceil(result.total / Math.max(result.limit, 1)));
  const indexOffset = Math.max(0, result.page - 1) * result.limit;
  const needle = query.trim().toLowerCase();
  const visibleRows = result.items.filter((row) => {
    if (!matchesPicture(row, pictureFilter)) return false;
    if (!needle) return true;
    return searchText(row).includes(needle);
  });
  const withPicture = result.items.filter((row) => row.photos.length > 0).length;
  const withoutPicture = result.items.length - withPicture;
  const selectedIds = visibleRows.filter((row) => rowSelection[row.id]).map((row) => row.id);
  const remarksMissing =
    pendingDecision?.kind === "reject" && decisionRemarks.trim() === "";

  function selectPictureFilter(next: PictureFilter) {
    setPictureFilter((current) => {
      if (next === "all" || current === next) return "all";
      return next;
    });
  }

  function requestDecision(kind: DecisionKind, ids: string[]) {
    if (deciding || ids.length === 0) return;
    setDecisionRemarks("");
    setPendingDecision({ kind, ids });
  }

  async function confirmDecision() {
    if (!pendingDecision || deciding) return;
    const remarks = decisionRemarks.trim();
    if (pendingDecision.kind === "reject" && remarks === "") return;

    const { kind, ids } = pendingDecision;
    setDeciding(true);
    let errorMessage: string | null = null;
    for (const reportId of ids) {
      const decision = await decideReport(kind, reportId, remarks);
      if (decision && "error" in decision && decision.error) {
        errorMessage = decision.error;
        break;
      }
    }
    setDeciding(false);
    setPendingDecision(null);
    setDecisionRemarks("");
    setRowSelection({});
    if (errorMessage) {
      toast.error(errorMessage);
    } else {
      toast.success(successMessage(kind, ids.length));
    }
    router.refresh();
  }

  function handlePageSizeChange(limit: TablePageSize) {
    router.push(queueHref(1, limit));
  }

  const columns: DataTableColumn<PendingDefectApprovalRow>[] = [
    approvalColumn.display({
      id: "index",
      header: "#",
      enableSorting: false,
      cell: ({ row }) => indexOffset + row.index + 1,
      meta: { className: INDEX_COLUMN_CLASS },
    }),
    approvalColumn.accessor((row) => row.serialNumber.serialNo, {
      id: "serial",
      header: "Serial number",
      cell: ({ row }) => row.original.serialNumber.serialNo,
      meta: { className: SERIAL_COLUMN_CLASS },
    }),
    approvalColumn.accessor((row) => row.branch.name, {
      id: "branch",
      header: "Branch",
      cell: ({ row }) => row.original.branch.name,
      meta: { wrap: true, className: BRANCH_COLUMN_CLASS },
    }),
    approvalColumn.display({
      id: "model",
      header: "Model / SKU",
      cell: ({ row }) => modelLabel(row.original.serialNumber.model),
      meta: { mobile: "detail", wrap: true },
    }),
    approvalColumn.display({
      id: "reason",
      header: "Reported defect and remarks",
      cell: ({ row }) => (
        <ReportedDefectCell reason={row.original.reason} remarks={row.original.remarks} />
      ),
      meta: { mobile: "detail", detailFullWidth: true, wrap: true },
    }),
    approvalColumn.display({
      id: "requested",
      header: "Date requested",
      cell: ({ row }) => formatRequestedDate(row.original.reportedAt),
      meta: { mobile: "detail" },
    }),
    approvalColumn.display({
      id: "photos",
      header: "Photos",
      cell: ({ row }) => <DefectApprovalPhotos photos={row.original.photos} />,
      meta: { mobile: "detail", detailFullWidth: true },
    }),
    approvalColumn.display({
      id: "decision",
      header: "",
      cell: ({ row }) => (
        <div className="flex flex-nowrap gap-1">
          <Button
            type="button"
            size="sm"
            disabled={deciding}
            onClick={() => requestDecision("approve", [row.original.id])}
          >
            Approve
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={deciding}
            onClick={() => requestDecision("reject", [row.original.id])}
          >
            Reject
          </Button>
        </div>
      ),
      meta: { className: DECISION_COLUMN_CLASS },
    }),
  ];

  const question = pendingDecision
    ? decisionQuestion(pendingDecision.kind, pendingDecision.ids.length)
    : "";

  return (
    <div className="space-y-4">
      <PictureFilterCards
        total={result.total}
        withPicture={withPicture}
        withoutPicture={withoutPicture}
        filter={pictureFilter}
        onSelect={selectPictureFilter}
      />
      <DataTable
        data={visibleRows}
        columns={columns}
        getRowId={(row) => row.id}
        manualPagination
        enableRowSelection
        rowSelection={rowSelection}
        onRowSelectionChange={setRowSelection}
        getSelectionLabel={(row) => `Select ${row.serialNumber.serialNo}`}
        tableClassName={PHONE_DEFECT_TABLE_CLASS}
        search={{
          value: query,
          onChange: setQuery,
          placeholder: SEARCH_PLACEHOLDER,
        }}
        toolbarLeading={
          <TableSelectionBadge
            count={selectedIds.length}
            onClear={() => setRowSelection({})}
            size="sm"
            actions={
              <>
                <Button
                  type="button"
                  size="sm"
                  disabled={deciding || selectedIds.length === 0}
                  onClick={() => requestDecision("approve", selectedIds)}
                >
                  Approve selected
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={deciding || selectedIds.length === 0}
                  onClick={() => requestDecision("reject", selectedIds)}
                >
                  Reject selected
                </Button>
              </>
            }
          />
        }
        pageSize={{ value: pageSize, onChange: handlePageSizeChange }}
        pagination={{
          total: result.total,
          page: result.page,
          totalPages,
          itemLabel: "report",
          buildHref: (page) => queueHref(page, pageSize),
        }}
        empty={visibleRows.length === 0}
        emptyMessage={
          result.items.length === 0
            ? "No pending defect reports."
            : "No defect reports match."
        }
      />
      <AlertDialog
        open={pendingDecision !== null}
        onOpenChange={(open) => {
          if (!open && !deciding) {
            setPendingDecision(null);
            setDecisionRemarks("");
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{question}</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDecision ? decisionDetail(pendingDecision.kind) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {pendingDecision?.kind === "reject" ? (
            <div className="space-y-2">
              <Label htmlFor="defect-reject-remarks">Remarks</Label>
              <Textarea
                id="defect-reject-remarks"
                value={decisionRemarks}
                onChange={(event) => setDecisionRemarks(event.target.value)}
                placeholder="Why is this report being rejected?"
                required
                rows={3}
              />
            </div>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deciding}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deciding || remarksMissing}
              onClick={(event) => {
                event.preventDefault();
                void confirmDecision();
              }}
            >
              Yes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function successMessage(kind: DecisionKind, count: number): string {
  switch (kind) {
    case "approve":
      return "Marked defective";
    case "reject":
      return count === 1 ? "Defect report rejected" : "Defect reports rejected";
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

async function decideReport(kind: DecisionKind, reportId: string, remarks: string) {
  switch (kind) {
    case "approve":
      return approveInventoryDefectAction({ reportId });
    case "reject":
      return rejectInventoryDefectAction({ reportId, decisionRemarks: remarks });
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}
