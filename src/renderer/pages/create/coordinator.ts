import type {
  AppState,
  BundledWorkflow,
  Draft,
  EnvironmentScanResult,
  H3PromptMode,
  H3PromptPreset,
  H3LatentSaveMode,
  H3ReferenceSlot,
  ImageEditDraft,
  ImagePromptPreset,
  ImageReference,
  PerformanceMetrics,
  PromptEnhanceMode,
  Settings,
  NativeAvContinuationArtifact,
  VideoExtensionSourceInspection,
  VideoLoraSelection,
  WorkflowCapabilities
} from "../../../types";
import type {
  CreationMode,
  Page,
  RendererCleanup,
  RendererContext
} from "../../contracts";
import { activateCreationDraft, creationDraftForMode, patchCreationDraftForMode, snapshotCreationDraft } from "../../../core/creation-drafts";
import { clearPromptVersion, activePromptIndexForDraft, promptPatchForDraft, promptVersionsForDraft } from "../../../core/draft-prompts";
import { createClearedDraft, createClearedImageDraft } from "../../../core/draft-defaults";
import { estimatePromptTextTokens } from "../../../core/prompt-token-estimate";
import { checkH3DraftPrompt as checkH3Prompt } from "../../../core/h3-prompt-check";
import { ensureMotionContextSourceSlot } from "../../../core/h3-reference";
import {
  imageModelCapabilityFor,
  imageReferenceInputPath,
  normalizeImageTargetResolution
} from "../../../core/image-workflow";
import { nextImagePictureNumber, normalizeImageEditDraft } from "../../../core/image-project";
import { normalizeVideoDraft } from "../../../core/video-draft-normalization";
import { PI_H3_MODEL_ID } from "../../../core/catalog/models/minimax_h3_pi/definition";
import { piH3StepFallback } from "../../../core/pi-h3";
import { applyH3GuideFramePatch } from "../../../core/h3-timed-guides";
import { isLongVideoDraftActive, longVideoBlockReason, longVideoDependencyBlockReason, longVideoUsesTimedGuides } from "../../../core/long-video/capability";
import { PromptEditHistory, type PromptHistoryScope, type PromptHistorySnapshot } from "../../../core/prompt-edit-history";
import {
  isMiniMaxH3ContinuumModel,
  h3ContinuumModeForSource,
  h3ContinuumWorkflowPathForInput,
  isMiniMaxH3R2vModel,
  motionContextMaxDurationSeconds,
  outputDimensions
} from "../../../core/workflow";
import { modelCatalog } from "../../../core/catalog";
import { shouldEnableSpectrumByDefault } from "../../../core/video-policy";
import { H3_BASE_RESOLUTIONS, nearestSupportedVideoResolution } from "../../../core/video-resolution";
import { bundledWorkflowModelId } from "../../../core/video-loras";
import { h3PromptPackFor, imagePromptPackForTarget } from "../../prompt-packs";
import { escapeHtml } from "../../shared/dom";
import { icon, renderIcons } from "../../shared/icons";
import { imageOutputSummary } from "./image-output";
import { videoLoraInfoButton } from "../../shared/markup";
import { videoLoraPurposeLabel } from "../../shared/labels";
import { formatTrimTime } from "../../shared/formatters";
import { loadImagePreview, imageFileIsSupported, imageReferenceRolePromptLabels, h3ReferenceRolePromptLabels, h3TimelineDurationForDraft, resizePromptInput, updateImagePromptWordCounter } from "./helpers";
import { mountCreateAssembly } from "./assembly";
import { uiKeys } from "../../../core/i18n-keys";
import { mountH3ReferencesController } from "./references-controller";
import { renderCreatePage, renderImageEditPage, type CreatePageOptions } from "./page";
import { buildImageEditPageViewModel, buildVideoCreatePageViewModel, imageEditEnqueueBlockReason, type CreateViewModelDependencies } from "./view-model";

export interface CreateWorkspaceCoordinatorDependencies {
  context: RendererContext;
  getState(): AppState;
  getPage(): Page;
  getCreationMode(): CreationMode;
  setCreationMode(mode: CreationMode): void;
  getEnvironmentScan(): EnvironmentScanResult | null;
  isEnvironmentScanning?(): boolean;
  getPerformanceMetrics(): PerformanceMetrics | null;
  bundledWorkflows: Record<string, BundledWorkflow>;
  workflowCapabilities: Record<string, WorkflowCapabilities>;
  bundledWorkflowKey(modelId: string, inputMode: Draft["inputMode"]): string;
  setRendererState(nextState: AppState): void;
  addPageCleanup(cleanup: RendererCleanup): void;
  render(): void;
  getEnqueueBusy(): boolean;
  setEnqueueBusy(value: boolean): void;
  requestClearDraftConfirmation(mode: CreationMode): void;
  promptRuntimeControlIcon(): string;
  promptRuntimeControlTitle(settings?: Settings): string;
  promptRuntimeView(origin: CreationMode): CreateViewModelDependencies["promptRuntimeView"];
  promptOperationBelongsTo(origin: CreationMode): boolean;
  getPromptStarting(): boolean;
  getPromptReleasing(): boolean;
  getPromptRuntimeLoaded(): boolean;
  getPromptProgress(): CreateViewModelDependencies["promptProgress"];
  setPromptEnhancing(value: boolean): void;
  setPromptRuntimeLoaded(value: boolean): void;
  togglePromptModel(): Promise<void>;
}

export interface CreateWorkspaceCoordinator {
  renderPage(): string;
  bind(): void;
  patchDraft(patch: Partial<Draft>): void;
  patchDraftForMode(
    mode: Exclude<CreationMode, "image-edit">,
    update: (draft: Draft) => Partial<Draft>
  ): void;
  patchImageDraft(patch: Partial<ImageEditDraft>): void;
  clearDraft(mode: CreationMode): void;
  saveDraftImmediately(draft: Draft): Promise<void>;
  selectDraftVideo(
    filename: string,
    source?: {
      assetId: string;
      versionId: string;
      duration: number;
      width: number;
      height: number;
      modelId?: string;
      h3LatentSaveMode?: H3LatentSaveMode;
      h3ContextLatentPath?: string;
      h3MotionContextAsset?: Draft["h3MotionContextAsset"];
      h3ContinuumArtifactPath?: string;
      h3ContinuumArtifact?: NativeAvContinuationArtifact;
      h3ContinuumMode?: Draft["h3ContinuumMode"];
      h3ContinuumSequence?: Draft["h3ContinuumSequence"];
      h3ContinuumReviewAction?: Draft["h3ContinuumReviewAction"];
      h3ContinuumRerollFromChunk?: Draft["h3ContinuumRerollFromChunk"];
      h3ContinuumTakeGroup?: Draft["h3ContinuumTakeGroup"];
      h3ContinuumTakeRevisionId?: Draft["h3ContinuumTakeRevisionId"];
      h3ContinuumTakeAction?: Draft["h3ContinuumTakeAction"];
      resolution?: number;
      resetSeed?: boolean;
      resetPrompt?: boolean;
    },
    renderAfterSave?: boolean
  ): Promise<void>;
  enableSpectrumByDefaultIfAvailable(mode?: Exclude<CreationMode, "image-edit">): void;
  getDraftDirty(): boolean;
  getDraftSaveInFlight(): number;
  getImageDraftDirty(): boolean;
  getImageDraftSaveInFlight(): number;
}

interface CreationModeUiState {
  promptEnhanceMode: PromptEnhanceMode;
  h3PromptPreset: H3PromptPreset;
}

