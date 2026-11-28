import type { AssetVersion, HistoryAsset, HistoryRating, ImageHistoryProject, PromptSource, VideoLoraSelection } from "../types.js";
import { resolveHistoryPromptSource } from "./history-prompt.js";

export type HistorySort =
  | "newest"
  | "oldest"
  | "rating-desc"
  | "rating-asc"
  | "duration-desc"
  | "duration-asc";

export type HistoryPromptSourceFilter = PromptSource;

export interface HistoryFilterState {
  favoriteOnly: boolean;
  minRating: HistoryRating | null;
  maxRating: HistoryRating | null;
  minDuration: number | null;
  promptSource?: HistoryPromptSourceFilter;
  promptQuery?: string;
  modelIds: string[];
  /** Tags are matched as an intersection; every selected tag must be present. */
  tags: string[];
  /** Items containing any excluded tag are removed from the result. */
  excludedTags: string[];
  sort: HistorySort;
}

export type HistoryFilterTagMode = "include" | "exclude";

export const defaultHistoryFilter: HistoryFilterState = {
  favoriteOnly: false,
  minRating: null,
  maxRating: null,
  minDuration: null,
  modelIds: [],
  tags: [],
  excludedTags: [],
  sort: "newest"
};

const sortValues: HistorySort[] = [
  "newest",
  "oldest",
  "rating-desc",
  "rating-asc",
  "duration-desc",
  "duration-asc"
];

export function isHistoryRating(value: unknown): value is HistoryRating {
  return typeof value === "number" && value >= 0.5 && value <= 5 && Number.isInteger(value * 2);
}

/**
 * Tags are user-facing strings, but their identity is case-insensitive and
 * whitespace-normalized so `H3`, `h3`, and ` H3 ` cannot become duplicates.
 */
export function normalizeHistoryTag(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.normalize("NFKC").trim().replace(/\s+/gu, " ");
  return normalized ? normalized : null;
}

export function historyTagKey(value: unknown): string {
  return normalizeHistoryTag(value)?.toLowerCase() ?? "";
}

export function normalizeHistoryTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const candidate of value) {
    const tag = normalizeHistoryTag(candidate);
    const key = historyTagKey(tag);
    if (!tag || !key || seen.has(key)) continue;
    seen.add(key);
    result.push(tag);
  }
  return result;
}

function validPromptSource(value: unknown): value is HistoryPromptSourceFilter {
  return value === "original" || value === "enhanced";
}

export function normalizeHistoryPromptQuery(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.normalize("NFKC").trim().replace(/\s+/gu, " ");
  return normalized ? normalized : undefined;
}

function matchesPromptQuery(texts: ReadonlyArray<string | undefined>, query: string | undefined): boolean {
  const normalizedQuery = normalizeHistoryPromptQuery(query);
  if (!normalizedQuery) return true;
  const haystack = texts
    .filter((value): value is string => typeof value === "string" && value.length > 0)
    .join("\n")
    .normalize("NFKC")
    .toLocaleLowerCase();
  if (!haystack) return false;
  const terms = normalizedQuery.toLocaleLowerCase().split(" ");
  return terms.every((term) => haystack.includes(term));
}

function validSort(value: unknown): value is HistorySort {
  return typeof value === "string" && sortValues.includes(value as HistorySort);
}

function normalizedNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return Math.round(value);
  }
  return null;
}

export type HistoryFilterInput = Partial<HistoryFilterState> & { modelId?: string };

export function normalizeHistoryFilter(value: HistoryFilterInput | null | undefined): HistoryFilterState {
  let minRating = isHistoryRating(value?.minRating) ? value!.minRating : null;
  let maxRating = isHistoryRating(value?.maxRating) ? value!.maxRating : null;
  if (minRating !== null && maxRating !== null && minRating > maxRating) {
    [minRating, maxRating] = [maxRating, minRating];
  }
  const tags = normalizeHistoryTags(value?.tags);
  const includedTagKeys = new Set(tags.map(historyTagKey));
  const excludedTags = normalizeHistoryTags(value?.excludedTags)
    .filter((tag) => !includedTagKeys.has(historyTagKey(tag)));
  const promptQuery = normalizeHistoryPromptQuery(value?.promptQuery);
  return {
    favoriteOnly: value?.favoriteOnly === true,
    minRating,
    maxRating,
    minDuration: normalizedNumber(value?.minDuration),
    ...(validPromptSource(value?.promptSource) ? { promptSource: value.promptSource } : {}),
    ...(promptQuery ? { promptQuery } : {}),
    modelIds: [...new Set((Array.isArray(value?.modelIds)
      ? value.modelIds
      : typeof value?.modelId === "string" ? [value.modelId] : [])
      .filter((id): id is string => typeof id === "string")
      .map((id) => id.trim()).filter(Boolean))],
    tags,
    excludedTags,
    sort: validSort(value?.sort) ? value!.sort : "newest"
  };
}

