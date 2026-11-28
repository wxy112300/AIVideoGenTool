import { normalizeAppearance } from "../../../core/appearance";
import type {
  AssetVersion,
  HistoryAsset,
  ImageAssetVersion,
  ImageHistoryProject
} from "../../../types";
import { createTranslator, type Translate } from "../../../core/i18n";
import { uiKeys } from "../../../core/i18n-keys";
import { createHistoryCoverCacheKey, historyCoverSeed, historyInitialCoverTime, historyCoverCandidates } from "../../../core/history-cover";
export { historyCoverSeed, historyInitialCoverTime, historyCoverCandidates };
import { imageModelCapabilityFor } from "../../../core/image-workflow";
import { H3_BASE_RESOLUTIONS } from "../../../core/video-resolution";
import { imageProjectCoverVersion } from "../../../core/image-project";
import { versionVideoIndex, versionShortEdge, preferredVersion, currentHistoryVersion } from "../../../core/history-video";
export { versionVideoIndex, versionShortEdge, preferredVersion, currentHistoryVersion };
import {
  defaultHistoryFilter,
  filterHistoryAssets,
  filterImageHistoryProjects,
  historyFilterModelIds,
  type HistoryFilterState
} from "../../../core/history-filter";

export function resolutionLabel(value: number, t: Translate = createTranslator("zh-CN").t): string {
  const rounded = Math.max(0, Math.round(value));
  return rounded === 2160 ? "4K" : rounded > 0 ? `${rounded}p` : t(uiKeys.history.media.unknownResolution);
}

export function historyResolutionLabel(
  asset: HistoryAsset,
  version: AssetVersion,
  t: Translate = createTranslator("zh-CN").t
): string {
  const requestedResolution = version.kind === "original" &&
    [...H3_BASE_RESOLUTIONS, 1080, 1440, 2160].includes(asset.resolution)
    ? asset.resolution
    : versionShortEdge(version);
  return resolutionLabel(requestedResolution, t);
}

export function historyMediaUrl(
  asset: HistoryAsset,
  version = preferredVersion(asset)
): string {
  const index = versionVideoIndex(version);
  return index < 0
    ? ""
    : `studio-media://history/${encodeURIComponent(asset.id)}/${encodeURIComponent(version.id)}/${index}`;
}

export function historyAssetsByNewest(
  history: ReadonlyArray<HistoryAsset>,
  filter: Partial<HistoryFilterState> = defaultHistoryFilter
): HistoryAsset[] {
  return filterHistoryAssets(history, filter);
}

export function imageProjectsByNewest(
  imageHistory: ReadonlyArray<ImageHistoryProject>,
  filter: Partial<HistoryFilterState> = defaultHistoryFilter
): ImageHistoryProject[] {
  return filterImageHistoryProjects(imageHistory, filter);
}

export { historyFilterModelIds };

export function preferredImageVersion(project: ImageHistoryProject): ImageAssetVersion {
  return imageProjectCoverVersion(project) ??
    [...project.versions].sort((left, right) => right.versionNumber - left.versionNumber)[0]!;
}

export function currentImageHistoryVersion(
  project: ImageHistoryProject,
  selectedVersionId?: string
): ImageAssetVersion {
  return project.versions.find((version) => version.id === selectedVersionId) ??
    preferredImageVersion(project);
}

export function imageHistoryMediaUrl(
  project: ImageHistoryProject,
  version = preferredImageVersion(project)
): string {
  return version.file.filename
    ? `studio-media://history/${encodeURIComponent(project.id)}/${encodeURIComponent(version.id)}/0`
    : "";
}

export function imageHistoryThumbnailCacheKey(
  project: ImageHistoryProject,
  version: ImageAssetVersion
): string {
  return `image-history:${createHistoryCoverCacheKey({
    assetId: project.id,
    versionId: version.id,
    createdAt: version.createdAt,
    filename: version.file.filename,
    absolutePath: version.file.absolutePath ?? ""
  })}`;
}

export function historyCoverCacheKey(
  asset: HistoryAsset,
  version: AssetVersion
): string {
  const videoIndex = versionVideoIndex(version);
  const file = videoIndex >= 0 ? version.files[videoIndex] : undefined;
  return createHistoryCoverCacheKey({
    assetId: asset.id,
    versionId: version.id,
    createdAt: version.createdAt,
    filename: file?.filename ?? version.outputFilename,
    absolutePath: file?.absolutePath ?? ""
  });
}

export function historyRenderSeconds(version: AssetVersion): number | null {
  if (!version.startedAt) return null;
  const startedAt = Date.parse(version.startedAt);
  const createdAt = Date.parse(version.createdAt);
  if (!Number.isFinite(startedAt) || !Number.isFinite(createdAt)) return null;
  return Math.max(0, (createdAt - startedAt) / 1000);
}

