import { createTranslator, type Translate } from "./i18n.js";
import { PI_H3_MODEL_ID } from "./catalog/models/minimax_h3_pi/definition.js";
import { isH3VsaCheckpoint } from "./h3-vsa-checkpoint.js";
import { activeH3TimedGuides, h3ReferenceTimedGuides } from "./h3-timed-guides.js";
import { uiKeys } from "./i18n-keys.js";
import type {
  AppState,
  Draft,
  ExtensionQueueTask,
  GenerationQueueTask,
  H3VideoVaeBackend,
  ImageEditDraft,
  ImageGenerationQueueTask,
  ImageGenerationRun,
  PromptSource,
  UpscaleQueueTask,
  UpscaleRequest
} from "../types.js";
import { activePromptIndexForDraft, promptVersionsForDraft } from "./draft-prompts.js";
import { H3_REFINER_ID, createH3RefinerSnapshot, h3RefinerGeometry, h3RefinerSourceFilename, validateH3RefinerSource } from "./h3-refiner.js";
import { TESSERA_ID, createTesseraSnapshot, tesseraGeometry, tesseraSourceFilename } from "./tessera.js";
import { freezeLongVideoScript } from "./long-video/script.js";
import { commitScriptText } from "./long-video/script-buffers.js";
import { isLongVideoDraftActive, longVideoBlockReason } from "./long-video/capability.js";
import { continuumRuntimeSettings } from "./long-video/group-workflow.js";
import { createOutputFilename } from "./filename.js";
import { expandImageSeeds } from "./image-project.js";
import {
  imageModelAdapterFor,
  imageModelUnavailableReason,
  imagePicturesForModelInput,
  imageOutputDimensions,
  normalizeImageAspectRatio,
  normalizeImageTargetResolution
} from "./image-workflow.js";
import {
  h3NativeUpscaleDimensions,
  uniqueAetherScaleUpscaleFilename,
  uniqueKonohamaruUpscaleFilename,
  uniqueDlss5UpscaleFilename,
  uniqueUpscaleFilename,
  upscaleDimensions
} from "./upscale.js";
import {
  AETHERSCALE_MODEL_ID,
  normalizeAetherScaleTarget
} from "./aetherscale.js";
import {
  KONOHAMARU_MODEL_ID,
  KONOHAMARU_WORKFLOW_PATH,
  normalizeKonohamaruTarget
} from "./konohamaru-dlss5.js";
import {
  DLSS5_MODEL_ID,
  normalizeUpscaleTarget,
  requireLegacyUpscaleTargetHeight
} from "./dlss5.js";
import { videoLoraSelection } from "./video-loras.js";
import { h3ExecutionPolicySnapshotFor } from "./h3-execution-policy.js";
import { normalizeH3VideoVaeBackend } from "./h3-video-vae.js";
import { ensureMotionContextSourceSlot } from "./h3-reference.js";
import {
  h3SharedLatentSaveModeFor,
  h3SaveJointAvForLatentSaveMode
} from "./h3-latent-save.js";
import { normalizeVideoDraft, videoModelSupportsDraftInput } from "./video-draft-normalization.js";
import {
  h3ContinuumWorkflowPathForInput,
  h3ExtensionFrameBudgetForModel,
  h3ContinuumManagedWorkflowPathForInput,
  h3WorkflowPathForInput,
  isMiniMaxH3ContinuumModel,
  isMiniMaxH3Fl2vaModel,
  isMiniMaxH3Model,
  isMiniMaxH3R2vModel
} from "./workflow.js";

export interface QueueTaskFactoryClock {
  now(): Date;
  id(): string;
  random(): number;
}

const defaultClock: QueueTaskFactoryClock = {
  now: () => new Date(),
  id: () => crypto.randomUUID(),
  random: () => Math.random()
};

function firstPassResolutionFor(draft: Draft): GenerationQueueTask["resolution"] {
  if (isLongVideoDraftActive(draft)) return draft.resolution;
  return draft.resolution === 1080 || draft.resolution === 1440 ? 720 : draft.resolution;
}

export interface QueueTaskFactoryOptions {
  h3VideoVaeMode?: H3VideoVaeBackend;
}

export interface ImageOutputTarget {
  root: string;
  directory: string;
  subfolder: string;
}

export function promptOf(draft: Draft): string {
  const promptVersions = promptVersionsForDraft(draft);
  const activePromptVersion = activePromptIndexForDraft(draft);
  return (
    promptVersions[activePromptVersion]?.text ??
    promptVersions.at(-1)?.text ??
    ""
  ).trim();
}

