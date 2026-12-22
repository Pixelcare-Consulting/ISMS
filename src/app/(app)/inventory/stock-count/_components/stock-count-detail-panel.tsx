"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { useInventoryHeaderAsideSetter } from "@/app/(app)/inventory/_components/inventory-section-layout";
import { StockCountPermissionDialog } from "@/app/(app)/inventory/stock-count/_components/stock-count-permission-dialog";
import {
  closeStockCountSessionAction,
  completeStockCountAction,
  investigateStockVarianceAction,
  postStockCountDifferencesAction,
  recordStockCountLineAction,
  recountStockCountLineAction,
  rejectStockVarianceAction,
  scanStockCountSerialAction,
  startStockCountAction,
} from "@/features/stock-audit/actions/stock-audit.actions";
import { STOCK_COUNT_PERMISSION_MESSAGE } from "@/features/stock-audit/constants/stock-count-permissions";
import {
  POSTABLE_VARIANCE_STATUSES,
  STOCK_COUNT_FREEZE_SESSION_STATUSES,
} from "@/features/stock-audit/constants/stock-count-workflow";
import type { RecountInventoryStatus } from "@/features/stock-audit/lib/recount-status";
import { buildStockCountActivity } from "@/features/stock-audit/lib/stock-count-activity";
import type { StockCountSessionDetailDto } from "@/features/stock-audit/services/stock-count-session-detail";
import type { MonthlySirCapabilities } from "@/features/monthly-sir/constants/monthly-sir-permissions";
import { Alert, AlertDescription } from "@/components/ui/alert";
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

import { PcountCountLines } from "./pcount-count-lines";
import { PcountProgressCard } from "./pcount-progress-card";
import { PcountRecentActivity } from "./pcount-recent-activity";
import { PcountScanPanel, type PcountScanSuccess } from "./pcount-scan-panel";
import { PcountSessionActions } from "./pcount-session-actions";
import { PcountSessionHeader, PcountStatusBadge } from "./pcount-session-header";
import { PcountVarianceReport } from "./pcount-variance-report";

type ConfirmKind = "complete" | "post" | "close";

interface StockCountDetailPanelProps {
  session: StockCountSessionDetailDto;
  capabilities: MonthlySirCapabilities;
  canViewReports: boolean;
  inventoryStatuses: RecountInventoryStatus[];
}

