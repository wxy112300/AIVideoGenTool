import type {
  AppState,
  AssetVersion,
  Draft,
  HistoryAsset,
  ImageAssetVersion,
  ImageHistoryProject,
  H3LatentSaveMode,
  NativeAvContinuationArtifact,
  UpscaleQueueTask
} from "../../../types";
import { restoreH3GuideEditor, restoreH3ReferenceGuideDraft } from "../../../core/h3-timed-guides";
import type { RendererContext } from "../../contracts";
import { uiKeys } from "../../../core/i18n-keys";
import { longVideoDraftFields } from "../../../core/long-video/draft";
import { longVideoContinuationDraft } from "../../../core/long-video/continuation-draft";
import {
  imageEditPicturesForVersion,
  normalizeImageEditDraft
} from "../../../core/image-project";
import {
  firstSupportedImageModelId,
  retiredImageModelReplacement,
  imageModelCapabilityFor
} from "../../../core/image-workflow";
import { normalizeH3Steps, isMiniMaxH3Model, isMiniMaxH3R2vModel, isRetiredVideoModel } from "../../../core/workflow";
import { videoLorasForCreation } from "../../../core/video-loras";
import { ensureMotionContextSourceSlot } from "../../../core/h3-reference";
import {
  h3LatentSaveModeFor,
  h3SaveJointAvForLatentSaveMode
} from "../../../core/h3-latent-save";
import {
  h3MotionContextHistoryFileForPath,
  isH3MotionContextHistoryFile
} from "../../../core/h3-motion-context";
import {
  KONOHAMARU_DEFAULT_MODE,
  KONOHAMARU_DEFAULT_NR_STYLE,
  KONOHAMARU_MODEL_ID
} from "../../../core/konohamaru-dlss5";
import { modelCatalog } from "../../../core/catalog";
import { resolveHistoryPromptSource } from "../../../core/history-prompt";
import { H3_BASE_RESOLUTIONS, nearestSupportedVideoResolution } from "../../../core/video-resolution";
import { modelName } from "../../shared/labels";
import { currentHistoryVersion, preferredVersion, versionShortEdge, versionVideoIndex } from "./helpers";
import type { UpscaleDialogState } from "../../shell/secondary-dialogs";

function motionContextLatentPathFor(
  asset: Pick<HistoryAsset, "h3ContextLatentPath"> | undefined,
  version: Pick<AssetVersion, "h3ContextLatentPath" | "files"> | undefined
): string | undefined {
  if (!version) return asset?.h3ContextLatentPath;
  for (const candidate of [version.h3ContextLatentPath, asset?.h3ContextLatentPath]) {
    const file = h3MotionContextHistoryFileForPath(candidate, version.files);
    if (file?.absolutePath) return file.absolutePath;
  }
  const file = version.files.find(isH3MotionContextHistoryFile);
  return file?.absolutePath ?? version.h3ContextLatentPath ?? asset?.h3ContextLatentPath;
}

type HistoryContinuumAction =
  | "Continue / Next"
  | "Regenerate Current"
  | "Continue From Here";

export interface HistoryActionsOptions {
  context: RendererContext;
  setState(nextState: AppState): void;
  getSelectedHistoryAssetId(): string;
  getSelectedHistoryVersionId(): string;
  setSelectedHistoryAssetId(assetId: string): void;
  setDialog(dialog: UpscaleDialogState | null): void;
  renderOverlay(): void;
  rememberModalFocus(): void;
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
      h3MotionContextAsset?: AssetVersion["h3AvAsset"];
      h3ContinuumArtifactPath?: string;
      h3ContinuumArtifact?: NativeAvContinuationArtifact;
      h3ContinuumMode?: Draft["h3ContinuumMode"];
      h3ContinuumSequence?: Draft["h3ContinuumSequence"];
      h3ContinuumReviewAction?: Draft["h3ContinuumReviewAction"];
      h3ContinuumRerollFromChunk?: Draft["h3ContinuumRerollFromChunk"];
      h3ContinuumTakeGroup?: Draft["h3ContinuumTakeGroup"];
      h3ContinuumTakeRevisionId?: Draft["h3ContinuumTakeRevisionId"];
      h3ContinuumTakeAction?: Draft["h3ContinuumTakeAction"];
      /** Resolution to restore when continuing from a history video. */
      resolution?: number;
      /** History continuation starts a fresh random seed. */
      resetSeed?: boolean;
      /** History continuation starts a fresh prompt branch. */
      resetPrompt?: boolean;
    },
    renderAfterSave?: boolean
  ): Promise<void>;
  navigateToCreationMode(mode: "image-to-video" | "video-extension" | "image-edit"): void;
  requestHistoryDeletion(assetId: string): void;
  reportUserAction(action: string, meta?: Record<string, unknown>): void;
}

