"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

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
  getLatestDefectReportForInventoryAction,
  getOpenDefectReportForInventoryAction,
} from "@/features/inventory/actions/defect.actions";

export type DefectPicturePhoto = {
  fileName: string;
  url: string;
};

export type DefectPictureState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; reason: string; photos: DefectPicturePhoto[] };

const EMPTY_PICTURE = "No picture was attached";

export function useDefectReportPicture(
  branchInventoryId: string | null,
  scope: "open" | "latest",
): DefectPictureState {
  // State is set only from the request callbacks; idle and loading are derived
  // from whether the settled result belongs to the current request key.
  const requestKey = branchInventoryId ? `${scope}:${branchInventoryId}` : null;
  const [settled, setSettled] = useState<{ key: string; state: DefectPictureState } | null>(null);

  useEffect(() => {
    if (!branchInventoryId || !requestKey) return;
    let cancelled = false;
    const setState = (state: DefectPictureState) => setSettled({ key: requestKey, state });
    const request =
      scope === "open"
        ? getOpenDefectReportForInventoryAction(branchInventoryId)
        : getLatestDefectReportForInventoryAction(branchInventoryId);
    void request.then(
      (result) => {
        if (cancelled) return;
        setState({
          status: "ready",
          reason: result.report?.reason.trim() ?? "",
          photos: result.report?.photos ?? [],
        });
      },
      () => {
        if (!cancelled) setState({ status: "error" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [branchInventoryId, scope, requestKey]);

  if (!requestKey) return { status: "idle" };
  if (settled?.key !== requestKey) return { status: "loading" };
  return settled.state;
}

export function DefectPictureList({ state }: { state: DefectPictureState }) {
  if (state.status === "idle" || state.status === "loading") {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Loading the defect picture…
      </p>
    );
  }
  if (state.status === "error") {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        The defect picture could not be loaded.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-sm">{state.reason || "No problem was recorded."}</p>
      {state.photos.length === 0 ? (
        <p className="text-sm text-muted-foreground">{EMPTY_PICTURE}</p>
      ) : (
        <ul className="space-y-2">
          {state.photos.map((photo) => (
            <li key={photo.url}>
              <Image
                src={photo.url}
                alt={photo.fileName}
                width={640}
                height={480}
                unoptimized
                className="max-h-40 w-full rounded-md border object-contain"
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ChangeToStockDialog({
  open,
  busy,
  branchInventoryId,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  busy: boolean;
  branchInventoryId: string | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const picture = useDefectReportPicture(open ? branchInventoryId : null, "latest");
  const pictureReady = picture.status === "ready" || picture.status === "error";

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="z-[80] max-w-lg" overlayClassName="z-[80]">
        <DialogHeader>
          <DialogTitle>Change this unit to stock?</DialogTitle>
          <DialogDescription>
            Review the problem and the picture. This defective unit returns to stock.
          </DialogDescription>
        </DialogHeader>
        <DefectPictureList state={picture} />
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={busy || !pictureReady || !branchInventoryId}
            onClick={onConfirm}
          >
            {busy ? "Saving…" : "Yes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
