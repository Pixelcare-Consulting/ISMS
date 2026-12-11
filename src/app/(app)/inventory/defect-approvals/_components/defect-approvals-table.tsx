"use client";

import { createColumnHelper } from "@tanstack/react-table";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import {
  DEFAULT_TABLE_PAGE_SIZE,
  parseTablePageSize,
  type TablePageSize,
} from "@/components/data-table/table-page-size";
import { Button } from "@/components/ui/button";
import {
  approveInventoryDefectAction,
  rejectInventoryDefectAction,
} from "@/features/inventory/actions/defect.actions";
import {
  DataTable,
  type DataTableColumn,
  type DataTableFeatures,
} from "@/lib/data-table";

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

const NO_DEFECT_PICTURE = "No picture was attached";

/**
 * Phone rows leave table layout so remarks and pictures cannot squeeze the
 * serial into one letter per line. Serial, branch, and the two buttons stay
 * on the row. The details chevron holds the rest.
 */
const PHONE_DEFECT_TABLE_CLASS =
  "w-full max-md:block max-md:[&_thead]:block max-md:[&_thead]:w-full max-md:[&_tbody]:block max-md:[&_tbody]:w-full max-md:[&_tr]:flex max-md:[&_tr]:w-full max-md:[&_tr]:items-start";

const SERIAL_COLUMN_CLASS = "min-w-[8rem] max-md:min-w-0 max-md:flex-1 font-mono";
const BRANCH_COLUMN_CLASS = "max-md:max-w-[34%] max-md:shrink";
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

export function DefectApprovalsTable({ result }: DefectApprovalsTableProps) {
  const router = useRouter();
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const pageSize = parseTablePageSize(result.limit);
  const totalPages = Math.max(1, Math.ceil(result.total / Math.max(result.limit, 1)));

  async function decide(reportId: string, kind: "approve" | "reject") {
    if (decidingId) return;
    setDecidingId(reportId);
    const decision =
      kind === "approve"
        ? await approveInventoryDefectAction({ reportId })
        : await rejectInventoryDefectAction({ reportId });
    setDecidingId(null);
    if ("error" in decision && decision.error) {
      toast.error(decision.error);
    } else {
      toast.success(kind === "approve" ? "Marked defective" : "Defect report rejected");
    }
    router.refresh();
  }

  function handlePageSizeChange(limit: TablePageSize) {
    router.push(queueHref(1, limit));
  }

  const columns: DataTableColumn<PendingDefectApprovalRow>[] = [
      approvalColumn.accessor((row) => row.serialNumber.serialNo, {
        id: "serial",
        header: "Serial number",
        cell: ({ row }) => (
          <span className="whitespace-normal break-words">{row.original.serialNumber.serialNo}</span>
        ),
        meta: { className: SERIAL_COLUMN_CLASS },
      }),
      approvalColumn.accessor((row) => row.branch.name, {
        id: "branch",
        header: "Branch",
        cell: ({ row }) => (
          <span className="whitespace-normal break-words">{row.original.branch.name}</span>
        ),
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
        cell: ({ row }) => {
          const busy = decidingId === row.original.id;
          return (
            <div className="flex flex-nowrap gap-1">
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => {
                  void decide(row.original.id, "approve");
                }}
              >
                Approve
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  void decide(row.original.id, "reject");
                }}
              >
                Reject
              </Button>
            </div>
          );
        },
        meta: { className: DECISION_COLUMN_CLASS },
      }),
  ];

  return (
    <DataTable
      data={result.items}
      columns={columns}
      getRowId={(row) => row.id}
      manualPagination
      tableClassName={PHONE_DEFECT_TABLE_CLASS}
      pageSize={{ value: pageSize, onChange: handlePageSizeChange }}
      pagination={{
        total: result.total,
        page: result.page,
        totalPages,
        itemLabel: "report",
        buildHref: (page) => queueHref(page, pageSize),
      }}
      empty={result.items.length === 0}
      emptyMessage="No pending defect reports."
    />
  );
}