export function promptSourceOf(draft: Draft, longVideo = false): PromptSource {
  if (longVideo && draft.longVideoScript?.segments.length) {
    const hasModelSegment = draft.longVideoScript.segments.some((page) =>
      page.versions.find((version) => version.id === page.activeVersionId)?.source === "model"
    );
    return hasModelSegment ? "enhanced" : "original";
  }
  const promptVersions = promptVersionsForDraft(draft);
  const activePromptVersion = activePromptIndexForDraft(draft);
  const active = promptVersions[activePromptVersion] ?? promptVersions.at(-1);
  if (active?.source === "original" || active?.source === "enhanced") {
    return active.source;
  }
  if (active?.autoPromptSeedId || /^(?:扩写|擴寫|Expanded)(?:\s|$)/iu.test(active?.label ?? "")) {
    return "enhanced";
  }
  return "original";
}

export function outputNames(state: AppState): string[] {
  return [
    ...state.queue.map((item) => item.outputFilename),
    ...state.history.flatMap((asset) =>
      asset.versions.map((version) => version.outputFilename)
    )
  ];
}

export function queueTaskFromDraft(
  draft: Draft,
  state: AppState,
  clock: QueueTaskFactoryClock = defaultClock,
  options: QueueTaskFactoryOptions = {},
  t: Translate = createTranslator(state.settings.uiLocale).t
): GenerationQueueTask {
  draft = normalizeVideoDraft(draft);
  const longVideo = isLongVideoDraftActive(draft);
  if (longVideo) {
    const reason = longVideoBlockReason(draft, state.settings);
    if (reason) throw new Error(reason);
  }
  if (!videoModelSupportsDraftInput(draft.modelId, "image")) {
    throw new Error(t(uiKeys.serviceChecks.imageUnsupported));
  }
  const now = clock.now().toISOString();
  const h3VideoVaeMode = isMiniMaxH3Model(draft.modelId)
    ? normalizeH3VideoVaeBackend(options.h3VideoVaeMode ?? state.settings.h3VideoVaeMode)
    : undefined;
  const h3ExecutionPolicy = isMiniMaxH3Model(draft.modelId)
    ? h3ExecutionPolicySnapshotFor({
        modelId: draft.modelId,
        inputMode: "image",
        attentionMode: state.settings.h3AttentionMode,
        sparseAttentionMode: state.settings.h3SparseAttentionMode,
        runtimeMode: state.settings.h3RuntimeMode,
        comfyCompilerMode: state.settings.h3ComfyCompilerMode,
        spectrumMode: draft.spectrumMode,
        videoLoras: draft.videoLoras,
        h3LivePreview: state.settings.h3LivePreview
      })
    : undefined;
  const fixedH3Policy = draft.modelId === PI_H3_MODEL_ID || (longVideo && isH3VsaCheckpoint(draft.modelId)) ? h3ExecutionPolicy : undefined;
  // Preserve the legacy generation naming contract: HistoryAsset.outputFilename
  // is the stable compatibility name even when the asset contains versions.
  const names = [
    ...state.queue.map((item) => item.outputFilename),
    ...state.history.map((item) => item.outputFilename)
  ];
  const h3LatentSaveMode = longVideo ? "none" : h3SharedLatentSaveModeFor(draft);
  const h3DeliveryResolution = draft.modelId === "minimax_h3_fl2va" &&
    draft.videoLoras.length === 0 &&
    h3SaveJointAvForLatentSaveMode(h3LatentSaveMode) &&
    draft.resolution === 1080
    ? 1080
    : undefined;
  const firstPassResolution = firstPassResolutionFor(draft);
  const longVideoPlan = longVideo ? freezeLongVideoScript(commitScriptText(draft.longVideoScript!, () => clock.id())) : undefined;
  return {
    id: clock.id(),
    taskType: "generation",
    status: "waiting",
    createdAt: now,
    updatedAt: now,
    outputFilename: createOutputFilename(
      draft.modelId,
      draft.resolution,
      longVideoPlan?.layout.requestedSeconds ?? draft.duration,
      names
    ),
    prompt: longVideoPlan ? longVideoPlan.pages.map(page => page.text).join("\n\n") : promptOf(draft),
    promptVersion: activePromptIndexForDraft(draft) + 1,
    promptSource: promptSourceOf(draft, Boolean(longVideoPlan)),
    h3ReferenceSlots: longVideo && !isMiniMaxH3R2vModel(draft.modelId)
      ? [] : draft.h3ReferenceSlots.map((slot) => ({ ...slot })),
    h3TimedGuides: activeH3TimedGuides(draft)?.slots.filter(slot => slot.mediaPath.trim() && slot.seconds !== null).map(slot => ({ ...slot })) ??
      (draft.h3ReferenceGuidesEnabled && isMiniMaxH3R2vModel(draft.modelId) ? h3ReferenceTimedGuides(draft) : undefined),
    startImagePath: draft.startImagePath,
    sourceWidth: draft.sourceWidth,
    sourceHeight: draft.sourceHeight,
    endImagePath: draft.endImagePath,
    endImageWidth: draft.endImageWidth,
    endImageHeight: draft.endImageHeight,
    modelId: draft.modelId,
    videoLoras: draft.videoLoras.map((lora) => videoLoraSelection(lora)),
    workflowPath: h3WorkflowPathForInput(
      draft.workflowPath,
      draft.modelId,
      Boolean(draft.startImagePath || draft.endImagePath)
    ),
    ratio: draft.ratio,
    resolution: firstPassResolution,
    ...(h3DeliveryResolution ? { h3DeliveryResolution } : {}),
    duration: longVideo ? draft.longVideoScript!.layout.requestedSeconds : draft.duration,
    steps: draft.steps,
    fps: draft.fps,
    frameInterpolation: draft.frameInterpolation,
    motion: draft.motion,
    ...(draft.modelId === "sulphur2"
      ? { modelProfile: state.settings.ltxExtensionModelProfile }
      : {}),
    seed: draft.seed ?? Math.floor(clock.random() * Number.MAX_SAFE_INTEGER),
    keepSeedOnCopy: draft.keepSeedOnCopy,
    attentionMode: fixedH3Policy?.attentionMode ?? state.settings.h3AttentionMode,
    h3VideoVaeMode,
    h3LivePreview: fixedH3Policy?.previewEnabled ?? state.settings.h3LivePreview,
    h3SparseAttentionMode: isMiniMaxH3Model(draft.modelId)
      ? fixedH3Policy?.sparseAttentionMode ?? state.settings.h3SparseAttentionMode
      : undefined,
    h3RuntimeMode: isMiniMaxH3Model(draft.modelId)
      ? state.settings.h3RuntimeMode
      : undefined,
    h3ComfyCompilerMode: isMiniMaxH3Model(draft.modelId)
      ? state.settings.h3ComfyCompilerMode
      : undefined,
    h3ExecutionPolicy,
    h3LatentSaveMode,
    h3SaveJointAv: h3SaveJointAvForLatentSaveMode(h3LatentSaveMode),
    h3AvOutputPolicy: isMiniMaxH3Model(draft.modelId) ? "shared" : undefined,
    spectrumMode: draft.spectrumMode,
    spectrumModelAwareMode: "off",
    progress: 0,
    ...(longVideoPlan ? { longVideoPlan } : {})
  };
}