export function imageHistoryGenerationSummary(
  version: ImageAssetVersion,
  t: Translate = createTranslator("zh-CN").t
) {
  const imageCapability = imageModelCapabilityFor(version.modelId);
  const imageQuality = imageCapability.qualityProfiles.find(
    (profile) => profile.id === version.qualityProfile
  );
  return {
    steps: version.steps ?? imageQuality?.steps,
    cfg: version.cfg ?? imageQuality?.cfg,
    qualityLabel: imageQuality?.label ?? version.qualityProfile ?? t(uiKeys.history.detail.qualityNotSaved),
    loraLabel: version.imageLoras?.length
      ? version.imageLoras.map((lora) => lora.name).join("、")
      : imageQuality?.lightning
        ? t(uiKeys.history.detail.imageLoraAutoLoaded)
        : t(uiKeys.history.detail.noImageLora)
  };
}

export function historyCardsByOrder(gallery: HTMLElement): HTMLElement[] {
  return [...gallery.querySelectorAll<HTMLElement>(".history-gallery-item")].sort(
    (left, right) =>
      Number(left.dataset.historyOrder ?? Number.MAX_SAFE_INTEGER) -
      Number(right.dataset.historyOrder ?? Number.MAX_SAFE_INTEGER)
  );
}

export function historyMediaAspectRatio(value: string, fallback = 16 / 9): number {
  const parts = value.split("/");
  const widthText = Number(parts[0]?.trim() ?? "");
  const heightText = Number(parts[1]?.trim() ?? "");
  if (!Number.isFinite(widthText) || !Number.isFinite(heightText) || widthText <= 0 || heightText <= 0) {
    return fallback;
  }
  return widthText / heightText;
}

export function estimateHistoryCardHeight(
  cardWidth: number,
  mediaRatio: number,
  copyHeight: number,
  layout: "masonry" | "album"
): number {
  const safeWidth = Number.isFinite(cardWidth) ? Math.max(1, cardWidth) : 1;
  const safeRatio = Number.isFinite(mediaRatio) && mediaRatio > 0 ? mediaRatio : 16 / 9;
  const safeCopyHeight = Number.isFinite(copyHeight) ? Math.max(0, copyHeight) : 0;
  const mediaHeight = layout === "album" ? safeWidth : safeWidth / safeRatio;
  return Math.max(1, mediaHeight + safeCopyHeight);
}

/** Visually equal columns within a few pixels keep left-to-right reading order. */
export const HISTORY_MASONRY_HEIGHT_TOLERANCE = 8;

export function shortestMasonryColumn(
  columnHeights: ReadonlyArray<number>,
  tolerance = HISTORY_MASONRY_HEIGHT_TOLERANCE
): number {
  let minHeight = columnHeights[0] ?? 0;
  for (let i = 1; i < columnHeights.length; i += 1) {
    if (columnHeights[i]! < minHeight) minHeight = columnHeights[i]!;
  }
  const threshold = minHeight + Math.max(0, tolerance);
  for (let i = 0; i < columnHeights.length; i += 1) {
    if (columnHeights[i]! <= threshold) return i;
  }
  return 0;
}

export function assignHistoryMasonryColumns(
  cardHeights: ReadonlyArray<number>,
  columnCount: number,
  gap = 10
): number[][] {
  const safeColumnCount = Math.max(0, Math.floor(columnCount));
  const columns = Array.from({ length: safeColumnCount }, () => [] as number[]);
  if (!safeColumnCount) return columns;
  const columnHeights = Array.from({ length: safeColumnCount }, () => 0);
  const safeGap = Number.isFinite(gap) ? Math.max(0, gap) : 0;
  cardHeights.forEach((value, cardIndex) => {
    const shortestColumn = shortestMasonryColumn(columnHeights);
    const column = columns[shortestColumn]!;
    const height = Number.isFinite(value) ? Math.max(0, value) : 0;
    columnHeights[shortestColumn] = columnHeights[shortestColumn]! + height + (column.length ? safeGap : 0);
    column.push(cardIndex);
  });
  return columns;
}

export function historyMasonryColumnCount(width: number, gap = 10, preferred = 3): number {
  if (!Number.isFinite(width) || width <= 0) return 0;
  if (width <= 480) return 1;
  const columns = normalizeAppearance({ historyMasonryColumns: preferred }).historyMasonryColumns;
  const safeGap = Number.isFinite(gap) ? Math.max(0, gap) : 10;
  const minimumCardWidth = 300 * 3 / columns;
  return Math.min(columns, Math.max(2, Math.floor((width + safeGap) / (minimumCardWidth + safeGap))));
}

