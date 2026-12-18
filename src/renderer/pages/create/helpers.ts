import type {
  BundledWorkflow,
  Draft,
  EnvironmentScanResult,
  H3PromptMode,
  H3PromptPreset,
  H3ReferenceMediaType,
  H3ReferenceSlot,
  ImageEditDraft,
  PromptVersion,
  Settings,
  UiLocale,
  VideoLoraSelection,
  WorkflowCapabilities
} from "../../../types";
import { inferH3PromptMode } from "../../../core/h3-prompt";
import { PI_H3_MODEL_ID } from "../../../core/catalog/models/minimax_h3_pi/definition";
import { normalizeVideoDraft } from "../../../core/video-draft-normalization";
import { isLongVideoDraftActive } from "../../../core/long-video/capability";
import { checkH3DraftPrompt as checkH3Prompt } from "../../../core/h3-prompt-check";
import { activePromptIndexForDraft, promptVersionsForDraft } from "../../../core/draft-prompts";
import {
  extensionSafetyForTask,
  frameInterpolationMultiplier,
  generationFrameCountForTask,
  h3ContinuumManagedWorkflowPathForInput,
  h3ContinuumModeForSource,
  h3ContinuumWorkflowPathForInput,
  h3ExtensionFrameBudgetForModel,
  h3TemporalPlanForTask,
  isMiniMaxH3BoundaryExtensionModel,
  isMiniMaxH3ContinuumModel,
  isMiniMaxH3Fl2vaModel,
  isMiniMaxH3Model,
  isMiniMaxH3R2vModel,
  outputFrameCountForTask
} from "../../../core/workflow";
import { h3PromptPackFor, imagePromptPackForTarget } from "../../prompt-packs";
import { h3CorePromptPresetOrder } from "../../../core/prompts/h3/index";
import type { PromptUi } from "../../../core/prompts/types.js";
import { escapeHtml } from "../../shared/dom";
import { icon } from "../../shared/icons";
import { createTranslator, type Translate } from "../../../core/i18n";
import { activeH3TimedGuides, isH3TimedGuideConfigured } from "../../../core/h3-timed-guides";
import { uiKeys } from "../../../core/i18n-keys";
import { h3FrameCountForSeconds, h3MaxDurationForFrameBudget } from "../../../core/h3-temporal";
import { generationSafetyForTask } from "../../../core/workflow";

/** UI limits are visible new seconds; persisted duration already excludes the prefix. */
export function videoDurationLimitsForDraft(draft: Draft, settings: Settings): { nativeMax: number; unlockedMax: number } {
  const extending = draft.inputMode === "video";
  const safety = extending ? extensionSafetyForDraft(draft, settings) : generationSafetyForTask({ ...draft, resolution: draft.resolution === 1080 ? 720 : draft.resolution }, settings.uiLocale);
  if (!isMiniMaxH3Model(draft.modelId)) return { nativeMax: safety.maxDurationSeconds, unlockedMax: safety.maxDurationSeconds };
  if (!extending) return { nativeMax: Math.min(15.1, safety.maxDurationSeconds), unlockedMax: safety.maxDurationSeconds };
  if (isMiniMaxH3ContinuumModel(draft.modelId) && draft.h3ContinuumSequence && h3ContinuumModeForSource(draft) === "managed") {
    return { nativeMax: draft.h3ContinuumSequence.chunkSeconds, unlockedMax: draft.h3ContinuumSequence.chunkSeconds };
  }
  const plan = (seconds: number) => h3TemporalPlanForTask({ ...draft, duration: seconds });
  const overlapSeconds = plan(1).prefixFrames / 24;
  const minimum = isMiniMaxH3ContinuumModel(draft.modelId) ? 4 : 1;
  const limit = (sampleSeconds: number) => h3MaxDurationForFrameBudget(
    seconds => plan(seconds).sampledFrames,
    h3FrameCountForSeconds(sampleSeconds),
    Math.min(safety.maxDurationSeconds, Math.floor((sampleSeconds - overlapSeconds) * 10) / 10), minimum
  );
  return { nativeMax: limit(15.1), unlockedMax: limit(30) };
}
import type { RendererContext } from "../../contracts";
import { countPromptWords, h3PromptWordRange } from "../../../core/prompt-count";
import { h3ExpansionTimeline, h3ExpansionUniqueContent, h3TimelineSize } from "../../../core/h3-expansion-quality";
import { modelCatalog } from "../../../core/catalog";
import type { CreateModelOptionViewModel } from "./fragments";