export function imageTaskFromDraft(
  draft: ImageEditDraft,
  diffusionModelFilename: string | undefined,
  outputTarget: ImageOutputTarget,
  clock: QueueTaskFactoryClock = defaultClock
): ImageGenerationQueueTask {
  const currentDate = clock.now();
  const now = currentDate.toISOString();
  const id = clock.id();
  const projectId = draft.projectId ?? clock.id();
  const adapter = imageModelAdapterFor(draft.modelId);
  if (!adapter) throw new Error(imageModelUnavailableReason(draft.modelId));
  const pictures = imagePicturesForModelInput(draft.pictures, adapter?.supportsTextOnly === true);
  const outputCount = adapter?.deterministic ? 1 : draft.outputCount;
  const runs: ImageGenerationRun[] = expandImageSeeds(draft.seed, outputCount)
    .map((seed, index) => ({
      id: clock.id(),
      index,
      seed,
      status: "waiting"
    }));
  const basePicture = pictures[0];
  const targetResolution = normalizeImageTargetResolution(
    draft.targetResolution,
    basePicture?.width ?? 0,
    basePicture?.height ?? 0,
    draft.modelId
  );
  // Source-following is the default reference-image policy. Qwen Image 2.1
  // opts into its official custom canvas path while still using source size
  // when both selectors remain at "source".
  const sourceResolutionOnly = Boolean(
    adapter?.sourceResolutionOnly &&
    adapter?.supportsCustomOutputSize !== true &&
    basePicture
  );
  const outputAlignmentMultiple = adapter.outputMultiple ?? (basePicture && adapter?.supportsCustomOutputSize === true
    ? adapter.customOutputMultiple
    : 8);
  const aspectRatio = sourceResolutionOnly
    ? "source" as const
    : normalizeImageAspectRatio(draft.aspectRatio ?? "source");
  const [outputWidth, outputHeight] = imageOutputDimensions(
    basePicture?.width ?? 0,
    basePicture?.height ?? 0,
    sourceResolutionOnly ? "source" : targetResolution,
    adapter.textOnlyOutputWidth,
    adapter.textOnlyOutputHeight,
    aspectRatio,
    outputAlignmentMultiple,
    draft.modelId
  );
  const promptless = imageModelAdapterFor(draft.modelId)?.requiresPrompt === false;
  return {
    id,
    taskType: "image-generation",
    status: "waiting",
    createdAt: now,
    updatedAt: now,
    outputFilename: `${draft.modelId === "lama-inpaint" ? "LaMa" : draft.modelId === "birefnet-background-removal" ? "BiRefNet" : "ImageEdit"}-${currentDate.toISOString().replace(/[-:.TZ]/gu, "").slice(0, 14)}-${id.slice(0, 8)}`,
    projectId,
    parentVersionId: draft.parentVersionId,
    pictures: pictures.map((picture) => ({
      ...picture,
      ...(picture.crop ? { crop: { ...picture.crop } } : {}),
      ...(picture.markup ? { markup: { ...picture.markup } } : {}),
      ...(picture.mask ? { mask: { ...picture.mask } } : {}),
      ...(picture.note ? { note: picture.note } : {})
    })),
    imageOutputRoot: outputTarget.root,
    imageOutputDirectory: outputTarget.directory,
    imageOutputSubfolder: outputTarget.subfolder,
    outputWidth,
    outputHeight,
    aspectRatio,
    targetResolution: sourceResolutionOnly ? "source" : targetResolution,
    ...(diffusionModelFilename ? { diffusionModelFilename } : {}),
    prompt: promptless ? "" : draft.promptVersions[draft.activePromptVersion]?.text.trim() ?? "",
    promptVersion: promptless ? 1 : draft.activePromptVersion + 1,
    modelId: draft.modelId,
    workflowPath: `builtin:image/${adapter?.id ?? draft.modelId}`,
    qualityProfile: draft.qualityProfile,
    outputFormat: "png",
    outputCount: runs.length,
    imageLoras: (draft.imageLoras ?? []).map((lora) => ({
      ...lora,
      compatibleModelIds: [...lora.compatibleModelIds],
      compatibleInputModes: [...lora.compatibleInputModes]
    })),
    runs,
    progress: 0
  };
}

