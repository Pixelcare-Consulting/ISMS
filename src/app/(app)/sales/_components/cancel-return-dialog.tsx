"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/** Matches CANCEL_REASON_MAX on the server (return-cancel). */
const REASON_MAX = 500;

export interface CancelReturnTarget {
  returnRequestId: string;
  transactionNo: string;
  /** The request's step, e.g. awaiting_stock (a special order may be cancelled too). */
  status: string;
}

type CancelResult = { error?: string; success?: true; message?: string };

interface CancelReturnDialogProps {
  target: CancelReturnTarget | null;
  onClose: () => void;
  onCancelled: () => void;
  cancel: (input: { returnRequestId: string; reason: string }) => Promise<CancelResult>;
}

/**
 * Confirms a Return / Replacement cancel with a required reason. Used on branch Sales,
 * Returns, SC Returns (legacy list); the SC Returns drawer has its own section.
 */
export function CancelReturnDialog(props: CancelReturnDialogProps) {
  // Keyed so each opened request starts with an empty reason.
  return <CancelReturnDialogContent key={props.target?.returnRequestId ?? "closed"} {...props} />;
}

function CancelReturnDialogContent({ target, onClose, onCancelled, cancel }: CancelReturnDialogProps) {
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();
  const trimmed = reason.trim();

  function confirm() {
    if (!target) return;
    if (!trimmed) {
      toast.error("Enter the reason for cancelling");
      return;
    }
    startTransition(async () => {
      const res = await cancel({ returnRequestId: target.returnRequestId, reason: trimmed });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Request cancelled");
      onCancelled();
    });
  }

  return (
    <AlertDialog open={target !== null} onOpenChange={(open) => !open && !pending && onClose()}>
      <AlertDialogContent className="z-60" overlayClassName="z-60">
        <AlertDialogHeader>
          <AlertDialogTitle>Cancel this request?</AlertDialogTitle>
          <AlertDialogDescription>
            The unit gets back the status it had before the request (Sold, Official Sold or Reserved) and the sale
            opens again.
            {target?.status === "awaiting_stock"
              ? " Its special order is cancelled too, and its SAP Sales Order is closed if it was already approved."
              : null}{" "}
            Transaction <span className="font-medium text-foreground">{target?.transactionNo}</span>.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-2">
          <Label htmlFor="cancel-return-reason">Reason</Label>
          <Textarea
            id="cancel-return-reason"
            value={reason}
            maxLength={REASON_MAX}
            rows={3}
            placeholder="Why this request is cancelled"
            disabled={pending}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Keep request</AlertDialogCancel>
          <AlertDialogAction
            disabled={pending || !trimmed}
            className="bg-destructive text-white hover:bg-destructive/90"
            onClick={(event) => {
              event.preventDefault();
              confirm();
            }}
          >
            {pending ? "Cancelling…" : "Cancel Request"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