export const h3ReferenceRolePromptLabels = {
  subject: "subject",
  scene: "scene / environment",
  style: "style / clothing",
  motion: "motion / pose",
  camera: "camera / composition",
  voice: "voice association",
  keyframe: "keyframe",
  other: "other reference"
};

export const imageReferenceRolePromptLabels = {
  base: "base image",
  person: "person",
  object: "object",
  pose: "pose",
  style: "style",
  background: "background",
  auto: "automatic reference"
};

export function isPromptCancellationError(error: unknown): boolean {
  if (error instanceof DOMException && error.name === "AbortError") return true;
  const message = error instanceof Error ? error.message : String(error);
  return /提示[词詞](?:任务|工作)已取消|提示[词詞]模型[启啟][动動]已取消|prompt (?:task|model startup) (?:was )?cancelled|operation was aborted/iu.test(message);
}

export function activePrompt(draft: Draft, locale: UiLocale = "zh-CN"): PromptVersion {
  const promptVersions = promptVersionsForDraft(draft);
  const activePromptVersion = activePromptIndexForDraft(draft);
  return promptVersions[activePromptVersion] ??
    promptVersions.at(-1) ?? {
      id: crypto.randomUUID(),
      label: h3PromptPackFor(locale).ui.t("newVersion"),
      text: "",
      createdAt: new Date().toISOString()
    };
}

export function activeImagePrompt(draft: ImageEditDraft, locale: UiLocale = "zh-CN"): PromptVersion {
  return draft.promptVersions[draft.activePromptVersion] ??
    draft.promptVersions.at(-1) ?? {
      id: "image-prompt-fallback",
      label: imagePromptPackForTarget(locale, draft.modelId).ui.t("originalVersion"),
      text: "",
      createdAt: new Date().toISOString()
    };
}

export function h3PromptModeForDraft(draft: Draft): H3PromptMode {
  const editor = activeH3TimedGuides(draft);
  if (editor) return editor.slots.some(isH3TimedGuideConfigured) ? "I2VA" : "T2VA";
  if (draft.inputMode === "video" && isMiniMaxH3ContinuumModel(draft.modelId)) return "T2VA";
  if (
    draft.inputMode === "video" &&
    isMiniMaxH3BoundaryExtensionModel(draft.modelId)
  ) {
    return "I2VA";
  }
  return inferH3PromptMode(
    Boolean(draft.startImagePath),
    Boolean(draft.endImagePath),
    isMiniMaxH3R2vModel(draft.modelId)
  );
}

export function interpolationEstimate(draft: Draft): {
  multiplier: 1 | 2 | 4;
  generatedFrames: number;
  outputFrames: number;
} {
  if (isLongVideoDraftActive(draft)) {
    const multiplier = frameInterpolationMultiplier(draft);
    const frames = draft.longVideoScript?.layout.targetFrames ?? Math.round(draft.duration * 24);
    return { multiplier, generatedFrames: frames, outputFrames: frames * multiplier };
  }
  if (isMiniMaxH3Model(draft.modelId)) {
    const normalized = normalizeVideoDraft(draft);
    const plan = h3TemporalPlanForTask({
      ...normalized,
      workflowPath: isMiniMaxH3ContinuumModel(normalized.modelId)
        ? h3ContinuumModeForSource(normalized) === "managed"
          ? h3ContinuumManagedWorkflowPathForInput(normalized.workflowPath)
          : h3ContinuumWorkflowPathForInput(normalized.workflowPath)
        : normalized.workflowPath
    });
    return { multiplier: 1, generatedFrames: plan.sampledFrames, outputFrames: plan.outputFrames };
  }
  return {
    multiplier: frameInterpolationMultiplier(draft),
    generatedFrames: generationFrameCountForTask(draft),
    outputFrames: outputFrameCountForTask(draft)
  };
}