export function videoExtensionSourceInspectionKey(draft: Draft, settings: Settings): string {
  if (draft.inputMode !== "video" ||
      (!isMiniMaxH3ContinuumModel(draft.modelId) && !isMiniMaxH3R2vModel(draft.modelId)) ||
      !draft.sourceVideoPath) return "";
  const source = [draft.modelId, draft.sourceVideoPath, draft.sourceWidth, draft.sourceHeight];
  if (isMiniMaxH3R2vModel(draft.modelId)) {
    // Only an explicitly selected context file needs output-geometry validation.
    return JSON.stringify([...source, draft.h3ContextLatentPath,
      draft.h3ContextLatentPath?.trim() ? outputDimensions(draft) : undefined,
      Boolean(draft.h3MotionContextAsset)]);
  }
  // Continuum inspects the source artifact/Run, not the requested new output.
  return JSON.stringify([
    ...source, draft.sourceAssetId, draft.sourceVersionId, h3ContinuumModeForSource(draft),
    draft.h3ContinuumArtifactPath, draft.h3ContinuumArtifact, draft.h3ContinuumSequence,
    draft.h3ContinuumTakeAction, draft.h3ContinuumTakeGroup, draft.h3ContinuumTakeRevisionId,
    settings.outputDirectory, settings.comfyUrl, settings.comfyInstallDirectory
  ]);
}

