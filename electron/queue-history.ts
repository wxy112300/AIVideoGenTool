import { legacyH3ImageOutputDimensions, isH3ImageModelId } from "../src/core/image-project.js";
import { createNativeTranslator } from "./ui-translator.js";
import { uiKeys } from "../src/core/i18n-keys.js";
import path from "node:path";
import { createHash } from "node:crypto";
import type {
  AppState,
  AssetVersion,
  H3MemoryRuntimeEvidence,
  H3AvLatentAsset,
  H3ContinuumReceipt,
  H3ExecutionPolicySnapshot,
  HistoryAsset,
  HistoryFile,
  ImageAssetVersion,
  ImageGenerationQueueTask,
  ImageGenerationRun,
  NativeAvContinuationData,
  QueueTask,
  TaskPerformanceStats
} from "../src/types.js";
import { createImageSourceVersion, nextImageVersionNumber } from "../src/core/image-project.js";
import { imageModelAdapterFor } from "../src/core/image-workflow.js";
import {
  continuumVisibleFrameCountForTask,
  extensionOutputDimensions,
  isMiniMaxH3ContinuumModel,
  isMiniMaxH3ContinuumV38Workflow,
  isMiniMaxH3ContinuumManagedWorkflow,
  isMiniMaxH3Model,
  isMiniMaxH3R2vModel,
  outputDimensions
} from "../src/core/workflow.js";
import { normalizeHistoryVideoLoras } from "../src/core/video-loras.js";
import { upscaleOutputDimensions } from "../src/core/upscale.js";
import { normalizeNativeAvContinuationData } from "../src/core/h3-continuation-artifact.js";
import { AETHERSCALE_MODEL_ID } from "../src/core/aetherscale.js";
import {
  h3LatentSaveModeFor,
  h3LatentSaveModeSavesJointAv
} from "../src/core/h3-latent-save.js";
import { sequenceAfterManagedReceipt } from "../src/core/h3-av-asset.js";

export interface ImageHistoryResult {
  taskId: string;
  run: ImageGenerationRun;
  startedAt: string;
  completedAt: string;
  versionId: string;
  file: HistoryFile;
  outputContentHash?: string;
  actualDimensions?: { width: number; height: number };
  promptId: string;
  comfyOutputs: unknown;
  performanceStats: TaskPerformanceStats;
}