/**
 * Album tracks belong to the available gallery width, never to the number of
 * records currently visible. Keeping this calculation independent from the
 * card collection prevents filtering or deleting a record from widening the
 * remaining cards.
 */
export function historyAlbumColumnCount(width: number, gap = 8, preferred = 5): number {
  if (!Number.isFinite(width) || width <= 0) return 0;
  const safeGap = Number.isFinite(gap) ? Math.max(0, gap) : 8;
  const columns = normalizeAppearance({ historyAlbumColumns: preferred }).historyAlbumColumns;
  const minimumCardWidth = 180 * 5 / columns;
  return Math.min(columns, Math.max(1, Math.floor((width + safeGap) / (minimumCardWidth + safeGap))));
}

function historyStateChangedInternal(
  previous: ReadonlyArray<HistoryAsset> | undefined,
  next: ReadonlyArray<HistoryAsset>,
  includeCuration: boolean
): boolean {
  if (!previous || previous.length !== next.length) return true;
  return next.some((asset, index) => {
    const previousAsset = previous[index];
    if (!previousAsset) return true;
    if (
      previousAsset.id !== asset.id ||
      previousAsset.updatedAt !== asset.updatedAt ||
      previousAsset.defaultVersionId !== asset.defaultVersionId ||
      previousAsset.versions.length !== asset.versions.length
    ) {
      return true;
    }
    if (includeCuration && (
      previousAsset.favorite !== asset.favorite ||
      previousAsset.rating !== asset.rating ||
      JSON.stringify(previousAsset.tags ?? []) !== JSON.stringify(asset.tags ?? [])
    )) {
      return true;
    }
    return asset.versions.some((version, versionIndex) => {
      const previousVersion = previousAsset.versions[versionIndex];
      return !previousVersion ||
        previousVersion.id !== version.id ||
        previousVersion.createdAt !== version.createdAt ||
        previousVersion.files.length !== version.files.length;
    });
  });
}

export function historyStateChanged(
  previous: ReadonlyArray<HistoryAsset> | undefined,
  next: ReadonlyArray<HistoryAsset>
): boolean {
  return historyStateChangedInternal(previous, next, true);
}

/**
 * Return whether the visible history media/details changed. Curation metadata
 * is deliberately excluded so a favorite/rating write can update its small
 * control in place without replacing a playing detail-page video.
 */
export function historyContentStateChanged(
  previous: ReadonlyArray<HistoryAsset> | undefined,
  next: ReadonlyArray<HistoryAsset>
): boolean {
  return historyStateChangedInternal(previous, next, false);
}

function imageHistoryStateChangedInternal(
  previous: ReadonlyArray<ImageHistoryProject> | undefined,
  next: ReadonlyArray<ImageHistoryProject>,
  includeCuration: boolean
): boolean {
  if (!previous || previous.length !== next.length) return true;
  return next.some((project, index) => {
    const previousProject = previous[index];
    if (!previousProject) return true;
    if (
      previousProject.id !== project.id ||
      previousProject.updatedAt !== project.updatedAt ||
      previousProject.coverMode !== project.coverMode ||
      previousProject.coverVersionId !== project.coverVersionId ||
      previousProject.versions.length !== project.versions.length
    ) {
      return true;
    }
    if (includeCuration && (
      previousProject.favorite !== project.favorite ||
      previousProject.rating !== project.rating ||
      JSON.stringify(previousProject.tags ?? []) !== JSON.stringify(project.tags ?? [])
    )) {
      return true;
    }
    return project.versions.some((version, versionIndex) => {
      const previousVersion = previousProject.versions[versionIndex];
      return !previousVersion ||
        previousVersion.id !== version.id ||
        previousVersion.versionNumber !== version.versionNumber ||
        previousVersion.createdAt !== version.createdAt ||
        previousVersion.file.filename !== version.file.filename ||
        previousVersion.file.absolutePath !== version.file.absolutePath;
    });
  });
}

export function imageHistoryStateChanged(
  previous: ReadonlyArray<ImageHistoryProject> | undefined,
  next: ReadonlyArray<ImageHistoryProject>
): boolean {
  return imageHistoryStateChangedInternal(previous, next, true);
}

/** See {@link historyContentStateChanged} for why curation is excluded. */
export function imageHistoryContentStateChanged(
  previous: ReadonlyArray<ImageHistoryProject> | undefined,
  next: ReadonlyArray<ImageHistoryProject>
): boolean {
  return imageHistoryStateChangedInternal(previous, next, false);
}