export function historyFilterSignature(value: HistoryFilterInput | null | undefined): string {
  const filter = normalizeHistoryFilter(value);
  const tags = filter.tags.map((tag) => historyTagKey(tag)).sort();
  const excludedTags = filter.excludedTags.map((tag) => historyTagKey(tag)).sort();
  const promptQuery = filter.promptQuery?.toLocaleLowerCase();
  return JSON.stringify({
    ...filter,
    ...(promptQuery ? { promptQuery } : {}),
    modelIds: [...filter.modelIds].sort(),
    tags,
    excludedTags
  });
}

export function historyFilterIsActive(filter: HistoryFilterState): boolean {
  return filter.favoriteOnly ||
    filter.minRating !== null ||
    filter.maxRating !== null ||
    filter.minDuration !== null ||
    Boolean(filter.promptSource) ||
    Boolean(filter.promptQuery) ||
    filter.modelIds.length > 0 ||
    filter.tags.length > 0 ||
    filter.excludedTags.length > 0 ||
    filter.sort !== "newest";
}

/** Image browsing ignores video-only conditions without erasing the video selection. */
export function historyFilterForKind(value: HistoryFilterInput, kind: "video" | "image"): HistoryFilterState {
  const filter = normalizeHistoryFilter(value);
  if (kind === "video") return filter;
  const { promptSource: _ignored, ...rest } = filter;
  return { ...rest, minDuration: null, sort: filter.sort.startsWith("duration-") ? "newest" : filter.sort };
}

export function isHistoryTimeSort(sort: HistorySort): boolean {
  return sort === "newest" || sort === "oldest";
}

export function historySortTimestamp(item: { updatedAt?: string; createdAt?: string }): string {
  return item.updatedAt || item.createdAt || "";
}