export function persistImageHistoryResult(
  state: AppState,
  result: ImageHistoryResult
): void {
  const queued = state.queue.find((item) => item.id === result.taskId);
  if (!queued || queued.taskType !== "image-generation") return;
  let project = state.imageHistory.find((item) => item.id === queued.projectId);
  const projectCreated = !project;
  if (!project) {
    project = {
      mediaKind: "image",
      id: queued.projectId,
      title: queued.prompt.slice(0, 32) || (
        queued.modelId === "lama-inpaint"
          ? "局部移除"
          : queued.modelId === "birefnet-background-removal"
            ? "自动抠图"
            : "未命名图片"
      ),
      createdAt: result.completedAt,
      updatedAt: result.completedAt,
      favorite: false,
      rating: null,
      tags: [],
      coverMode: "auto",
      nextVersionNumber: 1,
      versions: []
    };
    state.imageHistory.unshift(project);
  }
  if (projectCreated && project.versions.length === 0) {
    const sourcePicture = queued.pictures[0];
    if (sourcePicture?.absolutePath) {
      const sourceVersion = createImageSourceVersion(sourcePicture, queued.createdAt);
      sourceVersion.versionNumber = nextImageVersionNumber(project);
      project.versions.unshift(sourceVersion);
      project.nextVersionNumber = sourceVersion.versionNumber + 1;
    }
  }
  const versionNumber = nextImageVersionNumber(project);
  const quality = imageModelAdapterFor(queued.modelId)?.qualityProfiles.find(
    (profile) => profile.id === queued.qualityProfile
  );
  const legacyQuality = isH3ImageModelId(queued.modelId) && queued.h3ImageRecipe
    ? { steps: queued.h3ImageRecipe.steps, cfg: 1 }
    : undefined;
  const recordedQuality = quality ?? legacyQuality;
  const hasActualDimensions = Number.isFinite(result.actualDimensions?.width) &&
    Number.isFinite(result.actualDimensions?.height) &&
    (result.actualDimensions?.width ?? 0) > 0 &&
    (result.actualDimensions?.height ?? 0) > 0;
  const legacyDimensions = isH3ImageModelId(queued.modelId)
    ? legacyH3ImageOutputDimensions(queued.pictures[0]?.width ?? 0, queued.pictures[0]?.height ?? 0)
    : undefined;
  const predictedWidth = legacyDimensions?.[0] ?? queued.outputWidth ?? queued.pictures[0]?.width ?? 0;
  const predictedHeight = legacyDimensions?.[1] ?? queued.outputHeight ?? queued.pictures[0]?.height ?? 0;
  const version: ImageAssetVersion = {
    id: result.versionId,
    versionNumber,
    kind: "edit",
    parentVersionId: queued.parentVersionId,
    taskId: queued.id,
    runId: result.run.id,
    createdAt: result.completedAt,
    startedAt: result.startedAt,
    modelId: queued.modelId,
    workflowPath: queued.workflowPath,
    prompt: queued.prompt,
    promptVersion: queued.promptVersion,
    references: queued.pictures.map((picture) => ({ ...picture })),
    qualityProfile: queued.qualityProfile,
    ...(recordedQuality && recordedQuality.steps > 0 ? { steps: recordedQuality.steps, cfg: recordedQuality.cfg } : {}),
    aspectRatio: queued.aspectRatio,
    targetResolution: queued.targetResolution,
    outputCount: queued.outputCount,
    ...(queued.imageLoras?.length
      ? {
          imageLoras: queued.imageLoras.map((lora) => ({
            ...lora,
            compatibleModelIds: [...lora.compatibleModelIds],
            compatibleInputModes: [...lora.compatibleInputModes]
          }))
        }
      : {}),
    diffusionModelFilename: queued.diffusionModelFilename,
    ...(queued.h3ImageOptions ? { h3ImageOptions: { ...queued.h3ImageOptions } } : {}),
    ...(queued.h3ImageRecipe ? { h3ImageRecipe: { ...queued.h3ImageRecipe } } : {}),
    seed: result.run.seed,
    width: hasActualDimensions ? Math.trunc(result.actualDimensions!.width) : predictedWidth,
    height: hasActualDimensions ? Math.trunc(result.actualDimensions!.height) : predictedHeight,
    format: "png",
    ...(result.outputContentHash ? { contentHash: result.outputContentHash } : {}),
    file: result.file,
    comfyPromptId: result.promptId,
    comfyOutputs: result.comfyOutputs,
    performanceStats: result.performanceStats
  };
  project.versions.unshift(version);
  project.nextVersionNumber = versionNumber + 1;
  project.updatedAt = result.completedAt;
  const queuedRun = queued.runs.find((item) => item.id === result.run.id);
  if (queuedRun) {
    queuedRun.status = "completed";
    queuedRun.progress = 100;
    queuedRun.completedAt = result.completedAt;
    queuedRun.comfyPromptId = result.promptId;
    queuedRun.outputVersionId = result.versionId;
    queuedRun.performanceStats = result.performanceStats;
  }
  queued.progress = ((result.run.index + 1) / Math.max(1, queued.runs.length)) * 100;
  queued.stage = `已完成第 ${result.run.index + 1} / ${Math.max(1, queued.runs.length)} 张`;
}

type VideoQueueTask = Exclude<QueueTask, ImageGenerationQueueTask>;

function h3ExecutionPolicyFor(
  task: VideoQueueTask
): H3ExecutionPolicySnapshot | undefined {
  const policy = task.h3ExecutionPolicy;
  return policy
    ? { ...policy, reasons: [...policy.reasons] }
    : undefined;
}

export interface VideoHistoryResult {
  task: VideoQueueTask;
  completedAt: string;
  promptId: string;
  comfyOutputs: unknown;
  files: HistoryFile[];
  actualDuration?: number;
  performanceStats?: TaskPerformanceStats;
  h3MemoryRuntimeEvidence?: H3MemoryRuntimeEvidence;
  h3ContinuationData?: NativeAvContinuationData;
  h3ContinuumReceipt?: H3ContinuumReceipt;
  h3ContinuumAsset?: H3AvLatentAsset;
  id(): string;
}

function continuumPromptHash(prompt: string): string {
  return createHash("sha256").update(prompt, "utf8").digest("hex");
}

