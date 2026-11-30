import type { AppState, ComfyRuntimeState, GenerationQueueTask, H3AvLatentAsset, H3ContinuumReceipt, H3VideoVaeBackend, HistoryFile, ImageGenerationQueueTask, NativeAvContinuationData, QueueLifecycle, QueueTask, Settings, TaskPerformanceStats, TaskPreview, UpscaleQueueTask, VramStallWatchdogDiagnostics } from "../src/types.js";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  isImageGenerationQueueTask,
  nextQueueWaitingTask
} from "../src/core/queue.js";
import { isVideoOutputFilename } from "../src/core/comfy-output.js";
import { extractH3ContinuumExtendDiagnostics } from "../src/core/h3-continuum-diagnostics.js";
import { imageOutputFormatFromFilename } from "../src/core/image-workflow.js";
import {
  activityTimeoutMinutesForTask,
  extensionSafetyForTask,
  generationSafetyForTask,
  isMiniMaxH3ContinuumModel,
  isMiniMaxH3ContinuumManagedWorkflow,
  isMiniMaxH3Fl2vaModel,
  isMiniMaxH3Model,
  isMiniMaxH3R2vModel,
  normalizeH3Steps,
  outputDimensions
} from "../src/core/workflow.js";
import {
  type PreviewFrameMetadata,
  submitImageTask,
  submitTask,
  TaskStalledError,
  waitForTask
} from "./services/comfy-ui.js";
import { executeNativeSeedVr2Upscale } from "./services/seedvr2-upscale.js";
import { executeQueuedLongVideo, LongVideoPausedError } from "./services/long-video-queue.js";
import { startTaskPerformanceMonitor, type TaskPerformanceMonitor } from "./services/performance.js";
import { startAdaptiveVramWatchdog, type VramWatchdogMonitor } from "./services/vram-watchdog.js";
import { isLocalComfyUrl } from "./services/comfy-endpoint.js";
import { safeLogErrorMessage, type AppLogger } from "../src/infrastructure/app-logger.js";
import { upscaleTaskFromRequest } from "../src/core/queue-task-factory.js";
import type { StateRepository } from "./ports/state-repository.js";
import type { QueueWorkerController } from "./queue-worker.js";
import type { QueueTaskProgressPatch } from "./services/queue-task-state.js";
import {
  QueueExecutionSideEffects,
  type QueueExecutionSideEffectsDependencies,
  type QueueIsolationReason
} from "./services/queue-execution-side-effects.js";
import {
  VRAM_STALL_WATCHDOG_TUNING,
  evaluateVramStallWatchdog,
  type VramStallProgressEvent,
  type VramStallWatchdogPolicy,
  type VramStallWatchdogSample,
  type VramStallWatchdogState
} from "../src/core/vram-stall-watchdog.js";
import { VramPressureStallError } from "../src/core/recovery.js";
import type { TaskResourceSample } from "./services/performance.js";
import { createNativeTranslator } from "./ui-translator.js";
import { uiKeys } from "../src/core/i18n-keys.js";
import type { Translate } from "../src/core/i18n.js";

const performanceLogIntervalMs = 30_000;

function watchdogSampleFromResource(resource: TaskResourceSample): VramStallWatchdogSample {
  return {
    sampledAtMs: resource.sampledAtMs,
    ...(resource.vram == null
      ? {}
      : {
          vram: {
            usedMiB: resource.vram.usedMiB,
            totalMiB: resource.vram.totalMiB,
            remainingMiB: Math.max(0, resource.vram.totalMiB - resource.vram.usedMiB)
          }
        }),
    ...(resource.sharedGpuMemoryBytes == null
      ? {}
      : { sharedGpuMemoryBytes: resource.sharedGpuMemoryBytes }),
    hostMemory: {
      totalBytes: resource.memoryTotalBytes,
      availableBytes: resource.memoryAvailableBytes,
      committedBytes: resource.committedBytes ?? undefined,
      commitLimitBytes: resource.commitLimitBytes ?? undefined,
      pagesInputPerSec: resource.pagesInputPerSec ?? undefined,
      pagesOutputPerSec: resource.pagesOutputPerSec ?? undefined,
      hardFaultsPerSec: resource.hardFaultsPerSec ?? undefined
    },
    latency: {
      samplerTickLatenessMs: resource.samplerTickLatenessMs,
      nvidiaSmiDurationMs: resource.nvidiaSmiDurationMs,
      counterReadDurationMs: resource.counterReadDurationMs ?? undefined
    },
    gpuUtilization: resource.gpuPercent ?? undefined
  };
}

function remainingVramMiB(resource: TaskResourceSample): number | undefined {
  if (resource.vramUsedBytes == null || resource.vramTotalBytes == null || resource.vramTotalBytes < resource.vramUsedBytes) {
    return undefined;
  }
  const remaining = (resource.vramTotalBytes - resource.vramUsedBytes) / 1024 ** 2;
  return Number.isFinite(remaining) && remaining >= 0 ? remaining : undefined;
}

function isAppManagedLocalComfyRuntime(
  settings: Settings,
  runtimeState: ComfyRuntimeState | undefined
): boolean {
  if (!isLocalComfyUrl(settings.comfyUrl)) return false;
  return runtimeState === undefined || (
    runtimeState.ownership === "app" &&
    (runtimeState.phase === "ready" || runtimeState.phase === "degraded")
  );
}

function assertManagedContinuationHead(state: AppState, task: Exclude<QueueTask, ImageGenerationQueueTask>): void {
  const t = createNativeTranslator(state.settings.uiLocale).t;
  if (
    task.taskType !== "extension" ||
    task.h3ContinuumMode !== "managed" ||
    !task.sourceAssetId ||
    !task.sourceVersionId ||
    !task.h3ContinuumParentRevisionId ||
    task.h3ContinuumParentRevisionId === "pending"
  ) return;
  const asset = state.history.find((candidate) => candidate.id === task.sourceAssetId);
  const version = asset?.versions.find((candidate) => candidate.id === task.sourceVersionId);
  const sequence = version?.h3ContinuumSequence;
  if (!sequence) {
    throw new Error(t(uiKeys.queueExecution.parentMissing));
  }
  if (sequence.canonicalHead.revisionId !== task.h3ContinuumParentRevisionId) {
    throw new Error(t(uiKeys.queueExecution.parentHead, { bound: task.h3ContinuumParentRevisionId, current: sequence.canonicalHead.revisionId }));
  }
  if (task.h3ContinuumParentTakeId !== undefined && sequence.canonicalHead.takeId !== task.h3ContinuumParentTakeId) {
    throw new Error(t(uiKeys.queueExecution.parentTake));
  }
  if (task.h3ContinuumParentBranchId !== undefined && sequence.canonicalHead.branchId !== task.h3ContinuumParentBranchId) {
    throw new Error(t(uiKeys.queueExecution.parentBranch));
  }
}

function h3CreateFirstPassTask(task: GenerationQueueTask): GenerationQueueTask {
  return {
    ...task,
    workflowPath: fileURLToPath(new URL(
      "../workflows/minimax_h3_fl2va_first_pass_av_api.json",
      import.meta.url
    )),
    outputFilename: `h3-native-av/first-pass-${task.id}`,
    h3DeliveryResolution: undefined,
    h3FirstPassCheckpoint: undefined
  };
}

function h3CreateSecondPassTask(
  task: GenerationQueueTask,
  checkpoint: NonNullable<GenerationQueueTask["h3FirstPassCheckpoint"]>,
  state: AppState
): UpscaleQueueTask {
  const [targetWidth, targetOutputHeight] = outputDimensions({
    ...task,
    resolution: 1080
  });
  const upscale = upscaleTaskFromRequest({
    upscaleMode: "h3-native",
    sourceAssetId: task.id,
    sourceVersionId: checkpoint.artifact.artifactId,
    sourceFilePath: checkpoint.outputFile.absolutePath ?? "",
    sourceFilename: checkpoint.outputFile.filename,
    sourceWidth: checkpoint.artifact.width,
    sourceHeight: checkpoint.artifact.height,
    duration: task.duration,
    fps: checkpoint.artifact.fps,
    targetHeight: 1080,
    modelId: task.modelId,
    tileMode: "auto",
    faceRestore: false,
    h3NativeInput: {
      provider: "learned-3d",
      artifact: structuredClone(checkpoint.artifact),
      workflowPath: fileURLToPath(new URL(
        "../workflows/minimax_h3_fl2va_learned_3d_second_sample_av_api.json",
        import.meta.url
      )),
      learnedModelFilename: "minimax_h3_latent_upscaler_3d_bf16.safetensors",
      prompt: task.prompt,
      startImagePath: task.startImagePath,
      endImagePath: task.endImagePath,
      h3TimedGuides: task.h3TimedGuides?.map(slot => ({ ...slot })),
      scaleBy: 1080 / Math.min(checkpoint.artifact.width, checkpoint.artifact.height),
      h3VideoVaeMode: task.h3VideoVaeMode!,
      attentionMode: task.attentionMode!,
      h3SparseAttentionMode: task.h3SparseAttentionMode,
      h3RuntimeMode: task.h3RuntimeMode,
      h3ComfyCompilerMode: task.h3ComfyCompilerMode,
      steps: normalizeH3Steps(task.steps, task.modelId, task.videoLoras),
      videoLoras: task.videoLoras?.map((lora) => ({ ...lora })) ?? []
    }
  }, state, {
    now: () => new Date(task.createdAt),
    id: () => task.id,
    random: () => 0
  });
  return {
    ...upscale,
    outputFilename: task.outputFilename,
    targetWidth,
    targetOutputHeight,
    h3AvOutputPolicy: task.h3AvOutputPolicy
  };
}

async function cleanupH3CreateFirstPass(
  checkpoint: NonNullable<GenerationQueueTask["h3FirstPassCheckpoint"]>
): Promise<void> {
  const paths = [
    checkpoint.outputFile.absolutePath,
    checkpoint.artifact.payload.absolutePath,
    checkpoint.artifact.manifest.absolutePath
  ].filter((value): value is string => Boolean(value));
  await Promise.all(paths.map((filename) => fs.unlink(filename).catch(() => undefined)));
}