export function h3TimelineDurationForDraft(draft: Draft): number {
  const estimate = interpolationEstimate(draft);
  return estimate.outputFrames / (isMiniMaxH3Model(draft.modelId) ? 24 * estimate.multiplier : draft.fps);
}

export function extensionSafetyForDraft(draft: Draft, settings: Settings) {
  const nativeH3 = isMiniMaxH3Fl2vaModel(draft.modelId) ||
    isMiniMaxH3R2vModel(draft.modelId) ||
    isMiniMaxH3ContinuumModel(draft.modelId);
  return extensionSafetyForTask({
    ...draft,
    workflowPath: isMiniMaxH3ContinuumModel(draft.modelId)
      ? h3ContinuumModeForSource(draft) === "managed"
        ? h3ContinuumManagedWorkflowPathForInput(draft.workflowPath)
        : h3ContinuumWorkflowPathForInput(draft.workflowPath)
      : draft.workflowPath,
    resolution: nativeH3
      ? draft.resolution === 1080 || draft.resolution === 1440 ? 720 : draft.resolution
      : settings.ltxExtensionResolution,
    maxGeneratedFrames: nativeH3
      ? h3ExtensionFrameBudgetForModel(draft.modelId)
      : settings.ltxExtensionFrames,
    overlapFrames: settings.ltxExtensionOverlapFrames,
    unloadBetweenStages: settings.ltxExtensionUnloadBetweenStages
  }, settings.uiLocale);
}

export function orderVideoProfiles<T extends { id: string }>(profiles: ReadonlyArray<T>): T[] {
  return [...profiles].sort((left, right) =>
    (modelCatalog.get(right.id)?.definition.order ?? (isMiniMaxH3Model(right.id) ? 1 : 0)) -
    (modelCatalog.get(left.id)?.definition.order ?? (isMiniMaxH3Model(left.id) ? 1 : 0))
  );
}

/**
 * A model selector is scoped to the current creation mode. In particular,
 * video extension is not a generic video capability: the selected model must
 * explicitly declare support for the extension workflow (or be backed by a
 * workflow that has already been inspected). Keeping this rule here prevents
 * unsupported models from appearing as selectable options and avoids a late
 * failure after the user has filled the rest of the form.
 */
export function modelSupportsCreateInputMode(
  modelId: string,
  inputMode: Draft["inputMode"],
  selected: boolean,
  workflowPath: string,
  workflowCapabilities: Readonly<Record<string, WorkflowCapabilities>>,
  bundledWorkflows: Readonly<Record<string, BundledWorkflow>>
): boolean {
  const definition = modelCatalog.get(modelId)?.definition;
  const declaredInputModes = definition?.inputModes;
  if (declaredInputModes && !declaredInputModes.includes(inputMode)) return false;
  if (inputMode !== "video") return true;

  const declaredExtensionSupport = definition?.capabilities?.supportsVideoExtension;
  if (declaredExtensionSupport !== undefined) return declaredExtensionSupport;

  // Older catalog entries and user-supplied workflows may not have a catalog
  // capability. Preserve the already validated workflow fallback for those
  // entries, but never infer extension support from a display name alone.
  if (isMiniMaxH3BoundaryExtensionModel(modelId) || isMiniMaxH3R2vModel(modelId)) {
    return true;
  }
  return selected
    ? workflowCapabilities[workflowPath]?.supportsVideoExtension === true
    : bundledWorkflows[`${modelId}:${inputMode}`]?.supportsVideoExtension === true;
}

