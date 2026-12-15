"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  approveInventoryDefectAction,
  rejectInventoryDefectAction,
  reportInventoryDefectAction,
} from "@/features/inventory/actions/defect.actions";
import { updateInventoryStatusAction } from "@/features/inventory/actions/inventory.actions";
import { DefectProblemChecklist } from "@/features/inventory/components/defect-problem-checklist";
import {
  DefectPhotoPicker,
  type StagedDefectPhoto,
} from "@/features/inventory/components/defect-photo-picker";
import {
  ChangeToStockDialog,
  DefectPictureList,
  useDefectReportPicture,
} from "@/features/inventory/components/defect-report-picture";
import {
  useNotifyInventoryListRefresh,
  type InventoryStatusSnapshot,
} from "@/features/inventory/components/inventory-list-refresh";
import { canReturnDefectiveUnitToStock } from "@/features/inventory/utils/branch-inventory-v2";
import { canApproveTransferAt } from "@/features/logistics/lib/transfer-approver";
import { StatusCodeBadge } from "@/features/reason-status/components/status-code-badge";
import { cn } from "@/utils/cn";

const InventoryApprovalBranchIdsContext = createContext<string[] | null>([]);
const InventoryChangeToStockContext = createContext(false);

/** `null` means this person can decide a defect for every branch (Super Admin). */
export function InventoryApprovalBranchIdsProvider({
  approvalBranchIds,
  canChangeToStock = false,
  children,
}: {
  approvalBranchIds: string[] | null;
  /** Server already checked `inventory.change_to_stock`. */
  canChangeToStock?: boolean;
  children: ReactNode;
}) {
  return (
    <InventoryApprovalBranchIdsContext.Provider value={approvalBranchIds}>
      <InventoryChangeToStockContext.Provider value={canChangeToStock}>
        {children}
      </InventoryChangeToStockContext.Provider>
    </InventoryApprovalBranchIdsContext.Provider>
  );
}

/** Branches this login can approve. `null` is every branch. An empty list cannot approve. */
export function useInventoryApprovalBranchIds(): string[] | null {
  return useContext(InventoryApprovalBranchIdsContext);
}

export function useCanChangeDefectiveToStock(): boolean {
  return useContext(InventoryChangeToStockContext);
}

export interface InventoryStatusUnit {
  id: string;
  branchId: string;
  statusCode: { code: string; name: string; color: string | null };
  pendingDefectInspection: boolean;
  pendingDefectReportId: string | null;
}

interface InventoryUnitStatusCellProps {
  unit: InventoryStatusUnit;
  disabled?: boolean;
  className?: string;
}

type ImmediateStatusCode = "STK" | "DU";

const IMMEDIATE_STATUS: Record<ImmediateStatusCode, InventoryStatusSnapshot> = {
  STK: { code: "STK", name: "Stock", color: null },
  DU: { code: "DU", name: "Display unit", color: null },
};

/** Clicks inside the status cell must not reach a parent row that expands or collapses. */
function keepParentRowOpen(event: { stopPropagation: () => void }) {
  event.stopPropagation();
}