export function extensionTaskFromDraft(
  draft: Draft,
  state: AppState,
  clock: QueueTaskFactoryClock = defaultClock,
  options: QueueTaskFactoryOptions = {},
  t: Translate = createTranslator(state.settings.uiLocale).t
): ExtensionQueueTask {
  draft = normalizeVideoDraft(draft);
  const longVideo = isLongVideoDraftActive(draft);
  const source = longVideo ? draft.longVideoRunSource : undefined;
  if (longVideo) {
    const reason = longVideoBlockReason(draft, state.settings);
    if (reason || !source) throw new Error(reason ?? "Missing group Run source");
    state = { ...state, settings: { ...state.settings, ...continuumRuntimeSettings(source.profile) } };
    options = { ...options, h3VideoVaeMode: source.profile.videoVae.includes("int8_convrot") ? "int8-convrot" : "fp16" };
  }
  if (!videoModelSupportsDraftInput(draft.modelId, "video")) {
    throw new Error(t(uiKeys.serviceChecks.extensionUnsupported));
  }
  const now = clock.now().toISOString();
  const isH3 = isMiniMaxH3Fl2vaModel(draft.modelId) ||
    isMiniMaxH3R2vModel(draft.modelId) ||
    isMiniMaxH3ContinuumModel(draft.modelId);
  const h3VideoVaeMode = isH3
    ? normalizeH3VideoVaeBackend(options.h3VideoVaeMode ?? state.settings.h3VideoVaeMode)
    : undefined;
  const resolution = isH3 ? firstPassResolutionFor(draft) : state.settings.ltxExtensionResolution;
  const h3ReferenceSlots = isMiniMaxH3R2vModel(draft.modelId)
    ? ensureMotionContextSourceSlot(draft.h3ReferenceSlots, draft.sourceVideoPath)
    : undefined;
  const spectrumMode = isMiniMaxH3R2vModel(draft.modelId) ? "off" : draft.spectrumMode;
  const h3ExecutionPolicy = isMiniMaxH3Model(draft.modelId)
    ? h3ExecutionPolicySnapshotFor({
        modelId: source?.profile.h3?.modelId ?? draft.modelId,
        inputMode: source ? "image" : "video",
        attentionMode: state.settings.h3AttentionMode,
        sparseAttentionMode: state.settings.h3SparseAttentionMode,
        runtimeMode: state.settings.h3RuntimeMode,
        comfyCompilerMode: state.settings.h3ComfyCompilerMode,
        spectrumMode,
        videoLoras: draft.videoLoras,
        h3LivePreview: state.settings.h3LivePreview
      })
    : undefined;
  const h3LatentSaveMode = source ? "none" : h3SharedLatentSaveModeFor(
    draft,
    isMiniMaxH3R2vModel(draft.modelId),
    isMiniMaxH3ContinuumModel(draft.modelId) && draft.h3ContinuumMode === "managed"
  );
  const longVideoPlan = source ? freezeLongVideoScript(commitScriptText(draft.longVideoScript!, () => clock.id())) : undefined;
  return {
    id: clock.id(),
    taskType: "extension",
    status: "waiting",
    createdAt: now,
    updatedAt: now,
    outputFilename: createOutputFilename(
      draft.modelId,
      resolution,
      longVideoPlan?.layout.requestedSeconds ?? draft.duration,
      outputNames(state)
    ),
    prompt: longVideoPlan ? longVideoPlan.pages.map(page => page.text).join("\n\n") : promptOf(draft),
    promptVersion: activePromptIndexForDraft(draft) + 1,
    promptSource: promptSourceOf(draft, Boolean(longVideoPlan)),
    sourceVideoPath: draft.sourceVideoPath,
    sourceVideoDuration: draft.sourceVideoDuration,
    trimStartSeconds: draft.trimStartSeconds,
    trimEndSeconds: draft.trimEndSeconds,
    sourceAssetId: draft.sourceAssetId,
    sourceVersionId: draft.sourceVersionId,
    ...(isMiniMaxH3R2vModel(draft.modelId) && draft.h3ContextLatentPath
      ? { h3ContextLatentPath: draft.h3ContextLatentPath }
      : {}),
    ...(isMiniMaxH3R2vModel(draft.modelId) && draft.h3MotionContextAsset
      ? { h3MotionContextAsset: structuredClone(draft.h3MotionContextAsset) }
      : {}),
    ...(draft.h3ContinuumArtifactPath
      ? { h3ContinuumArtifactPath: draft.h3ContinuumArtifactPath }
      : {}),
    ...(draft.h3ContinuumArtifact
      ? { h3ContinuumArtifact: structuredClone(draft.h3ContinuumArtifact) }
      : {}),
    ...(draft.h3ContinuumMode ? { h3ContinuumMode: draft.h3ContinuumMode } : {}),
    ...(draft.h3ContinuumSequence
      ? { h3ContinuumSequence: structuredClone(draft.h3ContinuumSequence) }
      : {}),
    ...(draft.h3ContinuumReviewAction
      ? { h3ContinuumReviewAction: draft.h3ContinuumReviewAction }
      : {}),
    ...(draft.h3ContinuumRerollFromChunk === undefined
      ? {}
      : { h3ContinuumRerollFromChunk: draft.h3ContinuumRerollFromChunk }),
    ...(draft.h3ContinuumTakeGroup === undefined
      ? {}
      : { h3ContinuumTakeGroup: draft.h3ContinuumTakeGroup }),
    ...(draft.h3ContinuumTakeRevisionId
      ? { h3ContinuumTakeRevisionId: draft.h3ContinuumTakeRevisionId }
      : {}),
    ...(draft.h3ContinuumTakeAction
      ? { h3ContinuumTakeAction: draft.h3ContinuumTakeAction }
      : {}),
    ...(h3ReferenceSlots ? { h3ReferenceSlots } : {}),
    sourceWidth: draft.sourceWidth,
    sourceHeight: draft.sourceHeight,
    modelId: draft.modelId,
    videoLoras: draft.videoLoras.map((lora) => videoLoraSelection(lora)),
    workflowPath: isMiniMaxH3ContinuumModel(draft.modelId)
      ? source || draft.h3ContinuumMode === "managed"
        ? h3ContinuumManagedWorkflowPathForInput(draft.workflowPath)
        : h3ContinuumWorkflowPathForInput(draft.workflowPath)
      : draft.workflowPath,
    ratio: "source",
    resolution,
    duration: longVideoPlan?.layout.requestedSeconds ?? draft.duration,
    steps: draft.steps,
    fps: draft.fps,
    frameInterpolation: draft.frameInterpolation,
    motion: draft.motion,
    modelProfile: state.settings.ltxExtensionModelProfile,
    seed: draft.seed ?? Math.floor(clock.random() * Number.MAX_SAFE_INTEGER),
    keepSeedOnCopy: draft.keepSeedOnCopy,
    attentionMode: draft.modelId === PI_H3_MODEL_ID ? "pytorch" : state.settings.h3AttentionMode,
    h3VideoVaeMode,
    h3LivePreview: draft.modelId !== PI_H3_MODEL_ID && state.settings.h3LivePreview,
    h3SparseAttentionMode: isH3 ? h3ExecutionPolicy?.sparseAttentionMode : undefined,
    h3RuntimeMode: isH3 ? state.settings.h3RuntimeMode : undefined,
    h3ComfyCompilerMode: isH3 ? state.settings.h3ComfyCompilerMode : undefined,
    h3ExecutionPolicy,
    h3LatentSaveMode,
    h3SaveJointAv: h3SaveJointAvForLatentSaveMode(h3LatentSaveMode),
    h3AvOutputPolicy: isH3 ? "shared" : undefined,
    spectrumMode,
    spectrumModelAwareMode: "off",
    maxGeneratedFrames: isH3 ? h3ExtensionFrameBudgetForModel(draft.modelId) : state.settings.ltxExtensionFrames,
    overlapFrames: isMiniMaxH3ContinuumModel(draft.modelId)
      ? 22
      : state.settings.ltxExtensionOverlapFrames,
    unloadBetweenStages: state.settings.ltxExtensionUnloadBetweenStages,
    progress: 0,
    ...(source ? { longVideoPlan, longVideoRunSource: structuredClone(source) } : {})
  };
}

