export const MAX_DEFECT_PHOTOS = 10;

/**
 * Per picture, after the browser shrinks it. Stays under the 10 MB Server Action
 * body limit in next.config.ts once multipart overhead is added.
 */
export const DEFECT_PHOTO_MAX_BYTES = 8 * 1024 * 1024;

/** Types the team leader's browser can show (see /api/inventory/defect-photos). */
const DEFECT_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const DEFECT_PHOTO_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "gif"]);

export const DEFECT_PHOTO_TYPE_ERROR = "Use a JPEG, PNG or WebP picture";
export const DEFECT_PHOTO_SIZE_ERROR = "Each picture must be 8 MB or smaller";

export function isAllowedDefectPhoto(file: { name: string; type: string }): boolean {
  if (DEFECT_PHOTO_TYPES.has(file.type)) return true;
  const extension = file.name.split(".").pop()?.toLowerCase();
  return extension ? DEFECT_PHOTO_EXTENSIONS.has(extension) : false;
}
