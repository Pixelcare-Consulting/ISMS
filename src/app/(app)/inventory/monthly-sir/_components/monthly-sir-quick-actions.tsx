"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { MonthlySirCapabilities } from "@/features/monthly-sir/constants/monthly-sir-permissions";

import { monthlySirFileActionState, type MonthlySirRow } from "./monthly-sir-model";

type DownloadKind = "template" | "scans-excel" | "variance" | null;

export interface MonthlySirQuickActionsProps {
  target: MonthlySirRow | null;
  capabilities: MonthlySirCapabilities;
  canViewReports: boolean;
  psUploadClosed: boolean;
  uploadClosedMessage?: string;
  downloadKind: DownloadKind;
  onDownloadTemplate: (row: MonthlySirRow) => void;
  onScan: (row: MonthlySirRow) => void;
  onUpload: (row: MonthlySirRow) => void;
}

export function MonthlySirQuickActions({
  target,
  capabilities,
  canViewReports,
  psUploadClosed,
  uploadClosedMessage,
  downloadKind,
  onDownloadTemplate,
  onScan,
  onUpload,
}: MonthlySirQuickActionsProps) {
  const state = target ? monthlySirFileActionState(target, capabilities) : null;

  return (
    <>
      {target && state?.showDownload ? (
        <Button
          type="button"
          variant="outline"
          className="w-full"
          disabled={downloadKind === "template"}
          onClick={() => onDownloadTemplate(target)}
        >
          Download template
        </Button>
      ) : null}
      {target && state?.showUpload ? (
        <Button
          type="button"
          variant="outline"
          className="w-full"
          disabled={psUploadClosed}
          title={psUploadClosed ? uploadClosedMessage : undefined}
          onClick={() => onUpload(target)}
        >
          Upload count file
        </Button>
      ) : null}
      {target && state?.showScan ? (
        <Button type="button" variant="outline" className="w-full" onClick={() => onScan(target)}>
          Scan serial numbers
        </Button>
      ) : null}
      {canViewReports ? (
        <Button variant="outline" className="w-full" asChild>
          <Link href="/reports/pcount">View reports</Link>
        </Button>
      ) : null}
    </>
  );
}
