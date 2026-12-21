"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  applyMonthlySirUploadAction,
  downloadMonthlySirTemplateAction,
  previewMonthlySirUploadAction,
} from "@/features/monthly-sir/actions/monthly-sir.actions";
import type { MonthlySirCapabilities } from "@/features/monthly-sir/constants/monthly-sir-permissions";
import {
  PCOUNT_UPLOAD_KIND_LABEL,
  type PcountUploadKind,
} from "@/features/monthly-sir/lib/pcount-upload-allowance";
import { STOCK_COUNT_PERMISSION_MESSAGE } from "@/features/stock-audit/constants/stock-count-permissions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

interface UploadPreview {
  rowCount: number;
  counts: { status: string; count: number }[];
  invalidSerials: string[];
  invalidStatuses: string[];
}

interface PcountSessionActionsProps {
  requestId: string | null;
  sessionStatus: string;
  capabilities: MonthlySirCapabilities;
  canViewReports: boolean;
  pending: boolean;
  canStart: boolean;
  canComplete: boolean;
  canPost: boolean;
  canClose: boolean;
  postableCount: number;
  onPermissionDenied: () => void;
  onStart: () => void;
  onAskComplete: () => void;
  onAskPost: () => void;
  onAskClose: () => void;
}

function downloadWorkbook(base64: string, filename: string) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  const url = URL.createObjectURL(new Blob([bytes], { type: XLSX_MIME }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function isUploadPreview(value: object): value is UploadPreview {
  return "rowCount" in value && "counts" in value && "invalidStatuses" in value;
}

const toolbarButtonClass =
  "h-10 min-h-10 w-full whitespace-normal focus-visible:ring-emerald-600 sm:w-auto";

/** The session's next step: Complete counting, then Post differences, then Close session. */
const nextStepButtonClass = `${toolbarButtonClass} bg-emerald-600 text-white hover:bg-emerald-700`;

export function PcountSessionActions({
  requestId,
  sessionStatus,
  capabilities,
  canViewReports,
  pending,
  canStart,
  canComplete,
  canPost,
  canClose,
  postableCount,
  onPermissionDenied,
  onStart,
  onAskComplete,
  onAskPost,
  onAskClose,
}: PcountSessionActionsProps) {
  const router = useRouter();
  const [uploadPending, startUpload] = useTransition();
  const [downloading, setDownloading] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  // Set by whichever upload button opens the dialog. The toolbar buttons are hidden for now.
  const [uploadKind] = useState<PcountUploadKind>("scheduled");
  const [fileKey, setFileKey] = useState(0);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<UploadPreview | null>(null);

  const canDownload = Boolean(requestId) && capabilities.canDownloadTemplate;
  const canUpload =
    Boolean(requestId) && capabilities.canUpload && sessionStatus === "in_progress";
  const busy = pending || uploadPending || downloading;

  function reportError(error: string) {
    if (error === STOCK_COUNT_PERMISSION_MESSAGE) {
      onPermissionDenied();
      return;
    }
    toast.error(error);
  }

  async function downloadTemplate() {
    if (!requestId) return;
    setDownloading(true);
    try {
      const result = await downloadMonthlySirTemplateAction(requestId);
      if ("error" in result) {
        reportError(result.error);
        return;
      }
      downloadWorkbook(result.base64, result.filename);
    } catch {
      toast.error("Failed to prepare the P-COUNT template");
    } finally {
      setDownloading(false);
    }
  }

  function closeUpload() {
    setUploadOpen(false);
    setUploadFile(null);
    setPreview(null);
    setFileKey((key) => key + 1);
  }

  function previewUpload() {
    if (!requestId || !uploadFile) {
      toast.error("Select a spreadsheet file");
      return;
    }
    startUpload(async () => {
      const formData = new FormData();
      formData.set("requestId", requestId);
      formData.set("kind", uploadKind);
      formData.set("file", uploadFile);
      const result = await previewMonthlySirUploadAction(formData);
      if ("error" in result) {
        reportError(result.error);
        return;
      }
      if (!isUploadPreview(result)) {
        toast.error("Failed to preview P-COUNT upload");
        return;
      }
      setPreview(result);
    });
  }

  function applyUpload() {
    if (!requestId || !uploadFile || !preview) return;
    if (preview.invalidSerials.length || preview.invalidStatuses.length) {
      toast.error("Resolve invalid rows before uploading");
      return;
    }
    startUpload(async () => {
      const formData = new FormData();
      formData.set("requestId", requestId);
      formData.set("kind", uploadKind);
      formData.set("file", uploadFile);
      const result = await applyMonthlySirUploadAction(formData);
      if ("error" in result) {
        reportError(result.error);
        return;
      }
      toast.success(`Applied ${result.rowCount} P-COUNT rows and generated variances`);
      closeUpload();
      router.refresh();
    });
  }

  return (
    <>
      {/* {canDownload ? (
        <Button
          type="button"
          variant="outline"
          className={toolbarButtonClass}
          disabled={busy}
          onClick={() => void downloadTemplate()}
        >
          {downloading ? "Preparing…" : "Download template"}
        </Button>
      ) : null}
      {canUpload ? (
        <Button
          type="button"
          variant="outline"
          className={toolbarButtonClass}
          disabled={busy}
          onClick={() => setUploadOpen(true)}
        >
          Upload P-Count
        </Button>
      ) : null} */}
      {/* DO NOT UNCOMMENT THIS <Button
        type="button"
        variant="outline"
        className={toolbarButtonClass}
        onClick={() => {
          document.getElementById("pcount-variance")?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }}
      >
        View report
      </Button> */}
      {canComplete ? (
        <Button
          type="button"
          className={nextStepButtonClass}
          disabled={busy}
          onClick={onAskComplete}
        >
          Complete counting
        </Button>
      ) : null}
      {canStart ? (
        <Button
          type="button"
          variant="outline"
          className={toolbarButtonClass}
          disabled={busy}
          onClick={onStart}
        >
          Start counting
        </Button>
      ) : null}
      {canPost ? (
        <Button
          type="button"
          className={nextStepButtonClass}
          disabled={busy}
          onClick={onAskPost}
        >
          {`Post differences (${postableCount})`}
        </Button>
      ) : null}
      {canClose ? (
        <Button
          type="button"
          className={nextStepButtonClass}
          disabled={busy}
          onClick={onAskClose}
        >
          Close session
        </Button>
      ) : null}
      {canViewReports ? (
        <Button variant="outline" className={toolbarButtonClass} asChild>
          <Link href="/reports/pcount">P-Count reports</Link>
        </Button>
      ) : null}

      <Dialog
        open={uploadOpen}
        onOpenChange={(open) => {
          if (!open && !uploadPending) closeUpload();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{PCOUNT_UPLOAD_KIND_LABEL[uploadKind]}</DialogTitle>
            <DialogDescription>
              Preview checks that each P-Count is an inventory status. For Transfer is saved as
              FTR. Excel and CSV files are accepted.
            </DialogDescription>
          </DialogHeader>
          <Input
            key={fileKey}
            type="file"
            accept=".xls,.xlsx,.xlsm,.csv"
            onChange={(event) => {
              setUploadFile(event.target.files?.[0] ?? null);
              setPreview(null);
            }}
          />
          {preview ? (
            <div className="space-y-2 rounded-lg border p-3 text-sm">
              <p className="font-medium">{preview.rowCount} rows ready</p>
              <p>{preview.counts.map((item) => `${item.status}: ${item.count}`).join(" · ")}</p>
              {preview.invalidSerials.length ? (
                <p className="text-destructive">
                  Unknown serials: {preview.invalidSerials.join(", ")}
                </p>
              ) : null}
              {preview.invalidStatuses.length ? (
                <p className="text-destructive">
                  Invalid statuses: {preview.invalidStatuses.join(", ")}
                </p>
              ) : null}
            </div>
          ) : null}
          <DialogFooter>
            {!preview ? (
              <Button disabled={uploadPending || !uploadFile} onClick={previewUpload}>
                Preview
              </Button>
            ) : (
              <Button
                disabled={
                  uploadPending ||
                  preview.invalidSerials.length > 0 ||
                  preview.invalidStatuses.length > 0
                }
                onClick={applyUpload}
              >
                Confirm upload
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
