export interface ScreenVisionAttachment {
  uri: string;
  name: string;
  description: string;
}

/**
 * Convert a locally previewed PNG data URL into OpenCode's supported prompt-file
 * shape. The data URL is intentionally passed unchanged; the session API accepts
 * data: URLs and applies its own 20 MiB prompt attachment limit.
 */
export function buildScreenVisionAttachment(
  dataUrl: string,
  displayLabel: string,
  capturedAt: string,
): ScreenVisionAttachment {
  const match = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match || match[1].length % 4 !== 0) {
    throw new Error("Screen sharing requires a valid PNG base64 data URL.");
  }
  const payload = match[1];
  const padding = payload.endsWith("==") ? 2 : payload.endsWith("=") ? 1 : 0;
  const byteLength = payload.length / 4 * 3 - padding;
  if (byteLength <= 0 || byteLength > 8 * 1024 * 1024) {
    throw new Error("Screenshot must be non-empty and no larger than 8 MiB.");
  }
  if (!displayLabel.trim() || displayLabel.length > 100) {
    throw new Error("A valid display label is required for the screenshot attachment.");
  }
  if (!Number.isFinite(Date.parse(capturedAt))) {
    throw new Error("A valid screenshot timestamp is required.");
  }
  return {
    uri: dataUrl,
    name: "wicked-screen-capture.png",
    description: "User-approved screenshot from " + displayLabel + " captured at " + capturedAt + ".",
  };
}