function dateValue(value: string): number {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function ratingValue(value: number | null | undefined): number {
  return typeof value === "number" && isHistoryRating(value) ? value : 0;
}

function compareNumbers(left: number, right: number, direction: 1 | -1): number {
  if (left === right) return 0;
  return left > right ? direction : -direction;
}

function compareHistoryItems(
  left: { id: string; updatedAt: string; createdAt: string; rating?: HistoryRating | null; duration?: number },
  right: { id: string; updatedAt: string; createdAt: string; rating?: HistoryRating | null; duration?: number },
  sort: HistorySort
): number {
  const leftTime = dateValue(historySortTimestamp(left));
  const rightTime = dateValue(historySortTimestamp(right));
  let result = 0;
  if (sort === "oldest") result = compareNumbers(leftTime, rightTime, 1);
  else if (sort === "rating-desc" || sort === "rating-asc") {
    const leftRated = isHistoryRating(left.rating);
    const rightRated = isHistoryRating(right.rating);
    if (leftRated !== rightRated) result = leftRated ? -1 : 1;
    else result = compareNumbers(ratingValue(left.rating), ratingValue(right.rating), sort === "rating-desc" ? -1 : 1);
  }
  else if (sort === "duration-desc") result = compareNumbers(left.duration ?? 0, right.duration ?? 0, -1);
  else if (sort === "duration-asc") result = compareNumbers(left.duration ?? 0, right.duration ?? 0, 1);
  else result = compareNumbers(leftTime, rightTime, -1);
  if (result !== 0) return result;
  // Keep ties deterministic, so detail Page Up/Page Down never jumps around.
  return left.id.localeCompare(right.id);
}

function matchesCommon(
  item: { favorite?: boolean; rating?: HistoryRating | null; modelId?: string; tags?: string[] },
  filter: HistoryFilterState
): boolean {
  if (filter.favoriteOnly && item.favorite !== true) return false;
  const rating = ratingValue(item.rating);
  if (filter.minRating !== null && rating < filter.minRating) return false;
  if (filter.maxRating !== null && (rating === 0 || rating > filter.maxRating)) return false;
  if (filter.modelIds.length && !filter.modelIds.includes(item.modelId ?? "")) return false;
  if (filter.tags.length > 0 || filter.excludedTags.length > 0) {
    const itemTags = new Set(normalizeHistoryTags(item.tags).map(historyTagKey));
    if (filter.tags.length > 0 && !filter.tags.every((tag) => itemTags.has(historyTagKey(tag)))) return false;
    if (filter.excludedTags.some((tag) => itemTags.has(historyTagKey(tag)))) return false;
  }
  return true;
}

export function filterHistoryAssets<
  T extends Pick<HistoryAsset, "id" | "updatedAt" | "createdAt" | "favorite" | "rating" | "modelId" | "tags" | "duration"> & {
    prompt?: string;
    promptSource?: PromptSource;
    videoLoras?: VideoLoraSelection[];
    versions?: ReadonlyArray<Pick<AssetVersion, "promptSource" | "longVideoExecution">>;
  }
>(
  history: ReadonlyArray<T>,
  rawFilter?: HistoryFilterInput
): T[] {
  const filter = normalizeHistoryFilter(rawFilter);
  return history
    .filter((asset) => matchesCommon(asset, filter))
    .filter((asset) => filter.minDuration === null || asset.duration >= filter.minDuration)
    .filter((asset) =>
      !filter.promptSource ||
      resolveHistoryPromptSource({
        prompt: asset.prompt ?? "",
        promptSource: asset.promptSource,
        videoLoras: asset.videoLoras,
        versions: asset.versions
      }) === filter.promptSource
    )
    .filter((asset) =>
      !filter.promptQuery ||
      matchesPromptQuery([
        asset.prompt,
        ...(asset.versions ?? []).flatMap((version) => [
          ...(version.longVideoExecution?.profile.prompts ?? []),
          ...(version.longVideoExecution?.script.pages.map((page) => page.text) ?? [])
        ])
      ], filter.promptQuery)
    )
    .sort((left, right) => compareHistoryItems(left, right, filter.sort));
}

export function filterImageHistoryProjects(
  projects: ReadonlyArray<ImageHistoryProject>,
  rawFilter?: HistoryFilterInput
): ImageHistoryProject[] {
  const filter = historyFilterForKind(rawFilter ?? {}, "image");
  return projects
    .filter((project) => {
      if (!matchesCommon({ favorite: project.favorite, rating: project.rating, tags: project.tags }, { ...filter, modelIds: [] })) return false;
      if (filter.promptQuery && !matchesPromptQuery(project.versions.map((version) => version.prompt), filter.promptQuery)) return false;
      return !filter.modelIds.length || project.versions.some((version) =>
        version.kind !== "source" && filter.modelIds.includes(version.modelId)
      );
    })
    .sort((left, right) => compareHistoryItems({
      id: left.id,
      updatedAt: left.updatedAt,
      createdAt: left.createdAt,
      rating: left.rating
    }, {
      id: right.id,
      updatedAt: right.updatedAt,
      createdAt: right.createdAt,
      rating: right.rating
    }, filter.sort));
}

export function historyTagNames(
  history: ReadonlyArray<HistoryAsset>,
  imageHistory: ReadonlyArray<ImageHistoryProject>,
  kind: "video" | "image"
): string[] {
  const values = kind === "video"
    ? history.flatMap((asset) => asset.tags ?? [])
    : imageHistory.flatMap((project) => project.tags ?? []);
  const byKey = new Map<string, string>();
  for (const value of values) {
    const tag = normalizeHistoryTag(value);
    const key = historyTagKey(tag);
    if (tag && key && !byKey.has(key)) byKey.set(key, tag);
  }
  return [...byKey.values()].sort((left, right) => left.localeCompare(right, "zh-CN"));
}

/** Rank by how many works use a tag, with stable name ordering for ties. */
export function historyFrequentTagNames(
  history: ReadonlyArray<HistoryAsset>,
  imageHistory: ReadonlyArray<ImageHistoryProject>,
  kind: "video" | "image"
): string[] {
  const counts = new Map<string, { name: string; count: number }>();
  for (const item of kind === "video" ? history : imageHistory) {
    for (const tag of normalizeHistoryTags(item.tags ?? [])) {
      const key = historyTagKey(tag), current = counts.get(key);
      if (current) current.count += 1;
      else counts.set(key, { name: tag, count: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-CN")).map(item => item.name);
}

export function historyFilterModelIds(
  history: ReadonlyArray<HistoryAsset>,
  imageHistory: ReadonlyArray<ImageHistoryProject>,
  kind: "video" | "image"
): string[] {
  const values = kind === "video"
    ? history.map((asset) => asset.modelId)
    : imageHistory.flatMap((project) => project.versions
        .filter((version) => version.kind !== "source")
        .map((version) => version.modelId));
  return [...new Set(values.filter((value): value is string => Boolean(value)))].sort((left, right) => left.localeCompare(right));
}
