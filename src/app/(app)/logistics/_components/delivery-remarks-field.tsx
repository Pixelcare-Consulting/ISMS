"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { RecordReadout } from "@/components/record-section";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DELIVERY_REMARKS_MAX } from "@/features/logistics/lib/delivery-remarks";

type SaveRemarks = (
  deliveryId: string,
  remarks: string,
) => Promise<{ success: true; remarks: string | null } | { error: string }>;

/**
 * Delivery remarks, editable at any stage by roles with the Edit remarks checkbox; read only
 * for everyone else. Parent should key it on the saved value so a refresh resets the draft.
 */
export function DeliveryRemarksField({
  deliveryId,
  remarks,
  canEdit,
  save,
}: {
  deliveryId: string;
  remarks: string | null;
  canEdit: boolean;
  save: SaveRemarks;
}) {
  const router = useRouter();
  const inputId = useId();
  const [draft, setDraft] = useState(remarks ?? "");
  const [pending, startTransition] = useTransition();

  if (!canEdit) {
    return <RecordReadout label="Remarks" value={remarks || "—"} multiline />;
  }

  const unchanged = draft.trim() === (remarks ?? "");

  function onSave() {
    startTransition(async () => {
      const result = await save(deliveryId, draft);
      if ("error" in result) {
        toast.error("Could not save the remarks", { description: result.error });
        return;
      }
      toast.success("Remarks saved");
      router.refresh();
    });
  }

  return (
    <div className="min-w-0">
      <label htmlFor={inputId} className="text-sm text-muted-foreground">
        Remarks
      </label>
      <div className="mt-1.5 flex flex-col gap-2 sm:flex-row sm:items-start">
        <Textarea
          id={inputId}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={DELIVERY_REMARKS_MAX}
          rows={2}
          placeholder="Add a note about this delivery"
          disabled={pending}
          className="min-w-0 flex-1"
        />
        <Button
          type="button"
          variant="outline"
          className="max-sm:h-11 sm:self-start"
          disabled={pending || unchanged}
          onClick={onSave}
        >
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}