export interface QueueExecutorDependencies {
  store: StateRepository;
  logger: AppLogger;
  worker: QueueWorkerController;
  sendState(state: AppState): void;
  sendPreview(payload: TaskPreview): void;
  setQueueLifecycle(lifecycle: QueueLifecycle, taskId?: string): Promise<AppState>;
  updateTask(taskId: string, patch: Partial<QueueTask>): Promise<AppState>;
  updateTaskProgress(taskId: string, patch: QueueTaskProgressPatch): Promise<void>;
  ensureComfyUiReady(taskId: string, signal?: AbortSignal): Promise<void>;
  resolveTaskOutputDirectory(): Promise<string>;
  requireExistingImageOutput(result: unknown, outputRoot: string, alternateRoots?: string[]): Promise<HistoryFile[]>;
  requireExistingVideoOutput(result: unknown, alternateRoots?: string[]): Promise<HistoryFile[]>;
  findExistingH3MotionContextOutput?(expectedPath: string): Promise<HistoryFile | undefined>;
  releasePromptRuntime(settings: Settings): Promise<number>;
  prepareQueueRuntimeForTask(taskId: string, modelId: string, settings: Settings, reason: QueueIsolationReason): Promise<boolean>;
  stabilizeH3RuntimeBetweenTasks(taskId: string, modelId: string, settings: Settings, hasVideoLoras: boolean, queueWillContinue: boolean): Promise<boolean>;
  stopQueueRuntime(settings: Settings): Promise<boolean>;
  restartQueueRuntime(settings: Settings): Promise<{ ok: boolean; message: string }>;
  resolveH3VideoVaeModeForTask(task: QueueTask, settings: Settings): Promise<H3VideoVaeBackend | null>;
  getComfyRuntimeState?(): ComfyRuntimeState;
  commitH3NativeAvOutput(
    result: unknown,
    serializerNodeId: string,
    task: Exclude<QueueTask, ImageGenerationQueueTask>,
    completedAt: string
  ): Promise<NativeAvContinuationData>;
  registerH3ContinuumManagedOutput?(
    result: unknown,
    receiptNodeId: string,
    task: Exclude<QueueTask, ImageGenerationQueueTask>,
    completedAt: string
  ): Promise<{
    receipt: H3ContinuumReceipt;
    assets: H3AvLatentAsset[];
    assetsByChunkIndex: Record<number, H3AvLatentAsset>;
  }>;
  settingsForTask(task: QueueTask | undefined, settings: Settings): Settings;
  errorMeta(error: unknown): Record<string, unknown>;
  taskStageStartedAt: Map<string, { stage: string; startedAt: number }>;
  sideEffects?: QueueExecutionSideEffects;
}