export function StockCountDetailPanel({
  session,
  capabilities,
  canViewReports,
  inventoryStatuses,
}: StockCountDetailPanelProps) {
  const router = useRouter();
  const setHeaderAside = useInventoryHeaderAsideSetter();
  const [pending, startTransition] = useTransition();
  const [scanInput, setScanInput] = useState("");
  const [scanning, setScanning] = useState(false);
  const [lastScan, setLastScan] = useState<PcountScanSuccess | null>(null);
  const [permissionDialogOpen, setPermissionDialogOpen] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmKind | null>(null);

  const pendingLines = session.lines.filter((line) => line.status === "pending").length;
  const surplusPending = session.lines.filter(
    (line) => line.status === "counted" && !line.expectedInCount,
  ).length;
  const postableVariances = session.variances.filter((variance) =>
    POSTABLE_VARIANCE_STATUSES.includes(
      variance.status as (typeof POSTABLE_VARIANCE_STATUSES)[number],
    ),
  );
  const canPost =
    ["counting_complete", "variances_under_investigation", "pending_adjustment"].includes(
      session.status,
    ) && postableVariances.length > 0;
  const canClose =
    [
      "counting_complete",
      "variances_under_investigation",
      "pending_adjustment",
      "adjustment_requested",
    ].includes(session.status) &&
    session.variances.every((variance) => ["closed", "rejected"].includes(variance.status));
  const frozen = STOCK_COUNT_FREEZE_SESSION_STATUSES.includes(session.status);
  const activity = buildStockCountActivity(session);

  useEffect(() => {
    setHeaderAside(<PcountStatusBadge status={session.status} />);
    return () => setHeaderAside(null);
  }, [session.status, setHeaderAside]);

  function reportError(error: string) {
    if (error === STOCK_COUNT_PERMISSION_MESSAGE) {
      setPermissionDialogOpen(true);
      return;
    }
    toast.error(error);
  }

  function runAction(
    action: () => Promise<{ error?: string; success?: boolean; message?: string }>,
    successMessage: string,
  ) {
    startTransition(async () => {
      const result = await action();
      if (result.error) {
        setConfirm(null);
        reportError(result.error);
        return;
      }
      toast.success(result.message ?? successMessage);
      setConfirm(null);
      router.refresh();
    });
  }

  function handleScan() {
    const serialNo = scanInput.trim();
    if (!serialNo) {
      toast.error("Enter or scan a serial number");
      return;
    }
    setScanning(true);
    startTransition(async () => {
      try {
        const result = await scanStockCountSerialAction({
          sessionId: session.id,
          serialNo,
        });
        if ("error" in result && result.error) {
          reportError(result.error);
          return;
        }
        if (!("success" in result) || !result.success) return;
        setScanInput("");
        setLastScan({
          kind: result.kind,
          serialNo: result.serialNo,
          countedStatusCode: result.countedStatusCode,
        });
        toast.success(
          result.kind === "surplus"
            ? `Unexpected serial ${result.serialNo} recorded as surplus`
            : `Counted ${result.serialNo}`,
        );
        router.refresh();
      } finally {
        setScanning(false);
      }
    });
  }

  function confirmCopy(kind: ConfirmKind): { title: string; description: string } {
    switch (kind) {
      case "complete":
        return {
          title: "Complete this count?",
          description: [
            "Unscanned expected lines become missing variances.",
            surplusPending > 0 ? "Surplus scans become surplus variances." : "",
            session.lines.some((line) => line.recounted)
              ? "Recounted units with a P-Count status are compared again with their current system status."
              : "",
          ]
            .filter(Boolean)
            .join(" "),
        };
      case "post":
        return {
          title: "Post these differences?",
          description:
            "Differences are posted to correct local stock.",
        };
      case "close":
        return {
          title: "Close this session?",
          description: "This closes the P-Count session.",
        };
      default: {
        const unreachable: never = kind;
        return unreachable;
      }
    }
  }

  function runConfirmed() {
    if (!confirm || pending) return;
    const kind = confirm;
    switch (kind) {
      case "complete":
        runAction(
          () => completeStockCountAction(session.id),
          pendingLines + surplusPending > 0
            ? "Counting complete — variances opened"
            : "Counting complete — no variances",
        );
        return;
      case "post":
        runAction(() => postStockCountDifferencesAction(session.id), "Differences posted");
        return;
      case "close":
        runAction(() => closeStockCountSessionAction(session.id), "Session closed");
        return;
      default: {
        const unreachable: never = kind;
        return unreachable;
      }
    }
  }

  const confirmDialog = confirm ? confirmCopy(confirm) : null;

  const scanPanel = (
    <PcountScanPanel
      value={scanInput}
      pending={pending}
      scanning={scanning}
      canScan={session.status === "in_progress"}
      lastScan={lastScan}
      onChange={setScanInput}
      onScan={handleScan}
      onDismissSuccess={() => setLastScan(null)}
    />
  );

  const toolbar = (
    <PcountSessionActions
      requestId={session.monthlySirRequest?.id ?? null}
      sessionStatus={session.status}
      capabilities={capabilities}
      canViewReports={canViewReports}
      pending={pending}
      canStart={session.status === "draft"}
      canComplete={session.status === "in_progress"}
      canPost={canPost}
      canClose={canClose}
      postableCount={postableVariances.length}
      onPermissionDenied={() => setPermissionDialogOpen(true)}
      onStart={() => runAction(() => startStockCountAction(session.id), "Counting started")}
      onAskComplete={() => setConfirm("complete")}
      onAskPost={() => setConfirm("post")}
      onAskClose={() => setConfirm("close")}
    />
  );

  return (
    <div className="min-w-0 space-y-4 overflow-x-hidden">
      <Link
        href="/inventory/stock-count"
        className="inline-flex h-10 min-h-10 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Back to Stock Count
      </Link>

      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <PcountSessionHeader session={session} />
        <PcountProgressCard lines={session.lines} />
        <div className="min-w-0 space-y-4 lg:col-span-2 xl:col-span-1 xl:col-start-1">
          {frozen ? (
            <Alert variant="warning">
              <AlertTriangle aria-hidden />
              <AlertDescription>
                Soft freeze: serials on this count are restricted until counting finishes and
                differences are posted.
              </AlertDescription>
            </Alert>
          ) : null}
          <PcountCountLines
            sessionNo={session.sessionNo}
            sessionStatus={session.status}
            lines={session.lines}
            pending={pending}
            scan={scanPanel}
            toolbar={toolbar}
            onMarkCounted={(lineId) =>
              runAction(
                () => recordStockCountLineAction(session.id, lineId),
                "Unit recorded",
              )
            }
          />
          <div className="xl:hidden">
            <PcountRecentActivity events={activity} />
          </div>
        </div>
        <div className="hidden xl:block lg:col-start-2">
          <PcountRecentActivity events={activity} />
        </div>
      </div>

      <PcountVarianceReport
        variances={session.variances}
        sessionStatus={session.status}
        pending={pending}
        canRecount={capabilities.canRecount}
        inventoryStatuses={inventoryStatuses}
        onInvestigate={(varianceId, notes) =>
          runAction(
            () => investigateStockVarianceAction(varianceId, { notes }),
            "Investigation recorded",
          )
        }
        onReject={(varianceId, notes) =>
          runAction(
            () => rejectStockVarianceAction(varianceId, { notes }),
            "Variance rejected",
          )
        }
        onRecount={(lineId, countedStatusCode) =>
          runAction(
            () => recountStockCountLineAction(session.id, lineId, countedStatusCode),
            "Line opened for recount",
          )
        }
      />

      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmDialog?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirmDialog?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                runConfirmed();
              }}
            >
              Yes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <StockCountPermissionDialog
        open={permissionDialogOpen}
        onOpenChange={setPermissionDialogOpen}
      />
    </div>
  );
}
