import type {
  Draft,
  H3PromptPreset,
  H3PromptMode,
  H3ReferenceRole,
  PromptEnhanceMode,
  VideoLoraSelection
} from "../../../types";
import { activeH3TimedGuides, h3GuideBoundarySlots, h3ReferenceTimedGuides, h3TimedGuideIssue, missingH3GuideReference, resolveH3TimedGuides, supportsH3TimedGuides } from "../../../core/h3-timed-guides";
import { h3AutoPromptSeedFor } from "../../../core/prompts/h3/auto-seeds";
import { buildPromptRevisionPlan } from "../../../core/prompt-annotations";
import { normalizeVideoDraft } from "../../../core/video-draft-normalization";
import { assertDetailedCinematicExpansion } from "../../../core/h3-prompt";
import { isStrataPromptModel } from "../../../core/prompt-models";
import { h3TimelineDurationForRequest } from "../../../core/h3-auto-prompter";
import {
  activePromptIndexForDraft,
  appendPromptVersion,
  promptPatchForDraft,
  promptVersionsForDraft,
  updateManualPromptVersion
} from "../../../core/draft-prompts";
import { h3PromptPackFor, h3PromptPresetForMode, promptSnippetFor } from "../../prompt-packs";
import {
  isMiniMaxH3ContinuumModel,
  isMiniMaxH3Model,
  isMiniMaxH3R2vModel
} from "../../../core/workflow";
import type { CreationMode, RendererCleanup, RendererContext } from "../../contracts";
import { uiKeys } from "../../../core/i18n-keys";
import { mountPromptInsertMenu } from "./insert-menu";
import {
  activePrompt,
  h3PromptModeForDraft,
  h3ReferenceTag,
  insertPromptSnippet,
  isPromptCancellationError,
  resizePromptInput,
  updatePromptWordCounter
} from "./helpers";

export interface CreatePromptControllerOptions {
  context: RendererContext;
  patchDraft(patch: Partial<Draft>): void;
  patchDraftForMode(
    mode: Exclude<CreationMode, "image-edit">,
    update: (draft: Draft) => Partial<Draft>
  ): void;
  setWorkflowCapability(path: string, capability: { supportsEndImage: boolean; supportsVideoExtension: boolean }): void;
  syncPromptEnqueueUi(promptText: string): void;
  updateH3PromptCheck(
    promptText: string,
    hasEndImage: boolean,
    mode?: H3PromptMode,
    hasVideoReference?: boolean,
    videoLoras?: readonly VideoLoraSelection[]
  ): void;
  h3ReferenceRoleLabels: Record<H3ReferenceRole, string>;
  h3ReferenceRolePromptLabels: Record<H3ReferenceRole, string>;
  getPromptEnhanceMode(): PromptEnhanceMode;
  setPromptEnhanceMode(mode: PromptEnhanceMode): void;
  getH3PromptPreset(): H3PromptPreset;
  setH3PromptPreset(preset: H3PromptPreset): void;
  isPromptEnhancing(): boolean;
  setPromptEnhancing(value: boolean): void;
  setPromptRuntimeLoaded(value: boolean): void;
  clearPromptVersion(): void;
  undoPromptEdit(): boolean;
  redoPromptEdit(): boolean;
  invalidatePromptEditHistory(): void;
  togglePromptModel(): Promise<void>;
}

