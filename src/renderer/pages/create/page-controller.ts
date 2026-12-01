import type {
  AppState,
  BundledWorkflow,
  Draft,
  EnvironmentScanResult,
  H3PromptPreset,
  ImageEditDraft,
  ImagePromptPreset,
  PromptEnhanceMode,
  VideoLoraSelection,
  WorkflowCapabilities
} from "../../../types";
import type { CreationMode, RendererCleanup, RendererContext } from "../../contracts";
import { bundledWorkflowModelId, isH3TurboEnabled, videoLoraMaxStrength, videoLoraMinStrength, videoLoraSelection, videoLoraCompatibleWithDraft, videoLorasAfterAdding, BUILTIN_VIDEO_LORAS, detectedVideoLoraFilename } from "../../../core/video-loras";
import { continuumV38MaxDurationSeconds, generationSafetyForTask, h3ContinuumModeForSource, isMiniMaxH3ContinuumModel, isMiniMaxH3Fl2vaModel, isMiniMaxH3Model, isMiniMaxH3Q3GgufModel, isMiniMaxH3R2vModel, motionContextMaxDurationSeconds, normalizeH3Steps } from "../../../core/workflow";
import { ensureMotionContextSourceSlot, h3ReferenceSlotCounts } from "../../../core/h3-reference";
import { extensionSafetyForDraft, modelSupportsCreateInputMode, newH3ReferenceSlot } from "./helpers";
import { mountCreatePromptController, type CreatePromptControllerOptions } from "./prompt-controller";
import { mountImageEditController, type ImageEditControllerOptions } from "./image-edit-controller";
import { mountImageToVideoController } from "./image-to-video-controller";
import { mountVideoExtensionController } from "./video-extension-controller";
import { uiKeys } from "../../../core/i18n-keys";
import { paintRangeFill } from "../../shared/ui/runtime";
import { creationDraftForMode } from "../../../core/creation-drafts";
import {
  h3LatentSaveModeFor,
  h3SaveJointAvForLatentSaveMode
} from "../../../core/h3-latent-save";
import { resolutionAfterJointAvPreference } from "./view-model";
import { mountLoraMenu } from "./lora-menu";
import { mountSortable, moveListItem } from "../../shared/ui/sortable";
import { isLongVideoPreview, mountGenerationMode } from "./generation-mode";
import { PI_H3_MODEL_ID } from "../../../core/catalog/models/minimax_h3_pi/definition";
import { longVideoBlockReason } from "../../../core/long-video/capability";
import { mountResolutionControl } from "./resolution-control";

let creationModeTransitionRevision = 0;
let modelSelectionRevision = 0;

export function videoSettingChangeRequiresRender(id: string): boolean {
  return false;
}

export interface CreatePageControllerOptions {
  context: RendererContext;
  setCreationMode(mode: CreationMode): void;
  getEnvironmentScan(): EnvironmentScanResult | null;
  bundledWorkflows: Record<string, BundledWorkflow>;
  workflowCapabilities: Record<string, WorkflowCapabilities>;
  bundledWorkflowKey(modelId: string, inputMode: Draft["inputMode"]): string;
  setRendererState(nextState: AppState): void;
  patchDraft(patch: Partial<Draft>): void;
  patchDraftForMode(
    mode: Exclude<CreationMode, "image-edit">,
    update: (draft: Draft) => Partial<Draft>
  ): void;
  patchImageDraft(patch: Partial<ImageEditDraft>): void;
  syncEnqueueUi(): void;
  refreshVideoControls?(): void;
  enableSpectrumByDefaultIfAvailable(mode?: Exclude<CreationMode, "image-edit">): void;
  selectDraftVideo(filename: string): Promise<void>;
  formatTrimTime(seconds: number): string;
  imageEdit: Omit<ImageEditControllerOptions, "setState" | "patchImageDraft" | "resizePromptInput" | "updateImagePromptWordCounter" | "setPromptEnhanceMode" | "setPromptEnhancing" | "setPromptRuntimeLoaded" | "togglePromptModel" | "isEnqueueBusy" | "setEnqueueBusy" | "setEnqueueBusyUi"> & {
    resizePromptInput(input: HTMLTextAreaElement): void;
    updateImagePromptWordCounter(text: string): void;
    getPromptEnhanceMode(): ImagePromptPreset;
    setPromptEnhanceMode(mode: ImagePromptPreset): void;
    setPromptEnhancing(value: boolean): void;
    setPromptRuntimeLoaded(value: boolean): void;
    clearPromptVersion(): void;
    undoPromptEdit(): boolean;
    redoPromptEdit(): boolean;
    invalidatePromptEditHistory(): void;
    togglePromptModel(): Promise<void>;
    isEnqueueBusy(): boolean;
    setEnqueueBusy(value: boolean): void;
    setEnqueueBusyUi(busy: boolean): void;
  };
  createPrompt: Omit<CreatePromptControllerOptions, "context" | "patchDraft" | "patchDraftForMode" | "setWorkflowCapability" | "syncPromptEnqueueUi" | "updateH3PromptCheck" | "isPromptEnhancing" | "setPromptEnhancing" | "setPromptRuntimeLoaded" | "togglePromptModel" | "getPromptEnhanceMode" | "setPromptEnhanceMode" | "getH3PromptPreset" | "setH3PromptPreset"> & {
    syncPromptEnqueueUi(promptText: string): void;
    updateH3PromptCheck(
      promptText: string,
      hasEndImage: boolean,
      mode?: import("../../../types").H3PromptMode,
      hasVideoReference?: boolean,
      videoLoras?: readonly VideoLoraSelection[]
    ): void;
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
  };
  isEnqueueBusy(): boolean;
  setEnqueueBusy(value: boolean): void;
  setEnqueueBusyUi(busy: boolean): void;
  requestClearDraftConfirmation(): void;
}

