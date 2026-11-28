import type {
  AssetVersion,
  HistoryAsset,
  PromptSource,
  VideoLoraSelection
} from "../types.js";
import { countPromptWords } from "./prompt-count.js";
import { videoLoraDefinition } from "./video-loras.js";

/** Legacy history entries without explicit `promptSource` above this word count are treated as enhanced. */
export const LEGACY_ORIGINAL_PROMPT_MAX_WORDS = 300;

export type HistoryPromptSourceCandidate = Pick<HistoryAsset, "prompt"> & {
  promptSource?: PromptSource;
  videoLoras?: VideoLoraSelection[];
  versions?: ReadonlyArray<Pick<AssetVersion, "promptSource" | "longVideoExecution">>;
};

const ENHANCED_PROMPT_PATTERNS: readonly RegExp[] = [
  /\bFor the target video,\s*at\s*0\.00\s*seconds\b/iu,
  /\bHow the reference pictures align with the target video\b/iu,
  /^Continuation of (?:Chunk\s+\d+|the preceding segment)\./iu
];

const STORYBOARD_SHOT_PATTERN = /\[Shot\s*1\]/iu;
const STORYBOARD_TIMELINE_PATTERN = /(?:\[Shot\s*2\]|\b0\.00\s*(?:[-–—]|to\b|seconds?\b))/iu;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

function promptPrefixesForLoras(videoLoras?: readonly VideoLoraSelection[]): string[] {
  if (!videoLoras?.length) return [];
  const prefixes = new Set<string>();
  for (const lora of videoLoras) {
    const candidates = lora.promptPrefixes?.length
      ? lora.promptPrefixes
      : videoLoraDefinition(lora.id)?.promptPrefixes ?? [];
    for (const raw of candidates) {
      const normalized = raw.trim();
      if (normalized) prefixes.add(normalized);
    }
  }
  return [...prefixes].sort((left, right) => right.length - left.length);
}

/**
 * Removes leading LoRA trigger words (and trailing separators) so legacy
 * prompt-origin detection inspects the user/enhancer body rather than triggers.
 */
export function stripLoraPromptPrefixes(
  prompt: string,
  videoLoras?: readonly VideoLoraSelection[]
): string {
  let remaining = prompt.trim();
  const prefixes = promptPrefixesForLoras(videoLoras);
  if (!remaining || !prefixes.length) return remaining;

  const prefixRegexes = prefixes.map(
    (prefix) => new RegExp(`^${escapeRegExp(prefix)}(?:[\\s,:;，：；。.-]+|$)`, "iu")
  );

  let changed = true;
  while (changed && remaining) {
    changed = false;
    for (const pattern of prefixRegexes) {
      const match = remaining.match(pattern);
      if (match) {
        remaining = remaining.slice(match[0].length).trimStart();
        changed = true;
        break;
      }
    }
  }
  return remaining;
}

function longVideoScriptPromptSource(
  versions?: ReadonlyArray<Pick<AssetVersion, "longVideoExecution">>
): PromptSource | undefined {
  if (!versions?.length) return undefined;
  for (const version of versions) {
    const pages = version.longVideoExecution?.script?.pages;
    if (!pages?.length) continue;
    const segments = pages.slice(1);
    let sawExplicitVersion = false;
    for (const page of segments) {
      const active = page.versions?.find((item) => item.id === page.versionId);
      if (!active) continue;
      sawExplicitVersion = true;
      if (active.source === "model") return "enhanced";
    }
    if (sawExplicitVersion) return "original";
  }
  return undefined;
}

export function inferLegacyPromptSource(asset: HistoryPromptSourceCandidate): PromptSource {
  const longVideoSource = longVideoScriptPromptSource(asset.versions);
  if (longVideoSource) return longVideoSource;

  const body = stripLoraPromptPrefixes(asset.prompt ?? "", asset.videoLoras);
  if (!body) return "original";

  if (ENHANCED_PROMPT_PATTERNS.some((pattern) => pattern.test(body))) {
    return "enhanced";
  }
  if (STORYBOARD_SHOT_PATTERN.test(body) && STORYBOARD_TIMELINE_PATTERN.test(body)) {
    return "enhanced";
  }
  if (countPromptWords(body) > LEGACY_ORIGINAL_PROMPT_MAX_WORDS) {
    return "enhanced";
  }
  return "original";
}

export function resolveHistoryPromptSource(asset: HistoryPromptSourceCandidate): PromptSource {
  if (asset.promptSource === "original" || asset.promptSource === "enhanced") {
    return asset.promptSource;
  }
  const versionSource = asset.versions?.find(
    (version) => version.promptSource === "original" || version.promptSource === "enhanced"
  )?.promptSource;
  if (versionSource) return versionSource;
  return inferLegacyPromptSource(asset);
}