function h3MotionContextPathFor(
  task: VideoQueueTask,
  files: HistoryFile[],
  continuationData?: NativeAvContinuationData
): string | undefined {
  const expected = "h3ContextSavedPath" in task
    ? task.h3ContextSavedPath?.trim()
    : undefined;
  const legacyPath = expected
    ? files.find((file) =>
        file.absolutePath && path.resolve(file.absolutePath) === path.resolve(expected)
      )?.absolutePath
    : undefined;
  if (legacyPath) return legacyPath;
  if (
    task.taskType === "extension" &&
    isMiniMaxH3R2vModel(task.modelId) &&
    continuationData?.status === "available"
  ) {
    return continuationData.artifact?.payload.absolutePath;
  }
  return undefined;
}

function h3ContinuationDataFor(
  task: VideoQueueTask,
  value: NativeAvContinuationData | undefined
): NativeAvContinuationData | undefined {
  if (!isMiniMaxH3Model(task.modelId)) return undefined;
  if ("longVideoPlan" in task && task.longVideoPlan) return undefined;
  if (task.taskType === "extension" && task.h3ContinuumMode === "managed") return undefined;
  if (!h3LatentSaveModeSavesJointAv(
    h3LatentSaveModeFor(task, task.taskType === "extension" && isMiniMaxH3R2vModel(task.modelId))
  )) {
    return {
      status: "disabled",
      reason: "创建此任务时已关闭 JointAV 输出。"
    };
  }
  if (value) {
    const normalized = normalizeNativeAvContinuationData(value);
    if (normalized?.status === "available" && !normalized.artifact) {
      return {
        status: "invalid",
        reason: "H3 AV 标记为 available，但没有已提交的 artifact。"
      };
    }
    return normalized;
  }
  if (task.h3AvOutputPolicy === "shared") {
    return {
      status: "missing",
      reason: "新 shared H3 任务未返回已提交的 canonical AV artifact。"
    };
  }
  return {
    status: "not-supported",
    reason: "当前 ComfyUI 完成链路只返回解码视频，尚未暴露 joint AV sampler output；未把 MP4 或 Motion Context latent 当作 Native AV artifact。"
  };
}