export function mountCreatePageController(
  options: CreatePageControllerOptions
): RendererCleanup {
  const events = new AbortController();
  const signal = events.signal;
  const root = options.context.root;
  const getState = () => options.context.getState();
  const t = options.context.t;

  root.querySelectorAll<HTMLElement>("[data-tooltip-toggle]").forEach((toggle) => {
    toggle.addEventListener("click", () => {
      const open = toggle.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", String(open));
    }, { signal });
    toggle.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      const open = toggle.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", String(open));
    }, { signal });
  });

  root.querySelectorAll<HTMLElement>("[data-input-mode]").forEach((button) => {
    button.addEventListener("click", async () => {
      const transitionRevision = ++creationModeTransitionRevision;
      const requestedMode = button.dataset.inputMode;
      if (requestedMode === "image-edit") {
        options.setCreationMode("image-edit");
        options.context.requestRender();
        return;
      }
      const state = getState();
      if (!state) return;
      const inputMode = requestedMode === "video" ? "video" : "image";
      const storedDraft = creationDraftForMode(state, inputMode);
      if (storedDraft) {
        const workflowModelId = bundledWorkflowModelId(storedDraft);
        const key = options.bundledWorkflowKey(workflowModelId, inputMode);
        const bundled = options.bundledWorkflows[key] ??
          await options.context.application.getBundledWorkflow(workflowModelId, inputMode);
        if (bundled) {
          options.bundledWorkflows[key] = bundled;
          options.workflowCapabilities[bundled.path] = {
            supportsEndImage: bundled.supportsEndImage,
            supportsVideoExtension: bundled.supportsVideoExtension
          };
        }
        if (storedDraft.workflowPath && storedDraft.workflowPath !== bundled?.path) {
          options.workflowCapabilities[storedDraft.workflowPath] =
            await options.context.application.inspectWorkflow(
              storedDraft.workflowPath,
              storedDraft.modelId
            );
        }
        if (transitionRevision !== creationModeTransitionRevision) return;
        options.setCreationMode(inputMode === "video" ? "video-extension" : "image-to-video");
        const storedWorkflowCapability = storedDraft.workflowPath
          ? options.workflowCapabilities[storedDraft.workflowPath]
          : undefined;
        options.patchDraft({
          ...storedDraft,
          workflowPath: bundled?.path && (
            !storedDraft.workflowPath ||
            storedDraft.workflowPath === bundled.path ||
            (storedWorkflowCapability?.isBundled === true &&
              storedWorkflowCapability?.supportsVideoExtension !== true)
          )
            ? bundled.path
            : storedDraft.workflowPath
        });
        options.context.requestRender();
        return;
      }
      const wasVideoExtension = state.draft.inputMode === "video";
      // Switching to image creation intentionally clears video-only fields on
      // the active draft. Restore the last unfinished extension draft when the
      // user comes back, so a history continuation (including its source slot)
      // is not lost just because they inspected another creation mode.
      const restoringVideoDraft = inputMode === "video" && !wasVideoExtension
        ? state.videoExtensionDraft
        : undefined;
      const videoSourceDraft = restoringVideoDraft ?? state.draft;
      options.setCreationMode(inputMode === "video" ? "video-extension" : "image-to-video");
      const environmentScan = options.getEnvironmentScan();
      const modelId = inputMode === "video"
        ? restoringVideoDraft
          ? restoringVideoDraft.modelId
          : (() => {
              const configuredModel = state.settings.defaultExtensionModel;
              if (configuredModel && modelSupportsCreateInputMode(
                configuredModel,
                "video",
                false,
                "",
                options.workflowCapabilities,
                options.bundledWorkflows
              )) {
                return configuredModel;
              }
              if ((isMiniMaxH3R2vModel(state.draft.modelId) || isMiniMaxH3Fl2vaModel(state.draft.modelId) || isMiniMaxH3ContinuumModel(state.draft.modelId)) &&
                modelSupportsCreateInputMode(state.draft.modelId, "video", false, "", options.workflowCapabilities, options.bundledWorkflows)) {
                return state.draft.modelId;
              }
              const node = environmentScan?.customNodes.find((item) => item.id === "h3-motion-context");
              return node?.installed || node?.loaded
                ? "minimax_h3_ref2va"
                : "minimax_h3_fl2va";
            })()
          : wasVideoExtension
            ? state.settings.defaultVideoModel
            : state.draft.modelId;
      const videoLoras = inputMode === "video"
        ? (restoringVideoDraft ? restoringVideoDraft.videoLoras.map((lora) => ({ ...lora })) : [])
        : wasVideoExtension
          ? []
          : state.draft.videoLoras;
      const workflowModelId = bundledWorkflowModelId({ modelId, videoLoras });
      const key = options.bundledWorkflowKey(workflowModelId, inputMode);
      const bundled = options.bundledWorkflows[key] ??
        await options.context.application.getBundledWorkflow(workflowModelId, inputMode);
      if (bundled) {
        options.bundledWorkflows[key] = bundled;
        options.workflowCapabilities[bundled.path] = {
          supportsEndImage: bundled.supportsEndImage,
          supportsVideoExtension: bundled.supportsVideoExtension
        };
      }
      if (transitionRevision !== creationModeTransitionRevision) return;
      const nextMotionSlots = inputMode === "video" && isMiniMaxH3R2vModel(modelId)
        ? ensureMotionContextSourceSlot(
            restoringVideoDraft || wasVideoExtension ? videoSourceDraft.h3ReferenceSlots : [],
            restoringVideoDraft || wasVideoExtension ? videoSourceDraft.sourceVideoPath : ""
          )
        : inputMode === "image" && !wasVideoExtension
          ? state.draft.h3ReferenceSlots
          : [];
      options.patchDraft({
        ...(restoringVideoDraft ? structuredClone(restoringVideoDraft) : {}),
        inputMode,
        modelId,
        videoLoras,
        workflowPath: bundled?.path ?? (restoringVideoDraft ? restoringVideoDraft.workflowPath : ""),
        h3ReferenceSlots: nextMotionSlots,
        ...(inputMode === "video"
          ? {
              startImagePath: "",
              endImagePath: "",
              endImageWidth: 0,
              endImageHeight: 0,
              ...(wasVideoExtension || restoringVideoDraft
                ? {}
                : {
                    sourceVideoPath: "",
                    sourceVideoDuration: 0,
                    trimStartSeconds: 0,
                    trimEndSeconds: 0,
                    sourceAssetId: undefined,
                    sourceVersionId: undefined,
                    h3ContextLatentPath: undefined,
                    h3MotionContextAsset: undefined,
                    h3ContinuumArtifactPath: undefined,
                    h3ContinuumArtifact: undefined,
                    h3ContinuumMode: undefined,
                    h3ContinuumSequence: undefined,
                    h3ContinuumReviewAction: undefined,
                    h3ContinuumRerollFromChunk: undefined,
                    h3ContinuumTakeGroup: undefined,
                    h3ContinuumTakeRevisionId: undefined,
                    h3ContinuumTakeAction: undefined,
                    sourceWidth: 0,
                    sourceHeight: 0,
                    endImageWidth: 0,
                    endImageHeight: 0
                  }),
              ratio: "source" as const,
              duration: isMiniMaxH3R2vModel(modelId)
                ? Math.min(videoSourceDraft.duration, motionContextMaxDurationSeconds())
                : isMiniMaxH3ContinuumModel(modelId)
                  ? Math.max(4, Math.min(videoSourceDraft.duration, continuumV38MaxDurationSeconds()))
                : videoSourceDraft.duration,
              spectrumMode: isMiniMaxH3R2vModel(modelId)
                ? "off" as const
                : videoSourceDraft.spectrumMode
            }
          : wasVideoExtension
            ? {
                sourceVideoPath: "",
                sourceVideoDuration: 0,
                trimStartSeconds: 0,
                trimEndSeconds: 0,
                sourceAssetId: undefined,
                sourceVersionId: undefined,
                h3ContextLatentPath: undefined,
                h3MotionContextAsset: undefined,
                h3ContinuumArtifactPath: undefined,
                h3ContinuumArtifact: undefined,
                h3ContinuumMode: undefined,
                h3ContinuumSequence: undefined,
                h3ContinuumReviewAction: undefined,
                h3ContinuumRerollFromChunk: undefined,
                h3ContinuumTakeGroup: undefined,
                h3ContinuumTakeRevisionId: undefined,
                h3ContinuumTakeAction: undefined,
                sourceWidth: 0,
                sourceHeight: 0,
                endImageWidth: 0,
                endImageHeight: 0
              }
            : {})
      });
      options.context.requestRender();
    }, { signal });
  });

  if (options.context.getRoute().creationMode === "image-edit") {
    const imageEditOptions: ImageEditControllerOptions = {
      ...options.imageEdit,
      setState: options.setRendererState,
      patchImageDraft: options.patchImageDraft,
      resizePromptInput: options.imageEdit.resizePromptInput,
      updateImagePromptWordCounter: options.imageEdit.updateImagePromptWordCounter,
      setPromptEnhanceMode: options.imageEdit.setPromptEnhanceMode,
      setPromptEnhancing: options.imageEdit.setPromptEnhancing,
      setPromptRuntimeLoaded: options.imageEdit.setPromptRuntimeLoaded,
      togglePromptModel: options.imageEdit.togglePromptModel,
      isEnqueueBusy: options.imageEdit.isEnqueueBusy,
      setEnqueueBusy: options.imageEdit.setEnqueueBusy,
      setEnqueueBusyUi: options.imageEdit.setEnqueueBusyUi
    };
    const cleanup = mountImageEditController(options.context, imageEditOptions);
    return () => {
      events.abort();
      cleanup();
    };
  }

  const draft = getState()?.draft;
  if (!draft) return () => events.abort();
  const childCleanups: RendererCleanup[] = [];
  if (draft.inputMode === "video") {
    childCleanups.push(mountVideoExtensionController(options.context, {
      selectDraftVideo: options.selectDraftVideo,
      patchDraft: options.patchDraft,
      syncEnqueueUi: options.syncEnqueueUi,
      formatTrimTime: options.formatTrimTime
    }));
  } else {
    childCleanups.push(mountImageToVideoController(options.context, {
      patchDraft: options.patchDraft
    }));
  }

  childCleanups.push(mountCreatePromptController({
    ...options.createPrompt,
    context: options.context,
    patchDraft: options.patchDraft,
    patchDraftForMode: options.patchDraftForMode,
    setWorkflowCapability: (path, capability) => {
      options.workflowCapabilities[path] = capability;
    },
    isPromptEnhancing: options.createPrompt.isPromptEnhancing,
    setPromptEnhancing: options.createPrompt.setPromptEnhancing,
    setPromptRuntimeLoaded: options.createPrompt.setPromptRuntimeLoaded,
    togglePromptModel: options.createPrompt.togglePromptModel,
    getPromptEnhanceMode: options.createPrompt.getPromptEnhanceMode,
    setPromptEnhanceMode: options.createPrompt.setPromptEnhanceMode,
    getH3PromptPreset: options.createPrompt.getH3PromptPreset,
    setH3PromptPreset: options.createPrompt.setH3PromptPreset
  }));

  const applyVideoLoraStack = async (videoLoras: Draft["videoLoras"]): Promise<void> => {
    const state = getState();
    if (!state) return;
    const wasTurboEnabled = isH3TurboEnabled(state.draft);
    const turboWillBeEnabled = isH3TurboEnabled({ modelId: state.draft.modelId, videoLoras });
    const turboStateChanged = wasTurboEnabled !== turboWillBeEnabled;
    const previousWorkflowModelId = bundledWorkflowModelId(state.draft);
    const workflowModelId = bundledWorkflowModelId({ modelId: state.draft.modelId, videoLoras });
    const key = options.bundledWorkflowKey(workflowModelId, state.draft.inputMode);
    const bundled = options.bundledWorkflows[key] ??
        await options.context.application.getBundledWorkflow(workflowModelId, state.draft.inputMode);
    if (bundled) {
      options.bundledWorkflows[key] = bundled;
      options.workflowCapabilities[bundled.path] = {
        supportsEndImage: bundled.supportsEndImage,
        supportsVideoExtension: bundled.supportsVideoExtension
      };
    }
    const previousBundledPath = options.bundledWorkflows[
      options.bundledWorkflowKey(previousWorkflowModelId, state.draft.inputMode)
    ]?.path;
    const currentWorkflowIsBundled = !state.draft.workflowPath || state.draft.workflowPath === previousBundledPath;
    const shouldSwitchWorkflow = turboStateChanged && currentWorkflowIsBundled;
    options.patchDraft({
      videoLoras,
      ...(videoLoras.length && state.draft.resolution === 1080 ? { resolution: 768 } : {}),
      steps: turboWillBeEnabled
        ? normalizeH3Steps(state.draft.steps, state.draft.modelId, videoLoras)
        : wasTurboEnabled ? 20 : state.draft.steps,
      spectrumMode: state.draft.spectrumMode,
      workflowPath: shouldSwitchWorkflow ? bundled?.path ?? state.draft.workflowPath : state.draft.workflowPath
    });
    (options.refreshVideoControls ?? options.context.requestRender)();
    if (turboStateChanged && !currentWorkflowIsBundled) {
      options.context.notify(turboWillBeEnabled
        ? t(uiKeys.create.interaction.customWorkflowTurbo)
        : t(uiKeys.create.interaction.customWorkflowStandard));
    } else if (turboStateChanged && shouldSwitchWorkflow) {
      options.context.notify(turboWillBeEnabled
        ? t(uiKeys.create.interaction.turboEnabled)
        : t(uiKeys.create.interaction.turboDisabled));
    }
  };

  childCleanups.push(mountLoraMenu(root, async (id) => {
    const state = getState();
    if (!state) return;
    const lora = BUILTIN_VIDEO_LORAS.find((item) => item.id === id);
    if (!lora || state.draft.videoLoras.some((item) => item.id === id)) return;
    const profile = options.getEnvironmentScan()?.modelProfiles.find((item) => item.id === id);
    const detectedFilename = detectedVideoLoraFilename(profile);
    if (!detectedFilename) {
      options.context.notify(t(uiKeys.create.interaction.loraFileMissing, { name: lora.name }), { renderPage: false });
      return;
    }
    await applyVideoLoraStack(videoLorasAfterAdding(
      state.draft.videoLoras,
      videoLoraSelection(lora, lora.strength, detectedFilename)
    ));
  }));

  const loraList = root.querySelector<HTMLElement>(".create-lora-list");
  if (loraList) childCleanups.push(mountSortable(loraList, (from, to) => {
    const state = getState();
    if (state) void applyVideoLoraStack(moveListItem(state.draft.videoLoras, from, to));
  }));

  root.addEventListener("click", async (event) => {
      const button = (event.target as Element).closest<HTMLButtonElement>("[data-remove-video-lora]");
      if (!button) return;
      const state = getState();
      const id = button.dataset.removeVideoLora;
      if (!state || !id) return;
      await applyVideoLoraStack(state.draft.videoLoras.filter((lora) => lora.id !== id));
    }, { signal });

  const updateLoraStrength = (id: string, rawValue: string): void => {
    const state = getState();
    if (!state) return;
    const strength = Math.max(videoLoraMinStrength(id), Math.min(videoLoraMaxStrength(id), Number(rawValue) || 0));
    options.patchDraft({
      videoLoras: state.draft.videoLoras.map((lora) => lora.id === id ? { ...lora, strength } : lora)
    });
    root.querySelectorAll<HTMLInputElement>("[data-video-lora-strength], [data-video-lora-strength-number]").forEach(input => {
      if ((input.dataset.videoLoraStrength ?? input.dataset.videoLoraStrengthNumber) === id) input.value = String(strength);
    });
  };
  root.addEventListener("input", event => {
    const input = event.target as HTMLInputElement;
    if (input.matches("[data-video-lora-strength]")) updateLoraStrength(input.dataset.videoLoraStrength!, input.value);
  }, { signal });
  root.addEventListener("change", event => {
    const input = event.target as HTMLInputElement;
    if (input.matches("[data-video-lora-strength-number]")) updateLoraStrength(input.dataset.videoLoraStrengthNumber!, input.value);
  }, { signal });

  root.querySelector<HTMLSelectElement>("#h3-latent-save-mode")?.addEventListener("change", (event) => {
    const h3LatentSaveMode = (event.currentTarget as HTMLSelectElement).value === "all"
      ? "all"
      : "none";
    const h3SaveJointAv = h3SaveJointAvForLatentSaveMode(h3LatentSaveMode);
    options.patchDraft({
      h3LatentSaveMode,
      h3SaveJointAv,
      ...(getState()?.draft.resolution === 1080
        ? { resolution: resolutionAfterJointAvPreference(1080, h3SaveJointAv) }
        : {})
    });
      (options.refreshVideoControls ?? options.context.requestRender)();
  }, { signal });

  for (const id of ["model", "ratio", "resolution", "steps", "spectrum-mode", "fps", "frame-interpolation", "seed"]) {
    root.querySelector(`#${id}`)?.addEventListener("change", async (event) => {
      const state = getState();
      if (!state) return;
      const value = (event.target as HTMLInputElement | HTMLSelectElement).value;
      if (id === "model") {
        const selectionRevision = ++modelSelectionRevision;
        const requestMode = state.draft.inputMode === "video"
          ? "video-extension"
          : "image-to-video";
        const previousDraft = state.draft;
        const oldKey = options.bundledWorkflowKey(bundledWorkflowModelId(previousDraft), previousDraft.inputMode);
        const nextKey = options.bundledWorkflowKey(value, previousDraft.inputMode);
        const oldBundledPath = options.bundledWorkflows[oldKey]?.path;
        const nextIsR2V = isMiniMaxH3R2vModel(value);
        const nextIsContinuum = isMiniMaxH3ContinuumModel(value);
        const oldWasR2V = isMiniMaxH3R2vModel(previousDraft.modelId);
        const existingSlots = previousDraft.h3ReferenceSlots;
        const imageInputSlots = [
          { path: previousDraft.startImagePath, width: previousDraft.sourceWidth, height: previousDraft.sourceHeight },
          { path: previousDraft.endImagePath, width: previousDraft.endImageWidth, height: previousDraft.endImageHeight }
        ].filter((item) => Boolean(item.path));
        const slotsForR2V = nextIsR2V && previousDraft.inputMode === "video"
          ? ensureMotionContextSourceSlot(existingSlots, previousDraft.sourceVideoPath)
          : nextIsR2V && previousDraft.inputMode !== "video" && !existingSlots.length
            ? imageInputSlots.map((item) => newH3ReferenceSlot(item.path, "image", item))
            : existingSlots;
        const existingImageSlots = existingSlots.filter((slot) => slot.mediaType === "image");
        const restoredStartSlot = oldWasR2V ? existingImageSlots[0] : undefined;
        const restoredEndSlot = oldWasR2V ? existingImageSlots[1] : undefined;
        const restoredStartImage = restoredStartSlot?.mediaPath ?? previousDraft.startImagePath;
        const restoredStartImageWidth = restoredStartSlot?.width ?? previousDraft.sourceWidth;
        const restoredStartImageHeight = restoredStartSlot?.height ?? previousDraft.sourceHeight;
        const restoredEndImage = restoredEndSlot?.mediaPath ?? previousDraft.endImagePath;
        const restoredEndImageWidth = restoredEndSlot?.width ?? previousDraft.endImageWidth ?? 0;
        const restoredEndImageHeight = restoredEndSlot?.height ?? previousDraft.endImageHeight ?? 0;
        const cachedBundled = options.bundledWorkflows[nextKey];
        const bundledPromise = cachedBundled
          ? Promise.resolve(cachedBundled)
          : options.context.application.getBundledWorkflow(value, previousDraft.inputMode)
              .catch(() => null);
        const rememberBundledWorkflow = (bundled: BundledWorkflow): void => {
          options.bundledWorkflows[nextKey] = bundled;
          options.workflowCapabilities[bundled.path] = {
            supportsEndImage: bundled.supportsEndImage,
            supportsVideoExtension: bundled.supportsVideoExtension
          };
        };
        if (cachedBundled) rememberBundledWorkflow(cachedBundled);
        options.patchDraft({
          modelId: value,
          videoLoras: [],
          h3ReferenceSlots: slotsForR2V,
          h3ContextLatentPath: previousDraft.h3ContextLatentPath,
          h3ContinuumArtifactPath: previousDraft.h3ContinuumArtifactPath,
          h3ContinuumArtifact: previousDraft.h3ContinuumArtifact
            ? structuredClone(previousDraft.h3ContinuumArtifact)
            : undefined,
          h3ContinuumMode: previousDraft.h3ContinuumMode,
          h3ContinuumSequence: previousDraft.h3ContinuumSequence
            ? structuredClone(previousDraft.h3ContinuumSequence)
            : undefined,
          h3ContinuumReviewAction: previousDraft.h3ContinuumReviewAction,
          h3ContinuumRerollFromChunk: previousDraft.h3ContinuumRerollFromChunk,
          h3ContinuumTakeGroup: previousDraft.h3ContinuumTakeGroup,
          h3ContinuumTakeRevisionId: previousDraft.h3ContinuumTakeRevisionId,
          h3ContinuumTakeAction: previousDraft.h3ContinuumTakeAction,
          startImagePath: nextIsR2V && previousDraft.inputMode !== "video" ? "" : restoredStartImage,
          sourceWidth: nextIsR2V && previousDraft.inputMode !== "video" ? 0 : restoredStartImageWidth,
          sourceHeight: nextIsR2V && previousDraft.inputMode !== "video" ? 0 : restoredStartImageHeight,
          endImagePath: nextIsR2V && previousDraft.inputMode !== "video" ? "" : restoredEndImage,
          endImageWidth: nextIsR2V && previousDraft.inputMode !== "video" ? 0 : restoredEndImageWidth,
          endImageHeight: nextIsR2V && previousDraft.inputMode !== "video" ? 0 : restoredEndImageHeight,
          ...(isMiniMaxH3Model(value)
            ? {
                ratio: "source" as const,
                resolution: 480 as const,
                duration: 5,
                steps: isMiniMaxH3Q3GgufModel(value) ? 8 as const : 20 as const,
                fps: 24 as const,
                frameInterpolation: "off" as const,
                motion: "natural" as const,
                h3LatentSaveMode: h3LatentSaveModeFor(
                  previousDraft,
                  previousDraft.inputMode === "video" && oldWasR2V
                ),
                h3SaveJointAv: h3SaveJointAvForLatentSaveMode(
                  h3LatentSaveModeFor(
                    previousDraft,
                    previousDraft.inputMode === "video" && oldWasR2V
                  )
                ),
                spectrumMode: isMiniMaxH3Q3GgufModel(value) || previousDraft.inputMode === "video" && nextIsR2V
                  ? "off" as const
                  : previousDraft.spectrumMode,
                ...(nextIsContinuum && previousDraft.inputMode === "video"
                  ? {
                      trimStartSeconds: 0,
                      trimEndSeconds: previousDraft.sourceVideoDuration
                    }
                  : {})
              }
            : {}),
          ...(isMiniMaxH3Model(previousDraft.modelId) && !isMiniMaxH3Model(value) && previousDraft.ratio === "21:9"
            ? { ratio: "source" as const }
            : {}),
          ...(cachedBundled && !cachedBundled.supportsEndImage && !nextIsR2V
            ? { endImagePath: "", endImageWidth: 0, endImageHeight: 0 }
            : {}),
          workflowPath: cachedBundled?.path ?? (previousDraft.workflowPath === oldBundledPath ? "" : previousDraft.workflowPath)
        });
        options.enableSpectrumByDefaultIfAvailable(requestMode);
        options.context.requestRender();
        const bundled = await bundledPromise;
        if (selectionRevision !== modelSelectionRevision || !bundled) return;
        const currentRoute = options.context.getRoute();
        const currentState = getState();
        if (
          currentRoute.page !== "create" ||
          currentRoute.creationMode !== requestMode ||
          currentState?.draft.inputMode !== previousDraft.inputMode ||
          currentState?.draft.modelId !== value
        ) return;
        rememberBundledWorkflow(bundled);
        const workflowNeedsUpdate = currentState.draft.workflowPath !== bundled.path ||
          !bundled.supportsEndImage && !nextIsR2V && Boolean(currentState.draft.endImagePath);
        if (workflowNeedsUpdate) {
          options.patchDraft({
            workflowPath: bundled.path,
            ...(!bundled.supportsEndImage && !nextIsR2V
              ? { endImagePath: "", endImageWidth: 0, endImageHeight: 0 }
              : {})
          });
          options.context.requestRender();
        }
        return;
      }
      const patch =
        id === "ratio" ? { ratio: value as Draft["ratio"] } :
        id === "resolution" ? { resolution: Number(value) as Draft["resolution"] } :
        id === "steps" ? { steps: normalizeH3Steps(Number(value), state.draft.modelId, state.draft.videoLoras) } :
        id === "spectrum-mode" ? { spectrumMode: value as Draft["spectrumMode"], spectrumModeUserSet: true } :
        id === "fps" ? { fps: Number(value) as Draft["fps"] } :
        id === "frame-interpolation" ? { frameInterpolation: value as Draft["frameInterpolation"] } :
        { seed: value ? Number(value) : null };
      options.patchDraft(patch);
      options.syncEnqueueUi();
      if (id !== "resolution") options.refreshVideoControls?.();
      if (videoSettingChangeRequiresRender(id)) {
        options.context.requestRender();
      }
    }, { signal });
  }

  root.querySelector<HTMLButtonElement>("#clear-seed")?.addEventListener("click", () => {
    options.patchDraft({ seed: null });
    const input = root.querySelector<HTMLInputElement>("#seed"); if (input) input.value = "";
  }, { signal });
  root.querySelector<HTMLButtonElement>("#random-seed")?.addEventListener("click", () => {
    options.patchDraft({ seed: options.imageEdit.randomSeedValue() });
    const input = root.querySelector<HTMLInputElement>("#seed"); if (input) input.value = String(getState()?.draft.seed ?? "");
  }, { signal });

  const range = root.querySelector<HTMLInputElement>("#duration");
  childCleanups.push(mountResolutionControl(root, () => getState()?.draft));
  const number = root.querySelector<HTMLInputElement>("#duration-number");
  childCleanups.push(mountGenerationMode(root, t, options.syncEnqueueUi, options.context.notify, {
    getDraft: () => getState()?.draft,
    patchDraft: options.patchDraft,
    setEnhancing: options.createPrompt.setPromptEnhancing,
    context: options.context
  }));
  root.querySelector("#generation-mode")?.addEventListener("change", () => {
    if (getState()?.draft.modelId === PI_H3_MODEL_ID) options.refreshVideoControls?.();
  }, { signal });
  const updateDuration = (source: HTMLInputElement, commit = false) => {
    const state = getState();
    if (!state) return;
    const value = Number(source.value);
    // Keep intermediate decimal/empty edits intact until the user commits.
    if (!commit && (!source.value || !Number.isFinite(value))) return;
    const maxDuration = state.draft.inputMode === "video"
      ? extensionSafetyForDraft(state.draft, state.settings).maxDurationSeconds
      : generationSafetyForTask(state.draft, state.settings.uiLocale).maxDurationSeconds;
    const minimumDuration = state.draft.inputMode === "video" &&
      isMiniMaxH3ContinuumModel(state.draft.modelId) &&
      h3ContinuumModeForSource(state.draft) === "managed" &&
      state.draft.h3ContinuumSequence
      ? state.draft.h3ContinuumSequence.chunkSeconds
      : isMiniMaxH3ContinuumModel(state.draft.modelId) ? 4 : 1;
    const requested = Number.isFinite(value) ? value : minimumDuration;
    const visibleMaximum = Math.min(maxDuration, Number(source.max) || maxDuration);
    const duration = Math.max(minimumDuration, Math.min(visibleMaximum, commit ? Math.round(requested * 10) / 10 : requested));
    options.patchDraft({ duration });
    options.syncEnqueueUi();
    if (range) { range.value = String(duration); paintRangeFill(range); }
    if (number && (source === range || commit)) number.value = duration.toFixed(1);
    const added = root.querySelector("#trim-added");
    const total = root.querySelector("#trim-total");
    const kept = state.draft.trimEndSeconds - state.draft.trimStartSeconds;
    if (added) added.textContent = t(uiKeys.create.interaction.trimAdded, { value: duration.toFixed(1) });
    if (total) total.textContent = t(uiKeys.create.interaction.trimApproxTotal, { value: (kept + duration).toFixed(1) });
  };
  range?.addEventListener("input", () => updateDuration(range), { signal });
  number?.addEventListener("input", () => updateDuration(number), { signal });
  range?.addEventListener("change", () => updateDuration(range, true), { signal });
  number?.addEventListener("change", () => {
    updateDuration(number, true);
  }, { signal });

  root.querySelector("#clear-draft")?.addEventListener("click", () => {
    options.requestClearDraftConfirmation();
  }, { signal });
  root.querySelector("#enqueue")?.addEventListener("click", async () => {
    const state = getState();
    if (!state || options.isEnqueueBusy() || (isLongVideoPreview(root) && longVideoBlockReason(state.draft, state.settings))) return;
    options.setEnqueueBusy(true);
    options.setEnqueueBusyUi(true);
    try {
      options.context.reportUserAction("queue-enqueue", {
        taskType: state.draft.inputMode === "video" ? "extension" : "generation",
        modelId: state.draft.modelId,
        duration: state.draft.duration,
        fps: state.draft.fps
      });
      const nextState = state.draft.inputMode === "video"
        ? await options.context.application.enqueueExtension(state.draft)
        : await options.context.application.enqueue(state.draft);
      options.setRendererState(nextState);
      options.context.notify(
        state.draft.inputMode === "video"
          ? t(uiKeys.create.interaction.extensionQueueAdded, { filename: nextState.queue.at(-1)?.outputFilename ?? "" })
          : t(uiKeys.create.interaction.queueAdded, { filename: nextState.queue.at(-1)?.outputFilename ?? "" })
      );
    } catch (error) {
      options.context.notify(error instanceof Error ? error.message : String(error), { kind: "error" });
    } finally {
      options.setEnqueueBusy(false);
      options.context.requestRender();
    }
  }, { signal });

  return () => {
    events.abort();
    childCleanups.reverse().forEach((cleanup) => cleanup());
  };
}
