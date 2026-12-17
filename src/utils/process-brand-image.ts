const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/jpg",
  "image/pjpeg",
]);

const ALLOWED_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp"]);

export const BRAND_LOGO_MAX_BYTES = 512 * 1024;
/** Large enough to stay sharp at letterhead size on paper; the sidebar scales it down. */
export const BRAND_LOGO_MAX_DIMENSION = 600;
/** Kept under the 200,000-character cap in the company settings schema. */
const BRAND_LOGO_MAX_DATA_URL_LENGTH = 180_000;

export function isAllowedBrandImage(file: File) {
  if (ALLOWED_IMAGE_TYPES.has(file.type)) {
    return true;
  }

  const extension = file.name.split(".").pop()?.toLowerCase();
  return extension ? ALLOWED_EXTENSIONS.has(extension) : false;
}

export async function processBrandImage(file: File): Promise<string> {
  if (!isAllowedBrandImage(file)) {
    throw new Error("Use JPEG, PNG, or WebP.");
  }

  if (file.size > BRAND_LOGO_MAX_BYTES) {
    throw new Error("Maximum size is 512 KB.");
  }

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(
    1,
    BRAND_LOGO_MAX_DIMENSION / Math.max(bitmap.width, bitmap.height),
  );
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("Could not process image.");
  }

  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  // PNG or JPEG only: the PDF letterheads (react-pdf) cannot decode WebP and drop the logo.
  const png = canvas.toDataURL("image/png");
  if (png.startsWith("data:image/png") && png.length <= BRAND_LOGO_MAX_DATA_URL_LENGTH) {
    return png;
  }

  // Too large as PNG (photo-like logos): JPEG has no transparency, so flatten onto the paper white.
  context.globalCompositeOperation = "destination-over";
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);

  let quality = 0.9;
  let dataUrl = canvas.toDataURL("image/jpeg", quality);
  while (dataUrl.length > BRAND_LOGO_MAX_DATA_URL_LENGTH && quality > 0.5) {
    quality -= 0.1;
    dataUrl = canvas.toDataURL("image/jpeg", quality);
  }

  if (!dataUrl.startsWith("data:image/jpeg") || dataUrl.length > BRAND_LOGO_MAX_DATA_URL_LENGTH) {
    throw new Error("Could not shrink this image enough. Try a smaller or simpler logo.");
  }

  return dataUrl;
}