export function createHistoryActions(options: HistoryActionsOptions) {
  const { context } = options;
  const t = context.t;
  const copyHistoryText = async (value: string, successMessage: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(value);
      context.notify(successMessage, { renderPage: false });
    } catch {
      context.notify(t(uiKeys.history.actions.copyFailed), { renderPage: false });
    }
  };
  const pendingFileCopies = new Map<string, Promise<void>>();
  const copyHistoryFile = (filename: string, successMessage = t(uiKeys.history.menu.videoFileCopied)): Promise<void> => {
    const existing = pendingFileCopies.get(filename);
    if (existing) return existing;
    const pending = performFileCopy(filename, successMessage).finally(() => pendingFileCopies.delete(filename));
    pendingFileCopies.set(filename, pending);
    return pending;
  };
  const performFileCopy = async (filename: string, successMessage: string): Promise<void> => {
    if (!filename) {
      context.notify(t(uiKeys.history.actions.noMediaFile), { renderPage: false });
      return;
    }
    try {
      const result = await context.hostCapabilities.copyFile(filename);
      context.notify(result.ok ? successMessage : result.message, { renderPage: false });
    } catch {
      context.notify(t(uiKeys.history.actions.copyMediaFailed), { renderPage: false });
    }
  };
  const copyHistoryImage = async (filename: string): Promise<void> => {
    if (!filename) {
      context.notify(t(uiKeys.history.actions.noImageFile), { renderPage: false });
      return;
    }
    try {
      const dataUrl = await context.assets.readImage(filename);
      if (!dataUrl || !navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
        context.notify(t(uiKeys.history.actions.imageClipboardUnsupported), { renderPage: false });
        return;
      }
      const blob = await fetch(dataUrl).then((response) => response.blob());
      await navigator.clipboard.write([new ClipboardItem({ [blob.type || "image/png"]: blob })]);
      context.notify(t(uiKeys.history.actions.imagePixelsCopied), { renderPage: false });
    } catch {
      context.notify(t(uiKeys.history.actions.copyImagePixelsFailed), { renderPage: false });
    }
  };
  const editHistoryAsset = async (assetId: string): Promise<void> => {
    const state = context.getState();
    const asset = state?.history.find((item) => item.id === assetId);
    if (!state || !asset) return;
    if (isRetiredVideoModel(asset.modelId)) {
      context.notify(t(uiKeys.history.actions.retiredModel, { model: modelName(asset.modelId, state.settings.uiLocale) }));
      return;
    }
    const version = preferredVersion(asset);
    const requestedResolution = Number.isFinite(asset.resolution) && asset.resolution > 0
      ? asset.resolution
      : versionShortEdge(version);
    const isExtension = asset.inputMode === "video" || Boolean(asset.sourceVideoPath);
    const sourceVideoDuration = asset.sourceVideoDuration ?? asset.trimEndSeconds ?? 0;
    const continuationArtifact = version.h3ContinuationData?.status === "available"
      ? version.h3ContinuationData.artifact
      : undefined;
    const managedContinuum = Boolean(version.h3ContinuumSequence);
    const motionContextLatentPath = isExtension
      ? motionContextLatentPathFor(asset, version)
      : undefined;
    const motionContextAsset = isExtension && isMiniMaxH3R2vModel(asset.modelId)
      ? version.h3MotionContextSourceAsset
      : undefined;
    const h3LatentSaveMode = isExtension && isMiniMaxH3Model(asset.modelId)
      ? h3LatentSaveModeFor(version, isMiniMaxH3R2vModel(asset.modelId))
      : undefined;
    const historyPromptVersion = {
      id: crypto.randomUUID(),
      label: t(uiKeys.history.actions.fromHistory),
      text: asset.prompt,
      createdAt: new Date().toISOString(),
      source: resolveHistoryPromptSource(asset)
    };
    const videoLoras = videoLorasForCreation(asset.videoLoras);
    const referenceGuides = !isExtension && isMiniMaxH3R2vModel(asset.modelId)
      ? restoreH3ReferenceGuideDraft(asset.h3ReferenceSlots ?? [], asset.h3TimedGuides)
      : undefined;
    const draft: Draft = {
      ...state.draft,
      ...longVideoDraftFields(version.longVideoExecution?.script, asset.modelId),
      inputMode: isExtension ? "video" : "image",
      modelId: asset.modelId,
      workflowPath: asset.workflowPath ?? state.draft.workflowPath,
      startImagePath: isExtension ? "" : asset.startImagePath ?? "",
      sourceWidth: asset.sourceWidth ?? (isExtension ? version.width : 0),
      sourceHeight: asset.sourceHeight ?? (isExtension ? version.height : 0),
      endImagePath: isExtension ? "" : asset.endImagePath ?? "",
      h3GuideEditor: !isExtension && !referenceGuides && asset.h3TimedGuides?.length
        ? restoreH3GuideEditor(asset.h3TimedGuides) : undefined,
      h3ReferenceGuidesEnabled: referenceGuides?.h3ReferenceGuidesEnabled,
      endImageWidth: isExtension ? 0 : asset.endImageWidth ?? 0,
      endImageHeight: isExtension ? 0 : asset.endImageHeight ?? 0,
      sourceVideoPath: isExtension ? asset.sourceVideoPath ?? "" : "",
      sourceVideoDuration: isExtension ? sourceVideoDuration : 0,
      trimStartSeconds: isExtension ? asset.trimStartSeconds ?? 0 : 0,
      trimEndSeconds: isExtension ? asset.trimEndSeconds ?? sourceVideoDuration : 0,
      sourceAssetId: asset.sourceAssetId,
      sourceVersionId: asset.sourceVersionId,
      ...(isExtension ? {
        h3ContextLatentPath: motionContextAsset?.ownerPath.absolutePath ?? motionContextLatentPath,
        h3MotionContextAsset: motionContextAsset ? structuredClone(motionContextAsset) : undefined
      } : { h3ContextLatentPath: undefined, h3MotionContextAsset: undefined }),
      ...(h3LatentSaveMode
        ? {
            h3LatentSaveMode,
            h3SaveJointAv: h3SaveJointAvForLatentSaveMode(h3LatentSaveMode)
          }
        : {}),
      h3ContinuumArtifactPath: isExtension && continuationArtifact
        ? continuationArtifact.payload.absolutePath
        : undefined,
      h3ContinuumArtifact: continuationArtifact
        ? structuredClone(continuationArtifact)
        : undefined,
      h3ContinuumMode: managedContinuum ? "managed" : continuationArtifact ? "bootstrap" : undefined,
      h3ContinuumSequence: managedContinuum
        ? structuredClone(version.h3ContinuumSequence)
        : undefined,
      h3ContinuumReviewAction: managedContinuum ? "Continue / Next" : undefined,
      h3ContinuumRerollFromChunk: undefined,
      h3ContinuumTakeGroup: 0,
      h3ContinuumTakeRevisionId: "",
      h3ContinuumTakeAction: "Automatic",
      h3ReferenceSlots: isExtension && isMiniMaxH3R2vModel(asset.modelId)
        ? ensureMotionContextSourceSlot(
            (asset.h3ReferenceSlots ?? []).map((slot) => ({ ...slot })),
            asset.sourceVideoPath ?? ""
          )
        : isExtension
          ? []
          : referenceGuides?.h3ReferenceSlots ?? (asset.h3ReferenceSlots ?? []).map((slot) => ({ ...slot })),
      videoLoras,
      ratio: asset.ratio ?? state.draft.ratio,
      resolution: nearestSupportedVideoResolution(
        requestedResolution,
        modelCatalog.get(asset.modelId)?.definition.capabilities?.resolutions ?? H3_BASE_RESOLUTIONS,
        state.draft.resolution
      ) as Draft["resolution"],
      duration: asset.duration,
      steps: normalizeH3Steps(asset.steps, asset.modelId, videoLoras),
      fps: ([8, 12, 16, 24, 25, 30].includes(asset.fps ?? 24) ? asset.fps ?? 24 : 24) as Draft["fps"],
      frameInterpolation: asset.frameInterpolation ?? "off",
      spectrumMode: preferredVersion(asset).spectrumMode ?? "off",
      spectrumModelAwareMode: preferredVersion(asset).spectrumModelAwareMode ?? "off",
      seed: asset.seed,
      ...(isExtension
        ? {
            extensionPromptVersions: [historyPromptVersion],
            extensionActivePromptVersion: 0
          }
        : {
            promptVersions: [historyPromptVersion],
            activePromptVersion: 0
          })
    };
    await options.saveDraftImmediately(draft);
    options.navigateToCreationMode(isExtension ? "video-extension" : "image-to-video");
  };
  const continueImageEdit = async (project: ImageHistoryProject, version: ImageAssetVersion): Promise<void> => {
    const pictures = imageEditPicturesForVersion(version);
    if (!pictures.length) {
      context.notify(t(uiKeys.history.actions.imageUnavailable), { renderPage: false });
      return;
    }
    const state = context.getState();
    if (!state) return;
    const editCandidates = [
      modelCatalog.get(version.modelId)?.definition.retired ? retiredImageModelReplacement(version.modelId).modelId : version.kind === "source" ? undefined : version.modelId,
      state.imageDraft.modelId,
      state.settings.defaultImageModel
    ].filter((id) => id && imageModelCapabilityFor(id).maxPictures > 0);
    // A MOSS result can be edited by a reference-capable model; its generator
    // must not receive the output as an unsupported reference image.
    const modelId = firstSupportedImageModelId(...editCandidates, "qwen-image-2-1");
    const capability = imageModelCapabilityFor(modelId);
    const qualityProfile = capability.qualityProfiles.some((profile) => profile.id === state.imageDraft.qualityProfile)
      ? state.imageDraft.qualityProfile
      : capability.qualityProfiles[0]?.id ?? "native";
    const draft = normalizeImageEditDraft({
      ...state.imageDraft,
      projectId: project.id,
      parentVersionId: version.id,
      modelId,
      qualityProfile,
      aspectRatio: version.aspectRatio ?? state.imageDraft.aspectRatio ?? "source",
      targetResolution: version.targetResolution ?? state.imageDraft.targetResolution,
      pictures,
      promptVersions: [{
        id: crypto.randomUUID(),
        label: t(uiKeys.history.actions.fromImageHistory),
        text: version.prompt,
        createdAt: new Date().toISOString()
      }],
      activePromptVersion: 0,
      seed: version.seed ?? null,
      outputFormat: "png"
    });
    await context.application.saveImageDraft(draft);
    options.setState({ ...state, imageDraft: draft });
    options.reportUserAction("image-history-continue-edit", { projectId: project.id, versionId: version.id });
    options.navigateToCreationMode("image-edit");
  };
  const continueImageToVideo = async (project: ImageHistoryProject, version: ImageAssetVersion): Promise<void> => {
    const filename = version.file.absolutePath;
    if (!filename) {
      context.notify(t(uiKeys.history.actions.imageUnavailable), { renderPage: false });
      return;
    }
    const state = context.getState();
    if (!state) return;
    await options.saveDraftImmediately({
      ...state.draft,
      inputMode: "image",
      startImagePath: filename,
      sourceWidth: version.width,
      sourceHeight: version.height,
      sourceAssetId: project.id,
      sourceVersionId: version.id,
      endImagePath: "",
      endImageWidth: 0,
      endImageHeight: 0,
      h3ReferenceSlots: [],
      sourceVideoPath: "",
      sourceVideoDuration: 0,
      trimStartSeconds: 0,
      trimEndSeconds: 0,
      h3ContextLatentPath: undefined,
      h3MotionContextAsset: undefined,
      h3ContinuumArtifactPath: undefined,
      h3ContinuumArtifact: undefined,
      h3ContinuumMode: undefined,
      h3ContinuumSequence: undefined,
      ratio: "source",
      promptVersions: [{
        id: crypto.randomUUID(),
        label: state.draft.promptVersions[0]?.label ?? "原始",
        text: "",
        createdAt: new Date().toISOString()
      }],
      activePromptVersion: 0
    });
    options.reportUserAction("image-history-continue-video", { projectId: project.id, versionId: version.id });
    options.navigateToCreationMode("image-to-video");
  };
  const continueVideoHistory = async (
    assetId: string,
    versionId: string,
    action: HistoryContinuumAction = "Continue / Next"
  ): Promise<void> => {
    options.reportUserAction("history-continue", { assetId, versionId, action });
    const asset = context.getState()?.history.find((item) => item.id === assetId);
    const version = asset?.versions.find((item) => item.id === versionId);
    const videoIndex = version ? versionVideoIndex(version) : -1;
    const filename = videoIndex >= 0 ? version?.files[videoIndex]?.absolutePath : undefined;
    const motionContextAsset = version?.h3AvAsset?.storageKind === "app-canonical" &&
      version.h3AvAsset.capabilities.includes("native-av")
      ? version.h3AvAsset
      : undefined;
    const r2vNativeOutput = Boolean(
      motionContextAsset && isMiniMaxH3R2vModel(version?.modelId ?? asset?.modelId ?? "")
    );
    const continuationArtifact = !r2vNativeOutput && version?.h3ContinuationData?.status === "available"
      ? version.h3ContinuationData.artifact
      : undefined;
    const managedContinuum = Boolean(version?.h3ContinuumSequence);
    const sequence = version?.h3ContinuumSequence;
    const currentChunk = sequence && sequence.chunks.length > 0
      ? sequence.chunks[sequence.chunks.length - 1]
      : undefined;
    const reviewAction = action === "Continue From Here" ? "Continue / Next" : action;
    const motionContextLatentPath = motionContextLatentPathFor(asset, version);
    if (!asset || !version || !filename) {
      context.notify(t(uiKeys.history.actions.videoUnavailable), { renderPage: false });
      return;
    }
    const sourceModelId = managedContinuum || continuationArtifact
      ? "minimax_h3_continuum"
      : motionContextAsset
        ? "minimax_h3_ref2va"
        : isMiniMaxH3R2vModel(version.modelId)
        ? version.modelId
        : isMiniMaxH3R2vModel(asset.modelId)
          ? asset.modelId
          : motionContextLatentPath
            ? "minimax_h3_ref2va"
            : undefined;
    const h3LatentSaveMode = sourceModelId && isMiniMaxH3Model(sourceModelId)
      ? h3LatentSaveModeFor(version, isMiniMaxH3R2vModel(sourceModelId))
      : undefined;
    try {
      if (version.longVideoExecution) {
        if (action !== "Continue / Next") throw new Error("Group Run take branching is not connected");
        if (version.longVideoReceipt?.resume_safe === false) {
          context.notify(t(uiKeys.history.page.continuumRunAvCannotResume), { renderPage: false });
          return;
        }
        await options.selectDraftVideo(filename, { assetId: asset.id, versionId: version.id, duration: version.duration,
          width: version.width, height: version.height, modelId: "minimax_h3_continuum", resetSeed: false, resetPrompt: true }, false);
        const currentDraft = context.getState()?.draft;
        if (!currentDraft) throw new Error("Missing continuation draft");
        await options.saveDraftImmediately(longVideoContinuationDraft(currentDraft, asset.id, version, filename, () => crypto.randomUUID()));
        options.navigateToCreationMode("video-extension");
        return;
      }
      await options.selectDraftVideo(filename, {
        assetId: asset.id,
        versionId: version.id,
        duration: version.duration,
        width: version.width,
        height: version.height,
        modelId: sourceModelId,
        h3LatentSaveMode,
        h3ContextLatentPath: motionContextAsset?.ownerPath.absolutePath ?? motionContextLatentPath,
        h3MotionContextAsset: motionContextAsset
          ? structuredClone(motionContextAsset)
          : undefined,
        h3ContinuumArtifactPath: continuationArtifact?.payload.absolutePath,
        h3ContinuumArtifact: continuationArtifact
          ? structuredClone(continuationArtifact)
          : undefined,
        h3ContinuumMode: managedContinuum ? "managed" : continuationArtifact ? "bootstrap" : undefined,
      h3ContinuumSequence: managedContinuum
        ? structuredClone(version.h3ContinuumSequence)
        : undefined,
      h3ContinuumReviewAction: managedContinuum ? reviewAction : undefined,
      h3ContinuumRerollFromChunk: managedContinuum && reviewAction === "Regenerate Current"
        ? 0
        : undefined,
      h3ContinuumTakeGroup: managedContinuum && action === "Continue From Here"
        ? currentChunk?.physicalGroupEnd ?? 0
        : 0,
      h3ContinuumTakeRevisionId: managedContinuum && action === "Continue From Here"
        ? sequence?.canonicalHead.revisionId ?? ""
        : "",
      h3ContinuumTakeAction: managedContinuum && action === "Continue From Here"
        ? "Continue From Here"
        : "Automatic",
        resolution: Number.isFinite(asset.resolution) && asset.resolution > 0
          ? asset.resolution
          : versionShortEdge(version),
        resetSeed: true,
        resetPrompt: true
      }, false);
      options.navigateToCreationMode("video-extension");
    } catch (error) {
      context.notify(error instanceof Error ? error.message : t(uiKeys.history.actions.continueFailed), { renderPage: false, kind: "error" });
    }
  };
  const openUpscaleDialog = () => {
    options.reportUserAction("history-open-upscale");
    const state = context.getState();
    const asset = state?.history.find((item) => item.id === options.getSelectedHistoryAssetId());
    if (!state || !asset) return;
    const version = currentHistoryVersion(asset, options.getSelectedHistoryVersionId());
    const targetShortEdge = ([720, 1080, 1440, 2160] as const).find((shortEdge) => shortEdge > versionShortEdge(version));
    const configuredModel = state.settings.defaultUpscaleModel;
    const configuredModelId = (["seedvr2", "seedvr2-native-int8", "flashvsr", "realesrgan", KONOHAMARU_MODEL_ID] as const).includes(
      configuredModel as "seedvr2" | "seedvr2-native-int8" | "flashvsr" | "realesrgan" | typeof KONOHAMARU_MODEL_ID
    )
      ? configuredModel as UpscaleDialogState["modelId"]
      : "seedvr2";
    // Retired DLSS5 providers are no longer selectable; keep History → Upscale
    // reachable for large sources through the active Konohamaru provider.
    const selectedModelId = targetShortEdge ? configuredModelId : KONOHAMARU_MODEL_ID;
    const konohamaruSelected = selectedModelId === KONOHAMARU_MODEL_ID;
    if (!targetShortEdge && !konohamaruSelected) return;
    options.rememberModalFocus();
    options.setDialog({
      assetId: asset.id,
      versionId: version.id,
      ...(targetShortEdge ? { targetHeight: targetShortEdge } : {}),
      ...(konohamaruSelected
        ? {
            konohamaruMode: KONOHAMARU_DEFAULT_MODE,
            konohamaruNrStyle: KONOHAMARU_DEFAULT_NR_STYLE,
            konohamaruNrIntensity: 1,
            konohamaruFrameInterpolation: "off" as const
          }
        : {}),
      modelId: selectedModelId,
      tileMode: state.settings.upscaleTileMode
    });
    options.renderOverlay();
  };
  return {
    copyHistoryText,
    copyHistoryFile,
    copyHistoryImage,
    editHistoryAsset,
    continueImageEdit,
    continueImageToVideo,
    continueVideoHistory,
    openUpscaleDialog
  };
}
