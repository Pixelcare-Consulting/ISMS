"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";

import { SaleSerialField } from "@/app/(app)/sales/_components/sale-serial-field";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSalesEditSource } from "@/app/(app)/sales/_components/sales-source";
import {
  isToFollowSerial,
  RESERVED_SALE_NEEDS_REAL_SERIAL,
  TO_FOLLOW_SERIAL_ID,
} from "@/features/sales/constants/to-follow-serial";

export function EditSaleSerialDialog({
  saleId,
  detailId,
  transactionNo,
  branchId,
  modelId,
  currentSerialId,
  currentSerialLabel,
  currentDeliveryNo,
  currentDeliveryDate,
  showDelivery,
  /** Reserved sale: the picker and save cannot use TO-FOLLOW. */
  reserved = false,
  onClose,
}: {
  saleId: string;
  detailId?: string;
  transactionNo: string;
  branchId: string;
  modelId: string | null;
  currentSerialId: string | null;
  currentSerialLabel: string;
  currentDeliveryNo: string | null;
  /** YYYY-MM-DD. */
  currentDeliveryDate: string | null;
  /** False for pickup sales, which never produce a delivery receipt. */
  showDelivery: boolean;
  reserved?: boolean;
  onClose: () => void;
}) {
  const { updateSaleSerial } = useSalesEditSource().actions;
  const [pending, startTransition] = useTransition();
  const [saveConfirmOpen, setSaveConfirmOpen] = useState(false);
  // The line is already TO-FOLLOW. Keep that choice; do not replace it when
  // the lookup is loading, empty, or failed.
  const [serialNumberId, setSerialNumberId] = useState(
    currentSerialId ?? TO_FOLLOW_SERIAL_ID,
  );
  const [deliveryNo, setDeliveryNo] = useState(currentDeliveryNo ?? "");
  const [deliveryDate, setDeliveryDate] = useState(currentDeliveryDate ?? "");

  function requestSave() {
    if (!serialNumberId) {
      toast.error("Select a serial");
      return;
    }
    if (reserved && isToFollowSerial(serialNumberId)) {
      toast.error(RESERVED_SALE_NEEDS_REAL_SERIAL);
      return;
    }
    setSaveConfirmOpen(true);
  }

  function save() {
    setSaveConfirmOpen(false);
    startTransition(async () => {
      const result = await updateSaleSerial({
        saleId,
        detailId,
        serialNumberId,
        ...(showDelivery ? { deliveryNo, deliveryDate } : {}),
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      const serialChanged =
        serialNumberId !== (currentSerialId ?? TO_FOLLOW_SERIAL_ID);
      toast.success(
        !serialChanged && showDelivery
          ? "Delivery updated"
          : isToFollowSerial(serialNumberId)
            ? "Serial set to TO-FOLLOW"
            : "Serial updated",
      );
      onClose();
    });
  }

  return (
    <>
    <Dialog
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen && (pending || saveConfirmOpen)) return;
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="z-60 sm:max-w-md" overlayClassName="z-60">
        <DialogHeader>
          <DialogTitle>{showDelivery ? "Edit line" : "Edit serial"}</DialogTitle>
          <DialogDescription>
            Transaction {transactionNo}. Current serial: {currentSerialLabel}.
            {showDelivery
              ? " Only the serial and delivery can be changed here."
              : " Only the serial can be changed here."}
          </DialogDescription>
        </DialogHeader>

        <SaleSerialField
          stockBranchId={branchId}
          modelId={modelId ?? ""}
          value={serialNumberId}
          onChange={(serial) => setSerialNumberId(serial.id)}
          disabled={pending}
          allowToFollow={!reserved}
          popoverClassName="z-70"
          id="edit-sale-serial"
        />

        {showDelivery ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="edit-delivery-no">Delivery number</Label>
              <Input
                id="edit-delivery-no"
                value={deliveryNo}
                onChange={(e) => setDeliveryNo(e.target.value)}
                placeholder="Delivery number"
                autoComplete="off"
                disabled={pending}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-delivery-date">Delivery date</Label>
              <Input
                id="edit-delivery-date"
                type="date"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                disabled={pending}
              />
            </div>
          </div>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button type="button" disabled={pending} onClick={requestSave}>
            {showDelivery ? "Save line" : "Save serial"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <AlertDialog
      open={saveConfirmOpen}
      onOpenChange={(next) => {
        if (!next) setSaveConfirmOpen(false);
      }}
    >
      <AlertDialogContent className="z-70" overlayClassName="z-70">
        <AlertDialogHeader>
          <AlertDialogTitle>Save this record?</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to save this record?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>No</AlertDialogCancel>
          <AlertDialogAction onClick={save}>Yes</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
}