export function createModelOptionViewModels(
  draft: Draft,
  environmentScan: EnvironmentScanResult | null,
  workflowCapabilities: Readonly<Record<string, WorkflowCapabilities>>,
  bundledWorkflows: Readonly<Record<string, BundledWorkflow>>,
  t: Translate,
  locale: UiLocale = "zh-CN"
): CreateModelOptionViewModel[] {
  const scanned = environmentScan
    ? orderVideoProfiles(
        environmentScan.modelProfiles.filter((profile) =>
          profile.category === "video" && profile.role !== "guide"
        )
      )
    : undefined;
  const profiles = scanned?.length
    ? scanned
    : modelCatalog.list("video")
      .filter((entry) => entry.definition.role !== "guide")
      .map((entry) => ({
        id: entry.definition.id,
        name: modelCatalog.localized(entry.definition.id, locale)?.name ?? entry.definition.id,
        available: true,
        integrated: true
      }));
  return profiles
    .filter((profile) => modelSupportsCreateInputMode(
      profile.id,
      draft.inputMode,
      draft.modelId === profile.id,
      draft.workflowPath,
      workflowCapabilities,
      bundledWorkflows
    ))
    .map((profile) => {
      const selected = draft.modelId === profile.id;
      const supportsVideoExtension = modelSupportsCreateInputMode(
        profile.id,
        draft.inputMode,
        selected,
        draft.workflowPath,
        workflowCapabilities,
        bundledWorkflows
      );
      const unavailable = !profile.available ||
        profile.integrated === false ||
        (draft.inputMode === "video" && !supportsVideoExtension);
      const suffix = !profile.available
        ? t(uiKeys.create.modelStatus.missingComponent)
        : profile.integrated === false
          ? t(uiKeys.create.modelStatus.workflowPending)
          : draft.inputMode === "video" && !supportsVideoExtension
            ? t(uiKeys.create.modelStatus.extensionCheckFailed)
            : "";
      const catalogCapabilities = modelCatalog.get(profile.id)?.definition.capabilities;
      const copy = modelCatalog.localized(profile.id, locale);
      const modeLabel = draft.inputMode === "video"
        ? isMiniMaxH3ContinuumModel(profile.id)
          ? t(uiKeys.create.modelStatus.continuumRecommended)
          : catalogCapabilities?.supportsReferenceSlots
          ? t(uiKeys.create.modelStatus.motionContextRecommended)
          : catalogCapabilities?.supportsEndFrame
            ? t(uiKeys.create.modelStatus.endFrameCompatible)
            : ""
        : "";
      return {
        id: profile.id,
        name: copy?.name ?? profile.name,
        selected,
        unavailable,
        modeLabel,
        suffix,
        group: t(catalogCapabilities?.supportsReferenceSlots ? uiKeys.create.r2vReferencesTitle :
          catalogCapabilities?.supportsEndFrame ? uiKeys.create.editor.frameModels : uiKeys.create.editor.otherModels),
        description: (profile.id === PI_H3_MODEL_ID ? copy?.description : copy?.badge ?? copy?.description) ?? ""
      };
    });
}

export function promptSnippetOptions(
  escapeHtml: (value: unknown) => string,
  locale: UiLocale = "zh-CN"
): string {
  const snippets = h3PromptPackFor(locale).snippets;
  return [...new Set(snippets.map((snippet) => snippet.group))]
    .map((group) => `<optgroup label="${escapeHtml(group)}">${snippets
      .filter((snippet) => snippet.group === group)
      .map((snippet) => `<option value="${escapeHtml(snippet.id)}">${escapeHtml(snippet.label)}</option>`)
      .join("")}</optgroup>`)
    .join("");
}

export function insertPromptSnippet(
  promptInput: HTMLTextAreaElement,
  snippet: string
): void {
  if (!snippet) return;
  const start = promptInput.selectionStart;
  const end = promptInput.selectionEnd;
  const before = promptInput.value.slice(0, start);
  const after = promptInput.value.slice(end);
  const prefix = before && !/\s$/u.test(before) ? "\n" : "";
  const suffix = after && !/^\s/u.test(after) ? "\n" : "";
  const inserted = `${prefix}${snippet}${suffix}`;
  promptInput.focus();
  promptInput.setRangeText(
    inserted,
    start,
    end,
    "end"
  );
  const placeholder = [
    "Write the exact original dialogue here.",
    "Write the exact spoken words here.",
    "Write the original text here"
  ].find((value) => snippet.includes(value));
  if (placeholder) {
    const placeholderStart = start + prefix.length + snippet.indexOf(placeholder);
    promptInput.setSelectionRange(placeholderStart, placeholderStart + placeholder.length);
  }
  promptInput.dispatchEvent(new Event("input", { bubbles: true }));
}