export function mountCreatePromptController(
  options: CreatePromptControllerOptions
): RendererCleanup {
  const events = new AbortController();
  const signal = events.signal;
  const root = options.context.root;
  const getDraft = () => options.context.getState()?.draft;
  const promptUi = () => h3PromptPackFor(options.context.getState()?.settings.uiLocale).ui;

  root.querySelector("#pick-workflow")?.addEventListener("click", async () => {
    const filename = await options.context.hostCapabilities.pickWorkflow();
    if (!filename) return;
    options.setWorkflowCapability(
      filename,
      await options.context.application.inspectWorkflow(filename, getDraft()?.modelId)
    );
    options.patchDraft({ workflowPath: filename });
    options.context.requestRender();
  }, { signal });

  const promptInput = root.querySelector<HTMLTextAreaElement>("#prompt-input");
  const disposeInsertMenu = mountPromptInsertMenu(root, (id) => {
    if (promptInput) insertPromptSnippet(promptInput, promptSnippetFor(id));
  });

  promptInput?.addEventListener("input", () => {
    const draft = getDraft();
    if (!draft) return;
    options.invalidatePromptEditHistory();
    resizePromptInput(promptInput);
    const updated = updateManualPromptVersion(
      promptVersionsForDraft(draft),
      activePromptIndexForDraft(draft),
      promptInput.value,
      promptUi().t("manualEditVersion")
    );
    options.patchDraft(promptPatchForDraft(draft, updated.promptVersions, updated.activePromptVersion));
    options.syncPromptEnqueueUi(promptInput.value);
    options.updateH3PromptCheck(
      promptInput.value,
      Boolean(draft.endImagePath),
      h3PromptModeForDraft(draft),
      draft.h3ReferenceSlots.some((slot) => slot.mediaType === "video"),
      draft.videoLoras
    );
    updatePromptWordCounter(
      promptInput.value,
      isMiniMaxH3Model(draft.modelId) ? h3PromptModeForDraft(draft) : undefined,
      draft.duration,
      promptUi(),
      isMiniMaxH3Model(draft.modelId)
        ? h3PromptPresetForMode(h3PromptModeForDraft(draft), options.getH3PromptPreset())
        : undefined,
      isStrataPromptModel(options.context.getState()?.settings.promptModelId ?? "")
    );
  }, { signal });
  if (promptInput) {
    resizePromptInput(promptInput);
    window.requestAnimationFrame(() => resizePromptInput(promptInput));
  }
  const focusPromptInput = () => {
    window.requestAnimationFrame(() => {
      const nextInput = root.querySelector<HTMLTextAreaElement>("#prompt-input");
      if (!nextInput) return;
      nextInput.focus();
      nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length);
    });
  };
  promptInput?.addEventListener("keydown", (event) => {
    const modifier = event.ctrlKey || event.metaKey;
    if (!modifier || event.altKey) return;
    const key = event.key.toLowerCase();
    const undo = key === "z" && !event.shiftKey;
    const redo = key === "y" || (key === "z" && event.shiftKey);
    const handled = undo
      ? options.undoPromptEdit()
      : redo
        ? options.redoPromptEdit()
        : false;
    if (!handled) return;
    event.preventDefault();
    event.stopPropagation();
    options.context.requestRender();
    focusPromptInput();
  }, { signal });
  const initialDraft = getDraft();
  updatePromptWordCounter(
    promptInput?.value ?? "",
    initialDraft && isMiniMaxH3Model(initialDraft.modelId) ? h3PromptModeForDraft(initialDraft) : undefined,
    initialDraft?.duration ?? 0,
    promptUi(),
    initialDraft && isMiniMaxH3Model(initialDraft.modelId)
      ? h3PromptPresetForMode(h3PromptModeForDraft(initialDraft), options.getH3PromptPreset())
      : undefined,
    isStrataPromptModel(options.context.getState()?.settings.promptModelId ?? "")
  );

  root.querySelector("#clear-prompt")?.addEventListener("click", (event) => {
    event.stopImmediatePropagation();
    const draft = getDraft();
    if (!draft) return;
    options.clearPromptVersion();
    options.context.requestRender();
    focusPromptInput();
  }, { signal });

  root.querySelector("#prompt-prev")?.addEventListener("click", () => {
    const draft = getDraft();
    if (!draft) return;
    options.invalidatePromptEditHistory();
    const promptVersions = [...promptVersionsForDraft(draft)];
    const activePromptVersion = activePromptIndexForDraft(draft);
    options.patchDraft(promptPatchForDraft(
      draft,
      promptVersions,
      Math.max(0, activePromptVersion - 1)
    ));
    options.context.requestRender();
  }, { signal });
  root.querySelector("#prompt-next")?.addEventListener("click", () => {
    const draft = getDraft();
    if (!draft) return;
    options.invalidatePromptEditHistory();
    const promptVersions = [...promptVersionsForDraft(draft)];
    const activePromptVersion = activePromptIndexForDraft(draft);
    options.patchDraft(promptPatchForDraft(
      draft,
      promptVersions,
      Math.min(promptVersions.length - 1, activePromptVersion + 1)
    ));
    options.context.requestRender();
  }, { signal });
  root.querySelector("#prompt-enhance-mode")?.addEventListener("change", (event) => {
    const draft = getDraft();
    if (!draft) return;
    const value = (event.currentTarget as HTMLSelectElement).value;
    if (isMiniMaxH3Model(draft.modelId)) options.setH3PromptPreset(value as H3PromptPreset);
    else options.setPromptEnhanceMode(value as PromptEnhanceMode);
  }, { signal });
  root.querySelector("#release-prompt-model-create")?.addEventListener("click", () => {
    void options.togglePromptModel();
  }, { signal });

  root.querySelector("#enhance-prompt")?.addEventListener("click", async (event) => {
    event.stopImmediatePropagation();
    if (options.isPromptEnhancing()) {
      try {
        const result = await options.context.application.cancelPrompt();
        if (!result.ok) throw new Error(result.message);
      } catch (error) {
        options.context.notify(error instanceof Error ? error.message : String(error), { kind: "error" });
      }
      return;
    }
    const currentDraft = getDraft();
    if (!currentDraft) return;
    const draft = normalizeVideoDraft(currentDraft);
    const isCurrentH3 = isMiniMaxH3Model(draft.modelId);
    const h3Mode = h3PromptModeForDraft(draft);
    const selectedH3Preset = isCurrentH3
      ? h3PromptPresetForMode(h3Mode, options.getH3PromptPreset())
      : undefined;
    const targetedRevision = selectedH3Preset === "annotation-revision";
    const currentPrompt = activePrompt(draft, options.context.getState()?.settings.uiLocale).text;
    const guideEditor = activeH3TimedGuides(draft);
    const guides = guideEditor && resolveH3TimedGuides(guideEditor.slots, draft.duration);
    const referenceGuides = h3ReferenceTimedGuides(draft);
    const guideIssue = guideEditor ? h3TimedGuideIssue(guideEditor.slots, draft.duration)
      : referenceGuides.length ? h3TimedGuideIssue(referenceGuides, draft.duration) : undefined;
    const missingGuide = guides && missingH3GuideReference(currentPrompt, guides);
    if (guideIssue || missingGuide) {
      const t = options.context.t;
      options.context.notify(guideIssue ? t(uiKeys.create.guides[guideIssue]) :
        t(uiKeys.create.guides.reference, { picture: missingGuide ?? "" }), { kind: "error" });
      return;
    }
    const referenceMediaPaths = guides
      ? [...new Set(guides.map(guide => guide.mediaPath))]
      : isMiniMaxH3R2vModel(draft.modelId)
      ? draft.h3ReferenceSlots.map((slot) => slot.mediaPath).filter(Boolean)
      : [draft.startImagePath, draft.endImagePath].filter(Boolean);
    const isExtension = draft.inputMode === "video";
    const requestOrigin = isExtension ? "video-extension" : "image-to-video";
    const hasExtensionBoundary = isExtension && Boolean(draft.sourceVideoPath) &&
      Number.isFinite(draft.sourceVideoDuration) && draft.sourceVideoDuration > 0 &&
      draft.trimEndSeconds > draft.trimStartSeconds &&
      draft.trimEndSeconds <= draft.sourceVideoDuration + 0.05;
    if (isExtension && !hasExtensionBoundary) {
      options.context.notify(options.context.t(
        draft.sourceVideoPath && draft.sourceVideoDuration > 0
          ? uiKeys.create.validation.invalidTrim
          : uiKeys.create.validation.videoMissing
      ), { kind: "error" });
      return;
    }
    if (targetedRevision) {
      try {
        buildPromptRevisionPlan(currentPrompt, options.context.getState()?.settings.uiLocale);
      } catch (error) {
        options.context.notify(
          error instanceof Error ? error.message : promptUi().t("annotationRevisionMissing"),
          { kind: "error" }
        );
        return;
      }
    }
    if (isCurrentH3 && !currentPrompt.trim() && referenceMediaPaths.length === 0 && !hasExtensionBoundary) {
      options.context.notify(promptUi().t("autoPromptMissingMedia"), { kind: "error" });
      return;
    }
    const promptSettings = options.context.getState()?.settings;
    const configuredAutoPromptSeedId = promptSettings?.h3AutoPromptSeedId?.trim() || undefined;
    const autoPromptSeed = isCurrentH3 && !targetedRevision && !currentPrompt.trim() &&
      (referenceMediaPaths.length > 0 || hasExtensionBoundary)
      ? h3AutoPromptSeedFor(
          h3Mode,
          configuredAutoPromptSeedId,
          configuredAutoPromptSeedId
            ? []
            : promptVersionsForDraft(draft)
                .map((version) => version.autoPromptSeedId)
                .filter((value): value is string => Boolean(value))
        )
      : undefined;
    options.setPromptEnhancing(true);
    options.context.requestRender();
    try {
      const selectedEnhanceMode = options.getPromptEnhanceMode();
      const requestMode: PromptEnhanceMode = isCurrentH3
        ? "h3-vision"
        : selectedEnhanceMode === "h3-vision" ? "sulphur-native" : selectedEnhanceMode;
      const isH3Vision = requestMode === "h3-vision";
      const h3ImagePaths = guides ? referenceMediaPaths : isMiniMaxH3R2vModel(draft.modelId)
        ? draft.h3ReferenceSlots
            .filter((slot) => slot.mediaType === "image" && slot.mediaPath)
            .map((slot) => slot.mediaPath)
        : [draft.startImagePath, draft.endImagePath].filter(Boolean);
      const nativeStateContinuation = isExtension && isMiniMaxH3ContinuumModel(draft.modelId);
      const boundary = !guideEditor && draft.h3GuideEditor && supportsH3TimedGuides(draft)
        ? h3GuideBoundarySlots(draft.h3GuideEditor.slots) : undefined;
      const referenceContext = guides && guides.length ? [
        "The attached images are visual keyframes anchored by the workflow. Use the specified timing and describe visible compositions and transitions in the final video prompt. Do not emit numbered Picture tags in the result.",
        ...guides.map(guide => `Attachment ${h3ImagePaths.indexOf(guide.mediaPath) + 1} is Studio <Picture ${guide.picture}> at ${(guide.frame / 24).toFixed(3)}s.`)
      ].join("\n") : nativeStateContinuation
        ? ""
        : isMiniMaxH3R2vModel(draft.modelId)
        ? [
            ...draft.h3ReferenceSlots.filter(slot => slot.mediaPath.trim()).map((slot) =>
              `${h3ReferenceTag(draft.h3ReferenceSlots, slot.id)} = ${options.h3ReferenceRolePromptLabels[slot.role]}${slot.note ? `; ${slot.note}` : ""}`
            ),
            ...resolveH3TimedGuides(referenceGuides, draft.duration).map(guide =>
              `<Picture ${guide.picture}> also guides the visible composition at ${guide.frame / 24}s on the output timeline.`
            )
          ].join("\n")
        : boundary ? [
            ...(boundary.start?.mediaPath ? [`<Picture ${boundary.start.picture}> = first frame`] : []),
            ...(boundary.end?.mediaPath ? [`<Picture ${boundary.end.picture}> = last frame`] : [])
          ].join("; ")
        : h3Mode === "FL2VA"
          ? "<Picture 1> = first frame; <Picture 2> = last frame"
          : h3Mode === "I2VA"
            ? "<Picture 1> = first frame"
            : h3Mode === "L2VA"
              ? "<Picture 1> = last frame"
              : "";
      const request = {
        prompt: currentPrompt,
        modelId: draft.modelId,
        origin: requestOrigin,
        mode: requestMode,
        promptStrategy: autoPromptSeed
          ? "reference-auto"
          : targetedRevision ? "targeted-revision" : undefined,
        autoPromptSeedId: autoPromptSeed?.id,
        autoPromptSeedInstruction: autoPromptSeed
          ? promptSettings?.h3AutoPromptSeedInstructions?.[autoPromptSeed.id]
          : undefined,
        autoPromptVariationId: autoPromptSeed ? crypto.randomUUID() : undefined,
        imagePath: (guides ? h3ImagePaths[0] : draft.startImagePath) || undefined,
        imagePaths: isH3Vision ? h3ImagePaths : undefined,
        h3PromptMode: h3Mode,
        h3PromptPreset: selectedH3Preset,
        videoLoras: draft.videoLoras.map((lora) => ({
          ...lora,
          compatibleModelIds: [...lora.compatibleModelIds],
          compatibleInputModes: [...lora.compatibleInputModes],
          ...(lora.promptPrefixes ? { promptPrefixes: [...lora.promptPrefixes] } : {})
        })),
        h3DurationSeconds: draft.duration,
        h3AspectRatio: draft.ratio === "source"
          ? draft.sourceHeight > draft.sourceWidth ? "9:16" : "16:9"
          : draft.ratio,
        referenceMediaPaths,
        referenceContext: isH3Vision ? referenceContext : undefined,
        ...(guides && guides.length ? { h3TimedGuideContext: true as const } : {}),
        continuumPreviousChunk: draft.h3ContinuumSequence?.acceptedChunks
          ? draft.h3ContinuumSequence.acceptedChunks - (draft.h3ContinuumReviewAction === "Regenerate Current" ? 1 : 0)
          : undefined,
        extensionSource: isExtension && draft.sourceVideoPath
          ? {
              filePath: draft.sourceVideoPath,
              trimStartSeconds: draft.trimStartSeconds,
              trimEndSeconds: draft.trimEndSeconds
            }
          : undefined
      } satisfies Parameters<typeof options.context.enhancePrompt>[0];
      const strata = promptSettings && isStrataPromptModel(promptSettings.promptModelId)
        ? { timelineSeconds: h3TimelineDurationForRequest(request) } : undefined;
      const text = await options.context.enhancePrompt(request);
      const warnings = isCurrentH3 && selectedH3Preset === "detailed-cinematic"
        ? assertDetailedCinematicExpansion(text, h3Mode, draft.duration, currentPrompt, promptSettings?.uiLocale, strata)
        : [];
      const liveGuideDraft = getDraft();
      if (guides && (!liveGuideDraft || liveGuideDraft.duration !== draft.duration ||
        JSON.stringify(activeH3TimedGuides(liveGuideDraft)) !== JSON.stringify(guideEditor))) {
        throw new Error(options.context.t(uiKeys.create.editor.enhanceStale));
      }
      if (referenceGuides.length && (!liveGuideDraft || liveGuideDraft.duration !== draft.duration ||
        JSON.stringify(h3ReferenceTimedGuides(liveGuideDraft)) !== JSON.stringify(referenceGuides))) {
        throw new Error(options.context.t(uiKeys.create.editor.enhanceStale));
      }
      options.setPromptRuntimeLoaded(true);
      options.invalidatePromptEditHistory();
      options.patchDraftForMode(requestOrigin, (nextDraft) => {
        const nextPromptVersions = promptVersionsForDraft(nextDraft);
        const versions = appendPromptVersion(nextPromptVersions, {
          id: crypto.randomUUID(),
          label: promptUi().t("expandedVersion", { count: nextPromptVersions.filter((item) => item.label.startsWith(promptUi().t("expandedVersion", { count: "" }).trim())).length + 1 }),
          text,
          createdAt: new Date().toISOString(),
          source: "enhanced",
          ...(autoPromptSeed ? { autoPromptSeedId: autoPromptSeed.id } : {})
        });
        return promptPatchForDraft(nextDraft, versions, versions.length - 1);
      });
      const completedMessage = options.context.t(uiKeys.create.interaction.promptEnhanceCompleted, {
        page: options.context.t(requestOrigin === "video-extension"
          ? uiKeys.create.videoExtension
          : uiKeys.create.imageToVideo)
      });
      options.context.notify([completedMessage, ...warnings].join("\n"), {
        kind: warnings.length ? "warning" : "task-complete"
      });
    } catch (error) {
      if (!isPromptCancellationError(error)) options.context.notify(error instanceof Error ? error.message : String(error), {
        kind: "error",
        actions: [{
          id: "open-settings",
          label: options.context.t(uiKeys.app.openSettings),
          tone: "primary",
          run: () => options.context.navigate("settings")
        }]
      });
    } finally {
      options.setPromptEnhancing(false);
      options.context.requestRender();
    }
  }, { signal });

  return () => { events.abort(); disposeInsertMenu(); };
}
