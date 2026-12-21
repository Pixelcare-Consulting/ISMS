"use client";

import {
  ClipboardCheck,
  Download,
  ExternalLink,
  FileSpreadsheet,
  ScanLine,
  Upload,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { MonthlySirCapabilities } from "@/features/monthly-sir/constants/monthly-sir-permissions";
import {
  PCOUNT_UPLOAD_KIND_LABEL,
  type PcountUploadKind,
  type PcountUploadKindAccess,
} from "@/features/monthly-sir/lib/pcount-upload-allowance";

import {
  monthlySirFileActionState,
  type MonthlySirFileActionState,
  type MonthlySirRow,
} from "./monthly-sir-model";

type DownloadKind = "template" | "scans-excel" | "variance" | null;
type ActionId = "review" | "download" | "scan" | "upload" | "variance" | "open";

interface MonthlySirRowActionsProps {
  request: MonthlySirRow;
  capabilities: MonthlySirCapabilities;
  uploadKinds: PcountUploadKindAccess;
  scheduledUploadClosed: boolean;
  uploadClosedMessage?: string;
  downloadKind: DownloadKind;
  onReview: (row: MonthlySirRow) => void;
  onDownloadTemplate: (row: MonthlySirRow) => void;
  onScan: (row: MonthlySirRow) => void;
  onUpload: (row: MonthlySirRow, kind: PcountUploadKind) => void;
  onGenerateVariance: (row: MonthlySirRow) => void;
}

const ACTION_CLASS = "h-10 w-full justify-start";

/**
 * Same gates as the existing buttons.
 * Open wins when the session can be opened, then upload, then review.
 * Scan, variance, and download stay outline.
 */
function primaryAction(state: MonthlySirFileActionState): ActionId | null {
  if (state.showOpen) return "open";
  if (state.showUpload) return "upload";
  if (state.showReview) return "review";
  return null;
}

export function MonthlySirRowActions({
  request,
  capabilities,
  uploadKinds,
  scheduledUploadClosed,
  uploadClosedMessage,
  downloadKind,
  onReview,
  onDownloadTemplate,
  onScan,
  onUpload,
  onGenerateVariance,
}: MonthlySirRowActionsProps) {
  const state = monthlySirFileActionState(request, capabilities);
  const primary = primaryAction(state);

  function variantFor(id: ActionId): "default" | "outline" {
    return id === primary ? "default" : "outline";
  }

  const review = state.showReview ? (
    <Button
      key="review"
      type="button"
      className={ACTION_CLASS}
      variant={variantFor("review")}
      onClick={() => onReview(request)}
    >
      <ClipboardCheck aria-hidden="true" />
      Review
    </Button>
  ) : null;

  const download = state.showDownload ? (
    <Button
      key="download"
      type="button"
      className={ACTION_CLASS}
      variant={variantFor("download")}
      disabled={downloadKind === "template"}
      onClick={() => onDownloadTemplate(request)}
    >
      <Download aria-hidden="true" />
      Download template
    </Button>
  ) : null;

  const scan = state.showScan ? (
    <Button
      key="scan"
      type="button"
      className={ACTION_CLASS}
      variant={variantFor("scan")}
      onClick={() => onScan(request)}
    >
      <ScanLine aria-hidden="true" />
      Scan serials
    </Button>
  ) : null;

  // Scheduled is the promodiser upload, Not Scheduled the Team Leader upload.
  // Each fills its own columns in the inventory report.
  const upload = state.showUpload ? (
    <div key="upload" className="flex flex-col gap-2">
      {uploadKinds.nonScheduled ? (
        <Button
          type="button"
          className={ACTION_CLASS}
          variant={variantFor("upload")}
          onClick={() => onUpload(request, "non_scheduled")}
        >
          <Upload aria-hidden="true" />
          {PCOUNT_UPLOAD_KIND_LABEL.non_scheduled}
        </Button>
      ) : null}
      {uploadKinds.scheduled ? (
        <Button
          type="button"
          className={ACTION_CLASS}
          variant={variantFor("upload")}
          disabled={scheduledUploadClosed}
          onClick={() => onUpload(request, "scheduled")}
        >
          <Upload aria-hidden="true" />
          {PCOUNT_UPLOAD_KIND_LABEL.scheduled}
        </Button>
      ) : null}
      {uploadKinds.scheduled && scheduledUploadClosed && uploadClosedMessage ? (
        <p className="whitespace-normal text-xs text-muted-foreground">
          {uploadClosedMessage}
        </p>
      ) : null}
    </div>
  ) : null;

  const variance = state.showVariance ? (
    <Button
      key="variance"
      type="button"
      className={ACTION_CLASS}
      variant={variantFor("variance")}
      disabled={downloadKind === "variance"}
      onClick={() => onGenerateVariance(request)}
    >
      <FileSpreadsheet aria-hidden="true" />
      Generate variance
    </Button>
  ) : null;

  const open = state.showOpen ? (
    request.stockCountSession ? (
      <Button key="open" asChild className={ACTION_CLASS} variant={variantFor("open")}>
        <Link href={`/inventory/stock-count/${request.stockCountSession.id}`}>
          <ExternalLink aria-hidden="true" />
          Open P-Count
        </Link>
      </Button>
    ) : (
      <Button
        key="open"
        type="button"
        className={ACTION_CLASS}
        variant={variantFor("open")}
        onClick={() =>
          toast.error(
            "No P-Count session is linked. Ask a Team Leader to re-approve this request.",
          )
        }
      >
        <ExternalLink aria-hidden="true" />
        Open P-Count
      </Button>
    )
  ) : null;

  const byId: Record<ActionId, ReactNode> = {
    review,
    download,
    scan,
    upload,
    variance,
    open,
  };
  const order: ActionId[] = ["review", "download", "scan", "upload", "variance", "open"];
  const stacked = primary ? [primary, ...order.filter((id) => id !== primary)] : order;

  return <div className="flex flex-col gap-2">{stacked.map((id) => byId[id])}</div>;
}
