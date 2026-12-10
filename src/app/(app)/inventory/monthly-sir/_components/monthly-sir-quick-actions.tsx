"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { MonthlySirCapabilities } from "@/features/monthly-sir/constants/monthly-sir-permissions";

import { monthlySirFileActionState, type MonthlySirRow } from "./monthly-sir-model";

type DownloadKind = "template" | "scans-excel" | "variance" | null;

export function canShowMonthlySirQuickActions(
  capabilities: MonthlySirCapabilities,
  canViewReports: boolean,
): boolean {
  return (
    canViewReports ||
    capabilities.canDownloadTemplate ||
    capabilities.canScanSerials ||
    capabilities.canUpload
  );
}

interface MonthlySirQuickActionsProps {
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
  if (!canShowMonthlySirQuickActions(capabilities, canViewReports)) return null;

  const state = target ? monthlySirFileActionState(target, capabilities) : null;
  const hasFileAction = Boolean(
    state && (state.showDownload || state.showScan || state.showUpload),
  );

  return (
    <Card className="min-w-0 shadow-sm">
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-base">Quick actions</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 p-4 pt-0">
        {target == null ? (
          <p className="text-sm text-muted-foreground">Open a request first.</p>
        ) : null}
        {target != null && !hasFileAction ? (
          <p className="text-sm text-muted-foreground">
            This request has no template, scan, or upload action.
          </p>
        ) : null}
        <div className="flex w-full min-w-0 flex-col gap-2">
          {target && state?.showDownload ? (
            <Button
              type="button"
              variant="outline"
              className="w-full whitespace-normal"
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
              className="w-full whitespace-normal"
              disabled={psUploadClosed}
              title={psUploadClosed ? uploadClosedMessage : undefined}
              onClick={() => onUpload(target)}
            >
              Upload P-Count
            </Button>
          ) : null}
          {target && state?.showScan ? (
            <Button
              type="button"
              variant="outline"
              className="w-full whitespace-normal"
              onClick={() => onScan(target)}
            >
              Scan serial numbers
            </Button>
          ) : null}
          {canViewReports ? (
            <Button variant="outline" className="w-full whitespace-normal" asChild>
              <Link href="/reports/pcount">View reports</Link>
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
