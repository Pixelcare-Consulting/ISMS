"use client";

import { useId, useState, type ChangeEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { uploadDefectReportPhotoDraftAction } from "@/features/inventory/actions/defect.actions";

const MAX_DEFECT_PHOTOS = 10;

export type StagedDefectPhoto = {
  storagePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
};

export function DefectPhotoPicker({
  disabled,
  photos,
  onPhotosChange,
}: {
  disabled: boolean;
  photos: readonly StagedDefectPhoto[];
  onPhotosChange: (photos: StagedDefectPhoto[]) => void;
}) {
  const inputId = useId();
  const [uploading, setUploading] = useState(false);
  const atLimit = photos.length >= MAX_DEFECT_PHOTOS;

  async function onPick(event: ChangeEvent<HTMLInputElement>) {
    const list = event.target.files;
    event.target.value = "";
    if (!list || list.length === 0 || disabled || uploading) return;
    const room = MAX_DEFECT_PHOTOS - photos.length;
    if (room <= 0) {
      toast.error("You can attach up to 10 pictures");
      return;
    }
    const files = Array.from(list).slice(0, room);
    const formData = new FormData();
    for (const file of files) formData.append("photos", file);
    setUploading(true);
    const result = await uploadDefectReportPhotoDraftAction(formData);
    setUploading(false);
    if (!result?.success) {
      toast.error(result?.error ?? "Failed to upload photo");
      return;
    }
    onPhotosChange([...photos, ...result.photos].slice(0, MAX_DEFECT_PHOTOS));
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={inputId}>Picture</Label>
      <p className="text-xs text-muted-foreground">
        Optional. The team leader sees this picture when they approve or reject.
      </p>
      <input
        id={inputId}
        type="file"
        accept="image/*"
        multiple
        disabled={disabled || uploading || atLimit}
        onChange={(event) => {
          void onPick(event);
        }}
        className="block w-full text-sm file:mr-3 file:rounded-md file:border file:bg-background file:px-3 file:py-1.5"
      />
      {uploading ? (
        <p className="text-xs text-muted-foreground" role="status">
          Uploading picture…
        </p>
      ) : null}
      {photos.length > 0 ? (
        <ul className="space-y-1">
          {photos.map((photo) => (
            <li key={photo.storagePath} className="flex items-center justify-between gap-2 text-sm">
              <span className="min-w-0 truncate">{photo.fileName}</span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={disabled || uploading}
                onClick={() => {
                  onPhotosChange(photos.filter((item) => item.storagePath !== photo.storagePath));
                }}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
