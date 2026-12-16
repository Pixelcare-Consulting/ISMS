"use client";

import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { MonthlySirCapabilities } from "@/features/monthly-sir/constants/monthly-sir-permissions";
import type {
  PcountUploadKind,
  PcountUploadKindAccess,
} from "@/features/monthly-sir/lib/pcount-upload-allowance";
import { cn } from "@/utils/cn";

import {
  formatMonthlySirPeriod,
  monthlySirRequestNumber,
  monthlySirRowNextStep,
  monthlySirWorkflowBadgeClass,
  monthlySirWorkflowLabel,
  resolveMonthlySirRowStage,
  type MonthlySirRow,
} from "./monthly-sir-model";
import { MonthlySirRowActions } from "./monthly-sir-row-actions";
import { MonthlySirTimeline } from "./monthly-sir-timeline";

type DownloadKind = "template" | "scans-excel" | "variance" | null;

interface MonthlySirDetailsSheetProps {
  row: MonthlySirRow | null;
  capabilities: MonthlySirCapabilities;
  uploadKinds: PcountUploadKindAccess;
  scheduledUploadClosed: boolean;
  uploadClosedMessage?: string;
  downloadKind: DownloadKind;
  onOpenChange: (open: boolean) => void;
  onReview: (row: MonthlySirRow) => void;
  onDownloadTemplate: (row: MonthlySirRow) => void;
  onScan: (row: MonthlySirRow) => void;
  onUpload: (row: MonthlySirRow, kind: PcountUploadKind) => void;
  onGenerateVariance: (row: MonthlySirRow) => void;
}

const SECTION_LABEL =
  "text-xs font-medium uppercase tracking-wide text-muted-foreground";

export function MonthlySirDetailsSheet({
  row,
  capabilities,
  uploadKinds,
  scheduledUploadClosed,
  uploadClosedMessage,
  downloadKind,
  onOpenChange,
  onReview,
  onDownloadTemplate,
  onScan,
  onUpload,
  onGenerateVariance,
}: MonthlySirDetailsSheetProps) {
  const stage = row ? resolveMonthlySirRowStage(row) : null;
  const next = row ? monthlySirRowNextStep(row, capabilities) : null;
  const purpose = row?.purpose.trim() ?? "";
  const remarks = row?.reviewRemarks?.trim() ?? "";
  const hasRequestDetails = purpose.length > 0 || remarks.length > 0;

  return (
    <Sheet open={row != null} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-md">
        {row && stage && next ? (
          <>
            <SheetHeader className="border-b pr-8">
              <div className="flex flex-wrap items-center gap-2">
                <SheetTitle>{monthlySirRequestNumber(row)}</SheetTitle>
                <Badge
                  variant="outline"
                  className={cn("font-normal", monthlySirWorkflowBadgeClass(stage))}
                >
                  {monthlySirWorkflowLabel(stage)}
                </Badge>
              </div>
              <SheetDescription>
                {row.branch.name} ({row.branch.sapCode}) · {formatMonthlySirPeriod(row.createdAt)}
              </SheetDescription>
            </SheetHeader>
            <section className="border-b px-4 py-4">
              <MonthlySirTimeline row={row} />
            </section>
            {hasRequestDetails ? (
              <section className="space-y-2 border-b px-4 py-4">
                <p className={SECTION_LABEL}>Request details</p>
                {purpose ? <p className="text-sm text-foreground">{row.purpose}</p> : null}
                {remarks ? (
                  <p className="text-sm text-muted-foreground">{row.reviewRemarks}</p>
                ) : null}
              </section>
            ) : null}
            <section className="space-y-1 border-b px-4 py-4">
              <p className={SECTION_LABEL}>Next step</p>
              <p className="text-sm">{next.message}</p>
            </section>
            <div className="px-4 py-4">
              <MonthlySirRowActions
                request={row}
                capabilities={capabilities}
                uploadKinds={uploadKinds}
                scheduledUploadClosed={scheduledUploadClosed}
                uploadClosedMessage={uploadClosedMessage}
                downloadKind={downloadKind}
                onReview={onReview}
                onDownloadTemplate={onDownloadTemplate}
                onScan={onScan}
                onUpload={onUpload}
                onGenerateVariance={onGenerateVariance}
              />
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