export function InventoryUnitStatusCell({
  unit,
  disabled = false,
  className,
}: InventoryUnitStatusCellProps) {
  const router = useRouter();
  const notifyRows = useNotifyInventoryListRefresh();
  const approvalBranchIds = useInventoryApprovalBranchIds();
  const [busy, setBusy] = useState(false);
  const [defectOpen, setDefectOpen] = useState(false);
  const [problem, setProblem] = useState("");
  const [photos, setPhotos] = useState<StagedDefectPhoto[]>([]);
  const [statusOverride, setStatusOverride] = useState<InventoryStatusSnapshot | null>(null);
  const [reportedPending, setReportedPending] = useState(false);
  const [stockOpen, setStockOpen] = useState(false);
  const defectOpenedAt = useRef(0);
  const canChangeToStock = useCanChangeDefectiveToStock();
  const pendingForPicture = unit.pendingDefectInspection || reportedPending;
  const openPicture = useDefectReportPicture(
    pendingForPicture &&
      unit.pendingDefectReportId != null &&
      canApproveTransferAt(approvalBranchIds, unit.branchId)
      ? unit.id
      : null,
    "open",
  );

  if (statusOverride && unit.statusCode.code === statusOverride.code) {
    setStatusOverride(null);
  }
  if (reportedPending && unit.pendingDefectInspection) {
    setReportedPending(false);
  }

  const displayedStatus =
    statusOverride && unit.statusCode.code !== statusOverride.code
      ? statusOverride
      : unit.statusCode;
  const code = displayedStatus.code;
  const canChange = code === "STK" || code === "DU";
  const pending = unit.pendingDefectInspection || reportedPending;
  const canDecide =
    pending &&
    unit.pendingDefectReportId != null &&
    canApproveTransferAt(approvalBranchIds, unit.branchId);
  const canReturnToStock = canReturnDefectiveUnitToStock({
    statusCode: code,
    pendingDefectInspection: pending,
    canChangeToStock,
  });
  const actionsLocked = disabled || busy || pending;

  async function changeStatus(targetCode: ImmediateStatusCode) {
    setBusy(true);
    const result = await updateInventoryStatusAction(unit.id, targetCode);
    setBusy(false);
    if ("error" in result && result.error) {
      toast.error(result.error);
      return;
    }
    const nextStatus = IMMEDIATE_STATUS[targetCode];
    setStockOpen(false);
    setStatusOverride(nextStatus);
    notifyRows({
      kind: "status",
      inventoryId: unit.id,
      fromCode: code,
      toCode: targetCode,
      statusCode: nextStatus,
    });
    toast.success(targetCode === "DU" ? "Marked as a display unit" : "Returned to stock");
    router.refresh();
  }

  function openDefectDialog(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    defectOpenedAt.current = performance.now();
    setDefectOpen(true);
  }

  async function submitDefect() {
    const reason = problem.trim();
    if (!reason) {
      toast.error("Choose at least one problem before sending");
      return;
    }
    if (photos.length === 0) {
      toast.error("Attach at least one picture before sending");
      return;
    }
    setBusy(true);
    const result = await reportInventoryDefectAction({
      branchInventoryId: unit.id,
      reason,
      photoPaths: [...photos],
    });
    setBusy(false);
    if ("error" in result && result.error) {
      toast.error(result.error);
      return;
    }
    setProblem("");
    setPhotos([]);
    setDefectOpen(false);
    setReportedPending(true);
    notifyRows({ kind: "defect-pending", inventoryId: unit.id });
    toast.success("Sent to the team leader");
    router.refresh();
  }

  async function decide(kind: "approve" | "reject") {
    if (!unit.pendingDefectReportId) return;
    setBusy(true);
    const result =
      kind === "approve"
        ? await approveInventoryDefectAction({ reportId: unit.pendingDefectReportId })
        : await rejectInventoryDefectAction({ reportId: unit.pendingDefectReportId });
    setBusy(false);
    if ("error" in result && result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(kind === "approve" ? "Marked defective" : "Defect report rejected");
    router.refresh();
  }

  return (
    <div
      className={cn("flex min-w-0 flex-col items-start gap-1.5", className, disabled && "opacity-70")}
      onClick={keepParentRowOpen}
      onPointerDown={keepParentRowOpen}
    >
      <StatusCodeBadge
        code={displayedStatus.code}
        name={displayedStatus.name}
        color={displayedStatus.color}
        showCode
      />
      {canChange ? (
        <div className="flex flex-col items-start gap-1">
          {pending ? (
            <p className="text-xs text-muted-foreground">Waiting for team leader</p>
          ) : null}
          <div className="flex flex-wrap gap-1">
            {code === "STK" ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={actionsLocked}
                onClick={() => {
                  void changeStatus("DU");
                }}
              >
                Display unit
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={actionsLocked}
                onClick={() => {
                  void changeStatus("STK");
                }}
              >
                Stock
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={actionsLocked}
              onPointerDown={keepParentRowOpen}
              onClick={openDefectDialog}
            >
              Defective
            </Button>
            {canDecide ? (
              <>
                <div className="w-full">
                  <DefectPictureList state={openPicture} />
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={disabled || busy}
                  onClick={() => {
                    void decide("approve");
                  }}
                >
                  Approve
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={disabled || busy}
                  onClick={() => {
                    void decide("reject");
                  }}
                >
                  Reject
                </Button>
              </>
            ) : null}
          </div>
        </div>
      ) : null}
      {canReturnToStock ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || busy}
          onClick={() => setStockOpen(true)}
        >
          Change to Stock
        </Button>
      ) : null}

      <Dialog
        open={defectOpen}
        onOpenChange={(open) => {
          if (busy) return;
          if (!open && performance.now() - defectOpenedAt.current < 400) return;
          setDefectOpen(open);
          if (!open) {
            setProblem("");
            setPhotos([]);
          }
        }}
      >
        <DialogContent className="z-[80]" overlayClassName="z-[80]">
          <DialogHeader>
            <DialogTitle>Report a defect</DialogTitle>
            <DialogDescription>
              Choose the problem. The unit stays as it is until the branch team leader approves.
            </DialogDescription>
          </DialogHeader>
          <DefectProblemChecklist disabled={busy} onReasonChange={setProblem} />
          <DefectPhotoPicker disabled={busy} photos={photos} onPhotosChange={setPhotos} />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setDefectOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={busy || problem.trim().length === 0 || photos.length === 0}
              onClick={() => {
                void submitDefect();
              }}
            >
              Send for approval
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ChangeToStockDialog
        open={stockOpen}
        busy={busy}
        branchInventoryId={unit.id}
        onOpenChange={setStockOpen}
        onConfirm={() => {
          void changeStatus("STK");
        }}
      />
    </div>
  );
}
