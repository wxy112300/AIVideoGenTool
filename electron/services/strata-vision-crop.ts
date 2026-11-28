import { computePaddedCropRect, type StrataNormalizedBox } from "../../src/core/strata-vision-crop.js";
import type { StrataContentPart } from "./strata-service.js";

export type StrataImageCropper = (
  imagePath: string,
  box: StrataNormalizedBox,
  signal: AbortSignal
) => Promise<StrataContentPart | null>;

/**
 * Crop a high-resolution local reference image in memory using Electron's nativeImage
 * for enhancer-only Strata visual inspection (never modifies the original image or H3 inputs).
 */
export async function cropImageForStrataZoom(
  imagePath: string,
  box: StrataNormalizedBox,
  signal: AbortSignal
): Promise<StrataContentPart | null> {
  signal.throwIfAborted();
  try {
    const electron = await import("electron");
    const nativeImage = electron.nativeImage;
    if (!nativeImage?.createFromPath) return null;
    const source = nativeImage.createFromPath(imagePath);
    if (!source || source.isEmpty()) return null;
    const size = source.getSize();
    if (!size || size.width < 16 || size.height < 16) return null;
    const rect = computePaddedCropRect(box, size.width, size.height);
    const cropped = source.crop(rect);
    if (!cropped || cropped.isEmpty()) return null;
    const png = cropped.toPNG();
    if (!png || png.length === 0) return null;
    signal.throwIfAborted();
    return {
      type: "image_url",
      image_url: { url: `data:image/png;base64,${png.toString("base64")}` }
    };
  } catch {
    return null;
  }
}