export function imageFileIsSupported(file: File): boolean {
  return file.type.startsWith("image/") || /\.(png|jpe?g|webp|bmp)$/i.test(file.name);
}

export function updatePromptWordCounter(
  promptText: string,
  mode: H3PromptMode | undefined,
  durationSeconds: number,
  ui: PromptUi = h3PromptPackFor("zh-CN").ui,
  preset: H3PromptPreset = "official-storyboard",
  strata = false
): void {
  const counter = document.querySelector<HTMLElement>("#prompt-word-counter");
  if (!counter) return;
  if (mode && strata && preset === "detailed-cinematic") {
    // Stored versions do not carry the original brief or its source-density target.
    // Show the actual timeline size without inventing a fresh target from the output.
    let timeline: string | undefined;
    try { timeline = h3ExpansionTimeline(promptText, mode); }
    catch { /* A partially edited duplicate header must not interrupt typing. */ }
    if (timeline) {
      const { chinese, count } = h3TimelineSize(h3ExpansionUniqueContent(timeline, ""));
      counter.className = "prompt-word-counter";
      counter.textContent = ui.t(chinese ? "timelineCharacters" : "timelineWords", { count });
      return;
    }
    counter.className = "prompt-word-counter";
    counter.textContent = ui.t("wordCount", { count: countPromptWords(promptText) });
    return;
  }
  const count = countPromptWords(promptText);
  if (!mode) {
    counter.className = "prompt-word-counter";
    counter.textContent = ui.t("wordCount", { count });
    return;
  }
  const range = h3PromptWordRange(mode, durationSeconds, preset);
  counter.className = `prompt-word-counter${count > range.max ? " over" : ""}`;
  counter.textContent = ui.t("wordCountGuidance", {
    count,
    min: range.min,
    max: range.max
  });
}

export function updateImagePromptWordCounter(
  promptText: string,
  ui: PromptUi = h3PromptPackFor("zh-CN").ui
): void {
  const counter = document.querySelector<HTMLElement>("#image-prompt-word-counter");
  if (!counter) return;
  counter.className = "prompt-word-counter";
  counter.textContent = ui.t("imageWordCount", { count: countPromptWords(promptText) });
}

export function resizePromptInput(promptInput: HTMLTextAreaElement): void {
  promptInput.style.height = "auto";
  const styles = window.getComputedStyle(promptInput);
  const minHeight = Number.parseFloat(styles.minHeight) || 0;
  const maxHeight = Number.parseFloat(styles.maxHeight);
  const contentHeight = promptInput.scrollHeight;
  const height = Number.isFinite(maxHeight)
    ? Math.min(contentHeight, maxHeight)
    : contentHeight;
  promptInput.style.height = `${Math.max(minHeight, height)}px`;
  promptInput.style.overflowY = Number.isFinite(maxHeight) && contentHeight > maxHeight
    ? "auto"
    : "hidden";
}

export function h3PromptCheckMarkup(
  promptText: string,
  hasEndImage: boolean,
  mode: H3PromptMode | undefined,
  hasImageReference: boolean,
  hasVideoReference: boolean,
  durationSeconds: number,
  escapeHtml: (value: unknown) => string,
  ui: PromptUi = h3PromptPackFor("zh-CN").ui,
  videoLoras: readonly VideoLoraSelection[] = [],
  t?: Translate
): string {
  const result = checkH3Prompt(promptText, {
    hasEndImage,
    mode,
    hasImageReference,
    hasVideoReference,
    durationSeconds,
    videoLoras,
    t: t ?? createTranslator(ui.locale).t
  });
  if (t) return renderH3PromptCheckBadge(result, t);
  return `<div id="h3-prompt-check" class="h3-prompt-check ${result.valid ? "valid" : "warning"}" aria-live="polite">
    <div class="h3-prompt-check-heading"><strong>${ui.t("promptCheckTitle")}</strong><span>${escapeHtml(result.summary)}</span></div>
    ${result.items.length ? `<ul>${result.items.map((item) => `<li>${escapeHtml(item.message)}</li>`).join("")}</ul>` : ""}
  </div>`;
}

