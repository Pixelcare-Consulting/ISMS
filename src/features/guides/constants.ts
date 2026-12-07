export const GUIDE_VIDEO_MAX_BYTES = 100 * 1024 * 1024;

export const GUIDE_VIDEO_MIME_TYPES = ["video/mp4", "video/webm"] as const;

export const GUIDE_VIDEO_ACCEPT = ".mp4,.webm,video/mp4,video/webm";

export const GUIDE_PERMISSIONS = ["guides.view", "guides.manage"] as const;

export function guideVideoError(file: { type: string; name: string; size: number }): string | null {
  if (file.size <= 0) return "Choose a video file";
  if (file.size > GUIDE_VIDEO_MAX_BYTES) return "Video must be 100 MB or smaller";
  const extension = file.name.toLowerCase().split(".").pop() ?? "";
  const mimeOk = (GUIDE_VIDEO_MIME_TYPES as readonly string[]).includes(file.type);
  const extensionOk = extension === "mp4" || extension === "webm";
  if (!mimeOk && !extensionOk) return "Use an MP4 or WebM video";
  return null;
}

export function guideVideoMime(file: { type: string; name: string }): string {
  if ((GUIDE_VIDEO_MIME_TYPES as readonly string[]).includes(file.type)) return file.type;
  return file.name.toLowerCase().endsWith(".webm") ? "video/webm" : "video/mp4";
}
