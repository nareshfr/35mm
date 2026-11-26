/**
 * Shared 1080×1920 Story Canvas Export & Web Share API Helper
 *
 * - Converts canvas to PNG Blob (`1.0` quality)
 * - In `mode: "share"`: attempts `navigator.share({ files: [file], title: "35mm Story" })`
 *   when `navigator.canShare({ files: [file] })` is supported (mobile iOS/Android Safari/Chrome),
 *   silently ignoring `AbortError` if cancelled.
 * - Falls back cleanly (on desktop or unsupported/non-HTTPS origins) or in `mode: "download"`
 *   to an `<a download>` object URL PNG download and revokes the URL afterward.
 */

export function canvasToPngBlob(canvas) {
  return new Promise((resolve) => {
    if (!canvas || typeof canvas.toBlob !== "function") {
      resolve(null);
      return;
    }
    canvas.toBlob((blob) => resolve(blob || null), "image/png", 1.0);
  });
}

function triggerBlobDownload(blob, filename) {
  if (!blob || typeof document === "undefined") return false;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = filename || "35mm-story.png";
  link.href = url;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }, 1000);
  return true;
}

export async function shareStoryCanvas(
  canvas,
  filename = "35mm-story.png",
  { mode = "share", title = "35mm Story" } = {}
) {
  if (!canvas || typeof document === "undefined") {
    return { method: "error" };
  }

  const blob = await canvasToPngBlob(canvas);
  if (!blob) {
    try {
      const dataUrl = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.download = filename;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return { method: "download" };
    } catch {
      return { method: "error" };
    }
  }

  if (mode === "share" && typeof File !== "undefined") {
    const file = new File([blob], filename, { type: "image/png" });
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.canShare === "function" &&
      typeof navigator.share === "function"
    ) {
      let canShareFiles = false;
      try {
        canShareFiles = navigator.canShare({ files: [file] });
      } catch {
        canShareFiles = false;
      }

      if (canShareFiles) {
        try {
          await navigator.share({
            files: [file],
            title: title || "35mm Story",
          });
          return { method: "native-share" };
        } catch (err) {
          if (err?.name === "AbortError") {
            return { method: "cancelled" };
          }
          // Non-abort error: fall through cleanly to direct download
        }
      }
    }
  }

  triggerBlobDownload(blob, filename);
  return { method: "download" };
}
