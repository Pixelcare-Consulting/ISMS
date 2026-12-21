const DEFAULT_MAX_DIMENSION = 1600;
const DEFAULT_QUALITY = 0.82;
/** Pictures already this small and in a web format are sent as they are. */
const SMALL_ENOUGH_BYTES = 1024 * 1024;
const WEB_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

function jpegName(fileName: string): string {
  const base = fileName.replace(/\.[^./\\]+$/, "") || "picture";
  return `${base}.jpg`;
}

/**
 * Downscale a phone photo to a JPEG before upload so it fits the request body
 * limit and any browser can show it. Returns the original file when it is
 * already small, is not a still image, or the browser cannot decode it (the
 * server then decides whether to accept it).
 */
export async function shrinkImageFile(
  file: File,
  { maxDimension = DEFAULT_MAX_DIMENSION, quality = DEFAULT_QUALITY } = {},
): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif" || file.type === "image/svg+xml") {
    return file;
  }
  if (file.size <= SMALL_ENOUGH_BYTES && WEB_TYPES.has(file.type)) return file;

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return file;
    // JPEG has no transparency; paint white so transparent PNGs do not turn black.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);

    const blob = await canvasToJpeg(canvas, quality);
    if (!blob) return file;
    if (blob.size >= file.size && WEB_TYPES.has(file.type)) return file;
    return new File([blob], jpegName(file.name), {
      type: "image/jpeg",
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  } finally {
    bitmap?.close();
  }
}
