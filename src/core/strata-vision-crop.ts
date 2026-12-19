/**
 * Pure core helpers for Strata high-resolution visual zoom-in (`ZOOM_CROP`) and
 * GPU session vision token budget (2048 tokens/image = ~Full HD effective detail
 * without invalidating prepared base model packs).
 */
export const STRATA_GPU_SESSION_VISION_TOKENS = 2048;

export interface StrataNormalizedBox {
  /** Normalized 0..1000 left coordinate. */
  x1: number;
  /** Normalized 0..1000 top coordinate. */
  y1: number;
  /** Normalized 0..1000 right coordinate. */
  x2: number;
  /** Normalized 0..1000 bottom coordinate. */
  y2: number;
}

export interface StrataZoomCropRequest {
  /** 0-based index into the attached image list. */
  imageIndex: number;
  box: StrataNormalizedBox;
}

export interface StrataPixelCropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const h3OutputHeadingPattern = /(?:^|\n)\s*(?:integrated_multimodal_description|subject_definitions|summary|detailed_description|overall_soundscape)\s*:/iu;

/**
 * Parse a single-line `ZOOM_CROP:` request emitted by Qwen when a small subject/detail
 * in an attached reference image is too tiny to read accurately at full-frame resolution.
 *
 * Accepted forms (0..1000 Qwen-VL native coordinates, or 0..1 fractional coordinates):
 * - `ZOOM_CROP: [x1, y1, x2, y2]` (defaults to Attachment 1)
 * - `ZOOM_CROP: 2 [x1, y1, x2, y2]` / `ZOOM_CROP: Picture 2 [x1, y1, x2, y2]`
 */
export function parseStrataZoomCropRequest(
  raw: string,
  imageCount: number
): StrataZoomCropRequest | null {
  if (!Number.isInteger(imageCount) || imageCount < 1) return null;
  const cleaned = raw
    .replace(/<(?:think|analysis)>[\s\S]*?<\/(?:think|analysis)>/giu, "")
    .trim()
    .replace(/^```(?:text|markdown|md|json)?\s*\n([\s\S]*?)\n```$/u, "$1")
    .trim();
  if (!cleaned || h3OutputHeadingPattern.test(cleaned)) return null;

  const linePattern = /^[`'"*\s-]*ZOOM_CROP\s*:\s*(?:(?:picture|attachment|image|#)?\s*(\d+)\s*[,:]?\s*)?[\[(]\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*[\])][`'".\s]*$/iu;
  const lines = cleaned.split(/\r?\n/u).map((line) => line.trim()).filter(Boolean);
  if (lines.length > 3) return null;
  let match: RegExpExecArray | null = null;
  for (const line of lines) {
    match = linePattern.exec(line);
    if (match) break;
  }
  if (!match) return null;

  const requestedAttachment = match[1] ? Number(match[1]) : 1;
  if (!Number.isInteger(requestedAttachment) || requestedAttachment < 1 || requestedAttachment > imageCount) {
    return null;
  }

  let coords = [Number(match[2]), Number(match[3]), Number(match[4]), Number(match[5])] as [number, number, number, number];
  if (coords.some((value) => !Number.isFinite(value))) return null;
  // Support 0..1 normalized coordinates seamlessly if all values lie in [0, 1].
  if (coords.every((value) => value >= 0 && value <= 1)) {
    coords = [coords[0] * 1000, coords[1] * 1000, coords[2] * 1000, coords[3] * 1000];
  }

  const clamp1000 = (value: number) => Math.max(0, Math.min(1000, Math.round(value)));
  const x1 = clamp1000(coords[0]);
  const y1 = clamp1000(coords[1]);
  const x2 = clamp1000(coords[2]);
  const y2 = clamp1000(coords[3]);
  const width = x2 - x1;
  const height = y2 - y1;
  // Reject degenerate boxes or near-full-frame boxes that provide no zoom benefit.
  if (width < 10 || height < 10) return null;
  if (width > 920 && height > 920) return null;

  return {
    imageIndex: requestedAttachment - 1,
    box: { x1, y1, x2, y2 }
  };
}

/**
 * Convert a normalized 0..1000 box into a padded pixel crop rectangle on the full-resolution
 * source image. Adds generous context margin (+35% per side and a minimum crop span) so a
 * rough first-pass box still captures the entire tiny subject plus its immediate contact surface.
 */
export function computePaddedCropRect(
  box: StrataNormalizedBox,
  imageWidth: number,
  imageHeight: number
): StrataPixelCropRect {
  const safeW = Math.max(1, Math.floor(imageWidth));
  const safeH = Math.max(1, Math.floor(imageHeight));
  const rawX1 = (Math.max(0, Math.min(1000, box.x1)) / 1000) * safeW;
  const rawY1 = (Math.max(0, Math.min(1000, box.y1)) / 1000) * safeH;
  const rawX2 = (Math.max(0, Math.min(1000, box.x2)) / 1000) * safeW;
  const rawY2 = (Math.max(0, Math.min(1000, box.y2)) / 1000) * safeH;

  const boxW = Math.max(1, rawX2 - rawX1);
  const boxH = Math.max(1, rawY2 - rawY1);
  const cx = (rawX1 + rawX2) / 2;
  const cy = (rawY1 + rawY2) / 2;

  const minSide = Math.min(Math.min(safeW, safeH), Math.max(192, Math.round(Math.min(safeW, safeH) * 0.16)));
  const targetW = Math.min(safeW, Math.max(minSide, Math.round(boxW * 1.7)));
  const targetH = Math.min(safeH, Math.max(minSide, Math.round(boxH * 1.7)));

  let x = Math.round(cx - targetW / 2);
  let y = Math.round(cy - targetH / 2);
  if (x < 0) x = 0;
  if (y < 0) y = 0;
  if (x + targetW > safeW) x = Math.max(0, safeW - targetW);
  if (y + targetH > safeH) y = Math.max(0, safeH - targetH);

  return {
    x,
    y,
    width: Math.max(1, Math.min(safeW - x, targetW)),
    height: Math.max(1, Math.min(safeH - y, targetH))
  };
}

/** Compact Layer-1 Qwen instruction enabling rare fallback high-res zoom ONLY when a tiny user-named target cannot be located or read clearly. */
export function formatStrataZoomCropCatalog(imageCount: number): string {
  if (imageCount < 1) return "";
  const multiNote = imageCount > 1 ? " (or `ZOOM_CROP: 2 [x1, y1, x2, y2]` for Attachment 2)" : "";
  return [
    "OPTIONAL FALLBACK VISUAL ZOOM (rare — default to writing the final H3 prompt directly in ONE pass):",
    `The attached image is already high resolution. Emit ONE line \`ZOOM_CROP: [x1, y1, x2, y2]\`${multiNote} (0–1000 [left, top, right, bottom]) ONLY if a tiny subject/object explicitly named in the brief cannot be located or its actual pose, clothing, or exact position is genuinely too small/unclear to verify. Never emit ZOOM_CROP when the subject is already readable.`
  ].join("\n");
}

/** Concise note paired with a cached enhancer-only high-res crop on repeat iterations of the same image. */
export function formatCachedStrataZoomCropNote(
  attachmentNumber: number,
  box: StrataNormalizedBox
): string {
  return `CACHED HIGH-RES ZOOM CROP (enhancer-only, NOT a new <Picture N> reference): pre-magnified view of Attachment ${attachmentNumber} around [${box.x1}, ${box.y1}, ${box.x2}, ${box.y2}] from the prior inspection. Use it to verify fine appearance/orientation directly without requesting the same ZOOM_CROP again.`;
}