export function persistVideoHistoryResult(
  state: AppState,
  result: VideoHistoryResult
): void {
  const task = result.task;
  const actualDuration = Number.isFinite(result.actualDuration) && result.actualDuration! > 0
    ? result.actualDuration : undefined;
  const h3LatentSaveMode = h3LatentSaveModeFor(
    task,
    task.taskType === "extension" && isMiniMaxH3R2vModel(task.modelId)
  );
  state.queue = state.queue.filter((item) => item.id !== task.id);
  if (task.taskType === "generation") {
    const [width, height] = outputDimensions({
      ...task,
      resolution: task.h3DeliveryResolution ?? task.resolution
    });
    const version: AssetVersion = {
      id: result.id(), kind: "original", createdAt: result.completedAt,
      outputFilename: task.outputFilename, modelId: task.modelId,
      videoLoras: normalizeHistoryVideoLoras(task.videoLoras), width, height,
      duration: actualDuration ?? task.duration, promptVersion: task.promptVersion, promptSource: task.promptSource, steps: task.steps,
      attentionMode: task.attentionMode, h3VideoVaeMode: task.h3VideoVaeMode, spectrumMode: task.spectrumMode,
      h3SparseAttentionMode: task.h3SparseAttentionMode,
      h3RuntimeMode: task.h3RuntimeMode,
      h3ComfyCompilerMode: task.h3ComfyCompilerMode,
      h3ExecutionPolicy: h3ExecutionPolicyFor(task),
      h3LatentSaveMode: isMiniMaxH3Model(task.modelId) ? h3LatentSaveMode : undefined,
      h3SaveJointAv: isMiniMaxH3Model(task.modelId)
        ? h3LatentSaveModeSavesJointAv(h3LatentSaveMode)
        : task.h3SaveJointAv !== false,
      h3AvOutputPolicy: isMiniMaxH3Model(task.modelId) ? task.h3AvOutputPolicy : undefined,
      spectrumModelAwareMode: task.spectrumModelAwareMode, fps: task.fps,
      h3MemoryOptimizationMode: task.h3MemoryOptimizationMode,
      h3MemoryOptimizationUserSet: task.h3MemoryOptimizationUserSet,
      h3MemoryChunkRows: task.h3MemoryChunkRows,
      h3MemoryExecutionPlan: task.h3MemoryExecutionPlan,
      h3MemoryRuntimeEvidence: result.h3MemoryRuntimeEvidence,
      frameInterpolation: task.frameInterpolation, ratio: task.ratio, motion: task.motion,
      seed: task.seed, performanceStats: result.performanceStats,
      workflowPath: task.workflowPath, comfyPromptId: result.promptId,
      comfyOutputs: result.comfyOutputs, files: result.files, startedAt: task.startedAt,
      h3ContinuationData: h3ContinuationDataFor(task, result.h3ContinuationData),
      h3AvAsset: result.h3ContinuationData?.asset
    };
    const asset: HistoryAsset = {
      mediaKind: "video", id: result.id(), taskId: task.id,
      title: task.prompt.slice(0, 28) || "未命名视频",
      outputFilename: task.outputFilename, createdAt: result.completedAt,
      updatedAt: result.completedAt, modelId: task.modelId,
      favorite: false, rating: null,
      tags: [],
      videoLoras: normalizeHistoryVideoLoras(task.videoLoras), duration: actualDuration ?? task.duration,
      resolution: task.h3DeliveryResolution ?? task.resolution, steps: task.steps, fps: task.fps,
      frameInterpolation: task.frameInterpolation, ratio: task.ratio,
      promptVersion: task.promptVersion, promptSource: task.promptSource, attentionMode: task.attentionMode, h3VideoVaeMode: task.h3VideoVaeMode,
      spectrumMode: task.spectrumMode, spectrumModelAwareMode: task.spectrumModelAwareMode,
      h3SparseAttentionMode: task.h3SparseAttentionMode,
      h3RuntimeMode: task.h3RuntimeMode,
      h3ComfyCompilerMode: task.h3ComfyCompilerMode,
      h3ExecutionPolicy: h3ExecutionPolicyFor(task),
      h3MemoryOptimizationMode: task.h3MemoryOptimizationMode,
      h3MemoryOptimizationUserSet: task.h3MemoryOptimizationUserSet,
      h3MemoryChunkRows: task.h3MemoryChunkRows,
      h3MemoryExecutionPlan: task.h3MemoryExecutionPlan,
      h3MemoryRuntimeEvidence: result.h3MemoryRuntimeEvidence,
      motion: task.motion, prompt: task.prompt, seed: task.seed, inputMode: "image",
      h3ReferenceSlots: task.h3ReferenceSlots?.map((slot) => ({ ...slot })),
      sourceWidth: task.sourceWidth, sourceHeight: task.sourceHeight,
      startImagePath: task.startImagePath, endImagePath: task.endImagePath,
      h3TimedGuides: task.h3TimedGuides?.map(slot => ({ ...slot })),
      endImageWidth: task.endImageWidth, endImageHeight: task.endImageHeight,
      workflowPath: task.workflowPath, startedAt: task.startedAt,
      comfyPromptId: result.promptId, comfyOutputs: result.comfyOutputs,
      files: result.files, defaultVersionId: version.id, versions: [version]
    };
    state.history.unshift(asset);
    return;
  }
  if (task.taskType === "extension") {
    const [width, height] = extensionOutputDimensions(task);
    const versionId = result.id();
    const managedContinuum = task.h3ContinuumMode === "managed" || isMiniMaxH3ContinuumManagedWorkflow(task.workflowPath);
    const generatedDuration = isMiniMaxH3ContinuumModel(task.modelId) &&
      !isMiniMaxH3ContinuumV38Workflow(task.workflowPath)
      ? continuumVisibleFrameCountForTask(task) / 24
      : task.duration;
    const managedSequence = managedContinuum && result.h3ContinuumReceipt && task.h3ContinuumSequence
      ? sequenceAfterManagedReceipt(
          task.h3ContinuumSequence,
          result.h3ContinuumReceipt,
          {
            userPrompt: task.prompt,
            finalPrompt: task.prompt,
            promptHash: continuumPromptHash(task.prompt),
            createdAt: result.completedAt
          },
          result.h3ContinuumAsset?.assetId,
          versionId,
          result.completedAt,
          {
            parentTakeId: task.h3ContinuumParentTakeId,
            parentBranchId: task.h3ContinuumParentBranchId
          },
          createNativeTranslator(state.settings.uiLocale).t
        )
      : task.h3ContinuumSequence;
    const totalDuration = actualDuration ?? (managedContinuum
      ? (result.h3ContinuumReceipt?.requestedChunks ?? task.h3ContinuumTargetChunks ?? 1) * task.duration
      : task.trimEndSeconds - task.trimStartSeconds + generatedDuration);
    const h3ContextLatentPath = h3MotionContextPathFor(
      task,
      result.files,
      result.h3ContinuationData
    );
    const version: AssetVersion = {
      id: versionId, kind: "original", createdAt: result.completedAt,
      outputFilename: task.outputFilename, modelId: task.modelId,
      videoLoras: normalizeHistoryVideoLoras(task.videoLoras), width, height,
      duration: totalDuration, promptVersion: task.promptVersion, promptSource: task.promptSource, steps: task.steps,
      attentionMode: task.attentionMode, h3VideoVaeMode: task.h3VideoVaeMode, spectrumMode: task.spectrumMode,
      spectrumModelAwareMode: task.spectrumModelAwareMode, fps: task.fps,
      h3SparseAttentionMode: task.h3SparseAttentionMode,
      h3RuntimeMode: task.h3RuntimeMode,
      h3ComfyCompilerMode: task.h3ComfyCompilerMode,
      h3ExecutionPolicy: h3ExecutionPolicyFor(task),
      h3MemoryOptimizationMode: task.h3MemoryOptimizationMode,
      h3MemoryOptimizationUserSet: task.h3MemoryOptimizationUserSet,
      h3MemoryChunkRows: task.h3MemoryChunkRows,
      h3MemoryExecutionPlan: task.h3MemoryExecutionPlan,
      h3MemoryRuntimeEvidence: result.h3MemoryRuntimeEvidence,
      frameInterpolation: task.frameInterpolation, ratio: "source", motion: task.motion,
      h3LatentSaveMode: isMiniMaxH3Model(task.modelId) ? h3LatentSaveMode : undefined,
      h3SaveJointAv: isMiniMaxH3Model(task.modelId)
        ? h3LatentSaveModeSavesJointAv(h3LatentSaveMode)
        : undefined,
      h3AvOutputPolicy: isMiniMaxH3Model(task.modelId) ? task.h3AvOutputPolicy : undefined,
      seed: task.seed, performanceStats: result.performanceStats,
      workflowPath: task.workflowPath, comfyPromptId: result.promptId,
      comfyOutputs: result.comfyOutputs, files: result.files, startedAt: task.startedAt,
      h3ContextLatentPath,
      h3MotionContextSourceAsset: task.h3MotionContextAsset
        ? structuredClone(task.h3MotionContextAsset)
        : undefined,
      h3ContinuationData: h3ContinuationDataFor(task, result.h3ContinuationData),
      h3ContinuumSequence: managedSequence,
      h3ContinuumReceipt: result.h3ContinuumReceipt,
      h3AvAsset: result.h3ContinuumAsset ?? result.h3ContinuationData?.asset
    };
    const asset: HistoryAsset = {
      mediaKind: "video", id: result.id(), taskId: task.id,
      title: task.prompt.slice(0, 28) || "视频续写",
      outputFilename: task.outputFilename, createdAt: result.completedAt,
      updatedAt: result.completedAt, modelId: task.modelId,
      favorite: false, rating: null,
      tags: [],
      videoLoras: normalizeHistoryVideoLoras(task.videoLoras), duration: totalDuration,
      resolution: task.resolution, steps: task.steps, fps: task.fps,
      frameInterpolation: task.frameInterpolation, ratio: "source",
      promptVersion: task.promptVersion, promptSource: task.promptSource, attentionMode: task.attentionMode, h3VideoVaeMode: task.h3VideoVaeMode,
      spectrumMode: task.spectrumMode, spectrumModelAwareMode: task.spectrumModelAwareMode,
      h3SparseAttentionMode: task.h3SparseAttentionMode,
      h3RuntimeMode: task.h3RuntimeMode,
      h3ComfyCompilerMode: task.h3ComfyCompilerMode,
      h3ExecutionPolicy: h3ExecutionPolicyFor(task),
      h3MemoryOptimizationMode: task.h3MemoryOptimizationMode,
      h3MemoryOptimizationUserSet: task.h3MemoryOptimizationUserSet,
      h3MemoryChunkRows: task.h3MemoryChunkRows,
      h3MemoryExecutionPlan: task.h3MemoryExecutionPlan,
      h3MemoryRuntimeEvidence: result.h3MemoryRuntimeEvidence,
      motion: task.motion, prompt: task.prompt, seed: task.seed, inputMode: "video",
      sourceWidth: task.sourceWidth, sourceHeight: task.sourceHeight,
      sourceAssetId: task.sourceAssetId, sourceVersionId: task.sourceVersionId,
      h3ContextLatentPath,
      sourceVideoPath: task.sourceVideoPath, sourceVideoDuration: task.sourceVideoDuration,
      trimStartSeconds: task.trimStartSeconds, trimEndSeconds: task.trimEndSeconds,
      h3ReferenceSlots: task.h3ReferenceSlots?.map((slot) => ({ ...slot })),
      workflowPath: task.workflowPath, startedAt: task.startedAt,
      comfyPromptId: result.promptId, comfyOutputs: result.comfyOutputs,
      files: result.files, defaultVersionId: version.id, versions: [version]
    };
    state.history.unshift(asset);
    return;
  }
  const assetIndex = state.history.findIndex((asset) => asset.id === task.sourceAssetId);
  if (assetIndex < 0) throw new Error(createNativeTranslator(state.settings.uiLocale).t(uiKeys.upscaleChecks.historySourceMissing));
  const asset = state.history[assetIndex]!;
  const [targetWidth, targetHeight] = upscaleOutputDimensions(task, createNativeTranslator(state.settings.uiLocale).t);
  const version: AssetVersion = {
    id: result.id(), taskId: task.id, kind: "upscale", createdAt: result.completedAt,
    outputFilename: task.outputFilename, modelId: task.modelId,
    width: targetWidth, height: targetHeight, duration: task.duration,
    fps: task.modelId === "dlss5-konohamaru" && task.konohamaru?.frameInterpolation.enabled
      ? task.konohamaru.frameInterpolation.outputFps
      : task.fps,
    seed: task.seed, performanceStats: result.performanceStats,
    workflowPath: task.workflowPath, comfyPromptId: result.promptId,
    comfyOutputs: result.comfyOutputs, files: result.files,
    tileMode: task.tileMode, faceRestore: task.faceRestore, startedAt: task.startedAt,
    sourceAssetId: task.sourceAssetId, sourceVersionId: task.sourceVersionId,
    ...(task.h3Refiner ? { h3Refiner: structuredClone(task.h3Refiner), upscaleProvider: "kijai-h3-refiner", upscaleOperation: "latent-refine" } : {}),
    ...(task.tessera ? { tessera: structuredClone(task.tessera), upscaleProvider: "tessera", upscaleOperation: "guided-tiled-refine" } : {}),
    ...(task.modelId === "dlss5-sr" && task.dlss5
      ? {
          upscaleProvider: "dlss5",
          upscaleOperation: task.dlss5.operation,
          upscaleScale: task.dlss5.scale,
          upscaleQuality: task.dlss5.quality,
          upscaleGuideProfile: task.dlss5.guideProfile,
          upscaleNodeRevision: task.dlss5.nodeRevision,
          upscaleRuntimeBundleId: task.dlss5.runtimeBundleId
        }
      : {}),
    ...(task.modelId === AETHERSCALE_MODEL_ID && task.aetherScale
      ? {
          upscaleProvider: task.aetherScale.provider,
          upscaleOperation: task.aetherScale.operation,
          upscaleCarrierMode: task.aetherScale.mode,
          upscaleStyleProfile: task.aetherScale.styleProfile,
          upscaleMotionProfile: task.aetherScale.motionProfile,
          upscaleWarmupFrames: task.aetherScale.warmupFrames,
          upscaleSceneCutThreshold: task.aetherScale.sceneCutThreshold,
          upscaleNodeRevision: task.aetherScale.nodeRevision,
          upscaleRuntimeBundleId: task.aetherScale.runtimeBundleId
      }
      : {}),
    ...(task.modelId === "dlss5-konohamaru" && task.konohamaru
      ? {
          upscaleProvider: task.konohamaru.provider,
          upscaleOperation: task.konohamaru.operation,
          upscaleNrPreset: task.konohamaru.nrPreset,
          upscaleNrStyle: task.konohamaru.nrStyle,
          upscaleNrIntensity: task.konohamaru.nrIntensity,
          upscaleFrameOutputFps: task.konohamaru.frameInterpolation.enabled
            ? task.konohamaru.frameInterpolation.outputFps
            : undefined,
          upscaleDlssEngine: task.konohamaru.frameInterpolation.dlssEngine,
          upscaleNodeRevision: task.konohamaru.nodeRevision,
          upscaleRuntimeBundleId: task.konohamaru.runtimeBundleId
        }
      : {}),
    h3ContinuationData: h3ContinuationDataFor(task, result.h3ContinuationData)
  };
  asset.versions.push(version);
  asset.updatedAt = result.completedAt;
  asset.defaultVersionId = version.id;
  state.history.splice(assetIndex, 1);
  state.history.unshift(asset);
}