export function createQueueExecutor(deps: QueueExecutorDependencies): () => Promise<void> {
  const {
    store,
    logger,
    worker: queueWorkerController,
    sendState,
    sendPreview,
    setQueueLifecycle,
    updateTask,
    updateTaskProgress,
    ensureComfyUiReady,
    resolveTaskOutputDirectory,
    requireExistingImageOutput,
    requireExistingVideoOutput,
    findExistingH3MotionContextOutput,
    releasePromptRuntime,
    prepareQueueRuntimeForTask: prepareQueueRuntime,
    stabilizeH3RuntimeBetweenTasks,
    stopQueueRuntime,
    restartQueueRuntime,
    resolveH3VideoVaeModeForTask,
    commitH3NativeAvOutput,
    settingsForTask: comfyUiSettingsForQueueTask,
    errorMeta: errorLogMeta,
    taskStageStartedAt
  } = deps;
  const sideEffectsDependencies: QueueExecutionSideEffectsDependencies = {
    store,
    logger,
    sendState,
    updateTask,
    resolveTaskOutputDirectory,
    requireExistingImageOutput,
    requireExistingVideoOutput,
    prepareQueueRuntimeForTask: prepareQueueRuntime,
    stabilizeH3RuntimeBetweenTasks,
    stopQueueRuntime,
    restartQueueRuntime,
    settingsForTask: comfyUiSettingsForQueueTask,
    getComfyRuntimeState: deps.getComfyRuntimeState,
    errorMeta: errorLogMeta
  };
  const sideEffects = deps.sideEffects ?? new QueueExecutionSideEffects(sideEffectsDependencies);
  const t: Translate = (key, params) => createNativeTranslator(store.get().settings.uiLocale).t(key, params);

  async function executeImageGenerationQueueTask(
    task: ImageGenerationQueueTask,
    settingsAtClaim: Settings | undefined,
    releasePromptModel: (signal: AbortSignal) => Promise<void>
  ): Promise<void> {
    const controller = queueWorkerController.beginTask();
    const taskStartedAt = Date.now();
    const appliedWatchdogMinutes = task.vramStallWatchdogMinutesApplied ??
      settingsAtClaim?.vramStallWatchdogMinutes ??
      store.get().settings.vramStallWatchdogMinutes;
    const watchdogPolicy: VramStallWatchdogPolicy = {
      enabledMinutes: appliedWatchdogMinutes
    };
    const watchdogSettings = settingsAtClaim ?? store.get().settings;
    const watchdogConfigured = appliedWatchdogMinutes !== 0;
    let watchdogEligible = watchdogConfigured && isLocalComfyUrl(watchdogSettings.comfyUrl);
    let vramWatchdog: VramWatchdogMonitor | undefined;
    let vramStallWatchdogState: VramStallWatchdogState | undefined;
    let vramStallWatchdogDiagnostics: VramStallWatchdogDiagnostics | undefined;
    let vramStallWatchdogError: VramPressureStallError | undefined;
    let watchdogStageUpdate: Promise<unknown> | undefined;
    let watchdogPerformanceStats: TaskPerformanceStats | undefined;
    let activePerformanceMonitor: TaskPerformanceMonitor | undefined;
    let watchdogValidSampleCount = 0;
    let watchdogPressureSampleCount = 0;
    let watchdogMemoryPressureSampleCount = 0;
    const watchdogPressureFamilyCounts: Partial<Record<"wddm-memory" | "dedicated-vram" | "shared-gpu-memory" | "host-memory" | "latency" | "gpu-activity", number>> = {};
    const watchdogTelemetryMissing = new Set<string>();
    let watchdogPeakSharedGpuMemoryBytes: number | undefined;
    let watchdogMinimumHostAvailableBytes: number | undefined;
    let watchdogPeakHostCommittedRatio: number | undefined;
    let watchdogPeakPageActivityPerSec: number | undefined;
    let watchdogPeakSamplerTickLatenessMs: number | undefined;
    let watchdogPeakNvidiaSmiDurationMs: number | undefined;
    let watchdogPeakCounterReadDurationMs: number | undefined;
    let lowVramWarningActive = false;
    let lowVramMonitoringActive = false;
    const resetWatchdogDiagnostics = (): void => {
      watchdogValidSampleCount = 0;
      watchdogPressureSampleCount = 0;
      watchdogMemoryPressureSampleCount = 0;
      for (const family of Object.keys(watchdogPressureFamilyCounts)) delete watchdogPressureFamilyCounts[family as keyof typeof watchdogPressureFamilyCounts];
      watchdogTelemetryMissing.clear();
      watchdogPeakSharedGpuMemoryBytes = undefined;
      watchdogMinimumHostAvailableBytes = undefined;
      watchdogPeakHostCommittedRatio = undefined;
      watchdogPeakPageActivityPerSec = undefined;
      watchdogPeakSamplerTickLatenessMs = undefined;
      watchdogPeakNvidiaSmiDurationMs = undefined;
      watchdogPeakCounterReadDurationMs = undefined;
    };
    const queueWatchdogStage = (stage: string): void => {
      const previous = watchdogStageUpdate ?? Promise.resolve();
      watchdogStageUpdate = previous
        .then(() => updateTask(task.id, { stage }))
        .catch(() => undefined);
    };
    const observeVramHeadroom = (resource: TaskResourceSample): void => {
      if (!watchdogEligible) return;
      const remainingMiB = remainingVramMiB(resource);
      if (remainingMiB === undefined) return;
      if (remainingMiB < VRAM_STALL_WATCHDOG_TUNING.dedicatedVramWarningMiB && !lowVramWarningActive) {
        lowVramWarningActive = true;
        logger.warn("performance", "vram-headroom-warning", "Dedicated GPU memory headroom is below 1 GiB", {
          taskId: task.id,
          taskType: task.taskType,
          modelId: task.modelId,
          remainingVramMiB: Math.round(remainingMiB),
          vramTotalMiB: resource.vramTotalBytes == null ? null : Math.round(resource.vramTotalBytes / 1024 ** 2)
        });
        queueWatchdogStage(t(uiKeys.queueExecution.vramWarning));
      }
      if (remainingMiB < VRAM_STALL_WATCHDOG_TUNING.dedicatedVramMonitoringMiB && !lowVramMonitoringActive) {
        lowVramMonitoringActive = true;
        logger.warn("performance", "vram-headroom-monitoring", "Dedicated GPU memory headroom is below 800 MiB; continuous stall monitoring started", {
          taskId: task.id,
          taskType: task.taskType,
          modelId: task.modelId,
          remainingVramMiB: Math.round(remainingMiB),
          watchdogWindowMinutes: appliedWatchdogMinutes
        });
        queueWatchdogStage(t(uiKeys.queueExecution.vramMonitoring));
      }
      if ((lowVramMonitoringActive || lowVramWarningActive) && remainingMiB >= VRAM_STALL_WATCHDOG_TUNING.dedicatedVramWarningMiB) {
        lowVramMonitoringActive = false;
        lowVramWarningActive = false;
        logger.info("performance", "vram-headroom-recovered", "Dedicated GPU memory headroom recovered; low-headroom monitoring cleared", {
          taskId: task.id,
          taskType: task.taskType,
          modelId: task.modelId,
          remainingVramMiB: Math.round(remainingMiB)
        });
        queueWatchdogStage(t(uiKeys.queueExecution.vramRecovered));
      }
    };
    const beginWatchdogObservation = (): void => {
      if (!watchdogEligible || vramStallWatchdogError) return;
      resetWatchdogDiagnostics();
      vramStallWatchdogDiagnostics = undefined;
      const started = evaluateVramStallWatchdog(
        undefined,
        { type: "start", atMs: Date.now() },
        watchdogPolicy
      );
      vramStallWatchdogState = started.state;
      logger.info("performance", "vram-stall-observing", "VRAM stall watchdog started for submitted local image task", {
        taskId: task.id,
        taskType: task.taskType,
        modelId: task.modelId,
        windowMinutes: appliedWatchdogMinutes,
        automaticRetryAttempt: task.automaticRetryAttempt ?? 0
      });
    };
    const pauseWatchdogObservation = (): void => {
      if (!vramStallWatchdogState) return;
      vramStallWatchdogState = undefined;
    };
    const onProductiveProgress = (event: VramStallProgressEvent): void => {
      if (
        controller.signal.aborted ||
        !vramStallWatchdogState ||
        vramStallWatchdogError
      ) return;
      const evaluation = evaluateVramStallWatchdog(
        vramStallWatchdogState,
        event,
        watchdogPolicy
      );
      vramStallWatchdogState = evaluation.state;
    };
    const onResourceSample = (resource: TaskResourceSample): void => {
      activePerformanceMonitor?.recordResourceSample?.(resource);
      if (
        controller.signal.aborted ||
        !watchdogEligible ||
        vramStallWatchdogError
      ) return;
      observeVramHeadroom(resource);
      if (!vramStallWatchdogState) return;
      const hostPages = [
        resource.pagesInputPerSec,
        resource.pagesOutputPerSec,
        resource.hardFaultsPerSec
      ].filter((value): value is number => value != null && Number.isFinite(value));
      watchdogPeakSharedGpuMemoryBytes = resource.sharedGpuMemoryBytes == null
        ? watchdogPeakSharedGpuMemoryBytes
        : Math.max(watchdogPeakSharedGpuMemoryBytes ?? 0, resource.sharedGpuMemoryBytes);
      watchdogMinimumHostAvailableBytes = watchdogMinimumHostAvailableBytes == null
        ? resource.memoryAvailableBytes
        : Math.min(watchdogMinimumHostAvailableBytes, resource.memoryAvailableBytes);
      if (resource.commitLimitBytes != null && resource.committedBytes != null && resource.commitLimitBytes > 0) {
        watchdogPeakHostCommittedRatio = Math.max(
          watchdogPeakHostCommittedRatio ?? 0,
          resource.committedBytes / resource.commitLimitBytes
        );
      }
      if (hostPages.length) watchdogPeakPageActivityPerSec = Math.max(watchdogPeakPageActivityPerSec ?? 0, ...hostPages);
      watchdogPeakSamplerTickLatenessMs = Math.max(watchdogPeakSamplerTickLatenessMs ?? 0, resource.samplerTickLatenessMs);
      watchdogPeakNvidiaSmiDurationMs = Math.max(watchdogPeakNvidiaSmiDurationMs ?? 0, resource.nvidiaSmiDurationMs);
      if (resource.counterReadDurationMs != null) {
        watchdogPeakCounterReadDurationMs = Math.max(watchdogPeakCounterReadDurationMs ?? 0, resource.counterReadDurationMs);
      }
      const evaluation = evaluateVramStallWatchdog(
        vramStallWatchdogState,
        { type: "sample", sample: watchdogSampleFromResource(resource) },
        watchdogPolicy
      );
      vramStallWatchdogState = evaluation.state;
      for (const missing of evaluation.evidence?.missing ?? evaluation.state.lastTelemetryMissing) {
        watchdogTelemetryMissing.add(missing);
      }
      if (evaluation.evidence?.valid) watchdogValidSampleCount += 1;
      if (evaluation.evidence?.qualifies) watchdogPressureSampleCount += 1;
      if (evaluation.evidence && evaluation.evidence.memoryFamilies.length > 0) watchdogMemoryPressureSampleCount += 1;
      for (const family of evaluation.evidence?.families ?? []) {
        watchdogPressureFamilyCounts[family] = (watchdogPressureFamilyCounts[family] ?? 0) + 1;
      }
      if (evaluation.action !== "triggered") return;
      vramStallWatchdogDiagnostics = {
        triggerAt: new Date(resource.sampledAtMs).toISOString(),
        windowMinutes: appliedWatchdogMinutes,
        noProgressSeconds: Math.max(0, Math.round((resource.sampledAtMs - (evaluation.state.lastProductiveProgressAtMs ?? resource.sampledAtMs)) / 1000)),
        validSampleCount: watchdogValidSampleCount,
        pressureSampleCount: watchdogPressureSampleCount,
        memoryPressureSampleCount: watchdogMemoryPressureSampleCount,
        pressureFamilyCounts: { ...watchdogPressureFamilyCounts },
        ...(watchdogPeakSharedGpuMemoryBytes === undefined ? {} : { peakSharedGpuMemoryBytes: watchdogPeakSharedGpuMemoryBytes }),
        ...(watchdogMinimumHostAvailableBytes === undefined ? {} : { minimumHostAvailableBytes: watchdogMinimumHostAvailableBytes }),
        ...(watchdogPeakHostCommittedRatio === undefined ? {} : { peakHostCommittedRatio: watchdogPeakHostCommittedRatio }),
        ...(watchdogPeakPageActivityPerSec === undefined ? {} : { peakPageActivityPerSec: watchdogPeakPageActivityPerSec }),
        ...(watchdogPeakSamplerTickLatenessMs === undefined ? {} : { peakSamplerTickLatenessMs: watchdogPeakSamplerTickLatenessMs }),
        ...(watchdogPeakNvidiaSmiDurationMs === undefined ? {} : { peakNvidiaSmiDurationMs: watchdogPeakNvidiaSmiDurationMs }),
        ...(watchdogPeakCounterReadDurationMs === undefined ? {} : { peakCounterReadDurationMs: watchdogPeakCounterReadDurationMs }),
        telemetryMissing: [...watchdogTelemetryMissing],
        recoveryAttempt: task.automaticRetryAttempt ?? 0
      };
      vramStallWatchdogError = new VramPressureStallError(
        t(uiKeys.queueExecution.imageStall),
        vramStallWatchdogDiagnostics
      );
      logger.error("performance", "vram-stall-triggered", "VRAM stall watchdog triggered image task recovery", {
        taskId: task.id,
        taskType: task.taskType,
        modelId: task.modelId,
        ...vramStallWatchdogDiagnostics
      });
      queueWatchdogStage(t(uiKeys.queueExecution.stallRecovery));
      vramWatchdog?.stop();
      controller.abort(vramStallWatchdogError);
    };
    logger.info("queue", "task-started", "Image batch task execution started", {
      taskId: task.id,
      taskType: task.taskType,
      modelId: task.modelId,
      runCount: task.runs.length,
      outputCount: task.outputCount,
      qualityProfile: task.qualityProfile,
      outputFormat: task.outputFormat
    });
    try {
      await updateTask(task.id, {
        status: "running",
        progress: 1,
        stage: t(uiKeys.queueExecution.prepareImages),
        startedAt: new Date().toISOString(),
        error: undefined
      });
      await releasePromptModel(controller.signal);
      await sideEffects.prepareTaskRuntime(task, controller.signal, false);
      await ensureComfyUiReady(task.id, controller.signal);
      const runtimeState = deps.getComfyRuntimeState?.();
      watchdogEligible = watchdogConfigured && isAppManagedLocalComfyRuntime(watchdogSettings, runtimeState);
      if (watchdogConfigured && !watchdogEligible) {
        logger.info("performance", "vram-stall-disabled-runtime-ownership", "VRAM stall watchdog stayed fail-open because image task ComfyUI is not app-managed", {
          taskId: task.id,
          taskType: task.taskType,
          modelId: task.modelId,
          runtimePhase: runtimeState?.phase ?? "unknown",
          runtimeOwnership: runtimeState?.ownership ?? "unknown"
        });
      }
      if (watchdogEligible) {
        vramWatchdog = startAdaptiveVramWatchdog(
          controller,
          (_pressure, _utilization, sample) => activePerformanceMonitor?.recordGpuSample(sample),
          { includeWindowsCounters: true, onResourceSample }
        );
      }
      const totalRuns = Math.max(1, task.runs.length);
      for (const plannedRun of task.runs) {
        const current = store.get().queue.find((item) => item.id === task.id);
        if (!current || !isImageGenerationQueueTask(current)) return;
        const run = current.runs.find((item) => item.id === plannedRun.id);
        if (!run || run.status === "completed") continue;
        const runStartedAt = new Date().toISOString();
        await sideEffects.beginImageRun(task.id, run.id, runStartedAt, totalRuns);
        const monitor = startTaskPerformanceMonitor();
        activePerformanceMonitor = monitor;
        try {
          const submitted = await submitImageTask(
            current,
            { ...run, status: "running" },
            comfyUiSettingsForQueueTask(task, settingsAtClaim ?? store.get().settings),
            controller.signal
          );
          sideEffects.markTaskSubmitted(task, false);
          beginWatchdogObservation();
          let lastProgress = -1;
          const result = await waitForTask(
            submitted.promptId,
            submitted.clientId,
            submitted.nodeTypes,
            store.get().settings,
            20,
            controller.signal,
            (progress, stage, _determinate, workProgress) => {
              const batchProgress = ((run.index + Math.max(0, progress) / 100) / totalRuns) * 100;
              if (Math.round(batchProgress) < lastProgress + 2 && progress < 100) return;
              lastProgress = Math.round(batchProgress);
              void updateTaskProgress(task.id, {
                progress: Math.min(99, batchProgress),
                stage: t(uiKeys.queueExecution.imageProgress, { index: run.index + 1, total: totalRuns, stage }),
                workProgress
              });
            },
            (dataUrl, source, metadata) => {
              sendPreview({
                taskId: task.id,
                dataUrl,
                source,
                ...metadata
              });
            },
            () => true,
            { taskId: task.id, modelId: task.modelId },
            undefined,
            undefined,
            onProductiveProgress
          );
          pauseWatchdogObservation();
          const files = await sideEffects.trackImageOutput(result, task);
          const file = files.find((candidate) => imageOutputFormatFromFilename(candidate.filename) === "png");
          if (!file) throw new Error(t(uiKeys.queueExecution.imageMissing));
          const performanceStats = monitor.stop();
          activePerformanceMonitor = undefined;
          const completedAt = new Date().toISOString();
          const versionId = crypto.randomUUID();
          await sideEffects.recordImageRun({
            taskId: task.id,
            run,
            startedAt: runStartedAt,
            completedAt,
            versionId,
            file,
            promptId: submitted.promptId,
            comfyOutputs: result,
            performanceStats
          });
        } catch (error) {
          const watchdogFailure = Boolean(vramStallWatchdogError) || error instanceof VramPressureStallError;
          const performanceStats = monitor.stop();
          activePerformanceMonitor = undefined;
          const persistedPerformanceStats = vramStallWatchdogDiagnostics
            ? { ...performanceStats, vramStallWatchdog: vramStallWatchdogDiagnostics }
            : performanceStats;
          if (watchdogFailure) watchdogPerformanceStats = persistedPerformanceStats;
          await sideEffects.failImageRun(
            task.id,
            run.id,
            controller.signal.aborted && !watchdogFailure,
            error,
            persistedPerformanceStats
          );
          throw error;
        }
      }
      await sideEffects.completeImageTask(task, taskStartedAt);
    } catch (error) {
      const watchdogFailure = Boolean(vramStallWatchdogError) || error instanceof VramPressureStallError;
      const aborted = controller.signal.aborted && !watchdogFailure;
      const message = aborted
        ? t(uiKeys.queueExecution.imageCancelled)
        : error instanceof Error
          ? error.message
          : String(error);
      if (!aborted) {
        logger.error("queue", "image-task-failed", "图片任务运行失败，已标记错误并跳过", {
          taskId: task.id,
          modelId: task.modelId,
          error: message,
          durationSeconds: Math.round((Date.now() - taskStartedAt) / 1000),
          ...errorLogMeta(error)
        });
      }
      if (watchdogFailure) {
        await watchdogStageUpdate;
        await sideEffects.recoverFailure(task, error, false, false, watchdogPerformanceStats);
      } else {
        await updateTask(task.id, {
          status: aborted ? "cancelled" : "failed",
          error: message
        });
      }
    } finally {
      vramWatchdog?.stop();
      activePerformanceMonitor = undefined;
      await sideEffects.releaseImageRuntime(store.get().settings).catch((error) => {
        logger.warn("comfy", "image-release-failed", "Failed to release image model memory after batch", {
          taskId: task.id,
          error: safeLogErrorMessage(error)
        });
      });
      queueWorkerController.endTask(controller);
    }
  }
  
  async function executeQueue(): Promise<void> {
    let promptModelReleased = false;
    // Every task family must hand off the same resident prompt runtime before
    // starting/loading its GPU runtime. Share once per worker, including mixed queues.
    const releasePromptModel = async (taskId: string, signal: AbortSignal): Promise<void> => {
      signal.throwIfAborted();
      if (promptModelReleased) return;
      await updateTask(taskId, { progress: 1, stage: t(uiKeys.queueExecution.releasePrompt) });
      signal.throwIfAborted();
      const unloaded = await releasePromptRuntime(store.get().settings);
      signal.throwIfAborted();
      promptModelReleased = true;
      logger.info("queue", "prompt-runtime-released", "Prompt runtime handoff completed before queue runtime startup", { taskId, unloaded });
      if (unloaded > 0) await updateTask(taskId, { progress: 1, stage: t(uiKeys.queueExecution.promptReleased) });
      signal.throwIfAborted();
    };
    while (store.get().queueRunning) {
      const current = store.get();
      const nextTask = nextQueueWaitingTask(
        current.queue,
        current.queuePauseBoundary
      );
      if (!nextTask) break;
      await setQueueLifecycle("running", nextTask.id);
      // Claim the task conditionally in the same store mutation. A cancel can
      // arrive after selection; an unconditional later update would otherwise
      // resurrect the cancelled task as running.
      const claim = await sideEffects.claimTask(nextTask.id);
      const { claimed, settingsAtClaim } = claim;
      if (!claimed) {
        if (!store.get().queueRunning) break;
        continue;
      }
      // The store write is asynchronous. Re-check after it settles so a cancel
      // handled in that gap cannot be overwritten by the execution branch.
      const claimedTask = store.get().queue.find((item) => item.id === nextTask.id);
      if (!store.get().queueRunning || claimedTask?.status !== "running") continue;
      if (isImageGenerationQueueTask(claimedTask)) {
        await executeImageGenerationQueueTask(claimedTask, settingsAtClaim,
          (signal) => releasePromptModel(claimedTask.id, signal));
        continue;
      }
      let task: Exclude<QueueTask, ImageGenerationQueueTask> = claimedTask;
      const appliedWatchdogMinutes = task.vramStallWatchdogMinutesApplied ??
        settingsAtClaim?.vramStallWatchdogMinutes ??
        store.get().settings.vramStallWatchdogMinutes;
      const watchdogPolicy: VramStallWatchdogPolicy = {
        enabledMinutes: appliedWatchdogMinutes
      };
      const watchdogConfigured = appliedWatchdogMinutes !== 0;
      const watchdogSettings = settingsAtClaim ?? store.get().settings;
      let watchdogEligible = watchdogConfigured && isLocalComfyUrl(watchdogSettings.comfyUrl);
      const executionStartedAt = Date.now();
      logger.info("queue", "task-started", "Queue task execution started", {
        taskId: task.id,
        taskType: task.taskType,
        modelId: task.modelId,
        automaticRetryAttempt: task.automaticRetryAttempt ?? 0,
        automaticRetryLimit: store.get().settings.autoRetryCount,
        duration: task.duration,
        fps: task.fps,
        startedAt: new Date(executionStartedAt).toISOString(),
        attentionMode: task.taskType === "upscale" ? "not-applicable" : task.attentionMode ?? "sage",
        spectrumMode: task.taskType === "upscale" ? "not-applicable" : task.spectrumMode ?? "off",
        ...(task.taskType === "upscale"
          ? {
              sourceWidth: task.sourceWidth,
              sourceHeight: task.sourceHeight,
              targetWidth: task.targetWidth,
              targetHeight: task.targetHeight
            }
          : {})
      });
      const activeController = queueWorkerController.beginTask();
      let vramWatchdog: VramWatchdogMonitor | undefined;
      let vramStallWatchdogState: VramStallWatchdogState | undefined;
      let vramStallWatchdogDiagnostics: VramStallWatchdogDiagnostics | undefined;
      let vramStallWatchdogError: VramPressureStallError | undefined;
      let watchdogStageUpdate: Promise<unknown> | undefined;
      let watchdogValidSampleCount = 0;
      let watchdogPressureSampleCount = 0;
      let watchdogMemoryPressureSampleCount = 0;
      const watchdogPressureFamilyCounts: Partial<Record<"wddm-memory" | "dedicated-vram" | "shared-gpu-memory" | "host-memory" | "latency" | "gpu-activity", number>> = {};
      const watchdogTelemetryMissing = new Set<string>();
      let watchdogPeakSharedGpuMemoryBytes: number | undefined;
      let watchdogMinimumHostAvailableBytes: number | undefined;
      let watchdogPeakHostCommittedRatio: number | undefined;
      let watchdogPeakPageActivityPerSec: number | undefined;
      let watchdogPeakSamplerTickLatenessMs: number | undefined;
      let watchdogPeakNvidiaSmiDurationMs: number | undefined;
      let watchdogPeakCounterReadDurationMs: number | undefined;
      let watchdogPeakComfyRoundTripMs: number | undefined;
      let lowVramWarningActive = false;
      let lowVramMonitoringActive = false;
      let taskPerformanceMonitor: TaskPerformanceMonitor | undefined;
      let taskPerformanceStats: TaskPerformanceStats | undefined;
      let h3TokenCount: number | undefined;
      let performanceLogTimer: ReturnType<typeof setInterval> | undefined;
      let performanceLogInFlight = false;
      const performanceWarnings = new Set<string>();
      let h3LivePreviewActive = false;
      let h3LivePreviewFrames = 0;
      let h3PreviewFirstFrameDelaySeconds: number | undefined;
      let h3PreviewStartedAt = 0;
      let h3PreviewOutcomeLogged = false;
      const queueWatchdogStage = (stage: string): void => {
        const previous = watchdogStageUpdate ?? Promise.resolve();
        watchdogStageUpdate = previous
          .then(() => updateTask(task.id, { stage }))
          .catch(() => undefined);
      };
      const observeVramHeadroom = (resource: TaskResourceSample): void => {
        if (!watchdogEligible) return;
        const remainingMiB = remainingVramMiB(resource);
        if (remainingMiB === undefined) return;
        if (remainingMiB < VRAM_STALL_WATCHDOG_TUNING.dedicatedVramWarningMiB && !lowVramWarningActive) {
          lowVramWarningActive = true;
          logger.warn("performance", "vram-headroom-warning", "Dedicated GPU memory headroom is below 1 GiB", {
            taskId: task.id,
            taskType: task.taskType,
            modelId: task.modelId,
            remainingVramMiB: Math.round(remainingMiB),
            vramTotalMiB: resource.vramTotalBytes == null ? null : Math.round(resource.vramTotalBytes / 1024 ** 2)
          });
          queueWatchdogStage(t(uiKeys.queueExecution.vramWarning));
        }
        if (remainingMiB < VRAM_STALL_WATCHDOG_TUNING.dedicatedVramMonitoringMiB && !lowVramMonitoringActive) {
          lowVramMonitoringActive = true;
          logger.warn("performance", "vram-headroom-monitoring", "Dedicated GPU memory headroom is below 800 MiB; continuous stall monitoring started", {
            taskId: task.id,
            taskType: task.taskType,
            modelId: task.modelId,
            remainingVramMiB: Math.round(remainingMiB),
            watchdogWindowMinutes: appliedWatchdogMinutes
          });
          queueWatchdogStage(t(uiKeys.queueExecution.vramMonitoring));
        }
        if ((lowVramMonitoringActive || lowVramWarningActive) && remainingMiB >= VRAM_STALL_WATCHDOG_TUNING.dedicatedVramWarningMiB) {
          lowVramMonitoringActive = false;
          lowVramWarningActive = false;
          logger.info("performance", "vram-headroom-recovered", "Dedicated GPU memory headroom recovered; low-headroom monitoring cleared", {
            taskId: task.id,
            taskType: task.taskType,
            modelId: task.modelId,
            remainingVramMiB: Math.round(remainingMiB)
          });
          queueWatchdogStage(t(uiKeys.queueExecution.vramRecovered));
        }
      };
      const onProductiveProgress = (event: VramStallProgressEvent): void => {
        if (
          activeController.signal.aborted ||
          !vramStallWatchdogState ||
          vramStallWatchdogError
        ) return;
        const evaluation = evaluateVramStallWatchdog(
          vramStallWatchdogState,
          event,
          watchdogPolicy
        );
        vramStallWatchdogState = evaluation.state;
        if (evaluation.action === "suspect-cleared") {
          logger.info("performance", "vram-stall-suspect-cleared", "VRAM stall watchdog candidate cleared by productive progress", {
            taskId: task.id,
            taskType: task.taskType,
            modelId: task.modelId,
            reason: evaluation.reason ?? "productive-progress"
          });
        }
      };
      const beginWatchdogObservation = (): void => {
        if (!watchdogEligible || vramStallWatchdogError) return;
        const started = evaluateVramStallWatchdog(
          undefined,
          { type: "start", atMs: Date.now() },
          watchdogPolicy
        );
        vramStallWatchdogState = started.state;
        logger.info("performance", "vram-stall-observing", "VRAM stall watchdog started for submitted local task", {
          taskId: task.id,
          taskType: task.taskType,
          modelId: task.modelId,
          windowMinutes: appliedWatchdogMinutes,
          automaticRetryAttempt: task.automaticRetryAttempt ?? 0
        });
      };
      const pauseWatchdogObservation = (): void => {
        if (!vramStallWatchdogState) return;
        vramStallWatchdogState = undefined;
      };
      const logH3PreviewOutcome = (outcome: "completed" | "failed" | "cancelled"): void => {
        if (!h3LivePreviewActive || h3PreviewOutcomeLogged) return;
        h3PreviewOutcomeLogged = true;
        const meta = {
          taskId: task.id,
          modelId: task.modelId,
          outcome,
          frames: h3LivePreviewFrames,
          firstFrameDelaySeconds: h3PreviewFirstFrameDelaySeconds ?? null
        };
        if (h3LivePreviewFrames === 0) {
          logger.warn(
            "comfy",
            "h3-live-preview-no-frame",
            "H3 TAE live preview was enabled, but no preview frame reached the app",
            meta
          );
        } else {
          logger.info("comfy", "h3-live-preview-summary", "H3 TAE live preview summary", meta);
        }
      };
      try {
        if (isMiniMaxH3Model(task.modelId) && !(task.longVideoExecution || task.longVideoRunSource)) {
          const h3VideoVaeMode = await resolveH3VideoVaeModeForTask(
            task,
            settingsAtClaim ?? store.get().settings
          );
          if (!h3VideoVaeMode) {
            throw new Error(t(uiKeys.queueExecution.vaeMissing));
          }
          const resolvedState = await updateTask(task.id, {
            h3VideoVaeMode
          });
          const resolvedTask = resolvedState.queue.find((item) => item.id === task.id);
          if (!resolvedTask || resolvedTask.status !== "running" || isImageGenerationQueueTask(resolvedTask)) continue;
          task = resolvedTask;
          logger.info("queue", "h3-video-vae-selected", "Resolved H3 video VAE for the claimed task", {
            taskId: task.id,
            modelId: task.modelId,
            h3VideoVaeMode
          });
        }
        if (task.taskType === "generation" && !task.longVideoPlan) {
          const safety = generationSafetyForTask(task, store.get().settings.uiLocale);
          if (!safety.safe) throw new Error(safety.message);
        } else if (task.taskType === "extension" && !task.longVideoPlan) {
          const safety = extensionSafetyForTask(task, store.get().settings.uiLocale);
          if (!safety.safe) throw new Error(safety.message);
        }
        await updateTask(task.id, {
          status: "running",
          progress: 1,
          stage: t(uiKeys.queueExecution.submit),
          startedAt: new Date().toISOString(),
          error: undefined
        });
        taskPerformanceMonitor = startTaskPerformanceMonitor();
        const logPerformanceSnapshot = async (): Promise<void> => {
          if (!taskPerformanceMonitor || performanceLogInFlight) return;
          performanceLogInFlight = true;
          try {
            const sample = await taskPerformanceMonitor.snapshot();
            const mib = (bytes: number | null): number | null =>
              bytes == null ? null : Math.round(bytes / 1024 ** 2);
            const warnOnce = (
              key: string,
              message: string,
              meta: Record<string, unknown>
            ): void => {
              if (performanceWarnings.has(key)) return;
              performanceWarnings.add(key);
              logger.warn("performance", key, message, {
                taskId: task.id,
                taskType: task.taskType,
                modelId: task.modelId,
                ...meta
              });
            };
            const memoryRatio = sample.memoryTotalBytes > 0
              ? sample.memoryUsedBytes / sample.memoryTotalBytes
              : 0;
            if (sample.vramUsedBytes == null || sample.vramTotalBytes == null) {
              warnOnce(
                "gpu-telemetry-unavailable",
                "GPU telemetry is unavailable; nvidia-smi returned no usable sample",
                {}
              );
            } else if (sample.vramUsedBytes / sample.vramTotalBytes >= 0.95) {
              warnOnce(
                "vram-near-limit",
                "GPU VRAM is near capacity",
                {
                  vramUsedMiB: mib(sample.vramUsedBytes),
                  vramTotalMiB: mib(sample.vramTotalBytes),
                  usagePercent: Math.round(sample.vramUsedBytes / sample.vramTotalBytes * 100)
                }
              );
            }
            if (sample.sharedGpuMemoryBytes != null && sample.sharedGpuMemoryBytes >= 2 * 1024 ** 3) {
              warnOnce(
                "shared-gpu-memory-high",
                "GPU shared memory usage is high",
                { sharedGpuMemoryMiB: mib(sample.sharedGpuMemoryBytes) }
              );
            }
            if (sample.gpuTemperatureC != null && sample.gpuTemperatureC >= 85) {
              warnOnce(
                "gpu-temperature-high",
                "GPU temperature is high",
                { gpuTemperatureC: Math.round(sample.gpuTemperatureC) }
              );
            }
            if (memoryRatio >= 0.9) {
              warnOnce(
                "system-memory-high",
                "System memory usage is high",
                { memoryUsedMiB: mib(sample.memoryUsedBytes), memoryTotalMiB: mib(sample.memoryTotalBytes), usagePercent: Math.round(memoryRatio * 100) }
              );
            }
            if (sample.cpuPercent != null && sample.cpuPercent >= 95) {
              warnOnce(
                "cpu-usage-high",
                "CPU usage is high",
                { cpuPercent: Math.round(sample.cpuPercent) }
              );
            }
            logger.info("performance", "task-sample", "Task performance sample", {
              taskId: task.id,
              taskType: task.taskType,
              modelId: task.modelId,
              elapsedSeconds: Math.round(sample.elapsedSeconds),
              cpuPercent: sample.cpuPercent == null ? null : Math.round(sample.cpuPercent),
              memoryUsedMiB: mib(sample.memoryUsedBytes),
              memoryTotalMiB: mib(sample.memoryTotalBytes),
              gpuPercent: sample.gpuPercent == null ? null : Math.round(sample.gpuPercent),
              vramUsedMiB: mib(sample.vramUsedBytes),
              vramTotalMiB: mib(sample.vramTotalBytes),
              sharedGpuMemoryMiB: mib(sample.sharedGpuMemoryBytes),
              sharedGpuMemoryPeakMiB: mib(sample.sharedGpuMemoryPeakBytes),
              gpuTemperatureC: sample.gpuTemperatureC == null
                ? null
                : Math.round(sample.gpuTemperatureC)
            });
          } finally {
            performanceLogInFlight = false;
          }
        };
        void logPerformanceSnapshot();
        performanceLogTimer = setInterval(
          () => void logPerformanceSnapshot(),
          performanceLogIntervalMs
        );
        await releasePromptModel(task.id, activeController.signal);
        const hasVideoLoras = Boolean(task.videoLoras?.length);
        await sideEffects.prepareTaskRuntime(
          task,
          activeController.signal,
          isMiniMaxH3Model(task.modelId) && hasVideoLoras
        );
        await ensureComfyUiReady(task.id, activeController.signal);
        const runtimeState = deps.getComfyRuntimeState?.();
        const runtimeIsManaged = runtimeState === undefined || (
          runtimeState.ownership === "app" &&
          (runtimeState.phase === "ready" || runtimeState.phase === "degraded")
        );
        watchdogEligible = watchdogEligible && runtimeIsManaged;
        if (watchdogConfigured && isLocalComfyUrl(watchdogSettings.comfyUrl) && !watchdogEligible) {
          logger.info("performance", "vram-stall-disabled-runtime-ownership", "VRAM stall watchdog stayed fail-open because ComfyUI is not app-managed", {
            taskId: task.id,
            taskType: task.taskType,
            modelId: task.modelId,
            runtimePhase: runtimeState?.phase ?? "unknown",
            runtimeOwnership: runtimeState?.ownership ?? "unknown"
          });
        }
        await updateTask(task.id, {
          progress: 1,
          stage: t(uiKeys.queueExecution.submit)
        });
        let lastGpuComputeAt = 0;
        const onResourceSample = (resource: TaskResourceSample): void => {
          taskPerformanceMonitor?.recordResourceSample?.(resource);
          if (
            activeController.signal.aborted ||
            !watchdogEligible ||
            vramStallWatchdogError
          ) return;
          observeVramHeadroom(resource);
          if (!vramStallWatchdogState) return;
          const hostPages = [
            resource.pagesInputPerSec,
            resource.pagesOutputPerSec,
            resource.hardFaultsPerSec
          ].filter((value): value is number => value != null && Number.isFinite(value));
          watchdogPeakSharedGpuMemoryBytes = resource.sharedGpuMemoryBytes == null
            ? watchdogPeakSharedGpuMemoryBytes
            : Math.max(watchdogPeakSharedGpuMemoryBytes ?? 0, resource.sharedGpuMemoryBytes);
          watchdogMinimumHostAvailableBytes = watchdogMinimumHostAvailableBytes == null
            ? resource.memoryAvailableBytes
            : Math.min(watchdogMinimumHostAvailableBytes, resource.memoryAvailableBytes);
          if (resource.commitLimitBytes != null && resource.committedBytes != null && resource.commitLimitBytes > 0) {
            const ratio = resource.committedBytes / resource.commitLimitBytes;
            watchdogPeakHostCommittedRatio = Math.max(watchdogPeakHostCommittedRatio ?? 0, ratio);
          }
          if (hostPages.length) watchdogPeakPageActivityPerSec = Math.max(watchdogPeakPageActivityPerSec ?? 0, ...hostPages);
          watchdogPeakSamplerTickLatenessMs = Math.max(watchdogPeakSamplerTickLatenessMs ?? 0, resource.samplerTickLatenessMs);
          watchdogPeakNvidiaSmiDurationMs = Math.max(watchdogPeakNvidiaSmiDurationMs ?? 0, resource.nvidiaSmiDurationMs);
          if (resource.counterReadDurationMs != null) {
            watchdogPeakCounterReadDurationMs = Math.max(watchdogPeakCounterReadDurationMs ?? 0, resource.counterReadDurationMs);
          }
          const evaluation = evaluateVramStallWatchdog(
            vramStallWatchdogState,
            { type: "sample", sample: watchdogSampleFromResource(resource) },
            watchdogPolicy
          );
          vramStallWatchdogState = evaluation.state;
          for (const missing of evaluation.evidence?.missing ?? evaluation.state.lastTelemetryMissing) {
            watchdogTelemetryMissing.add(missing);
          }
          if (evaluation.evidence?.valid) watchdogValidSampleCount += 1;
          if (evaluation.evidence?.qualifies) watchdogPressureSampleCount += 1;
          if (evaluation.evidence && evaluation.evidence.memoryFamilies.length > 0) {
            watchdogMemoryPressureSampleCount += 1;
          }
          for (const family of evaluation.evidence?.families ?? []) {
            watchdogPressureFamilyCounts[family] = (watchdogPressureFamilyCounts[family] ?? 0) + 1;
          }
          if (evaluation.action === "suspect-started") {
            logger.warn("performance", "vram-stall-suspect", "VRAM stall watchdog candidate started", {
              taskId: task.id,
              taskType: task.taskType,
              modelId: task.modelId,
              families: evaluation.evidence?.families ?? [],
              missing: evaluation.evidence?.missing ?? []
            });
          }
          if (evaluation.action !== "triggered") return;
          vramStallWatchdogDiagnostics = {
            triggerAt: new Date(resource.sampledAtMs).toISOString(),
            windowMinutes: appliedWatchdogMinutes,
            noProgressSeconds: Math.max(0, Math.round((resource.sampledAtMs - (evaluation.state.lastProductiveProgressAtMs ?? resource.sampledAtMs)) / 1000)),
            validSampleCount: watchdogValidSampleCount,
            pressureSampleCount: watchdogPressureSampleCount,
            memoryPressureSampleCount: watchdogMemoryPressureSampleCount,
            pressureFamilyCounts: { ...watchdogPressureFamilyCounts },
            ...(watchdogPeakSharedGpuMemoryBytes === undefined ? {} : { peakSharedGpuMemoryBytes: watchdogPeakSharedGpuMemoryBytes }),
            ...(watchdogMinimumHostAvailableBytes === undefined ? {} : { minimumHostAvailableBytes: watchdogMinimumHostAvailableBytes }),
            ...(watchdogPeakHostCommittedRatio === undefined ? {} : { peakHostCommittedRatio: watchdogPeakHostCommittedRatio }),
            ...(watchdogPeakPageActivityPerSec === undefined ? {} : { peakPageActivityPerSec: watchdogPeakPageActivityPerSec }),
            ...(watchdogPeakSamplerTickLatenessMs === undefined ? {} : { peakSamplerTickLatenessMs: watchdogPeakSamplerTickLatenessMs }),
            ...(watchdogPeakNvidiaSmiDurationMs === undefined ? {} : { peakNvidiaSmiDurationMs: watchdogPeakNvidiaSmiDurationMs }),
            ...(watchdogPeakCounterReadDurationMs === undefined ? {} : { peakCounterReadDurationMs: watchdogPeakCounterReadDurationMs }),
            ...(watchdogPeakComfyRoundTripMs === undefined ? {} : { peakComfyRoundTripMs: watchdogPeakComfyRoundTripMs }),
            telemetryMissing: [...watchdogTelemetryMissing],
            recoveryAttempt: task.automaticRetryAttempt ?? 0
          };
          vramStallWatchdogError = new VramPressureStallError(
            t(uiKeys.queueExecution.stall),
            vramStallWatchdogDiagnostics
          );
          logger.error("performance", "vram-stall-triggered", "VRAM stall watchdog triggered ComfyUI recovery", {
            taskId: task.id,
            taskType: task.taskType,
            modelId: task.modelId,
            ...vramStallWatchdogDiagnostics
          });
          queueWatchdogStage(t(uiKeys.queueExecution.stallRecovery));
          vramWatchdog?.stop();
          activeController.abort(vramStallWatchdogError);
        };
        vramWatchdog = startAdaptiveVramWatchdog(
          activeController,
          (pressure, utilization, sample) => {
            taskPerformanceMonitor?.recordGpuSample(sample);
            if (pressure.reason && !performanceWarnings.has("vram-pressure")) {
              performanceWarnings.add("vram-pressure");
              logger.warn("performance", "vram-pressure", "VRAM safety pressure detected", {
                taskId: task.id,
                remainingMiB: Math.round(pressure.remainingMiB),
                requiredReserveMiB: Math.round(pressure.requiredReserveMiB),
                growthMiBPerSecond: Math.round(pressure.growthMiBPerSecond),
                reason: pressure.reason
              });
            }
            if (utilization !== null && utilization >= 10) {
              lastGpuComputeAt = Date.now();
            }
          },
          {
            includeWindowsCounters: watchdogEligible,
            onResourceSample
          }
        );
        const previewHandler = (
          dataUrl: string,
          source?: "h3-tae" | "comfy",
          metadata?: PreviewFrameMetadata
        ): void => {
          if (source === "h3-tae") {
            h3LivePreviewFrames += 1;
            if (h3LivePreviewFrames === 1) {
              h3PreviewFirstFrameDelaySeconds = h3PreviewStartedAt > 0
                ? Math.round((Date.now() - h3PreviewStartedAt) / 1000)
                : undefined;
            }
          }
          sendPreview({ taskId: task.id, dataUrl, source, ...metadata });
        };
        const isComputeActive = (): boolean => Date.now() - lastGpuComputeAt < 10_000;
        const h3CompositeTask = task.taskType === "generation" && task.h3DeliveryResolution === 1080
          ? task
          : undefined;
        const logVideoCompletion = (promptId: string | undefined, outputCount: number, stats: TaskPerformanceStats | undefined): void => {
          if (stats) {
            logger.info("performance", "task-summary", "Task performance summary", {
              taskId: task.id,
              durationSeconds: Math.round(stats.durationSeconds),
              vramPeakBytes: stats.vramPeakBytes,
              vramTotalBytes: stats.vramTotalBytes,
              gpuPeakPercent: stats.gpuPeakPercent,
              memoryPeakBytes: stats.memoryPeakBytes,
              sharedGpuMemoryPeakBytes: stats.sharedGpuMemoryPeakBytes ?? null
            });
          }
          logger.info("queue", "task-finished", "Queue task finished successfully", {
            taskId: task.id,
            taskType: task.taskType,
            modelId: task.modelId,
            promptId,
            outputCount,
            durationSeconds: Math.round(stats?.durationSeconds ?? (Date.now() - executionStartedAt) / 1000),
            performanceCaptured: Boolean(stats)
          });
        };
        if ((task.taskType === "generation" || task.taskType === "extension") && task.longVideoPlan) {
          await executeQueuedLongVideo(task, comfyUiSettingsForQueueTask(task, store.get().settings), deps, activeController.signal, () => {
            taskPerformanceStats = taskPerformanceMonitor?.stop();
            taskPerformanceMonitor = undefined;
            return taskPerformanceStats;
          });
          sideEffects.markTaskSubmitted(task, false);
          const completed = store.get();
          const version = completed.history.find(asset => asset.id === task.id)?.versions.find(version => version.id === task.id);
          if (version) logVideoCompletion(version.comfyPromptId, version.files.length, version.performanceStats);
          const stable = await sideEffects.stabilizeRuntime(task.id, task.modelId, comfyUiSettingsForQueueTask(task, completed.settings),
            Boolean(task.videoLoras?.length), completed.queueRunning && Boolean(nextQueueWaitingTask(completed.queue, completed.queuePauseBoundary)));
          if (!stable) {
            const stopped = await store.update(state => { state.queueRunning = false; });
            sendState(stopped);
          }
          continue;
        }
        let h3FirstPassCheckpoint = h3CompositeTask?.h3FirstPassCheckpoint;
        let executionTask: Exclude<QueueTask, ImageGenerationQueueTask> = h3CompositeTask
          ? h3FirstPassCheckpoint
            ? h3CreateSecondPassTask(h3CompositeTask, h3FirstPassCheckpoint, store.get())
            : h3CreateFirstPassTask(h3CompositeTask)
          : task as Exclude<QueueTask, ImageGenerationQueueTask>;
        let artifactCommitTask = executionTask;
        const segmentedSeedVr2 = task.taskType === "upscale"
          ? await executeNativeSeedVr2Upscale(task, {
              settings: comfyUiSettingsForQueueTask(task, settingsAtClaim ?? store.get().settings),
              logger,
              signal: activeController.signal,
              updateTask: (taskId, patch) => updateTask(taskId, patch),
              updateTaskProgress: (taskId, patch) => updateTaskProgress(taskId, patch),
              getTask: (taskId) => {
                const current = store.get().queue.find((item) => item.id === taskId);
                return current?.taskType === "upscale" ? current : undefined;
              },
              requireExistingVideoOutput,
              isComputeActive,
              onPreview: previewHandler,
              onWatchdogStart: beginWatchdogObservation,
              onProductiveProgress,
              onWatchdogPause: pauseWatchdogObservation
            })
          : null;
      let promptId: string;
      let result: unknown;
      let files: HistoryFile[];
      let h3AvSerializerNodeId: string | undefined;
      let h3ContinuumDiagnosticsNodeId: string | undefined;
      let h3ContinuumManagedReceiptNodeId: string | undefined;
      let h3ContinuumReceipt: H3ContinuumReceipt | undefined;
      let h3ContinuumAsset: H3AvLatentAsset | undefined;
        let seedVr2IntermediatePaths: string[] = [];
        if (segmentedSeedVr2) {
          promptId = segmentedSeedVr2.promptId;
          result = segmentedSeedVr2.comfyOutputs;
          files = segmentedSeedVr2.files;
          seedVr2IntermediatePaths = segmentedSeedVr2.intermediatePaths;
          sideEffects.markTaskSubmitted(task, false);
        } else {
          assertManagedContinuationHead(store.get(), executionTask);
          const submitted = await submitTask(
            executionTask,
            comfyUiSettingsForQueueTask(task, settingsAtClaim ?? store.get().settings),
            activeController.signal
          );
          sideEffects.markTaskSubmitted(task, hasVideoLoras);
          ({ promptId } = submitted);
          const { clientId, nodeTypes } = submitted;
          h3TokenCount = submitted.h3TokenCount;
          h3AvSerializerNodeId = submitted.h3AvSerializerNodeId;
          h3ContinuumDiagnosticsNodeId = submitted.h3ContinuumDiagnosticsNodeId;
          h3ContinuumManagedReceiptNodeId = submitted.h3ContinuumManagedReceiptNodeId;
          h3LivePreviewActive = submitted.h3LivePreviewActive;
          if (h3LivePreviewActive) h3PreviewStartedAt = Date.now();
          if (submitted.h3LivePreviewRequested && !submitted.h3LivePreviewActive) {
            logger.warn(
              "comfy",
              "h3-live-preview-unavailable",
              "H3 live preview was requested but KJNodes ModelPreviewOverrideKJ or taeh3.safetensors is unavailable; generation continues without preview",
              { taskId: task.id, modelId: task.modelId }
            );
          } else if (submitted.h3LivePreviewActive) {
            logger.info("comfy", "h3-live-preview-enabled", "H3 TAE live preview enabled", {
              taskId: task.id,
              modelId: task.modelId,
              maxResolution: 512,
              previewFrames: 1
            });
          }
          logger.info("comfy", "prompt-submitted", "Workflow submitted to ComfyUI", {
            taskId: task.id,
            taskType: task.taskType,
            modelId: task.modelId,
            promptId,
            nodeCount: Object.keys(nodeTypes).length
          });
          await updateTask(task.id, {
            comfyPromptId: promptId,
            progress: 2,
            stage: t(uiKeys.queueExecution.waiting)
          });
          beginWatchdogObservation();
          let lastLoggedProgress = -5;
          let lastLoggedStage = "";
          const initialProgressOffset = h3CompositeTask && executionTask.taskType === "upscale" ? 50 : 0;
          const initialProgressScale = h3CompositeTask ? 0.5 : 1;
          result = await waitForTask(
            promptId,
            clientId,
            nodeTypes,
            store.get().settings,
            activityTimeoutMinutesForTask(
              task,
              store.get().settings.ltxExtensionTimeoutMinutes
            ),
            activeController.signal,
            (progress, stage, _determinate, workProgress) => {
              const aggregateProgress = initialProgressOffset + progress * initialProgressScale;
              const aggregateStage = h3CompositeTask
                ? `${executionTask.taskType === "upscale" ? t(uiKeys.queueExecution.secondPass) : t(uiKeys.queueExecution.firstPass)} · ${stage}`
                : stage;
              void updateTaskProgress(task.id, { progress: aggregateProgress, stage: aggregateStage, workProgress });
              const roundedProgress = Math.round(aggregateProgress);
              if (
                aggregateStage !== lastLoggedStage ||
                roundedProgress >= lastLoggedProgress + 5 ||
                aggregateProgress >= 100
              ) {
                lastLoggedProgress = roundedProgress;
                lastLoggedStage = aggregateStage;
                logger.info("queue", "task-progress", "Queue task progress", {
                  taskId: task.id,
                  taskType: task.taskType,
                  modelId: task.modelId,
                  progress: roundedProgress,
                  stage: aggregateStage
                });
              }
            },
            previewHandler,
            isComputeActive,
            { taskId: task.id, modelId: task.modelId },
            undefined,
            submitted.progressContext,
            onProductiveProgress
          );
          pauseWatchdogObservation();
          if (
            h3ContinuumDiagnosticsNodeId &&
            executionTask.taskType === "extension" &&
            isMiniMaxH3ContinuumModel(executionTask.modelId) &&
            !isMiniMaxH3ContinuumManagedWorkflow(executionTask.workflowPath)
          ) {
            const diagnostics = extractH3ContinuumExtendDiagnostics(
              result,
              h3ContinuumDiagnosticsNodeId
            );
            logger.info("queue", "h3-continuum-runtime-diagnostics", "H3 Continuum Extend runtime facts validated", {
              taskId: task.id,
              nodeId: h3ContinuumDiagnosticsNodeId,
              inputArtifact: diagnostics.input_artifact,
              sourceFrameCount: diagnostics.source_frame_count,
              capacityFrames: diagnostics.capacity_frames,
              selectedSource: diagnostics.selected_source,
              requestedBackend: diagnostics.requested_backend,
              resolvedTransport: diagnostics.resolved_transport,
              transportVerified: diagnostics.transport_verified,
              transportEvidence: diagnostics.transport_evidence,
              contextFrames: diagnostics.context_frames,
              totalFrames: diagnostics.total_frames,
              trimFrames: diagnostics.trim_frames,
              netFrames: diagnostics.net_frames,
              stateClipIndex: diagnostics.state_clip_index,
              outputClipIndex: diagnostics.output_clip_index,
              actualAssemblyTrims: diagnostics.actual_assembly_trims,
              spectrumMode: diagnostics.spectrum_mode,
              spectrumModelAwareMode: diagnostics.spectrum_model_aware_mode,
              continuumPackageVersion: diagnostics.continuum_package_version
            });
          }
          files = await sideEffects.trackVideoOutput(result);
          if (
            executionTask.taskType === "extension" &&
            isMiniMaxH3ContinuumManagedWorkflow(executionTask.workflowPath)
          ) {
            if (!h3ContinuumManagedReceiptNodeId || !deps.registerH3ContinuumManagedOutput) {
              throw new Error(t(uiKeys.queueExecution.receiptRegistry));
            }
            const registered = await deps.registerH3ContinuumManagedOutput(
              result,
              h3ContinuumManagedReceiptNodeId,
              executionTask,
              new Date().toISOString()
            );
            h3ContinuumReceipt = registered.receipt;
            h3ContinuumAsset = registered.assetsByChunkIndex[registered.receipt.firstGeneratedChunk];
            if (!h3ContinuumAsset) {
              throw new Error(t(uiKeys.queueExecution.receiptAsset));
            }
            logger.info("queue", "h3-continuum-managed-receipt", "H3 Continuum managed Run Storage receipt validated", {
              taskId: task.id,
              runName: registered.receipt.runName,
              projectId: registered.receipt.projectId,
              revisionId: registered.receipt.revisionId,
              requestedChunks: registered.receipt.requestedChunks,
              reusedCount: registered.receipt.reusedCount,
              generatedCount: registered.receipt.generatedCount,
              firstGeneratedChunk: registered.receipt.firstGeneratedChunk,
              canonicalAssetId: h3ContinuumAsset.assetId
            });
          }
          if (h3CompositeTask && executionTask.taskType === "generation") {
            if (!h3AvSerializerNodeId) {
              throw new Error(t(uiKeys.queueExecution.serializerMissing));
            }
            const firstPassData = await commitH3NativeAvOutput(
              result,
              h3AvSerializerNodeId,
              executionTask,
              new Date().toISOString()
            );
            const firstPassArtifact = firstPassData.status === "available"
              ? firstPassData.artifact
              : undefined;
            const firstPassOutput = files.find((file) =>
              file.absolutePath && isVideoOutputFilename(file.filename)
            );
            if (!firstPassArtifact || !firstPassOutput) {
              throw new Error(t(uiKeys.queueExecution.firstPassMissing));
            }
            h3FirstPassCheckpoint = {
              promptId,
              outputFile: firstPassOutput,
              artifact: firstPassArtifact
            };
            await updateTask(task.id, {
              h3FirstPassCheckpoint,
              progress: 50,
              stage: t(uiKeys.queueExecution.prepareSecondPass)
            });
            executionTask = h3CreateSecondPassTask(
              h3CompositeTask,
              h3FirstPassCheckpoint,
              store.get()
            );
            artifactCommitTask = executionTask;
            const secondSubmitted = await submitTask(
              executionTask,
              comfyUiSettingsForQueueTask(task, settingsAtClaim ?? store.get().settings),
              activeController.signal
            );
            promptId = secondSubmitted.promptId;
            h3AvSerializerNodeId = secondSubmitted.h3AvSerializerNodeId;
            h3ContinuumDiagnosticsNodeId = secondSubmitted.h3ContinuumDiagnosticsNodeId;
            h3ContinuumManagedReceiptNodeId = secondSubmitted.h3ContinuumManagedReceiptNodeId;
            await updateTask(task.id, {
              comfyPromptId: promptId,
              progress: 50,
              stage: t(uiKeys.queueExecution.waitSecondPass)
            });
            beginWatchdogObservation();
            result = await waitForTask(
              promptId,
              secondSubmitted.clientId,
              secondSubmitted.nodeTypes,
              store.get().settings,
              activityTimeoutMinutesForTask(
                executionTask,
                store.get().settings.ltxExtensionTimeoutMinutes
              ),
              activeController.signal,
              (progress, stage, _determinate, workProgress) => {
                void updateTaskProgress(task.id, {
                  progress: 50 + progress * 0.5,
                  stage: t(uiKeys.queueExecution.secondPassProgress, { stage }),
                  workProgress
                });
              },
              previewHandler,
              isComputeActive,
              { taskId: task.id, modelId: task.modelId },
              undefined,
              secondSubmitted.progressContext,
              onProductiveProgress
            );
            pauseWatchdogObservation();
            files = await sideEffects.trackVideoOutput(result);
          }
        }
        logH3PreviewOutcome("completed");
        logger.info("queue", "task-output-ready", "ComfyUI task completed", {
          taskId: task.id,
          taskType: task.taskType,
          modelId: task.modelId
        });
        const completedTask = store.get().queue.find((item) => item.id === task.id);
        if (!completedTask || isImageGenerationQueueTask(completedTask)) continue;
        if (
          completedTask.taskType === "extension" &&
          isMiniMaxH3R2vModel(completedTask.modelId) &&
          completedTask.h3AvOutputPolicy !== "shared" &&
          completedTask.h3ContextSavedPath &&
          findExistingH3MotionContextOutput
        ) {
          const motionContextFile = await findExistingH3MotionContextOutput(
            completedTask.h3ContextSavedPath
          );
          if (motionContextFile) {
            const motionContextPath = path.resolve(motionContextFile.absolutePath ?? "");
            if (!files.some((file) => file.absolutePath && path.resolve(file.absolutePath) === motionContextPath)) {
              files = [...files, motionContextFile];
            }
            logger.info("queue", "h3-motion-context-output-ready", "Motion Context latent output validated", {
              taskId: completedTask.id,
              outputSubfolder: motionContextFile.subfolder,
              outputFilename: motionContextFile.filename,
              outputBytes: motionContextFile.sizeBytes
            });
          } else {
            logger.warn("queue", "h3-motion-context-output-missing", "Motion Context completed without a validated latent output", {
              taskId: completedTask.id
            });
          }
        }
        const completedAt = new Date().toISOString();
        const h3ContinuationData = h3AvSerializerNodeId && !h3ContinuumReceipt
          ? await commitH3NativeAvOutput(result, h3AvSerializerNodeId, artifactCommitTask, completedAt)
          : undefined;
        if (h3CompositeTask && h3FirstPassCheckpoint) {
          await cleanupH3CreateFirstPass(h3FirstPassCheckpoint);
        }
        logger.info("queue", "output-validated", "Task output validated", {
          taskId: task.id,
          outputCount: files.length
        });
        if (completedTask.taskType === "extension") {
          const outputVideo = files.find(
            (file) => file.absolutePath && isVideoOutputFilename(file.filename)
          );
          if (!outputVideo?.absolutePath) {
            throw new Error(t(uiKeys.queueExecution.extensionMissing));
          }
          if (completedTask.h3ContinuumMode === "managed") {
            await updateTask(task.id, {
              progress: 99,
              stage: t(uiKeys.queueExecution.finalized)
            });
          } else {
            await updateTask(task.id, {
              progress: 99,
              stage: isMiniMaxH3R2vModel(completedTask.modelId)
                ? t(uiKeys.queueExecution.mergeMotion)
                : isMiniMaxH3Fl2vaModel(completedTask.modelId)
                  ? t(uiKeys.queueExecution.trimBoundary)
                  : t(uiKeys.queueExecution.mergeOverlap)
            });
            await sideEffects.finalizeExtension(
              completedTask,
              outputVideo.absolutePath,
              activeController.signal
            );
          }
        }
        if (seedVr2IntermediatePaths.length && completedTask.taskType === "upscale") {
          await updateTask(task.id, {
            seedVr2Progress: {
              phase: "cleaning",
              currentSegment: completedTask.seedVr2Checkpoint?.totalSegments ?? seedVr2IntermediatePaths.length,
              totalSegments: completedTask.seedVr2Checkpoint?.totalSegments ?? seedVr2IntermediatePaths.length,
              completedSegments: completedTask.seedVr2Checkpoint?.totalSegments ?? seedVr2IntermediatePaths.length,
              segmentProgress: 100,
              temporaryFileCount: seedVr2IntermediatePaths.length
            },
            progress: 99,
            stage: t(uiKeys.queueExecution.cleanupSlices, { count: seedVr2IntermediatePaths.length })
          });
          const cleanup = await sideEffects.cleanupSeedVr2Intermediates(seedVr2IntermediatePaths);
          logger.info("queue", "seedvr2-intermediates-cleaned", "Native SeedVR2 temporary segment cleanup finished", {
            taskId: task.id,
            temporaryFileCount: seedVr2IntermediatePaths.length,
            removedCount: cleanup.removed,
            failedCount: cleanup.failed
          });
          if (cleanup.failed > 0) {
            logger.warn("queue", "seedvr2-intermediate-cleanup-incomplete", "Some native SeedVR2 temporary segments could not be removed", {
              taskId: task.id,
              failedCount: cleanup.failed
            });
          }
        }
        if (taskPerformanceMonitor) {
          const measuredStats = taskPerformanceMonitor.stop();
          taskPerformanceStats = h3TokenCount == null
            ? measuredStats
            : { ...measuredStats, h3TokenCount };
          if (vramStallWatchdogDiagnostics) {
            taskPerformanceStats = {
              ...taskPerformanceStats,
              vramStallWatchdog: vramStallWatchdogDiagnostics
            };
          }
          taskPerformanceMonitor = undefined;
        }
        logVideoCompletion(promptId, files.length, taskPerformanceStats);
        const next = await sideEffects.completeVideoTask({
          task: completedTask,
          completedAt,
          promptId,
          comfyOutputs: result,
          files,
          performanceStats: taskPerformanceStats,
          h3ContinuationData,
          h3ContinuumReceipt,
          h3ContinuumAsset
        });
        if (isMiniMaxH3Model(completedTask.modelId)) {
          const nextTask = nextQueueWaitingTask(
            next.queue,
            next.queuePauseBoundary
          );
          const queueWillContinue = next.queueRunning && Boolean(nextTask);
          const stable = await sideEffects.stabilizeRuntime(
            completedTask.id,
            completedTask.modelId,
            comfyUiSettingsForQueueTask(completedTask, next.settings),
            Boolean(completedTask.videoLoras?.length),
            queueWillContinue
          );
          if (!stable) {
            const stopped = await store.update((state) => {
              state.queueRunning = false;
            });
            sendState(stopped);
            logger.error("queue", "h3-stabilization-failed", "Queue stopped because H3 runtime could not be safely released", {
              taskId: completedTask.id,
              modelId: completedTask.modelId
            });
          }
        }
      } catch (error) {
        if (error instanceof LongVideoPausedError) {
          await updateTask(task.id, { status: "waiting", stage: error.message });
          continue;
        }
        const watchdogFailure = Boolean(vramStallWatchdogError) || error instanceof VramPressureStallError;
        const aborted = activeController.signal.aborted && !watchdogFailure;
        if ((task.taskType === "generation" || task.taskType === "extension") && task.longVideoPlan) {
          const current = store.get().queue.find(item => item.id === task.id);
          logger.error("queue", "long-video-failed", safeLogErrorMessage(error), {
            taskId: task.id, promptId: current?.comfyPromptId, stage: current?.stage, aborted, ...errorLogMeta(error)
          });
          await updateTask(task.id, { status: aborted ? "cancelled" : "failed", error: error instanceof Error ? error.message : String(error) });
          const stopped = await store.update(state => { state.queueRunning = false; });
          sendState(stopped);
          continue;
        }
        const stalled = error instanceof TaskStalledError;
        logH3PreviewOutcome(aborted ? "cancelled" : "failed");
        if (!taskPerformanceStats && taskPerformanceMonitor) {
          const measuredStats = taskPerformanceMonitor.stop();
          taskPerformanceStats = h3TokenCount == null
            ? measuredStats
            : { ...measuredStats, h3TokenCount };
          if (vramStallWatchdogDiagnostics) {
            taskPerformanceStats = {
              ...taskPerformanceStats,
              vramStallWatchdog: vramStallWatchdogDiagnostics
            };
          }
          taskPerformanceMonitor = undefined;
          logger.info("performance", "task-summary", "Failed task performance summary", {
            taskId: task.id,
            durationSeconds: Math.round(taskPerformanceStats.durationSeconds),
            vramPeakBytes: taskPerformanceStats.vramPeakBytes,
            vramTotalBytes: taskPerformanceStats.vramTotalBytes,
            gpuPeakPercent: taskPerformanceStats.gpuPeakPercent,
            memoryPeakBytes: taskPerformanceStats.memoryPeakBytes,
            sharedGpuMemoryPeakBytes: taskPerformanceStats.sharedGpuMemoryPeakBytes ?? null
          });
        }
        logger.error("queue", "task-failed", safeLogErrorMessage(error), {
          taskId: task.id,
          taskType: task.taskType,
          modelId: task.modelId,
          durationSeconds: Math.round(taskPerformanceStats?.durationSeconds ?? (Date.now() - executionStartedAt) / 1000),
          aborted,
          stalled,
          ...errorLogMeta(error)
        });
        if (watchdogFailure) await watchdogStageUpdate;
        await sideEffects.recoverFailure(
          task,
          error,
          aborted,
          stalled,
          taskPerformanceStats
        );
        const recovered = store.get();
        if (!recovered.queueRunning && recovered.queueLifecycle === "running") {
          await setQueueLifecycle("error", task.id);
        }
      } finally {
        const finalStage = taskStageStartedAt.get(task.id);
        if (finalStage) {
          logger.info("queue", "stage-duration", "Queue task final stage finished", {
            taskId: task.id,
            taskType: task.taskType,
            modelId: task.modelId,
            stage: finalStage.stage,
            durationSeconds: Math.round((Date.now() - finalStage.startedAt) / 1000)
          });
          taskStageStartedAt.delete(task.id);
        }
        if (performanceLogTimer) clearInterval(performanceLogTimer);
        vramWatchdog?.stop();
        taskPerformanceMonitor?.stop();
        queueWorkerController.endTask(activeController);
      }
    }
    const queueBeforeStop = store.get();
    const cancellationOwnsRuntime = queueBeforeStop.queueLifecycle === "cancelling" ||
      queueBeforeStop.queueLifecycle === "cleaning";
    if (!cancellationOwnsRuntime) {
      if (queueBeforeStop.settings.keepComfyUiRunningAfterQueue) {
        logger.info("queue", "queue-runtime-kept-running", "Keeping ComfyUI running after queue finished per user setting");
      } else {
        await sideEffects.stopRuntime(queueBeforeStop.settings);
      }
    }
    const next = await store.update((state) => {
      // A continue action may arrive after the loop observes queueRunning=false
      // but before this final cleanup write. Preserve that resumed session; the
      // worker controller will re-enter the executor after this invocation
      // settles if the old worker was already in its exit path.
      if (state.queueRunning && nextQueueWaitingTask(state.queue, state.queuePauseBoundary)) {
        return;
      }
      state.queueRunning = false;
      state.queueStartedAt = undefined;
      if (!state.queue.some((task) =>
        task.status === "waiting" || task.status === "running"
      )) {
        state.queuePauseBoundary = undefined;
      }
      if (
        state.queueLifecycle !== "cancelling" &&
        state.queueLifecycle !== "cleaning" &&
        state.queueLifecycle !== "error"
      ) {
        state.queueLifecycle = "idle";
        state.queueLifecycleTaskId = undefined;
      }
    });
    sendState(next);
  }

  return executeQueue;
}