export function createCreateWorkspaceCoordinator(
  deps: CreateWorkspaceCoordinatorDependencies
): CreateWorkspaceCoordinator {
  const creationModeUiState: Record<CreationMode, CreationModeUiState> = {
    "image-to-video": {
      promptEnhanceMode: "sulphur-native",
      h3PromptPreset: "official-storyboard"
    },
    "video-extension": {
      promptEnhanceMode: "sulphur-native",
      h3PromptPreset: "official-storyboard"
    },
    "image-edit": {
      promptEnhanceMode: "sulphur-native",
      h3PromptPreset: "official-storyboard"
    }
  };
  const promptEditHistory = new PromptEditHistory();
  let draftSaveTimer: number | undefined;
  let draftRevision = 0;
  let draftSaveInFlight = 0;
  let draftDirty = false;
  let draftSaveFailed = false;
  let clearUndoSequence = 0;
  let imageDraftSaveTimer: number | undefined;
  let imageDraftRevision = 0;
  let imageDraftSaveInFlight = 0;
  let imageDraftDirty = false;
  let imageDraftSaveFailed = false;
  let enqueueBusy = deps.getEnqueueBusy();
  let extensionInspectionKey = "";
  let extensionInspectionRevision = 0;
  let extensionSourceInspection: VideoExtensionSourceInspection | undefined;

  const getState = () => deps.getState();
  const uiText = (key: string, params?: import("../../../core/i18n").TranslationParams, fallback?: string): string =>
    deps.context.t(key, params, fallback);
  const activeCreationModeUiState = (): CreationModeUiState => creationModeUiState[deps.getCreationMode()];

  const createPageOptions: CreatePageOptions = {
    t: (key, params, fallback) => deps.context.t(key, params, fallback),
    icon,
    escapeHtml,
    get h3ReferenceRoleLabels() {
      return h3PromptPackFor(getState().settings.uiLocale).referenceRoleLabels;
    },
    get imageReferenceRoleLabels() {
      return imagePromptPackForTarget(getState().settings.uiLocale, getState().imageDraft.modelId).referenceRoleLabels;
    },
    videoLoraInfoButton: (lora) => videoLoraInfoButton(lora, uiText, getState().settings.uiLocale),
    videoLoraPurposeLabel: (purpose) => videoLoraPurposeLabel(purpose, uiText)
  };

  function videoPromptSnapshot(): PromptHistorySnapshot {
    const state = getState();
    return {
      promptVersions: promptVersionsForDraft(state.draft).map((version) => ({ ...version })),
      activePromptVersion: activePromptIndexForDraft(state.draft)
    };
  }

  function imagePromptSnapshot(): PromptHistorySnapshot {
    const state = getState();
    return {
      promptVersions: state.imageDraft.promptVersions.map((version) => ({ ...version })),
      activePromptVersion: state.imageDraft.activePromptVersion
    };
  }

  function clearPromptVersionForScope(scope: PromptHistoryScope): void {
    const before = scope === "video" ? videoPromptSnapshot() : imagePromptSnapshot();
    if (before.promptVersions.length === 1 && !before.promptVersions[0]?.text) return;
    const cleared = clearPromptVersion(before.promptVersions, before.activePromptVersion);
    const after = {
      promptVersions: cleared.promptVersions,
      activePromptVersion: cleared.activePromptVersion
    };
    promptEditHistory.record(scope, before, after);
    if (scope === "video") {
      patchDraft(promptPatchForDraft(getState().draft, after.promptVersions, after.activePromptVersion));
    } else {
      patchImageDraft(after);
    }
  }

  function applyPromptHistorySnapshot(scope: PromptHistoryScope, snapshot: PromptHistorySnapshot): void {
    if (scope === "video") {
      patchDraft(promptPatchForDraft(
        getState().draft,
        snapshot.promptVersions.map((version) => ({ ...version })),
        snapshot.activePromptVersion
      ));
    } else {
      patchImageDraft({
        promptVersions: snapshot.promptVersions.map((version) => ({ ...version })),
        activePromptVersion: snapshot.activePromptVersion
      });
    }
  }

  function undoPromptEdit(scope: PromptHistoryScope): boolean {
    const snapshot = promptEditHistory.undo(scope);
    if (!snapshot) return false;
    applyPromptHistorySnapshot(scope, snapshot);
    return true;
  }

  function redoPromptEdit(scope: PromptHistoryScope): boolean {
    const snapshot = promptEditHistory.redo(scope);
    if (!snapshot) return false;
    applyPromptHistorySnapshot(scope, snapshot);
    return true;
  }

  function invalidatePromptEditHistory(scope: PromptHistoryScope): void {
    promptEditHistory.invalidate(scope);
  }

  function updateH3PromptCheck(
    promptText: string,
    hasEndImage: boolean,
    mode?: H3PromptMode,
    hasVideoReference = false,
    videoLoras: readonly VideoLoraSelection[] = []
  ): void {
    const element = document.querySelector<HTMLElement>("#h3-prompt-check");
    if (!element) return;
    const state = getState();
    const result = checkH3Prompt(promptText, {
      hasEndImage,
      mode,
      hasImageReference: state.draft.h3ReferenceSlots.some((slot) => slot.mediaType === "image"),
      hasVideoReference,
      durationSeconds: h3TimelineDurationForDraft(state.draft),
      videoLoras,
      t: uiText
    });
    element.className = `create-prompt-check ${result.valid ? "valid" : "warning"}`;
    element.dataset.uiTooltip = [result.summary, ...result.items.map(item => item.message)].join("\n");
    element.innerHTML = `${icon(result.valid ? "shield-check" : "alert-triangle")}<span>${uiText(result.valid ? "create.editor.checkPassed" : "create.editor.checkReview")}</span>`;
    renderIcons(element);
  }

  function extensionSourceKey(): string {
    if (deps.getPage() !== "create" || deps.getCreationMode() !== "video-extension") return "";
    const { draft, settings } = getState();
    return videoExtensionSourceInspectionKey(draft, settings);
  }

  function refreshExtensionSource(): void {
    const key = extensionSourceKey();
    if (key === extensionInspectionKey) return;
    extensionInspectionKey = key;
    const revision = ++extensionInspectionRevision;
    extensionSourceInspection = undefined;
    if (!key) return;
    const draft = structuredClone(getState().draft);
    void deps.context.application.inspectVideoExtensionSource(draft).catch((error: unknown) => ({
      route: isMiniMaxH3R2vModel(draft.modelId) ? "motion-context" as const : h3ContinuumModeForSource(draft),
      status: "invalid" as const,
      reason: error instanceof Error ? error.message : String(error)
    })).then((inspection) => {
      if (revision !== extensionInspectionRevision || extensionInspectionKey !== key || extensionSourceKey() !== key) return;
      extensionSourceInspection = inspection;
      syncVideoEnqueueUi();
    });
  }

  function createViewModelDependencies(): CreateViewModelDependencies {
    const origin = deps.getCreationMode();
    const modeUiState = activeCreationModeUiState();
    const promptRuntimeView = deps.promptRuntimeView(origin);
    const ownsActivePrompt = deps.promptOperationBelongsTo(origin);
    return {
      t: uiText,
      state: getState(),
      environmentScan: deps.getEnvironmentScan(),
      environmentScanning: deps.isEnvironmentScanning?.() ?? false,
      performanceMetrics: deps.getPerformanceMetrics(),
      workflowCapabilities: deps.workflowCapabilities,
      bundledWorkflows: deps.bundledWorkflows,
      promptEnhanceMode: modeUiState.promptEnhanceMode,
      h3PromptPreset: modeUiState.h3PromptPreset,
      promptEnhancing: promptRuntimeView.right.action === "cancel",
      promptStarting: deps.getPromptStarting(),
      promptReleasing: deps.getPromptReleasing(),
      promptRuntimeLoaded: deps.getPromptRuntimeLoaded(),
      promptProgress: ownsActivePrompt ? deps.getPromptProgress() : null,
      enqueueBusy,
      extensionSourceInspection: extensionSourceKey() === extensionInspectionKey ? extensionSourceInspection : undefined,
      promptRuntimeControlTitle: deps.promptRuntimeControlTitle,
      promptRuntimeControlIcon: deps.promptRuntimeControlIcon,
      promptRuntimeView
    };
  }

  function renderPage(): string {
    return deps.getCreationMode() === "image-edit"
      ? renderImageEditPage(buildImageEditPageViewModel(createViewModelDependencies()), createPageOptions)
      : renderCreatePage(buildVideoCreatePageViewModel(createViewModelDependencies()), createPageOptions);
  }

  function syncDraftSaveStatus(): void {
    const alert = deps.context.root.querySelector<HTMLElement>("[data-draft-save-error]");
    const imageMode = deps.getCreationMode() === "image-edit";
    if (alert) alert.hidden = !(imageMode ? imageDraftSaveFailed : draftSaveFailed);
    const retry = alert?.querySelector<HTMLButtonElement>("[data-retry-draft-save]");
    if (retry) retry.disabled = (imageMode ? imageDraftSaveInFlight : draftSaveInFlight) > 0;
  }

  function scheduleDraftSave(): void {
    window.clearTimeout(draftSaveTimer);
    draftSaveTimer = window.setTimeout(async () => {
      const revision = draftRevision;
      const state = getState();
      const draftToSave = state.draft;
      draftSaveInFlight += 1;
      syncDraftSaveStatus();
      try {
        await deps.context.application.saveDraft(draftToSave, {
          imageToVideoDraft: state.imageToVideoDraft,
          videoExtensionDraft: state.videoExtensionDraft
        });
        if (revision === draftRevision) { draftDirty = false; draftSaveFailed = false; }
      } catch {
        if (revision === draftRevision) draftSaveFailed = true;
      } finally {
        draftSaveInFlight -= 1;
        syncDraftSaveStatus();
      }
    }, 350);
  }

  function scheduleImageDraftSave(): void {
    window.clearTimeout(imageDraftSaveTimer);
    imageDraftSaveTimer = window.setTimeout(async () => {
      const revision = imageDraftRevision;
      const state = getState();
      const draftToSave = state.imageDraft;
      imageDraftSaveInFlight += 1;
      syncDraftSaveStatus();
      try {
        await deps.context.application.saveImageDraft(draftToSave);
        if (revision === imageDraftRevision) {
          imageDraftDirty = false;
          imageDraftSaveFailed = false;
        }
      } catch {
        if (revision === imageDraftRevision) imageDraftSaveFailed = true;
      } finally {
        imageDraftSaveInFlight -= 1;
        syncDraftSaveStatus();
      }
    }, 350);
  }

  async function ensureDraftWorkflowCapability(draft: Draft): Promise<void> {
    try {
      const workflowModelId = bundledWorkflowModelId(draft);
      const key = deps.bundledWorkflowKey(workflowModelId, draft.inputMode);
      const bundled = deps.bundledWorkflows[key] ??
        await deps.context.application.getBundledWorkflow(workflowModelId, draft.inputMode);
      if (bundled) {
        deps.bundledWorkflows[key] = bundled;
        if (!draft.workflowPath) draft.workflowPath = bundled.path;
        deps.workflowCapabilities[bundled.path] = {
          supportsEndImage: bundled.supportsEndImage,
          supportsVideoExtension: bundled.supportsVideoExtension
        };
      }
      if (draft.workflowPath && draft.workflowPath !== bundled?.path) {
        const capability = await deps.context.application.inspectWorkflow(draft.workflowPath, draft.modelId);
        if (bundled && capability.isBundled === true && !capability.supportsVideoExtension) {
          draft.workflowPath = bundled.path;
        }
        const currentState = getState();
        if (currentState.draft.workflowPath === draft.workflowPath && currentState.draft.modelId === draft.modelId) {
          deps.workflowCapabilities[draft.workflowPath] = capability;
        }
      }
    } catch (error) {
      await deps.context.application.reportRendererError(
        error instanceof Error ? error.message : String(error),
        { source: "draft-workflow-capability" }
      ).catch(() => undefined);
    }
  }

  async function saveDraftImmediately(draft: Draft): Promise<void> {
    window.clearTimeout(draftSaveTimer);
    draftRevision += 1;
    const revision = draftRevision;
    draftDirty = false;
    const preparedDraft = structuredClone(draft);
    draftSaveInFlight += 1;
    try {
      await ensureDraftWorkflowCapability(preparedDraft);
      if (revision !== draftRevision) return;
      const state = getState();
      activateCreationDraft(state, preparedDraft);
      await deps.context.application.saveDraft(state.draft, {
        imageToVideoDraft: state.imageToVideoDraft,
        videoExtensionDraft: state.videoExtensionDraft
      });
      if (revision === draftRevision) { draftDirty = false; draftSaveFailed = false; }
    } finally {
      draftSaveInFlight -= 1;
      syncDraftSaveStatus();
    }
  }

  function patchDraft(patch: Partial<Draft>): void {
    const state = getState();
    if ("h3ContinuumArtifactPath" in patch || "h3ContinuumArtifact" in patch) {
      extensionInspectionKey = "";
      extensionSourceInspection = undefined;
    }
    const sharedPatch = applyH3GuideFramePatch(state.draft, patch);
    const previousGuideSlots = ("h3GuideEditor" in sharedPatch || "modelId" in sharedPatch)
      ? state.draft.h3GuideEditor?.slots : undefined;
    activateCreationDraft(state, normalizeVideoDraft({ ...state.draft, ...sharedPatch }, previousGuideSlots));
    draftRevision += 1;
    draftDirty = true;
    scheduleDraftSave();
  }

  function patchDraftForMode(
    mode: Exclude<CreationMode, "image-edit">,
    update: (draft: Draft) => Partial<Draft>
  ): void {
    const inputMode = mode === "video-extension" ? "video" : "image";
    const nextDraft = patchCreationDraftForMode(
      getState(),
      inputMode,
      (draft) => normalizeVideoDraft({ ...draft, ...update(draft) }),
      deps.getCreationMode() === mode
    );
    if (!nextDraft) return;
    draftRevision += 1;
    draftDirty = true;
    scheduleDraftSave();
  }

  function patchImageDraft(patch: Partial<ImageEditDraft>): void {
    const state = getState();
    state.imageDraft = normalizeImageEditDraft({ ...state.imageDraft, ...patch });
    imageDraftRevision += 1;
    imageDraftDirty = true;
    scheduleImageDraftSave();
  }

  async function loadImageEditPreviews(): Promise<void> {
    const state = getState();
    const pictures = state.imageDraft.pictures;
    let dimensionsChanged = false;
    await Promise.all(pictures.map(async (picture) => {
      const safeId = typeof CSS !== "undefined" && typeof CSS.escape === "function"
        ? CSS.escape(picture.id)
        : picture.id.replace(/["\\]/gu, "\\$&");
      const image = document.querySelector<HTMLImageElement>(
        `[data-image-picture-preview="${safeId}"]`
      );
      if (!image || !picture.absolutePath) return;
      const previewPath = picture.markup?.renderedPath || imageReferenceInputPath(picture);
      const dataUrl = await deps.context.assets.readImage(previewPath).catch(() => null);
      if (!dataUrl || !image.isConnected) return;
      await new Promise<void>((resolve) => {
        image.addEventListener("load", () => {
          if (image.naturalWidth && image.naturalHeight) {
            const preview = image.closest<HTMLButtonElement>(".image-picture-preview");
            preview?.style.setProperty("--picture-ratio", `${image.naturalWidth} / ${image.naturalHeight}`);
            const current = getState().imageDraft.pictures.find((item) => item.id === picture.id);
            if (current && (current.width !== image.naturalWidth || current.height !== image.naturalHeight)) {
              const nextPictures = getState().imageDraft.pictures.map((item) =>
                item.id === picture.id
                  ? { ...item, width: image.naturalWidth, height: image.naturalHeight }
                  : item
              );
              const basePicture = nextPictures[0];
              patchImageDraft({
                pictures: nextPictures,
                targetResolution: normalizeImageTargetResolution(
                  getState().imageDraft.targetResolution,
                  basePicture?.width ?? 0,
                  basePicture?.height ?? 0,
                  getState().imageDraft.modelId
                )
              });
              dimensionsChanged = true;
            }
          }
          resolve();
        }, { once: true });
        image.addEventListener("error", () => resolve(), { once: true });
        image.src = dataUrl;
      });
    }));
    if (dimensionsChanged && deps.getPage() === "create" && deps.getCreationMode() === "image-edit") deps.render();
  }

  function randomSeedValue(): number {
    const values = new Uint32Array(2);
    crypto.getRandomValues(values);
    const high = (values[0] ?? 0) & 0x001fffff;
    return high * 0x100000000 + (values[1] ?? 0);
  }

  function sameImageCrop(
    left: ImageReference["crop"] | null | undefined,
    right: { x: number; y: number; width: number; height: number; sourceWidth: number; sourceHeight: number } | null
  ): boolean {
    if (!left || !right) return !left && !right;
    return left.x === right.x && left.y === right.y &&
      left.width === right.width && left.height === right.height &&
      left.sourceWidth === right.sourceWidth && left.sourceHeight === right.sourceHeight;
  }

  async function editImagePictureMarkup(
    pictureId: string,
    requestedMode: "annotation" | "mask" = "annotation"
  ): Promise<void> {
    const state = getState();
    const picture = state.imageDraft.pictures.find((item) => item.id === pictureId);
    if (!picture?.absolutePath) return;
    const maskMode = requestedMode === "mask" ||
      (requestedMode === "annotation" && imageModelCapabilityFor(state.imageDraft.modelId).requiresMask === true);
    try {
      const { openImageMarkupEditor } = await import("../../../image-markup-editor");
      const [sourceDataUrl, existingDocument] = await Promise.all([
        deps.context.assets.readImage(picture.absolutePath),
        (maskMode ? picture.mask?.documentPath : picture.markup?.documentPath)
          ? deps.context.assets.readImageMarkup((maskMode ? picture.mask?.documentPath : picture.markup?.documentPath)!)
          : Promise.resolve(null)
      ]);
      if (!sourceDataUrl) throw new Error(uiText("runtime.readOriginalImageFailed"));
      const result = await openImageMarkupEditor({
        pictureNumber: picture.pictureNumber,
        filename: picture.absolutePath,
        sourceDataUrl,
        existingDocument,
        existingCrop: picture.crop,
        mode: maskMode ? "mask" : "annotation",
        t: deps.context.t
      });
      if (!result) return;
      const cropChanged = !sameImageCrop(picture.crop, result.crop);
      let crop = picture.crop;
      if (cropChanged) {
        crop = result.crop
          ? (await deps.context.assets.saveImageCrop({
              pictureId: picture.id,
              sourcePath: picture.absolutePath,
              crop: result.crop,
              croppedPng: result.croppedPng,
              previousRevision: picture.crop?.revision
            })) ?? undefined
          : undefined;
      }
      const width = result.crop?.width ?? picture.crop?.sourceWidth ?? picture.width;
      const height = result.crop?.height ?? picture.crop?.sourceHeight ?? picture.height;
      if (maskMode) {
        const mask = result.objectCount > 0
          ? await deps.context.assets.saveImageMask({
              pictureId: picture.id,
              sourcePath: picture.absolutePath,
              document: result.document,
              maskPng: result.renderedPng,
              regionCount: result.objectCount,
              previousRevision: picture.mask?.revision
            })
          : undefined;
        patchImageDraft({
          pictures: getState().imageDraft.pictures.map((item) =>
            item.id === pictureId ? { ...item, crop, width, height, mask } : item
          )
        });
        deps.render();
        void loadImageEditPreviews();
        deps.context.notify(mask ? uiText("create.finish.maskSaved", { count: mask.regionCount }) : uiText("create.finish.maskCleared"));
        return;
      }
      const markup = result.objectCount > 0
        ? await deps.context.assets.saveImageMarkup({
            pictureId: picture.id,
            sourcePath: picture.absolutePath,
            document: result.document,
            renderedPng: result.renderedPng,
            summary: result.summary,
            objectCount: result.objectCount,
            previousRevision: picture.markup?.revision
          })
        : undefined;
      patchImageDraft({
        pictures: getState().imageDraft.pictures.map((item) =>
          item.id === pictureId ? { ...item, crop, width, height, markup } : item
        )
      });
      deps.render();
      void loadImageEditPreviews();
      deps.context.notify(markup
        ? uiText("runtime.markupSaved", { count: markup.objectCount })
        : uiText("runtime.markupCleared"));
    } catch (error) {
      deps.context.notify(error instanceof Error ? error.message : uiText("runtime.markupSaveFailed"), { kind: "error" });
    }
  }

  function addImageSlot(): void {
    const state = getState();
    const pictures = state.imageDraft.pictures;
    const capability = imageModelCapabilityFor(state.imageDraft.modelId);
    if (pictures.length >= capability.maxPictures) {
      deps.context.notify(uiText("runtime.maxPictureSlots", { name: capability.name, count: capability.maxPictures }), { kind: "warning" });
      return;
    }
    const pictureNumber = nextImagePictureNumber(state.imageDraft);
    const slot: ImageReference = {
      id: crypto.randomUUID(),
      pictureNumber,
      absolutePath: "",
      width: 0,
      height: 0,
      role: pictureNumber === 1 ? "base" : "auto"
    };
    patchImageDraft({
      pictures: [...pictures, slot].sort((left, right) => left.pictureNumber - right.pictureNumber),
      nextPictureNumber: pictureNumber + 1
    });
    deps.render();
  }

  function addImagePicture(path: string, replacePictureId?: string): void {
    if (!path) return;
    const state = getState();
    const pictures = state.imageDraft.pictures;
    const targetPicture = replacePictureId
      ? pictures.find((picture) => picture.id === replacePictureId)
      : pictures.find((picture) => !picture.absolutePath);
    if (targetPicture) {
      patchImageDraft({
        pictures: pictures.map((picture) =>
          picture.id === targetPicture.id
            ? { ...picture, absolutePath: path, width: 0, height: 0, crop: undefined, markup: undefined, mask: undefined }
            : picture
        )
      });
      deps.render();
      return;
    }
    const capability = imageModelCapabilityFor(state.imageDraft.modelId);
    if (pictures.length >= capability.maxPictures) {
      deps.context.notify(uiText("runtime.maxPictureReferences", { name: capability.name, count: capability.maxPictures }), { kind: "warning" });
      return;
    }
    const pictureNumber = nextImagePictureNumber(state.imageDraft);
    const picture: ImageReference = {
      id: crypto.randomUUID(),
      pictureNumber,
      absolutePath: path,
      width: 0,
      height: 0,
      role: pictureNumber === 1 ? "base" : "auto"
    };
    patchImageDraft({
      pictures: [...pictures, picture].sort((left, right) => left.pictureNumber - right.pictureNumber),
      nextPictureNumber: pictureNumber + 1
    });
    deps.render();
  }

  function updateH3ReferenceSlot(slotId: string, patch: Partial<H3ReferenceSlot>): void {
    const state = getState();
    patchDraft({
      h3ReferenceSlots: state.draft.h3ReferenceSlots.map((slot) =>
        slot.id === slotId
          ? {
              ...slot,
              ...patch,
              ...((patch.mediaType !== undefined && patch.mediaType !== slot.mediaType) ||
                (patch.mediaPath !== undefined && patch.mediaPath !== slot.mediaPath)
                ? { width: undefined, height: undefined }
                : {})
            }
          : slot
      )
    });
  }

  function bindH3ReferenceSlots(): void {
    deps.addPageCleanup(mountH3ReferencesController(deps.context, {
      getDraft: () => deps.context.getState()?.draft,
      patchDraft,
      syncEnqueueUi: syncVideoEnqueueUi,
      requestRender: deps.render,
      notify: (message) => deps.context.notify(message),
      lockedFirstVideo: Boolean(getState().draft.inputMode === "video" && isMiniMaxH3R2vModel(getState().draft.modelId))
    }));
  }

  async function selectDraftVideo(
    filename: string,
    source?: {
      assetId: string;
      versionId: string;
      duration: number;
      width: number;
      height: number;
      modelId?: string;
      h3LatentSaveMode?: H3LatentSaveMode;
      h3ContextLatentPath?: string;
      h3MotionContextAsset?: Draft["h3MotionContextAsset"];
      h3ContinuumArtifactPath?: string;
      h3ContinuumArtifact?: NativeAvContinuationArtifact;
      h3ContinuumMode?: Draft["h3ContinuumMode"];
      h3ContinuumSequence?: Draft["h3ContinuumSequence"];
      h3ContinuumReviewAction?: Draft["h3ContinuumReviewAction"];
      h3ContinuumRerollFromChunk?: Draft["h3ContinuumRerollFromChunk"];
      h3ContinuumTakeGroup?: Draft["h3ContinuumTakeGroup"];
      h3ContinuumTakeRevisionId?: Draft["h3ContinuumTakeRevisionId"];
      h3ContinuumTakeAction?: Draft["h3ContinuumTakeAction"];
      resolution?: number;
      resetSeed?: boolean;
      resetPrompt?: boolean;
    },
    renderAfterSave = true
  ): Promise<void> {
    const state = getState();
    // History can carry both H3 auxiliary inputs without explicitly storing a
    // model choice in older records. Infer the model from the input contract so
    // the visible Extend panel and the eventual queue task stay aligned.
    const sourceModelId = source?.modelId ?? (
      source?.h3ContinuumMode === "managed" || source?.h3ContinuumSequence ||
      source?.h3ContinuumArtifact || source?.h3ContinuumArtifactPath
        ? "minimax_h3_continuum"
        : source?.h3ContextLatentPath
          || source?.h3MotionContextAsset
          ? "minimax_h3_ref2va"
          : undefined
    );
    const candidateModelId = sourceModelId ?? state.draft.modelId;
    const selectedModelId = isMiniMaxH3R2vModel(candidateModelId) &&
      modelCatalog.get(candidateModelId)?.definition.capabilities?.supportsVideoExtension === false
      ? "minimax_h3_ref2va"
      : candidateModelId;
    const preserveMotionContextDraft = state.draft.inputMode === "video" && isMiniMaxH3R2vModel(state.draft.modelId);
    let selectedWorkflowPath = state.draft.workflowPath;
    if (sourceModelId || selectedModelId !== state.draft.modelId) {
      const workflowModelId = bundledWorkflowModelId({
        modelId: selectedModelId,
        videoLoras: []
      });
      const key = deps.bundledWorkflowKey(workflowModelId, "video");
      const bundled = deps.bundledWorkflows[key] ??
        await deps.context.application.getBundledWorkflow(workflowModelId, "video");
      if (bundled) {
        deps.bundledWorkflows[key] = bundled;
        deps.workflowCapabilities[bundled.path] = {
          supportsEndImage: bundled.supportsEndImage,
          supportsVideoExtension: bundled.supportsVideoExtension
        };
        selectedWorkflowPath = bundled.path;
      }
    }
    const draft: Draft = {
      ...state.draft,
      inputMode: "video",
      modelId: selectedModelId,
      startImagePath: "",
      endImagePath: "",
      endImageWidth: 0,
      endImageHeight: 0,
      sourceVideoPath: filename,
      sourceVideoDuration: source?.duration ?? 0,
      trimStartSeconds: 0,
      trimEndSeconds: source?.duration ?? 0,
      sourceAssetId: source?.assetId,
      sourceVersionId: source?.versionId,
      longVideoRunSource: undefined,
      h3LatentSaveMode: source?.h3LatentSaveMode,
      h3ContextLatentPath: source?.h3ContextLatentPath,
      h3MotionContextAsset: source?.h3MotionContextAsset
        ? structuredClone(source.h3MotionContextAsset)
        : undefined,
      h3ContinuumArtifactPath: source?.h3ContinuumArtifactPath,
      h3ContinuumArtifact: source?.h3ContinuumArtifact
        ? structuredClone(source.h3ContinuumArtifact)
        : undefined,
      h3ContinuumMode: source?.h3ContinuumMode,
      h3ContinuumSequence: source?.h3ContinuumSequence
        ? structuredClone(source.h3ContinuumSequence)
        : undefined,
      h3ContinuumReviewAction: source?.h3ContinuumReviewAction,
      h3ContinuumRerollFromChunk: source?.h3ContinuumRerollFromChunk,
      h3ContinuumTakeGroup: source?.h3ContinuumTakeGroup,
      h3ContinuumTakeRevisionId: source?.h3ContinuumTakeRevisionId,
      h3ContinuumTakeAction: source?.h3ContinuumTakeAction,
      sourceWidth: source?.width ?? 0,
      sourceHeight: source?.height ?? 0,
      videoLoras: sourceModelId ? [] : state.draft.videoLoras,
      workflowPath: selectedWorkflowPath,
      ratio: "source",
      h3ReferenceSlots: isMiniMaxH3R2vModel(selectedModelId)
        ? ensureMotionContextSourceSlot(preserveMotionContextDraft ? state.draft.h3ReferenceSlots : [], filename)
        : [],
      ...(source?.resetPrompt
        ? {
            extensionPromptVersions: [{
              id: crypto.randomUUID(),
              label: state.draft.extensionPromptVersions?.[0]?.label ?? state.draft.promptVersions[0]?.label ?? "原始",
              text: source.h3ContinuumReviewAction === "Regenerate Current"
                ? source.h3ContinuumSequence?.chunks.at(-1)?.prompt.finalPrompt ?? ""
                : "",
              createdAt: new Date().toISOString()
            }],
            extensionActivePromptVersion: 0
          }
        : {}),
      ...(source?.resolution != null
        ? {
            resolution: nearestSupportedVideoResolution(
              source.resolution,
              modelCatalog.get(selectedModelId)?.definition.capabilities?.resolutions ??
                modelCatalog.get(state.settings.defaultExtensionModel)?.definition.capabilities?.resolutions ??
                H3_BASE_RESOLUTIONS,
              state.draft.resolution,
              modelCatalog.get(selectedModelId)?.definition.capabilities?.customResolution
            ) as Draft["resolution"]
          }
        : {}),
      ...(source?.resetSeed ? { seed: null } : {})
    };
    if (isMiniMaxH3ContinuumModel(draft.modelId)) {
      draft.h3ContinuumMode = h3ContinuumModeForSource(draft);
      if (draft.h3ContinuumMode === "bootstrap") {
        const previousPath = draft.workflowPath;
        draft.workflowPath = h3ContinuumWorkflowPathForInput(previousPath);
        if (deps.workflowCapabilities[previousPath]) {
          deps.workflowCapabilities[draft.workflowPath] = deps.workflowCapabilities[previousPath]!;
        }
      }
    }
    await saveDraftImmediately(draft);
    if (renderAfterSave) deps.render();
  }

  function setEnqueueBusyUi(busy: boolean): void {
    const button = document.querySelector<HTMLButtonElement>(
      deps.getCreationMode() === "image-edit" ? "#enqueue-image-edit" : "#enqueue"
    );
    if (!button) return;
    button.disabled = busy;
    button.classList.toggle("busy", busy);
    button.setAttribute("aria-busy", String(busy));
    const buttonIcon = button.querySelector<HTMLElement>(".enqueue-spinner");
    if (buttonIcon) {
      buttonIcon.outerHTML = icon(busy ? "refresh-cw" : "list-plus", "enqueue-spinner");
      renderIcons(button);
    }
    const label = button.querySelector<HTMLElement>("[data-enqueue-label]");
    if (label) label.textContent = busy ? uiText("runtime.enqueueing") : uiText("runtime.enqueue");
  }

  function applyPiH3StepFallback(): void {
    const draft = getState().draft;
    if (draft.modelId !== PI_H3_MODEL_ID) return;
    const steps = piH3StepFallback(deps.getEnvironmentScan(), draft.steps, isLongVideoDraftActive(draft));
    if (steps !== undefined) patchDraft({ steps });
  }

  function refreshVideoControls(): void {
    const root = deps.context.root;
    if (deps.getPage() !== "create" || deps.getCreationMode() === "image-edit") return;
    applyPiH3StepFallback();
    const viewModel = buildVideoCreatePageViewModel(createViewModelDependencies());
    if (getState().draft.resolution !== viewModel.selectedResolution) patchDraft({ resolution: viewModel.selectedResolution });
    const template = document.createElement("template"); template.innerHTML = renderPage();
    for (const selector of ["#resolution", "#steps", "#spectrum-mode", "#video-lora-to-add"]) {
      const current = root.querySelector<HTMLSelectElement>(selector), next = template.content.querySelector<HTMLSelectElement>(selector);
      if (!current || !next) continue;
      if (current.innerHTML !== next.innerHTML) current.innerHTML = next.innerHTML;
      current.disabled = next.disabled; current.value = next.value;
      if (next.hasAttribute("title")) current.title = next.title;
      else current.removeAttribute("title");
    }
    const currentPanel = root.querySelector<HTMLElement>("[data-custom-resolution-panel]");
    const nextPanel = template.content.querySelector<HTMLElement>("[data-custom-resolution-panel]");
    if (currentPanel && nextPanel) { currentPanel.dataset.range = nextPanel.dataset.range; currentPanel.toggleAttribute("data-continuous", nextPanel.hasAttribute("data-continuous")); }
    const segment = root.querySelector(".create-resolution-segment");
    const values = (scope: ParentNode) => [...scope.querySelectorAll<HTMLElement>("[data-video-resolution]")].map(button => button.dataset.videoResolution).join();
    if (segment && values(root) !== values(template.content)) {
      segment.querySelectorAll("[data-video-resolution]").forEach(button => button.remove());
      for (const button of template.content.querySelectorAll("[data-video-resolution]")) segment.insertBefore(button, segment.querySelector("[data-custom-resolution]"));
    }
    const list = root.querySelector<HTMLElement>(".create-lora-list"), nextList = template.content.querySelector<HTMLElement>(".create-lora-list");
    const ids = (scope: ParentNode) => [...scope.querySelectorAll<HTMLElement>("[data-video-lora-id]")].map(row => row.dataset.videoLoraId).join();
    if (list && nextList) { if (ids(list) !== ids(nextList)) list.innerHTML = nextList.innerHTML; list.hidden = nextList.hidden; }
    for (const selector of [".create-lora-heading > span", ".create-workflow-row code", "[data-output-dimensions]", "[data-steps-help] .field-info-tip", ".settings-spectrum .field-info-tip"]) {
      const current = root.querySelector(selector), next = template.content.querySelector(selector);
      if (current && next) { if (current.textContent !== next.textContent) current.textContent = next.textContent; if (next.hasAttribute("title")) current.setAttribute("title", next.getAttribute("title")!); }
    }
    for (const selector of ["[data-steps-help] .field-info", ".settings-spectrum .field-info"]) {
      const current = root.querySelector(selector), next = template.content.querySelector(selector);
      if (current && next) current.setAttribute("aria-label", next.getAttribute("aria-label") ?? "");
    }
    root.querySelector(".create-lora-issues")?.remove();
    const issues = template.content.querySelector(".create-lora-issues"); if (issues) root.querySelector(".create-lora-card")?.append(issues);
    renderIcons(root); root.dispatchEvent(new Event("create-controls-updated"));
    syncVideoEnqueueUi();
  }

  function syncVideoEnqueueUi(): void {
    refreshExtensionSource();
    const button = document.querySelector<HTMLButtonElement>("#enqueue");
    if (!button) return;
    const viewModel = buildVideoCreatePageViewModel(createViewModelDependencies());
    const durationFrames = document.querySelector<HTMLOutputElement>("#duration-frames");
    if (durationFrames) durationFrames.value = uiText("create.videoSettings.durationFrames", { count: viewModel.interpolationGeneratedFrames });
    const durationWarning = document.querySelector<HTMLElement>("[data-h3-duration-warning]");
    if (durationWarning) {
      durationWarning.hidden = !viewModel.h3LongDurationWarning;
      if (durationWarning.hidden) {
        durationWarning.classList.remove("is-open");
        durationWarning.setAttribute("aria-expanded", "false");
      }
    }
    const status = document.querySelector<HTMLElement>("[data-continuum-source-status]");
    if (status) {
      status.dataset.tone = viewModel.continuumFileStatus.tone;
      const glyph = viewModel.continuumFileStatus.tone === "success" ? "circle-check" : viewModel.continuumFileStatus.tone === "error" ? "circle-alert" : "info";
      const statusIcon = status.querySelector<HTMLElement>("[data-continuum-status-icon]");
      if (statusIcon && statusIcon.dataset.statusIcon !== glyph) { statusIcon.dataset.statusIcon = glyph; statusIcon.innerHTML = icon(glyph); renderIcons(statusIcon); }
      const label = status.querySelector("[data-continuum-status-label]");
      const detail = status.querySelector("[data-continuum-progress]");
      if (label) label.textContent = viewModel.continuumFileStatus.label;
      if (detail) detail.textContent = viewModel.continuumDependencyProgress;
    }
    const routeLabel = document.querySelector("[data-continuum-route]");
    if (routeLabel) routeLabel.textContent = viewModel.continuumDependencyRoute;
    const dependencyStatusLabel = (statusValue: typeof viewModel.continuumDependencyFiles[number]["status"]): string => {
      if (statusValue === "available") return uiText("create.continuumArtifact.dependencyAvailable");
      if (statusValue === "checking") return uiText("create.continuumArtifact.dependencyChecking");
      if (statusValue === "not-created") return uiText("create.continuumArtifact.dependencyNotCreated");
      return uiText("create.continuumArtifact.dependencyMissing");
    };
    for (const file of viewModel.continuumDependencyFiles) {
      const key = `${file.kind}:${file.chunkIndex ?? ""}`;
      const row = Array.from(document.querySelectorAll<HTMLElement>("[data-continuum-dependency-file]"))
        .find((candidate) => candidate.dataset.continuumDependencyFile === key);
      if (!row) continue;
      row.dataset.continuumFileStatus = file.status;
      const filename = row.querySelector<HTMLElement>("[data-continuum-file-name]");
      if (filename) {
        filename.textContent = file.filename;
        filename.title = file.location || file.filename;
      }
      const location = row.querySelector<HTMLElement>("[data-continuum-file-location]");
      if (location) {
        location.textContent = file.location;
        location.title = file.location;
        location.hidden = !file.location;
      }
      const fileStatus = row.querySelector<HTMLElement>("[data-continuum-file-status-label]");
      if (fileStatus) fileStatus.textContent = dependencyStatusLabel(file.status);
    }
    const motionStatus = document.querySelector<HTMLElement>("[data-motion-context-status]");
    if (motionStatus) {
      motionStatus.hidden = !viewModel.motionContextLatentReady || viewModel.motionContextStatusTone === "success";
      motionStatus.dataset.tone = viewModel.motionContextStatusTone;
      const label = motionStatus.querySelector("strong");
      const detail = motionStatus.querySelector("span");
      if (label) label.textContent = viewModel.motionContextStatusLabel;
      if (detail) detail.textContent = viewModel.motionContextStatusDetail;
    }
    const preview = document.querySelector<HTMLSelectElement>("#generation-mode")?.value === "preview";
    const { draft, settings } = getState();
    const longVideoModel = draft.inputMode === "image" ? draft.modelId : draft.longVideoRunSource?.profile.h3?.modelId;
    const longVideoSteps = draft.longVideoRunSource?.profile.steps ?? draft.steps;
    const reason = preview ? longVideoBlockReason(draft, settings) ??
      longVideoDependencyBlockReason(deps.getEnvironmentScan(), settings, longVideoModel, longVideoUsesTimedGuides(draft), longVideoSteps) ?? "" : viewModel.enqueueBlockReason;
    const summary = document.querySelector<HTMLElement>("[data-submit-summary]");
    if (summary) {
      summary.hidden = Boolean(reason);
summary.textContent = `${viewModel.outputWidth} × ${viewModel.outputHeight} · ${(preview ? getState().draft.longVideoScript?.layout.requestedSeconds ?? viewModel.draft.duration : viewModel.draft.duration).toFixed(1)}s · ${viewModel.isMiniMaxH3 ? 24 * viewModel.interpolationMultiplier : viewModel.draft.fps} FPS`;
    }
    button.dataset.enqueueBlockReason = reason;
    button.disabled = Boolean(reason) || enqueueBusy;
    button.title = reason || button.dataset.enqueueReadyTitle || uiText("runtime.enqueue");
    const tokenEstimate = document.querySelector<HTMLElement>("[data-h3-token-estimate]");
    if (tokenEstimate) {
      tokenEstimate.hidden = preview;
      tokenEstimate.textContent = viewModel.h3TokenEstimate == null ? "" : `${Math.trunc(viewModel.h3TokenEstimate)} tokens`;
    }
    const feedback = document.querySelector<HTMLElement>("[data-enqueue-feedback]");
    if (feedback) {
      feedback.hidden = !reason;
      feedback.classList.toggle("pending", Boolean(viewModel.enqueuePending));
      feedback.classList.toggle("error", !viewModel.enqueuePending);
      const message = feedback.querySelector<HTMLElement>("span");
      if (message) message.textContent = reason;
    }
  }

  function syncImageEditEnqueueUi(): void {
    const state = getState();
    const draft = state.imageDraft;
    const summary = deps.context.root.querySelector("[data-image-submit-summary]");
    if (summary) summary.textContent = imageOutputSummary(draft, uiText, modelCatalog.localized(draft.modelId, state.settings.uiLocale)?.name);
    const tokenEstimate = document.querySelector<HTMLElement>("[data-image-token-estimate]");
    if (tokenEstimate) tokenEstimate.textContent = `${estimatePromptTextTokens(draft.promptVersions[draft.activePromptVersion]?.text ?? "")} tokens`;
    const imageProfile = deps.getEnvironmentScan()?.modelProfiles.find((profile) => profile.id === draft.modelId);
    const pending = Boolean(deps.isEnvironmentScanning?.() && !deps.getEnvironmentScan());
    const reason = pending ? uiText(uiKeys.create.finish.scanning) : imageEditEnqueueBlockReason(draft, imageProfile, uiText);
    const button = document.querySelector<HTMLButtonElement>("#enqueue-image-edit");
    if (button) {
      button.disabled = Boolean(reason) || enqueueBusy;
      button.title = reason || uiText("runtime.imageEnqueue");
      button.dataset.enqueueBlockReason = reason;
    }
    const feedback = document.querySelector<HTMLElement>("[data-enqueue-feedback]");
    if (feedback) {
      feedback.hidden = !reason;
      feedback.classList.toggle("pending", pending);
      feedback.classList.toggle("error", !pending);
      const message = feedback.querySelector<HTMLElement>("span");
      if (message) message.textContent = reason;
    }
  }

  function bind(): void {
    if (deps.getCreationMode() !== "image-edit") applyPiH3StepFallback();
    syncDraftSaveStatus();
    const retry = deps.context.root.querySelector<HTMLButtonElement>("[data-retry-draft-save]");
    if (retry) retry.onclick = () => deps.getCreationMode() === "image-edit" ? scheduleImageDraftSave() : scheduleDraftSave();
    refreshExtensionSource();
    deps.addPageCleanup(mountCreateAssembly(deps.context, {
      clipboard: {
        addImagePicture,
        updateH3ReferenceSlot,
        patchDraft
      },
      context: deps.context,
      setCreationMode: deps.setCreationMode,
      getEnvironmentScan: deps.getEnvironmentScan,
      bundledWorkflows: deps.bundledWorkflows,
      workflowCapabilities: deps.workflowCapabilities,
      bundledWorkflowKey: deps.bundledWorkflowKey,
      setRendererState: deps.setRendererState,
      patchDraft,
      patchDraftForMode,
      patchImageDraft,
      syncEnqueueUi: syncVideoEnqueueUi,
      refreshVideoControls,
      enableSpectrumByDefaultIfAvailable,
      selectDraftVideo: (filename) => selectDraftVideo(filename),
      formatTrimTime,
      imageEdit: {
        addImageSlot,
        addImagePicture,
        editImagePictureMarkup,
        imageFileIsSupported,
        imageReferenceRoleLabel: (role) => imagePromptPackForTarget(getState().settings.uiLocale, getState().imageDraft.modelId).referenceRoleLabels[role],
        imageReferenceRolePromptLabel: (role) => imageReferenceRolePromptLabels[role],
        resizePromptInput,
        updateImagePromptWordCounter: text => updateImagePromptWordCounter(text, h3PromptPackFor(getState().settings.uiLocale).ui),
        syncEnqueueUi: syncImageEditEnqueueUi,
        getPromptEnhanceMode: () => activeCreationModeUiState().promptEnhanceMode === "faithful" ? "faithful" : "detail-enhance",
        setPromptEnhanceMode: (mode) => {
          activeCreationModeUiState().promptEnhanceMode = mode === "faithful" ? "faithful" : "sulphur-native";
        },
        isPromptEnhancing: () => deps.promptOperationBelongsTo("image-edit"),
        setPromptEnhancing: deps.setPromptEnhancing,
        setPromptRuntimeLoaded: deps.setPromptRuntimeLoaded,
        clearPromptVersion: () => clearPromptVersionForScope("image"),
        undoPromptEdit: () => undoPromptEdit("image"),
        redoPromptEdit: () => redoPromptEdit("image"),
        invalidatePromptEditHistory: () => invalidatePromptEditHistory("image"),
        togglePromptModel: deps.togglePromptModel,
        randomSeedValue,
        isEnqueueBusy: () => enqueueBusy,
        setEnqueueBusy: (value) => {
          enqueueBusy = value;
          deps.setEnqueueBusy(value);
        },
        setEnqueueBusyUi,
        requestClearDraftConfirmation: () => clearDraftWithUndo("image-edit")
      },
      createPrompt: {
        h3ReferenceRoleLabels: h3PromptPackFor(getState().settings.uiLocale).referenceRoleLabels,
        h3ReferenceRolePromptLabels,
        getPromptEnhanceMode: () => activeCreationModeUiState().promptEnhanceMode,
        setPromptEnhanceMode: (mode) => {
          activeCreationModeUiState().promptEnhanceMode = mode;
        },
        getH3PromptPreset: () => activeCreationModeUiState().h3PromptPreset,
        setH3PromptPreset: (preset) => {
          activeCreationModeUiState().h3PromptPreset = preset;
        },
        isPromptEnhancing: () => deps.promptOperationBelongsTo(deps.getCreationMode()),
        setPromptEnhancing: deps.setPromptEnhancing,
        setPromptRuntimeLoaded: deps.setPromptRuntimeLoaded,
        clearPromptVersion: () => clearPromptVersionForScope("video"),
        undoPromptEdit: () => undoPromptEdit("video"),
        redoPromptEdit: () => redoPromptEdit("video"),
        invalidatePromptEditHistory: () => invalidatePromptEditHistory("video"),
        togglePromptModel: deps.togglePromptModel,
        syncPromptEnqueueUi: (_promptText) => syncVideoEnqueueUi(),
        updateH3PromptCheck
      },
      isEnqueueBusy: () => enqueueBusy,
      setEnqueueBusy: (value) => {
        enqueueBusy = value;
        deps.setEnqueueBusy(value);
      },
      setEnqueueBusyUi,
      requestClearDraftConfirmation: () => clearDraftWithUndo(deps.getCreationMode())
    }));

    if (deps.getCreationMode() === "image-edit") {
      void loadImageEditPreviews();
      return;
    }
    const state = getState();
    void loadImagePreview(deps.context, state.draft.startImagePath, "start-preview", patchDraft);
    const endImagePath = state.draft.endImagePath;
    void loadImagePreview(
      deps.context,
      endImagePath,
      "end-preview",
      patchDraft,
      ({ width, height }) => {
        const currentState = deps.context.getState();
        const currentDraft = currentState?.draft;
        if (!currentDraft || currentDraft.endImagePath !== endImagePath ||
          (currentDraft.endImageWidth === width && currentDraft.endImageHeight === height)) return undefined;
        return { endImageWidth: width, endImageHeight: height };
      }
    );
    if (isMiniMaxH3R2vModel(state.draft.modelId)) {
      bindH3ReferenceSlots();
      for (const slot of state.draft.h3ReferenceSlots) {
        if (slot.mediaType !== "image") continue;
        const slotId = slot.id;
        const slotPath = slot.mediaPath;
        void loadImagePreview(
          deps.context,
          slotPath,
          `h3-slot-preview-${slotId}`,
          patchDraft,
          ({ width, height }) => {
            const currentDraft = deps.context.getState()?.draft;
            const currentSlot = currentDraft?.h3ReferenceSlots.find((item) => item.id === slotId);
            if (!currentDraft || !currentSlot || currentSlot.mediaType !== "image" ||
              currentSlot.mediaPath !== slotPath ||
              (currentSlot.width === width && currentSlot.height === height)) return undefined;
            return {
              h3ReferenceSlots: currentDraft.h3ReferenceSlots.map((item) =>
                item.id === slotId ? { ...item, width, height } : item
              )
            };
          }
        );
      }
    }
  }

  function clearDraft(mode: CreationMode): void {
    if (mode === "image-edit") patchImageDraft(createClearedImageDraft(getState().imageDraft));
    else patchDraftForMode(mode, (draft) => createClearedDraft(draft));
  }

  function clearDraftWithUndo(mode: CreationMode): void {
    const state = getState();
    const before = structuredClone(mode === "image-edit" ? state.imageDraft :
      creationDraftForMode(state, mode === "video-extension" ? "video" : "image") ?? state.draft);
    const signature = (value: Draft | ImageEditDraft) => JSON.stringify({ ...value, promptVersions: value.promptVersions.map(version => version.text), ...("extensionPromptVersions" in value ? { extensionPromptVersions: value.extensionPromptVersions?.map(version => version.text) } : {}) });
    const cleared = mode === "image-edit" ? createClearedImageDraft(before as ImageEditDraft) : createClearedDraft(before as Draft);
    if (mode !== "image-edit" && (before as Draft).longVideoEditor?.active) {
      const editor = (before as Draft).longVideoEditor!;
      (cleared as Draft).longVideoEditor = { ...editor, confirmed: false };
    }
    if (signature(before) === signature(cleared)) return;
    if (mode === "image-edit") patchImageDraft(cleared as ImageEditDraft);
    else patchDraftForMode(mode, () => cleared as Draft);
    const after = mode === "image-edit" ? state.imageDraft : creationDraftForMode(state, mode === "video-extension" ? "video" : "image") ?? state.draft;
    deps.context.requestRender();
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    deps.context.notify(uiText("create.editor.cleared"), {
      key: `clear-draft:${mode}:${++clearUndoSequence}`, kind: "info", durationMs: 6000, renderPage: false,
      actions: [{ id: "undo-clear-draft", label: uiText("create.editor.undo"), run: () => {
        if (mode === "image-edit") patchImageDraft(structuredClone(before) as ImageEditDraft);
        else {
          const current = getState();
          if (deps.getCreationMode() === mode) activateCreationDraft(current, before as Draft);
          else snapshotCreationDraft(current, before as Draft);
          draftRevision += 1;
          draftDirty = true;
          scheduleDraftSave();
        }
        deps.context.requestRender();
      } }]
    });
  }

  function enableSpectrumByDefaultIfAvailable(mode?: Exclude<CreationMode, "image-edit">): void {
    const spectrumNode = deps.getEnvironmentScan()?.customNodes.find((node) => node.id === "spectrum-minimax-h3");
    const draft = mode
      ? creationDraftForMode(getState(), mode === "video-extension" ? "video" : "image")
      : getState().draft;
    if (!draft || !shouldEnableSpectrumByDefault(draft, spectrumNode)) return;
    if (mode) patchDraftForMode(mode, () => ({ spectrumMode: "balanced" }));
    else patchDraft({ spectrumMode: "balanced" });
  }

  return {
    renderPage,
    bind,
    patchDraft,
    patchDraftForMode,
    patchImageDraft,
    clearDraft,
    saveDraftImmediately,
    selectDraftVideo,
    enableSpectrumByDefaultIfAvailable,
    getDraftDirty: () => draftDirty,
    getDraftSaveInFlight: () => draftSaveInFlight,
    getImageDraftDirty: () => imageDraftDirty,
    getImageDraftSaveInFlight: () => imageDraftSaveInFlight
  };
}
