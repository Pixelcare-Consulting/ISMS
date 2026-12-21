"use client";

import { useId, useState, type ChangeEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { uploadDefectReportPhotoDraftAction } from "@/features/inventory/actions/defect.actions";
import { MAX_DEFECT_PHOTOS } from "@/features/inventory/constants/defect-photos";
import { shrinkImageFile } from "@/utils/shrink-image-file";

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

  async function uploadOne(file: File): Promise<StagedDefectPhoto | null> {
    const formData = new FormData();
    formData.append("photos", await shrinkImageFile(file));
    try {
      const result = await uploadDefectReportPhotoDraftAction(formData);
      if (result?.success && result.photos[0]) return result.photos[0];
      toast.error(`${file.name}: ${result?.error ?? "Failed to upload picture"}`);
    } catch {
      // Thrown (not returned) when the request itself fails, e.g. too large or offline.
      toast.error(`${file.name}: could not upload. Check the connection and try again.`);
    }
    return null;
  }

  async function onPick(event: ChangeEvent<HTMLInputElement>) {
    const list = event.target.files;
    // Copy before clearing: the FileList empties when the input value resets.
    const picked = list ? Array.from(list) : [];
    event.target.value = "";
    if (picked.length === 0 || disabled || uploading) return;
    const room = MAX_DEFECT_PHOTOS - photos.length;
    if (room <= 0) {
      toast.error(`You can attach up to ${MAX_DEFECT_PHOTOS} pictures`);
      return;
    }
    if (picked.length > room) {
      toast.message(`Only ${room} more picture${room === 1 ? "" : "s"} can be added`);
    }

    setUploading(true);
    const uploaded: StagedDefectPhoto[] = [];
    try {
      // One request per picture keeps each body small.
      for (const file of picked.slice(0, room)) {
        const photo = await uploadOne(file);
        if (photo) uploaded.push(photo);
      }
    } finally {
      setUploading(false);
      if (uploaded.length > 0) onPhotosChange([...photos, ...uploaded]);
    }
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={inputId}>Picture</Label>
      <p className="text-xs text-muted-foreground">
        Required. The team leader sees this picture when they approve or reject.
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