export function upscaleTaskFromRequest(
  request: UpscaleRequest,
  state: AppState,
  clock: QueueTaskFactoryClock = defaultClock,
  t: Translate = createTranslator(state.settings.uiLocale).t
): UpscaleQueueTask {
  const now = clock.now().toISOString();
  const hasKonohamaruFields = request.modelId === KONOHAMARU_MODEL_ID ||
    request.konohamaru !== undefined;
  if (hasKonohamaruFields) {
    if (
      request.targetHeight !== undefined ||
      request.targetScale !== undefined ||
      request.dlss5 !== undefined ||
      request.aetherScale !== undefined
    ) {
      throw new Error(t(uiKeys.serviceChecks.konohamaruTarget));
    }
    const target = normalizeKonohamaruTarget(request, t);
    const frameOutputFps = target.options.frameInterpolation.enabled
      ? target.options.frameInterpolation.outputFps
      : "off" as const;
    return {
      id: clock.id(),
      taskType: "upscale",
      status: "waiting",
      createdAt: now,
      updatedAt: now,
      outputFilename: uniqueKonohamaruUpscaleFilename(
        request.sourceFilename,
        target.options.mode,
        outputNames(state),
        frameOutputFps, t
      ),
      modelId: KONOHAMARU_MODEL_ID,
      workflowPath: KONOHAMARU_WORKFLOW_PATH,
      duration: request.duration,
      fps: request.fps,
      seed: Math.floor(clock.random() * 0xffffffff),
      keepSeedOnCopy: true,
      sourceAssetId: request.sourceAssetId,
      sourceVersionId: request.sourceVersionId,
      sourceFilePath: request.sourceFilePath,
      sourceFilename: request.sourceFilename,
      sourceWidth: request.sourceWidth,
      sourceHeight: request.sourceHeight,
      targetWidth: target.targetWidth,
      targetHeight: undefined,
      targetScale: undefined,
      targetOutputHeight: target.targetOutputHeight,
      upscaleMode: "pixel",
      tileMode: "auto",
      faceRestore: false,
      konohamaru: structuredClone(target.options),
      progress: 0
    };
  }
  const hasAetherScaleFields = request.modelId === AETHERSCALE_MODEL_ID ||
    request.aetherScale !== undefined;
  if (hasAetherScaleFields) {
    if (request.targetHeight !== undefined || request.targetScale !== undefined || request.dlss5 !== undefined) {
      throw new Error(t(uiKeys.serviceChecks.aetherTarget));
    }
    const target = normalizeAetherScaleTarget(request, t);
    return {
      id: clock.id(),
      taskType: "upscale",
      status: "waiting",
      createdAt: now,
      updatedAt: now,
      outputFilename: uniqueAetherScaleUpscaleFilename(
        request.sourceFilename,
        target.aetherScale.mode,
        outputNames(state), t
      ),
      modelId: AETHERSCALE_MODEL_ID,
      workflowPath: "builtin:upscale/aetherscale-dlss5",
      duration: request.duration,
      fps: request.fps,
      seed: Math.floor(clock.random() * 0xffffffff),
      keepSeedOnCopy: true,
      sourceAssetId: request.sourceAssetId,
      sourceVersionId: request.sourceVersionId,
      sourceFilePath: request.sourceFilePath,
      sourceFilename: request.sourceFilename,
      sourceWidth: request.sourceWidth,
      sourceHeight: request.sourceHeight,
      targetWidth: target.targetWidth,
      targetHeight: undefined,
      targetOutputHeight: target.targetOutputHeight,
      upscaleMode: "pixel",
      tileMode: "auto",
      faceRestore: false,
      aetherScale: structuredClone(target.aetherScale),
      progress: 0
    };
  }
  const hasDlss5Fields = request.modelId === DLSS5_MODEL_ID ||
    request.targetScale !== undefined || request.dlss5 !== undefined;
  if (hasDlss5Fields) {
    const target = normalizeUpscaleTarget(request, t);
    if (target.provider !== "dlss5") throw new Error(t(uiKeys.serviceChecks.dlssTarget));
    return {
      id: clock.id(),
      taskType: "upscale",
      status: "waiting",
      createdAt: now,
      updatedAt: now,
      outputFilename: uniqueDlss5UpscaleFilename(
        request.sourceFilename,
        target.scale,
        outputNames(state), t
      ),
      modelId: DLSS5_MODEL_ID,
      workflowPath: `builtin:upscale/${DLSS5_MODEL_ID}`,
      duration: request.duration,
      fps: request.fps,
      seed: Math.floor(clock.random() * 0xffffffff),
      keepSeedOnCopy: true,
      sourceAssetId: request.sourceAssetId,
      sourceVersionId: request.sourceVersionId,
      sourceFilePath: request.sourceFilePath,
      sourceFilename: request.sourceFilename,
      sourceWidth: request.sourceWidth,
      sourceHeight: request.sourceHeight,
      targetWidth: target.targetWidth,
      targetScale: target.targetScale,
      targetOutputHeight: target.targetOutputHeight,
      upscaleMode: "pixel",
      tileMode: "auto",
      faceRestore: false,
      dlss5: structuredClone(target.dlss5),
      progress: 0
    };
  }
  // Keep existing pixel/H3 queue snapshots strict and unchanged.
  const targetHeight = requireLegacyUpscaleTargetHeight(request.targetHeight, t);
  if (request.modelId === TESSERA_ID) {
    validateH3RefinerSource(request.duration, request.fps, t);
    const geometry = tesseraGeometry(request.sourceWidth, request.sourceHeight, targetHeight, t);
    const asset = state.history.find(a => a.id === request.sourceAssetId);
    if (!asset?.versions.some(v => v.id === request.sourceVersionId)) throw new Error(t(uiKeys.serviceChecks.tesseraSourceVersion));
    if (request.tesseraAnchor?.enabled) throw new Error(t(uiKeys.serviceChecks.anchorPreflight));
    return { id: clock.id(), taskType: "upscale", status: "waiting", createdAt: now, updatedAt: now,
      outputFilename: uniqueUpscaleFilename(tesseraSourceFilename(request.sourceFilename), targetHeight, outputNames(state)),
      modelId: TESSERA_ID, workflowPath: `builtin:upscale/${TESSERA_ID}`, duration: request.duration, fps: 24,
      seed: Math.floor(clock.random() * 0xffffffff), keepSeedOnCopy: true, sourceAssetId: request.sourceAssetId, sourceVersionId: request.sourceVersionId,
      sourceFilePath: request.sourceFilePath, sourceFilename: request.sourceFilename, sourceWidth: request.sourceWidth, sourceHeight: request.sourceHeight,
      targetWidth: geometry.outputWidth, targetHeight, targetOutputHeight: geometry.outputHeight, upscaleMode: "pixel", tileMode: "safe", faceRestore: false, progress: 0,
      tessera: createTesseraSnapshot(asset.prompt, request.fps) };
  }
  if (request.modelId === H3_REFINER_ID) {
    validateH3RefinerSource(request.duration, request.fps, t);
    const geometry = h3RefinerGeometry(request.sourceWidth, request.sourceHeight, targetHeight, t);
    const sourceAsset = state.history.find(asset => asset.id === request.sourceAssetId);
    if (!sourceAsset?.versions.some(version => version.id === request.sourceVersionId)) throw new Error(t(uiKeys.serviceChecks.refinerSourceVersion));
    return {
      id: clock.id(), taskType: "upscale", status: "waiting", createdAt: now, updatedAt: now,
      outputFilename: uniqueUpscaleFilename(h3RefinerSourceFilename(request.sourceFilename), targetHeight, outputNames(state)),
      modelId: H3_REFINER_ID, workflowPath: `builtin:upscale/${H3_REFINER_ID}`,
      duration: request.duration, fps: 24, seed: Math.floor(clock.random() * 0xffffffff), keepSeedOnCopy: true,
      sourceAssetId: request.sourceAssetId, sourceVersionId: request.sourceVersionId,
      sourceFilePath: request.sourceFilePath, sourceFilename: request.sourceFilename,
      sourceWidth: request.sourceWidth, sourceHeight: request.sourceHeight,
      targetWidth: geometry.outputWidth, targetHeight, targetOutputHeight: geometry.outputHeight,
      upscaleMode: "pixel", tileMode: "safe", faceRestore: false, progress: 0,
      h3Refiner: createH3RefinerSnapshot(sourceAsset.prompt, request.fps)
    };
  }
  const h3Native = request.upscaleMode === "h3-native";
  if (h3Native && !request.h3NativeInput) {
    throw new Error(t(uiKeys.serviceChecks.nativeInputSnapshot));
  }
  if (
    h3Native &&
    targetHeight !== 720 &&
    targetHeight !== 768 &&
    targetHeight !== 1080 &&
    targetHeight !== 1440
  ) {
    throw new Error(t(uiKeys.serviceChecks.nativeTargets));
  }
  if (h3Native && targetHeight >= 1080 && request.h3NativeInput?.provider !== "learned-3d") {
    throw new Error(t(uiKeys.serviceChecks.nativeLearnedSnapshot));
  }
  const [targetWidth, targetOutputHeight] = h3Native
    ? h3NativeUpscaleDimensions(
        request.sourceWidth,
        request.sourceHeight,
        targetHeight as 720 | 768 | 1080 | 1440
      )
    : upscaleDimensions(request.sourceWidth, request.sourceHeight, targetHeight, t);
  return {
    id: clock.id(),
    taskType: "upscale",
    status: "waiting",
    createdAt: now,
    updatedAt: now,
    outputFilename: uniqueUpscaleFilename(
      request.sourceFilename,
      targetHeight,
      outputNames(state)
    ),
    modelId: request.modelId,
    workflowPath: h3Native
      ? request.h3NativeInput!.workflowPath
      : `builtin:upscale/${request.modelId}`,
    duration: request.duration,
    fps: request.fps,
    ...(request.h3NativeInput
      ? {
          steps: request.h3NativeInput.steps,
          attentionMode: request.h3NativeInput.attentionMode,
          h3VideoVaeMode: request.h3NativeInput.h3VideoVaeMode,
          h3SparseAttentionMode: request.h3NativeInput.h3SparseAttentionMode ?? state.settings.h3SparseAttentionMode,
          h3RuntimeMode: request.h3NativeInput.h3RuntimeMode ?? state.settings.h3RuntimeMode,
          h3ComfyCompilerMode: request.h3NativeInput.h3ComfyCompilerMode ?? state.settings.h3ComfyCompilerMode,
          videoLoras: request.h3NativeInput.videoLoras.map((lora) => ({ ...lora }))
        }
      : {}),
    seed: Math.floor(clock.random() * 0xffffffff),
    keepSeedOnCopy: true,
    sourceAssetId: request.sourceAssetId,
    sourceVersionId: request.sourceVersionId,
    sourceFilePath: request.sourceFilePath,
    sourceFilename: request.sourceFilename,
    sourceWidth: request.sourceWidth,
    sourceHeight: request.sourceHeight,
    targetWidth,
    targetHeight,
    targetOutputHeight,
    upscaleMode: h3Native ? "h3-native" : "pixel",
    tileMode: request.tileMode === "fast" || request.tileMode === "auto"
      ? request.tileMode
      : "safe",
    faceRestore: request.faceRestore,
    ...(request.h3NativeInput
      ? {
          h3NativeInput: {
            ...request.h3NativeInput,
            artifact: structuredClone(request.h3NativeInput.artifact)
          }
        }
      : {}),
    progress: 0
  };
}