export function renderH3PromptCheckBadge(result: ReturnType<typeof checkH3Prompt>, t: Translate): string {
  const detail = [result.summary, ...result.items.map(item => item.message)].join("\n");
  return `<span id="h3-prompt-check" class="create-prompt-check ${result.valid ? "valid" : "warning"}" tabindex="0" data-ui-tooltip="${escapeHtml(detail)}" aria-live="polite">${icon(result.valid ? "shield-check" : "alert-triangle")}<span>${t(result.valid ? uiKeys.create.editor.checkPassed : uiKeys.create.editor.checkReview)}</span></span>`;
}

export function h3PromptPresetOptions(
  selected: H3PromptPreset,
  includeMultiReference: boolean,
  locale: UiLocale = "zh-CN"
): string {
  const pack = h3PromptPackFor(locale);
  const visible = h3CorePromptPresetOrder.filter((preset) => includeMultiReference || preset !== "multi-reference");
  const ordered = visible.includes(selected) ? visible : [...visible, selected];
  return ordered
    .map((preset) => `<option value="${preset}" data-description="${escapeHtml(pack.presetDescriptions[preset])}" title="${escapeHtml(pack.presetDescriptions[preset])}" ${selected === preset ? "selected" : ""}>${escapeHtml(pack.presetLabels[preset])}</option>`)
    .join("");
}

export function newH3ReferenceSlot(
  mediaPath = "",
  mediaType: H3ReferenceMediaType = "image",
  dimensions?: Pick<H3ReferenceSlot, "width" | "height">
): H3ReferenceSlot {
  const width = dimensions?.width;
  const height = dimensions?.height;
  return {
    id: crypto.randomUUID(),
    mediaType,
    mediaPath,
    ...(mediaType === "image" && Number.isFinite(width) && Number.isFinite(height) && width! > 0 && height! > 0
      ? { width: Math.trunc(width!), height: Math.trunc(height!) }
      : {}),
    role: "subject",
    note: ""
  };
}

export function h3ReferenceTag(slots: H3ReferenceSlot[], slotId: string): string {
  const index = slots.findIndex((slot) => slot.id === slotId);
  if (index < 0) return "<Picture 1>";

  const slot = slots[index]!;
  const ordinal = slots
    .slice(0, index + 1)
    .filter((item) => item.mediaType === slot.mediaType)
    .length;
  return `<${slot.mediaType === "video" ? "Video" : "Picture"} ${ordinal}>`;
}

export async function loadImagePreview(
  context: RendererContext,
  filename: string,
  targetId: string,
  patchDraft: (patch: Partial<Draft>) => void,
  onDimensions?: (dimensions: { width: number; height: number }) => Partial<Draft> | undefined
): Promise<void> {
  if (!filename) return;
  const dataUrl = await context.assets.readImage(filename);
  const image = context.root.querySelector<HTMLImageElement>(`#${targetId}`);
  if (!image || !dataUrl) return;
  image.addEventListener("load", () => {
    if (!image.naturalWidth || !image.naturalHeight) return;
    image.closest<HTMLElement>(".drop-zone")?.style.setProperty(
      "--image-ratio",
      `${image.naturalWidth} / ${image.naturalHeight}`
    );
    const state = context.getState();
    const sourcePatch =
      targetId === "start-preview" &&
      state &&
      (state.draft.sourceWidth !== image.naturalWidth ||
        state.draft.sourceHeight !== image.naturalHeight)
      ? {
        sourceWidth: image.naturalWidth,
        sourceHeight: image.naturalHeight
      }
      : undefined;
    const dimensionsPatch = onDimensions?.({
      width: image.naturalWidth,
      height: image.naturalHeight
    });
    if (sourcePatch || dimensionsPatch) {
      patchDraft({ ...sourcePatch, ...dimensionsPatch });
      context.requestRender();
    }
  }, { once: true });
  image.src = dataUrl;
}
