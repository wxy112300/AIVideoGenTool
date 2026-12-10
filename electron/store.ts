import { createNativeTranslator } from "./ui-translator.js";
import type { Translate } from "../src/core/i18n.js";
import { uiKeys } from "../src/core/i18n-keys.js";
import { promises as fs } from "node:fs";
import path from "node:path";
import { StateFileSafety, StateRecoveryError, durableCandidate, readOptionalFile, stateDigest, validateStateFile, withStateFileLock } from "./services/state-file-safety.js";
import { LibraryStateStorage } from "./services/library-state-storage.js";
import type { LibraryStorageProgress } from "../src/core/library-storage-progress.js";
import { recoverRelocations, type RelocationProgress } from "./services/file-relocation.js";
import { normalizeAppearance } from "../src/core/appearance.js";
import { normalizeStrataSettings } from "../src/core/strata-preparation.js";
import { isRetiredImageModelId, retiredImageModelReplacement } from "../src/core/image-workflow.js";
import type {
  AppState,
  AssetVersion,
  Draft,
  ExtensionQueueTask,
  GenerationQueueTask,
  HistoryAsset,
  ImageEditDraft,
  ImageGenerationQueueTask,
  ImageGenerationRun,
  ImageHistoryProject,
  H3AttentionMode,
  H3SparseAttentionMode,
  H3LatentSaveMode,
  H3AvOutputPolicy,
  H3VideoVaeBackend,
  QueueLifecycle,
  QueueTask,
  Settings
} from "../src/types.js";
import { APP_SCHEMA_VERSION, createDefaultState } from "../src/core/defaults.js";
import { normalizeUiLocale } from "../src/core/i18n.js";
import { normalizeQwenImagePromptPresets } from "../src/core/qwen-image-prompt.js";
import { isLegacyDefaultH3PromptPreset } from "../src/core/prompts/h3/index.js";
import { normalizeImageLoras } from "../src/core/image-loras.js";
import { ensureMotionContextSourceSlot, normalizeH3ReferenceSlots } from "../src/core/h3-reference.js";
import {
  promptModelBackend
} from "../src/core/prompt-models.js";
import {
  normalizeH3ImageOptions,
  normalizeH3ImageRecipe,
  normalizeImageEditDraft,
  normalizeImageHistory
} from "../src/core/image-project.js";
import { normalizeQueuePauseBoundary } from "../src/core/queue.js";
import { isHistoryRating, normalizeHistoryTags } from "../src/core/history-filter.js";
import { copyPromptVersions, ensureDraftPromptState } from "../src/core/draft-prompts.js";
import { normalizeNativeAvContinuationData } from "../src/core/h3-continuation-artifact.js";
import type { StateRepository } from "./ports/state-repository.js";
import { historyMetadataRecord } from "../src/core/history-metadata.js";
import type { HistoryMetadataRecord, HistoryMetadataChange } from "../src/types.js";
import {
  normalizeH3VideoVaeBackend,
  normalizeH3VideoVaeMode
} from "../src/core/h3-video-vae.js";
import {
  normalizeDraftH3MemoryOptions,
  normalizeH3MemoryOptions
} from "../src/core/h3-memory-policy.js";
import {
  applyH3AccelerationSettingsToWaitingTask,
  normalizeH3AttentionMode,
  normalizeH3ComfyCompilerMode,
  normalizeH3GlobalSparseAttentionMode,
  normalizeH3RuntimeMode,
  normalizeH3SparseAttentionMode
} from "../src/core/h3-execution-policy.js";
import {
  generationSafetyForTask,
  h3ContinuumWorkflowPathForInput,
  h3ContinuumManagedWorkflowPathForInput,
  isMiniMaxH3ContinuumModel,
  isMiniMaxH3Fl2vaModel,
  isMiniMaxH3Model,
  isMiniMaxH3R2vModel,
  isRetiredVideoModel,
  normalizeH3Steps
} from "../src/core/workflow.js";
import {
  LEGACY_H3_TURBO_MODEL_ID,
  baseVideoModelId,
  normalizeHistoryVideoLoras,
  normalizeVideoLoras
} from "../src/core/video-loras.js";
import { normalizeVideoDraft } from "../src/core/video-draft-normalization.js";
import {
  normalizeH3LatentSaveMode,
  h3SaveJointAvForLatentSaveMode
} from "../src/core/h3-latent-save.js";

interface ReplaceStateFileOptions {
  attempts?: number;
  retryDelayMs?: number;
  rename?: typeof fs.rename;
  copyFile?: typeof fs.copyFile;
  remove?: typeof fs.rm;
  wait?: (milliseconds: number) => Promise<void>;
}

function retryableStateFileError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;
  return code === "EPERM" || code === "EACCES" || code === "EBUSY";
}

const retiredPromptModelFallbacks: Record<string, string> = {
  "lightx2v/minimax-h3-prompt-rewriter-27b": "qwen/qwen3.6-27b-uncensored-q4",
  "google/gemma-4-e4b-q3": "community/gemma-4-e4b-unconcerned-q5",
  "google/gemma-4-12b-q4": "google/gemma-4-12b-q5",
  "google/gemma-4-26b-a4b-q4": "community/gemma-4-26b-a4b-uncensored-q4"
};

export async function replaceStateFile(
  temporary: string,
  destination: string,
  options: ReplaceStateFileOptions = {}
): Promise<void> {
  const attempts = Math.max(1, options.attempts ?? 8);
  const retryDelayMs = Math.max(0, options.retryDelayMs ?? 40);
  const rename = options.rename ?? fs.rename;
  const wait =
    options.wait ??
    ((milliseconds: number) =>
      new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));

  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await rename(temporary, destination);
      return;
    } catch (error) {
      if (!retryableStateFileError(error)) throw error;
      lastError = error;
      if (attempt < attempts) await wait(retryDelayMs * attempt);
    }
  }

  // Never truncate a last-good state to work around a lock. Keep the candidate
  // and fail visibly; retrying after the lock clears is safe.
  throw lastError;
}

export function migrateLegacyComfyUrl(value: string): string {
  const normalized = value.trim().replace(/\/+$/, "").toLowerCase();
  return [
    "http://127.0.0.1:8000",
    "http://localhost:8000"
  ].includes(normalized)
    ? "http://127.0.0.1:8188"
    : value;
}

type LegacyQueueTask = Omit<GenerationQueueTask, "taskType"> & {
  taskType?: "generation";
};

type LegacyHistoryAsset = Omit<HistoryAsset, "updatedAt" | "versions"> & {
  updatedAt?: string;
  versions?: AssetVersion[];
};

function legacyDimensions(asset: LegacyHistoryAsset): [number, number] {
  const ratios: Record<string, [number, number]> = {
    "16:9": [16, 9],
    "9:16": [9, 16],
    "1:1": [1, 1],
    "4:3": [4, 3],
    source: [16, 9]
  };
  const [ratioWidth, ratioHeight] = ratios[asset.ratio ?? "source"] ?? [16, 9];
  const height = Math.max(16, Math.round(asset.resolution / 16) * 16);
  return [Math.max(16, Math.round(height * ratioWidth / ratioHeight / 16) * 16), height];
}

const taskStatuses = new Set([
  "waiting",
  "running",
  "completed",
  "failed",
  "cancelled"
]);

const queueLifecycles = new Set<QueueLifecycle>([
  "idle",
  "starting",
  "running",
  "pausing",
  "cancelling",
  "cleaning",
  "error"
]);

function normalizedQueueLifecycle(value: unknown): QueueLifecycle {
  return queueLifecycles.has(String(value) as QueueLifecycle)
    ? value as QueueLifecycle
    : "idle";
}

function normalizedTaskStatus(value: unknown): ImageGenerationRun["status"] {
  return taskStatuses.has(String(value))
    ? value as ImageGenerationRun["status"]
    : "waiting";
}

function migrateOptionalH3AttentionMode(value: unknown): H3AttentionMode | undefined {
  return value === undefined ? undefined : normalizeH3AttentionMode(value);
}

function migrateOptionalH3SparseAttentionMode(value: unknown): H3SparseAttentionMode | undefined {
  return value === undefined ? undefined : normalizeH3SparseAttentionMode(value);
}

function migrateOptionalH3RuntimeMode(value: unknown): Settings["h3RuntimeMode"] | undefined {
  return value === undefined ? undefined : normalizeH3RuntimeMode(value);
}

function migrateOptionalH3ComfyCompilerMode(value: unknown): Settings["h3ComfyCompilerMode"] | undefined {
  return value === undefined ? undefined : normalizeH3ComfyCompilerMode(value);
}

function migrateH3VideoVaeMode(value: unknown, modelId: string): H3VideoVaeBackend | undefined {
  return isMiniMaxH3Model(modelId) ? normalizeH3VideoVaeBackend(value) : undefined;
}

function migrateH3AvOutputPolicy(value: unknown): H3AvOutputPolicy | undefined {
  return value === "shared" ? "shared" : undefined;
}

function invalidH3AvOutputPolicyReason(value: unknown): string {
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    serialized = String(value);
  }
  return `H3 AV 输出 policy 不受支持（${serialized}），任务已阻止执行。请重新创建任务。`;
}

function migrateH3LatentSaveFields(
  value: { h3LatentSaveMode?: unknown; h3SaveJointAv?: boolean },
  modelId: string,
  legacyMotionContextSaved: boolean
): { h3LatentSaveMode?: H3LatentSaveMode; h3SaveJointAv?: boolean } {
  if (!isMiniMaxH3Model(modelId)) return {};
  const h3LatentSaveMode = normalizeH3LatentSaveMode(
    value.h3LatentSaveMode,
    value.h3SaveJointAv,
    legacyMotionContextSaved
  );
  return {
    h3LatentSaveMode,
    h3SaveJointAv: h3SaveJointAvForLatentSaveMode(h3LatentSaveMode)
  };
}

function migrateDraftH3LatentSaveMode(
  draft: Partial<Draft> | undefined
): Partial<Draft> | undefined {
  if (!draft || Object.prototype.hasOwnProperty.call(draft, "h3LatentSaveMode")) {
    return draft;
  }
  const modelId = baseVideoModelId(draft.modelId ?? "");
  return {
    ...draft,
    h3LatentSaveMode: normalizeH3LatentSaveMode(
      undefined,
      draft.h3SaveJointAv,
      draft.inputMode === "video" && isMiniMaxH3R2vModel(modelId)
    )
  };
}

function migrateImageGenerationTask(task: ImageGenerationQueueTask): ImageGenerationQueueTask {
  const runs = Array.isArray(task.runs)
    ? task.runs.map((run, index) => {
        const status = normalizedTaskStatus(run.status);
        const interrupted = status === "running";
        return {
          ...run,
          index: Number.isInteger(run.index) ? run.index : index,
          status: interrupted ? "waiting" : status,
          ...(interrupted
            ? {
                comfyPromptId: undefined,
                progress: 0,
                stage: undefined,
                startedAt: undefined,
                completedAt: undefined,
                error: undefined,
                performanceStats: undefined
              }
            : {})
        };
      })
    : [];
  const taskInterrupted = task.status === "running" ||
    runs.some((run) => normalizedTaskStatus(run.status) === "running");
  const h3ImageOptions = normalizeH3ImageOptions(task.h3ImageOptions, task.modelId);
  const hasH3ImageRecipe = Object.prototype.hasOwnProperty.call(task, "h3ImageRecipe");
  const h3ImageRecipe = normalizeH3ImageRecipe(task.h3ImageRecipe, task.modelId);
  const imageLoras = normalizeImageLoras(task.imageLoras, task.modelId);
  const {
    h3ImageOptions: _storedH3ImageOptions,
    h3ImageRecipe: _storedH3ImageRecipe,
    imageLoras: _storedImageLoras,
    ...taskWithoutH3Snapshots
  } = task;
  return {
    ...taskWithoutH3Snapshots,
    status: taskInterrupted ? "waiting" : normalizedTaskStatus(task.status),
    outputCount: Math.min(10, Math.max(1, Math.trunc(task.outputCount))),
    runs,
    ...(taskInterrupted
      ? {
          comfyPromptId: undefined,
          progress: 0,
          stage: undefined,
          startedAt: undefined,
          error: "应用上次退出时图片批次仍未完成，已恢复为等待状态。"
        }
      : {}),
    automaticRetryAttempt: Number.isInteger(task.automaticRetryAttempt) &&
      (task.automaticRetryAttempt ?? 0) > 0
      ? task.automaticRetryAttempt
      : undefined,
    ...(h3ImageOptions ? { h3ImageOptions } : {}),
    ...(h3ImageRecipe
      ? { h3ImageRecipe }
      : hasH3ImageRecipe
        ? { h3ImageRecipe: task.h3ImageRecipe }
        : {}),
    ...(imageLoras.length ? { imageLoras } : {})
  };
}

function migrateQueueTask(
  task: QueueTask | LegacyQueueTask,
  defaultH3LivePreview: boolean
): QueueTask {
  const automaticRetryAttempt = Number.isInteger(task.automaticRetryAttempt) &&
    (task.automaticRetryAttempt ?? 0) > 0
    ? task.automaticRetryAttempt
    : undefined;
  if (task.taskType === "image-generation") {
    return migrateImageGenerationTask({ ...task, automaticRetryAttempt });
  }
  const storedH3AvOutputPolicy = (task as QueueTask & { h3AvOutputPolicy?: unknown }).h3AvOutputPolicy;
  const hasH3AvOutputPolicy = Object.prototype.hasOwnProperty.call(task, "h3AvOutputPolicy");
  const h3AvOutputPolicy = migrateH3AvOutputPolicy(storedH3AvOutputPolicy);
  const storedH3AvOutputPolicyError = (task as QueueTask & { h3AvOutputPolicyError?: unknown }).h3AvOutputPolicyError;
  const h3AvOutputPolicyError = typeof storedH3AvOutputPolicyError === "string" && storedH3AvOutputPolicyError.trim()
    ? storedH3AvOutputPolicyError
    : hasH3AvOutputPolicy && h3AvOutputPolicy === undefined
      ? invalidH3AvOutputPolicyReason(storedH3AvOutputPolicy)
      : undefined;
  if (task.taskType === "upscale") {
    const {
      h3AvOutputPolicy: _storedH3AvOutputPolicy,
      ...upscaleTaskWithoutH3OutputPolicy
    } = task as QueueTask & { h3AvOutputPolicy?: unknown };
    return {
      ...upscaleTaskWithoutH3OutputPolicy,
      ...(h3AvOutputPolicy ? { h3AvOutputPolicy } : {}),
      ...(h3AvOutputPolicyError
        ? {
            h3AvOutputPolicyError,
            status: "failed" as const,
            error: h3AvOutputPolicyError
          }
        : {}),
      automaticRetryAttempt
    } as QueueTask;
  }
  const legacyModelId = task.modelId;
  const modelId = baseVideoModelId(legacyModelId);
  const h3VideoVaeMode = migrateH3VideoVaeMode(
    (task as QueueTask & { h3VideoVaeMode?: unknown }).h3VideoVaeMode,
    modelId
  );
  const videoLoras = normalizeVideoLoras(
    (task as QueueTask & { videoLoras?: unknown }).videoLoras,
    legacyModelId
  );
  const h3LatentSaveFields = migrateH3LatentSaveFields(
    task as QueueTask & { h3LatentSaveMode?: unknown },
    modelId,
    task.taskType === "extension" && isMiniMaxH3R2vModel(modelId)
  );
  const {
    h3AvOutputPolicy: _storedH3AvOutputPolicy,
    ...taskWithoutH3OutputPolicy
  } = task as QueueTask & { h3AvOutputPolicy?: unknown };
  if (task.taskType === "extension") {
    const extensionTask = taskWithoutH3OutputPolicy as ExtensionQueueTask;
    const memoryOptions = normalizeH3MemoryOptions(
      task as QueueTask & {
        h3MemoryOptimizationMode?: unknown;
        h3MemoryOptimizationUserSet?: unknown;
        h3MemoryChunkRows?: unknown;
      },
      "off"
    );
    const normalizedSlots = isMiniMaxH3R2vModel(modelId)
      ? ensureMotionContextSourceSlot(
          normalizeH3ReferenceSlots((task as QueueTask & { h3ReferenceSlots?: unknown }).h3ReferenceSlots),
          task.sourceVideoPath
        )
      : undefined;
    return {
      ...extensionTask,
      modelId,
      videoLoras,
      modelProfile: task.modelProfile ?? "q3_k_m",
      attentionMode: normalizeH3AttentionMode(task.attentionMode),
      h3VideoVaeMode,
      h3LivePreview: typeof task.h3LivePreview === "boolean"
        ? task.h3LivePreview
        : defaultH3LivePreview,
      ...(migrateOptionalH3SparseAttentionMode((task as QueueTask & { h3SparseAttentionMode?: unknown }).h3SparseAttentionMode) !== undefined
        ? { h3SparseAttentionMode: migrateOptionalH3SparseAttentionMode((task as QueueTask & { h3SparseAttentionMode?: unknown }).h3SparseAttentionMode) }
        : {}),
      ...(migrateOptionalH3RuntimeMode((task as QueueTask & { h3RuntimeMode?: unknown }).h3RuntimeMode) !== undefined
        ? { h3RuntimeMode: migrateOptionalH3RuntimeMode((task as QueueTask & { h3RuntimeMode?: unknown }).h3RuntimeMode) }
        : {}),
      ...(migrateOptionalH3ComfyCompilerMode((task as QueueTask & { h3ComfyCompilerMode?: unknown }).h3ComfyCompilerMode) !== undefined
        ? { h3ComfyCompilerMode: migrateOptionalH3ComfyCompilerMode((task as QueueTask & { h3ComfyCompilerMode?: unknown }).h3ComfyCompilerMode) }
        : {}),
      spectrumMode: task.spectrumMode ?? "off",
      spectrumModelAwareMode: task.spectrumModelAwareMode ?? "off",
      ...h3LatentSaveFields,
      ...(h3AvOutputPolicy ? { h3AvOutputPolicy } : {}),
      ...(h3AvOutputPolicyError
        ? {
            h3AvOutputPolicyError,
            status: "failed" as const,
            error: h3AvOutputPolicyError
          }
        : {}),
      ...memoryOptions,
      ...(normalizedSlots ? { h3ReferenceSlots: normalizedSlots } : {}),
      automaticRetryAttempt
    };
  }
  const memoryOptions = normalizeH3MemoryOptions(
    task as QueueTask & {
      h3MemoryOptimizationMode?: unknown;
      h3MemoryOptimizationUserSet?: unknown;
      h3MemoryChunkRows?: unknown;
    },
    "off"
  );
  const generationTask = taskWithoutH3OutputPolicy as GenerationQueueTask;
  return {
    ...generationTask,
    modelId,
    videoLoras,
    taskType: "generation",
    sourceWidth: task.sourceWidth ?? 0,
    sourceHeight: task.sourceHeight ?? 0,
    h3ReferenceSlots: normalizeH3ReferenceSlots(task.h3ReferenceSlots),
    fps: (task.fps ?? 24) as Draft["fps"],
    frameInterpolation: task.frameInterpolation ?? "off",
    attentionMode: normalizeH3AttentionMode(task.attentionMode),
    h3VideoVaeMode,
    h3LivePreview: typeof task.h3LivePreview === "boolean"
      ? task.h3LivePreview
      : defaultH3LivePreview,
    ...(migrateOptionalH3SparseAttentionMode((task as QueueTask & { h3SparseAttentionMode?: unknown }).h3SparseAttentionMode) !== undefined
      ? { h3SparseAttentionMode: migrateOptionalH3SparseAttentionMode((task as QueueTask & { h3SparseAttentionMode?: unknown }).h3SparseAttentionMode) }
      : {}),
    ...(migrateOptionalH3RuntimeMode((task as QueueTask & { h3RuntimeMode?: unknown }).h3RuntimeMode) !== undefined
      ? { h3RuntimeMode: migrateOptionalH3RuntimeMode((task as QueueTask & { h3RuntimeMode?: unknown }).h3RuntimeMode) }
      : {}),
    ...(migrateOptionalH3ComfyCompilerMode((task as QueueTask & { h3ComfyCompilerMode?: unknown }).h3ComfyCompilerMode) !== undefined
      ? { h3ComfyCompilerMode: migrateOptionalH3ComfyCompilerMode((task as QueueTask & { h3ComfyCompilerMode?: unknown }).h3ComfyCompilerMode) }
      : {}),
    spectrumMode: task.spectrumMode ?? "off",
    spectrumModelAwareMode: task.spectrumModelAwareMode ?? "off",
    ...h3LatentSaveFields,
    ...(h3AvOutputPolicy ? { h3AvOutputPolicy } : {}),
    ...(h3AvOutputPolicyError
      ? {
          h3AvOutputPolicyError,
          status: "failed" as const,
          error: h3AvOutputPolicyError
        }
      : {}),
    ...memoryOptions,
    keepSeedOnCopy: task.keepSeedOnCopy ?? false,
    automaticRetryAttempt,
    ...(h3AvOutputPolicyError
      ? {
          status: "failed" as const,
          error: h3AvOutputPolicyError
        }
      : task.status === "running"
      ? {
          status: "waiting" as const,
          error: "应用上次退出时任务仍在运行，已恢复为等待状态。"
        }
      : {})
  };
}

function migrateHistoryAsset(asset: HistoryAsset | LegacyHistoryAsset): HistoryAsset {
  const files = asset.files ?? [];
  const legacyModelId = asset.modelId;
  const modelId = baseVideoModelId(legacyModelId);
  const h3VideoVaeMode = migrateH3VideoVaeMode(
    (asset as HistoryAsset & { h3VideoVaeMode?: unknown }).h3VideoVaeMode,
    modelId
  );
  const videoLoras = normalizeHistoryVideoLoras(
    (asset as HistoryAsset & { videoLoras?: unknown }).videoLoras,
    legacyModelId
  );
  const assetMemoryOptions = normalizeH3MemoryOptions(
    asset as HistoryAsset & {
      h3MemoryOptimizationMode?: unknown;
      h3MemoryOptimizationUserSet?: unknown;
      h3MemoryChunkRows?: unknown;
    },
    "off"
  );
  if (asset.versions?.length) {
    return {
      ...asset,
      modelId,
      videoLoras,
      mediaKind: "video",
      favorite: asset.favorite === true,
      rating: isHistoryRating(asset.rating)
        ? asset.rating
        : null,
      tags: normalizeHistoryTags((asset as HistoryAsset & { tags?: unknown }).tags),
      files,
      updatedAt: asset.updatedAt ?? asset.createdAt,
      attentionMode: migrateOptionalH3AttentionMode(asset.attentionMode),
      h3VideoVaeMode,
      ...assetMemoryOptions,
      versions: asset.versions.map((version) => {
        const storedH3AvOutputPolicy = (version as AssetVersion & { h3AvOutputPolicy?: unknown }).h3AvOutputPolicy;
        const hasH3AvOutputPolicy = Object.prototype.hasOwnProperty.call(version, "h3AvOutputPolicy");
        const h3AvOutputPolicy = migrateH3AvOutputPolicy(storedH3AvOutputPolicy);
        const storedH3AvOutputPolicyError = (version as AssetVersion & { h3AvOutputPolicyError?: unknown }).h3AvOutputPolicyError;
        const h3AvOutputPolicyError = typeof storedH3AvOutputPolicyError === "string" && storedH3AvOutputPolicyError.trim()
          ? storedH3AvOutputPolicyError
          : hasH3AvOutputPolicy && h3AvOutputPolicy === undefined
            ? invalidH3AvOutputPolicyReason(storedH3AvOutputPolicy)
            : undefined;
        const {
          h3AvOutputPolicy: _storedH3AvOutputPolicy,
          ...versionWithoutH3OutputPolicy
        } = version as AssetVersion & { h3AvOutputPolicy?: unknown };
        return {
        ...versionWithoutH3OutputPolicy,
        modelId: baseVideoModelId(version.modelId),
        ...migrateH3LatentSaveFields(
          version as AssetVersion & { h3LatentSaveMode?: unknown },
          baseVideoModelId(version.modelId),
          asset.inputMode === "video" && isMiniMaxH3R2vModel(baseVideoModelId(version.modelId))
        ),
        ...(h3AvOutputPolicy ? { h3AvOutputPolicy } : {}),
        ...(h3AvOutputPolicyError ? { h3AvOutputPolicyError } : {}),
        videoLoras: normalizeHistoryVideoLoras(version.videoLoras, version.modelId),
        attentionMode: migrateOptionalH3AttentionMode(version.attentionMode),
        h3VideoVaeMode: migrateH3VideoVaeMode(
          (version as AssetVersion & { h3VideoVaeMode?: unknown }).h3VideoVaeMode,
          baseVideoModelId(version.modelId)
        ),
        ...normalizeH3MemoryOptions(
          version as AssetVersion & {
            h3MemoryOptimizationMode?: unknown;
            h3MemoryOptimizationUserSet?: unknown;
            h3MemoryChunkRows?: unknown;
          },
          "off"
        ),
        ...(normalizeNativeAvContinuationData(
          (version as AssetVersion & { h3ContinuationData?: unknown }).h3ContinuationData
        ) ? {
          h3ContinuationData: normalizeNativeAvContinuationData(
            (version as AssetVersion & { h3ContinuationData?: unknown }).h3ContinuationData
          )
        } : {})
        };
      })
    };
  }
  const [width, height] = legacyDimensions(asset);
  const version: AssetVersion = {
    id: crypto.randomUUID(),
    kind: "original",
    createdAt: asset.createdAt,
    outputFilename: asset.outputFilename,
    modelId,
    videoLoras,
    width,
    height,
    duration: asset.duration,
    fps: asset.fps ?? 24,
    seed: asset.seed,
    workflowPath: asset.workflowPath ?? "",
    comfyPromptId: asset.comfyPromptId,
    comfyOutputs: asset.comfyOutputs,
    files,
    startedAt: asset.startedAt,
    attentionMode: migrateOptionalH3AttentionMode(asset.attentionMode),
    h3VideoVaeMode,
    ...migrateH3LatentSaveFields(
      asset as LegacyHistoryAsset & { h3LatentSaveMode?: unknown; h3SaveJointAv?: boolean },
      modelId,
      asset.inputMode === "video" && isMiniMaxH3R2vModel(modelId)
    ),
    ...assetMemoryOptions,
    ...(normalizeNativeAvContinuationData(
      (asset as LegacyHistoryAsset & { h3ContinuationData?: unknown }).h3ContinuationData
    ) ? {
      h3ContinuationData: normalizeNativeAvContinuationData(
        (asset as LegacyHistoryAsset & { h3ContinuationData?: unknown }).h3ContinuationData
      )
    } : {})
  };
  return {
    ...asset,
    modelId,
    videoLoras,
    mediaKind: "video",
    favorite: asset.favorite === true,
    rating: isHistoryRating(asset.rating)
      ? asset.rating
      : null,
    tags: normalizeHistoryTags((asset as HistoryAsset & { tags?: unknown }).tags),
    files,
    updatedAt: asset.updatedAt ?? asset.createdAt,
    defaultVersionId: version.id,
    h3VideoVaeMode,
    ...assetMemoryOptions,
    versions: [version]
  };
}

export class JsonStore implements StateRepository {
  private state: AppState = createDefaultState();
  private writeChain: Promise<void> = Promise.resolve();
  private updateChain: Promise<void> = Promise.resolve();
  private loadFailed = false;
  private lastRaw?: string;
  private readonly safety: StateFileSafety;
  private get t(): Translate { return this.loadFailed ? this.safety.translate : createNativeTranslator(this.state.settings.uiLocale).t; }
  private library?: LibraryStateStorage;

  constructor(private readonly filename: string, private readonly options: { libraryDirectory?: string; beforeLibraryMove?(): Promise<void | (() => void)>; onCommitted?(state: AppState): void; onMetadataCommitted?(changes: HistoryMetadataChange[], pointer: AppState["libraryStorage"], parent: AppState["libraryStorage"]): boolean; onCommittedNeeded?(state: Pick<AppState, "libraryStorage" | "settings">): boolean; onWarning?(error: unknown): void; onProgress?(value: LibraryStorageProgress): void; onMoveProgress?: RelocationProgress } = {}) {
    this.safety = new StateFileSafety(filename);
    if (options.libraryDirectory) this.library = new LibraryStateStorage(filename, options.libraryDirectory, options.onProgress, options.onMoveProgress, options.onWarning);
  }

  async load(): Promise<AppState> {
    try {
      let raw = await this.safety.read();
      this.lastRaw = raw;
      this.loadFailed = false;
      if (raw === undefined) {
        this.state = createDefaultState();
        await this.persist();
        await this.safety.backup(JSON.stringify(this.state, null, 2));
        if (!this.library) return this.snapshot();
        raw = await fs.readFile(this.filename, "utf8");
      }
      await this.safety.backup(raw);
      await recoverRelocations(this.filename, JSON.parse(raw) as AppState);
      const locator = (JSON.parse(raw) as AppState).libraryStorage;
      if (!this.library && locator) this.library = new LibraryStateStorage(this.filename, locator.directory, this.options.onProgress, this.options.onMoveProgress, this.options.onWarning);
      if (this.library) raw = await this.library.hydrate(raw);
      const saved = JSON.parse(raw) as Partial<Omit<AppState, "queue" | "history" | "imageHistory">> & {
        queue?: Array<QueueTask | LegacyQueueTask>;
        history?: Array<HistoryAsset | LegacyHistoryAsset>;
        imageHistory?: unknown;
        imageDraft?: Partial<ImageEditDraft>;
      };
      const defaultState = createDefaultState();
      const savedSchemaVersion = Number((saved as { schemaVersion?: unknown }).schemaVersion ?? 2);
      const { promptSystemTemplate: _legacyPromptSystemTemplate, ...savedSettings } = (saved.settings ?? {}) as Partial<AppState["settings"]> & {
        promptSystemTemplate?: unknown;
      };
        const savedH3AttentionMode = (saved.settings as { h3AttentionMode?: unknown } | undefined)?.h3AttentionMode;
        const retiredH3AttentionModePersisted = savedH3AttentionMode === "sage-2-plus-plus" ||
          (saved.queue ?? []).some((task) => (task as { attentionMode?: unknown }).attentionMode === "sage-2-plus-plus") ||
          (saved.history ?? []).some((asset) =>
            (asset as { attentionMode?: unknown }).attentionMode === "sage-2-plus-plus" ||
            asset.versions?.some((version) => (version as { attentionMode?: unknown }).attentionMode === "sage-2-plus-plus")
          );
      const savedPresetText = saved.settings?.h3PromptPresets;
      const h3PromptPresets = Object.fromEntries(
        Object.entries(defaultState.settings.h3PromptPresets).map(([id, fallback]) => {
          const presetId = id as keyof typeof defaultState.settings.h3PromptPresets;
          const value = savedPresetText?.[presetId];
          const keepSaved = typeof value === "string"
            && Boolean(value.trim())
            && !isLegacyDefaultH3PromptPreset(presetId, value);
          return [id, keepSaved ? value : fallback];
        })
      ) as typeof defaultState.settings.h3PromptPresets;
      const imagePromptPresets = normalizeQwenImagePromptPresets(saved.settings?.imagePromptPresets);
      const savedAutoPromptSeedInstructions = saved.settings?.h3AutoPromptSeedInstructions;
      const h3AutoPromptSeedInstructions = Object.fromEntries(
        Object.entries(defaultState.settings.h3AutoPromptSeedInstructions).map(([id, fallback]) => {
          const value = savedAutoPromptSeedInstructions?.[id];
          return [id, typeof value === "string" && value.trim() ? value : fallback];
        })
      );
      const savedAutoPromptSeedId = typeof saved.settings?.h3AutoPromptSeedId === "string" &&
        Object.prototype.hasOwnProperty.call(defaultState.settings.h3AutoPromptSeedInstructions, saved.settings.h3AutoPromptSeedId)
        ? saved.settings.h3AutoPromptSeedId
        : "";
      const imageHistory = normalizeImageHistory(saved.imageHistory);
      const savedImages = Array.isArray(saved.imageHistory) ? saved.imageHistory as Array<{ id: string; versions?: Array<{ id: string }> }> : [];
      if (savedImages.length !== imageHistory.length || savedImages.some(project => {
        const restored = imageHistory.find(item => item.id === project.id);
        return !restored || (project.versions ?? []).some(version => !restored.versions.some(item => item.id === version.id));
      })) throw new StateRecoveryError(this.safety.translate(uiKeys.storageSafety.normalizationLoss));
      const history = (saved.history ?? []).map(migrateHistoryAsset);
      const savedDraft = saved.draft;
      const migratedSavedDraft = migrateDraftH3LatentSaveMode(savedDraft);
      const hasIndependentExtensionPromptState = Array.isArray(savedDraft?.extensionPromptVersions) &&
        savedDraft.extensionPromptVersions.length > 0 &&
        Number.isInteger(savedDraft.extensionActivePromptVersion);
      const legacyExtensionDraft = !hasIndependentExtensionPromptState && savedDraft?.inputMode === "video";
      const mergedDraft = normalizeDraftH3MemoryOptions(ensureDraftPromptState({
        ...defaultState.draft,
        ...migratedSavedDraft,
        ...(legacyExtensionDraft
          ? {
              promptVersions: defaultState.draft.promptVersions,
              activePromptVersion: defaultState.draft.activePromptVersion,
              extensionPromptVersions: copyPromptVersions(
                savedDraft.promptVersions?.length
                  ? savedDraft.promptVersions
                  : defaultState.draft.extensionPromptVersions ?? defaultState.draft.promptVersions
              ),
              extensionActivePromptVersion: savedDraft.activePromptVersion ?? 0
            }
          : {})
      }));
      const savedVideoExtensionDraft = saved.videoExtensionDraft;
      const savedImageToVideoDraft = saved.imageToVideoDraft;
      const migratedSavedVideoExtensionDraft = migrateDraftH3LatentSaveMode(savedVideoExtensionDraft);
      const migratedSavedImageToVideoDraft = migrateDraftH3LatentSaveMode(savedImageToVideoDraft);
      const mergedImageToVideoDraft = migratedSavedImageToVideoDraft?.inputMode === "image"
        ? normalizeDraftH3MemoryOptions(ensureDraftPromptState({
            ...defaultState.draft,
            ...migratedSavedImageToVideoDraft,
            inputMode: "image",
            h3ReferenceSlots: normalizeH3ReferenceSlots(migratedSavedImageToVideoDraft.h3ReferenceSlots)
          }))
        : mergedDraft.inputMode === "image"
          ? structuredClone(mergedDraft)
          : structuredClone(defaultState.imageToVideoDraft ?? defaultState.draft);
      const mergedVideoExtensionDraft = migratedSavedVideoExtensionDraft?.inputMode === "video"
        ? normalizeDraftH3MemoryOptions(ensureDraftPromptState({
            ...defaultState.draft,
            ...migratedSavedVideoExtensionDraft,
            inputMode: "video",
            h3ReferenceSlots: normalizeH3ReferenceSlots(migratedSavedVideoExtensionDraft.h3ReferenceSlots)
          }))
        : mergedDraft.inputMode === "video"
          ? structuredClone(mergedDraft)
          : undefined;
      const savedQueueLifecycle = normalizedQueueLifecycle(
        (saved as { queueLifecycle?: unknown }).queueLifecycle
      );
      const migratedQueue = (saved.queue ?? []).map((task) => migrateQueueTask(
        task,
        typeof savedSettings.h3LivePreview === "boolean"
          ? savedSettings.h3LivePreview
          : defaultState.settings.h3LivePreview
      ));
      const savedQueuePauseBoundary = (saved as { queuePauseBoundary?: unknown }).queuePauseBoundary;
      const queuePauseBoundary = normalizeQueuePauseBoundary(
        migratedQueue,
        savedQueuePauseBoundary
      );
      this.state = {
        ...defaultState,
        ...saved,
        draft: normalizeVideoDraft(mergedDraft),
        imageToVideoDraft: normalizeVideoDraft(mergedImageToVideoDraft),
        videoExtensionDraft: mergedVideoExtensionDraft
          ? normalizeVideoDraft(mergedVideoExtensionDraft)
          : undefined,
        imageDraft: normalizeImageEditDraft(saved.imageDraft),
        settings: {
          ...defaultState.settings,
          ...savedSettings,
          ...normalizeStrataSettings(savedSettings as Settings),
          h3AttentionMode: normalizeH3AttentionMode(savedH3AttentionMode),
          h3SparseAttentionMode: normalizeH3GlobalSparseAttentionMode(savedSettings.h3SparseAttentionMode),
          h3RuntimeMode: normalizeH3RuntimeMode(savedSettings.h3RuntimeMode),
          h3ComfyCompilerMode: normalizeH3ComfyCompilerMode(savedSettings.h3ComfyCompilerMode),
          h3VideoVaeMode: normalizeH3VideoVaeMode(savedSettings.h3VideoVaeMode),
          h3PromptPresets,
          imagePromptPresets,
          h3AutoPromptSeedId: savedAutoPromptSeedId,
          h3AutoPromptSeedInstructions
        },
        queueRunning: false,
        schemaVersion: APP_SCHEMA_VERSION,
        queue: migratedQueue,
        queuePauseBoundary,
        history,
        imageHistory,
        // A queue lifecycle is process-local. Never restore a stale running or
        // cleanup state after an app restart; interrupted tasks are migrated
        // separately to a safe waiting state above.
        queueLifecycle: "idle",
        queueLifecycleTaskId: undefined,
        queueLifecycleStartedAt: undefined,
        // Queue timing is process-local. Never restore an old session's
        // timestamp after the app has been restarted.
        queueStartedAt: undefined
      };
      const savedUiLocale = (saved.settings as { uiLocale?: unknown } | undefined)?.uiLocale;
      const normalizedUiLocale = normalizeUiLocale(savedUiLocale);
      this.state.settings.uiLocale = normalizedUiLocale;
      this.state.settings.appearance = normalizeAppearance(savedSettings.appearance);
      let needsPersist = saved.queueRunning === true ||
        savedSettings.strataInstallDirectory !== this.state.settings.strataInstallDirectory ||
        savedSettings.strataModelDirectory !== this.state.settings.strataModelDirectory ||
        savedSettings.strataPort !== this.state.settings.strataPort ||
        savedSettings.strataUncensored !== this.state.settings.strataUncensored ||
        savedSettings.strataUncensoredMode !== this.state.settings.strataUncensoredMode ||
        savedSettings.strataQwen4Community !== this.state.settings.strataQwen4Community ||
        savedSettings.strataQwen4ReasoningEffort !== this.state.settings.strataQwen4ReasoningEffort ||
        savedQueueLifecycle !== "idle" ||
        typeof saved.queueStartedAt === "string" ||
        typeof (saved as { queueLifecycleStartedAt?: unknown }).queueLifecycleStartedAt === "string" ||
        typeof (saved as { queueLifecycle?: unknown }).queueLifecycle !== "string" ||
        savedQueuePauseBoundary !== queuePauseBoundary ||
        savedSchemaVersion < APP_SCHEMA_VERSION ||
        retiredH3AttentionModePersisted ||
        !hasIndependentExtensionPromptState ||
        savedUiLocale !== normalizedUiLocale ||
        saved.settings?.h3AutoPromptSeedId !== savedAutoPromptSeedId ||
        saved.settings?.h3VideoVaeMode !== this.state.settings.h3VideoVaeMode ||
        saved.settings?.vramStallWatchdogMinutes !== this.state.settings.vramStallWatchdogMinutes ||
        saved.settings?.h3AttentionMode !== this.state.settings.h3AttentionMode ||
        saved.settings?.h3SparseAttentionMode !== this.state.settings.h3SparseAttentionMode ||
        saved.settings?.h3RuntimeMode !== this.state.settings.h3RuntimeMode ||
        saved.settings?.h3ComfyCompilerMode !== this.state.settings.h3ComfyCompilerMode ||
        JSON.stringify(mergedDraft) !== JSON.stringify(this.state.draft) ||
        JSON.stringify(mergedImageToVideoDraft) !== JSON.stringify(this.state.imageToVideoDraft) ||
        JSON.stringify(mergedVideoExtensionDraft) !== JSON.stringify(this.state.videoExtensionDraft) ||
        JSON.stringify(saved.settings?.h3AutoPromptSeedInstructions) !== JSON.stringify(h3AutoPromptSeedInstructions);
      for (const task of this.state.queue) {
        if (applyH3AccelerationSettingsToWaitingTask(task, this.state.settings)) {
          needsPersist = true;
        }
      }
      if (typeof saved.settings?.imageOutputDirectory !== "string") {
        this.state.settings.imageOutputDirectory = "";
        needsPersist = true;
      } else {
        const normalizedImageOutputDirectory = saved.settings.imageOutputDirectory.trim();
        if (normalizedImageOutputDirectory !== this.state.settings.imageOutputDirectory) {
          this.state.settings.imageOutputDirectory = normalizedImageOutputDirectory;
          needsPersist = true;
        }
      }
      if (typeof saved.settings?.imageInputLibraryDirectory !== "string") {
        this.state.settings.imageInputLibraryDirectory = "";
        needsPersist = true;
      } else {
        const normalizedImageInputLibraryDirectory = saved.settings.imageInputLibraryDirectory.trim();
        if (normalizedImageInputLibraryDirectory !== this.state.settings.imageInputLibraryDirectory) {
          this.state.settings.imageInputLibraryDirectory = normalizedImageInputLibraryDirectory;
          needsPersist = true;
        }
      }
      if (JSON.stringify(imageHistory) !== JSON.stringify(saved.imageHistory)) {
        needsPersist = true;
      }
      if (JSON.stringify(history) !== JSON.stringify(saved.history)) {
        needsPersist = true;
      }
      if (JSON.stringify(migratedQueue) !== JSON.stringify(saved.queue ?? [])) {
        needsPersist = true;
      }
      const normalizedH3ReferenceSlots = normalizeH3ReferenceSlots(
        this.state.draft.h3ReferenceSlots
      );
      const draftMotionSlots = this.state.draft.inputMode === "video" &&
        isMiniMaxH3R2vModel(this.state.draft.modelId)
        ? ensureMotionContextSourceSlot(
            normalizedH3ReferenceSlots,
            this.state.draft.sourceVideoPath
          )
        : normalizedH3ReferenceSlots;
      if (JSON.stringify(draftMotionSlots) !== JSON.stringify(this.state.draft.h3ReferenceSlots)) {
        this.state.draft.h3ReferenceSlots = draftMotionSlots;
        needsPersist = true;
      }
      const legacyDraftModelId = this.state.draft.modelId;
      const normalizedDraftModelId = baseVideoModelId(legacyDraftModelId);
      const normalizedDraftLoras = normalizeVideoLoras(
        this.state.draft.videoLoras,
        legacyDraftModelId
      );
      if (
        normalizedDraftModelId !== this.state.draft.modelId ||
        JSON.stringify(normalizedDraftLoras) !== JSON.stringify(this.state.draft.videoLoras)
      ) {
        this.state.draft.modelId = normalizedDraftModelId;
        this.state.draft.videoLoras = normalizedDraftLoras;
        needsPersist = true;
      }
      const normalizedH3Steps = normalizeH3Steps(
        this.state.draft.steps,
        this.state.draft.modelId,
        this.state.draft.videoLoras
      );
      if (normalizedH3Steps !== this.state.draft.steps) {
        this.state.draft.steps = normalizedH3Steps;
        needsPersist = true;
      }
      if (isRetiredVideoModel(saved.settings?.defaultVideoModel ?? "")) {
        this.state.settings.defaultVideoModel = "minimax_h3_fl2va";
        needsPersist = true;
      }
      if (this.state.settings.defaultVideoModel === LEGACY_H3_TURBO_MODEL_ID) {
        this.state.settings.defaultVideoModel = "minimax_h3_fl2va";
        needsPersist = true;
      }
      const configuredExtensionModel = this.state.settings.defaultExtensionModel;
      const extensionModelSupported = typeof configuredExtensionModel === "string" && (
        isMiniMaxH3Fl2vaModel(configuredExtensionModel) ||
        isMiniMaxH3ContinuumModel(configuredExtensionModel) ||
        isMiniMaxH3R2vModel(configuredExtensionModel) ||
        configuredExtensionModel === "sulphur2"
      );
      if (!extensionModelSupported) {
        this.state.settings.defaultExtensionModel = "minimax_h3_ref2va";
        needsPersist = true;
      }
      if (isRetiredImageModelId(this.state.settings.defaultImageModel)) {
        const replacement = retiredImageModelReplacement(this.state.settings.defaultImageModel);
        this.state.settings.defaultImageModel = replacement.modelId;
        this.state.settings.defaultImageQualityProfile = replacement.qualityProfile;
        needsPersist = true;
      }
      if (typeof this.state.settings.defaultImageModel !== "string" || !this.state.settings.defaultImageModel.trim()) {
        this.state.settings.defaultImageModel = "qwen-image-edit-2511";
        needsPersist = true;
      }
      if (![
        "preview-25",
        "balanced-20",
        "native",
        "native-6",
        "high-quality",
        "lightning-4step"
      ].includes(this.state.settings.defaultImageQualityProfile)) {
        this.state.settings.defaultImageQualityProfile = "balanced-20";
        needsPersist = true;
      }
      if (savedSchemaVersion < 5) {
        if (this.state.settings.defaultImageQualityProfile === "native") {
          this.state.settings.defaultImageQualityProfile = "balanced-20";
          needsPersist = true;
        }
        if (
          this.state.imageDraft.modelId === "qwen-image-edit-2511" &&
          this.state.imageDraft.qualityProfile === "native"
        ) {
          this.state.imageDraft.qualityProfile = "balanced-20";
          needsPersist = true;
        }
      }
      if (
        !Number.isInteger(this.state.settings.imageOutputCount) ||
        this.state.settings.imageOutputCount < 1 ||
        this.state.settings.imageOutputCount > 10
      ) {
        this.state.settings.imageOutputCount = 1;
        needsPersist = true;
      }
      if (this.state.settings.imageOutputFormat !== "png") {
        this.state.settings.imageOutputFormat = "png";
        needsPersist = true;
      }
      if (isRetiredVideoModel(this.state.draft.modelId)) {
        this.state.draft.modelId = "minimax_h3_fl2va";
        this.state.draft.inputMode = "image";
        this.state.draft.workflowPath = "";
        needsPersist = true;
      }
      if (isMiniMaxH3ContinuumModel(this.state.draft.modelId)) {
        if (!this.state.draft.h3ContinuumMode) {
          this.state.draft.h3ContinuumMode = this.state.draft.h3ContinuumArtifact || this.state.draft.h3ContinuumArtifactPath
            ? "bootstrap"
            : "managed";
          needsPersist = true;
        }
        const migratedWorkflowPath = this.state.draft.h3ContinuumMode === "managed"
          ? h3ContinuumManagedWorkflowPathForInput(this.state.draft.workflowPath)
          : h3ContinuumWorkflowPathForInput(this.state.draft.workflowPath);
        if (migratedWorkflowPath !== this.state.draft.workflowPath) {
          this.state.draft.workflowPath = migratedWorkflowPath;
          needsPersist = true;
        }
      }
      const retiredPromptModelFallback = retiredPromptModelFallbacks[this.state.settings.promptModelId];
      if (retiredPromptModelFallback) {
        this.state.settings.promptModelId = retiredPromptModelFallback;
        needsPersist = true;
      }
      if (promptModelBackend(this.state.settings.promptModelId) === null) {
        this.state.settings.promptModelId = "qwen/qwen3.5-4b";
        needsPersist = true;
      }
      if (
        this.state.settings.modelDirectory.toLowerCase() ===
        "c:\\users\\alice\\documents\\comfyui\\models"
      ) {
        this.state.settings.modelDirectory = "";
        needsPersist = true;
      }
      if (this.state.settings.promptRuntime !== "comfyui" || this.state.settings.promptUseLmStudio) {
        this.state.settings.promptRuntime = "comfyui";
        this.state.settings.promptUseLmStudio = false;
        needsPersist = true;
      }
      const migratedComfyUrl = migrateLegacyComfyUrl(
        this.state.settings.comfyUrl
      );
      if (migratedComfyUrl !== this.state.settings.comfyUrl) {
        this.state.settings.comfyUrl = migratedComfyUrl;
        needsPersist = true;
      }
      if (!generationSafetyForTask(this.state.draft, this.state.settings.uiLocale).safe) {
        Object.assign(this.state.draft, {
          duration: 5,
          fps: 24,
          frameInterpolation: "rife2x" as const
        });
        needsPersist = true;
      }
      if (this.state.settings.upscaleTileMode !== "safe") {
        this.state.settings.upscaleTileMode = "safe";
        needsPersist = true;
      }
      if (
        !Number.isFinite(this.state.settings.vramReserveGb) ||
        this.state.settings.vramReserveGb < 0.5 ||
        this.state.settings.vramReserveGb > 1
      ) {
        this.state.settings.vramReserveGb = 1;
        needsPersist = true;
      }
      if (
        !Number.isInteger(this.state.settings.autoRetryCount) ||
        this.state.settings.autoRetryCount < 1 ||
        this.state.settings.autoRetryCount > 5
      ) {
        this.state.settings.autoRetryCount = 2;
        needsPersist = true;
      }
      if (![0, 1, 5, 10, 15].includes(this.state.settings.vramStallWatchdogMinutes)) {
        this.state.settings.vramStallWatchdogMinutes = 0;
        needsPersist = true;
      }
      if (![
        "never",
        "lora",
        "model-change",
        "always"
      ].includes(this.state.settings.queueIsolationMode)) {
        this.state.settings.queueIsolationMode = "lora";
        needsPersist = true;
      }
      if (typeof this.state.settings.keepComfyUiRunningAfterQueue !== "boolean") {
        this.state.settings.keepComfyUiRunningAfterQueue = false;
        needsPersist = true;
      }
      if (!this.state.settings.autoOffload) {
        this.state.settings.autoOffload = true;
        needsPersist = true;
      }
      if (
        !["q2_distilled", "q3_k_m", "q4_k_m"].includes(
          this.state.settings.ltxExtensionModelProfile
        )
      ) {
        this.state.settings.ltxExtensionModelProfile = "q3_k_m";
        needsPersist = true;
      }
      if (![360, 480].includes(this.state.settings.ltxExtensionResolution)) {
        this.state.settings.ltxExtensionResolution = 360;
        needsPersist = true;
      }
      if (![49, 65].includes(this.state.settings.ltxExtensionFrames)) {
        this.state.settings.ltxExtensionFrames = 49;
        needsPersist = true;
      }
      if (this.state.settings.ltxExtensionOverlapFrames !== 16) {
        this.state.settings.ltxExtensionOverlapFrames = 16;
        needsPersist = true;
      }
      if (!this.state.settings.ltxExtensionUnloadBetweenStages) {
        this.state.settings.ltxExtensionUnloadBetweenStages = true;
        needsPersist = true;
      }
      if (![10, 20, 30].includes(this.state.settings.ltxExtensionTimeoutMinutes)) {
        this.state.settings.ltxExtensionTimeoutMinutes = 20;
        needsPersist = true;
      }
      if (needsPersist || this.library?.pendingMigration) await this.persist();
    } catch (error) {
      this.loadFailed = true;
      await this.library?.close();
      throw new StateRecoveryError(this.safety.translate(uiKeys.storageSafety.openFailed, { path: this.filename, detail: error instanceof Error ? error.message : String(error) }), { cause: error });
    }
    await this.safety.warmRetentionCache().catch(error => this.warn(error));
    this.notifyCommitted();
    this.library?.finishStartup();
    return this.snapshot();
  }

  get(): AppState {
    return this.snapshot();
  }

  /**
   * Queue validation commonly needs settings but not the potentially large
   * history collections. Keep that read on the narrow snapshot path.
   */
  getSettings(): Settings {
    return structuredClone(this.state.settings);
  }

  getHistoryAsset(id: string): HistoryAsset | undefined {
    const asset = this.state.history.find((item) => item.id === id);
    return asset ? structuredClone(asset) : undefined;
  }

  async updateHistoryMetadata(ids: readonly string[], mutator: (items: HistoryMetadataRecord[]) => void): Promise<HistoryMetadataChange[]> {
    const update = this.updateChain.catch(() => undefined).then(async () => {
      this.assertWritable();
      const originals = ids.map(id => this.state.history.find(item => item.id === id) ?? this.state.imageHistory.find(item => item.id === id));
      if (new Set(ids).size !== ids.length || originals.some(item => !item)) throw new Error(this.t(uiKeys.serviceError.historyMissing));
      const items = originals.map(item => historyMetadataRecord(item!));
      const previous = structuredClone(items);
      mutator(items);
      if (items.length !== ids.length || items.some((item, i) => item.id !== ids[i])) throw new Error(this.t(uiKeys.serviceError.historyInvalid));
      const changes = items.map((item, i) => ({ ...historyMetadataRecord(item), previous: { favorite: previous[i].favorite, rating: previous[i].rating, tags: previous[i].tags } }));
      const replacements = new Map(items.map((item, i) => [originals[i]!, { ...originals[i]!, ...historyMetadataRecord(item) }]));
      const history = this.state.history, imageHistory = this.state.imageHistory;
      this.state.history = history.map(item => (replacements.get(item) as HistoryAsset | undefined) ?? item);
      this.state.imageHistory = imageHistory.map(item => (replacements.get(item) as ImageHistoryProject | undefined) ?? item);
      try { await this.persist(new Set(ids), changes); }
      catch (error) { this.state.history = history; this.state.imageHistory = imageHistory; throw error; }
      return changes;
    });
    this.updateChain = update.then(() => undefined, () => undefined);
    return update;
  }

  async updateHistoryItems(ids: readonly string[], mutator: (items: Array<HistoryAsset | ImageHistoryProject>) => void): Promise<AppState> {
    const update = this.updateChain.catch(() => undefined).then(async () => {
      this.assertWritable();
      const selected = new Set(ids);
      const originals = ids.map(id => this.state.history.find(item => item.id === id) ?? this.state.imageHistory.find(item => item.id === id));
      if (selected.size !== ids.length || originals.some(item => !item)) throw new Error(this.t(uiKeys.serviceError.historyMissing));
      const items = structuredClone(originals) as Array<HistoryAsset | ImageHistoryProject>;
      mutator(items);
      if (items.length !== ids.length || items.some((item, index) => item.id !== ids[index])) throw new Error(this.t(uiKeys.serviceError.historyInvalid));
      const replacements = new Map(items.map((item, index) => [originals[index]!, item]));
      const history = this.state.history, imageHistory = this.state.imageHistory;
      this.state.history = history.map(item => (replacements.get(item) as HistoryAsset | undefined) ?? item);
      this.state.imageHistory = imageHistory.map(item => (replacements.get(item) as ImageHistoryProject | undefined) ?? item);
      try { await this.persist(selected); }
      catch (error) { this.state.history = history; this.state.imageHistory = imageHistory; throw error; }
    });
    this.updateChain = update;
    await update;
    return this.snapshot();
  }

  async update(mutator: (state: AppState) => void): Promise<AppState> {
    await this.updateWithoutSnapshot(mutator);
    return this.snapshot();
  }

  async updateWorkspace(mutator: import("./ports/state-repository.js").WorkspaceMutator): Promise<AppState> {
    await this.updateWorkspaceWithoutSnapshot(mutator);
    return this.snapshot();
  }

  async updateWorkspaceWithoutSnapshot(mutator: import("./ports/state-repository.js").WorkspaceMutator): Promise<void> {
    const update = this.updateChain.catch(() => undefined).then(async () => {
      this.assertWritable();
      const previous = this.state;
      const { history, imageHistory, ...workspace } = previous;
      const next = structuredClone(workspace);
      mutator(next);
      if ("history" in next || "imageHistory" in next) throw new Error(this.t(uiKeys.serviceError.historyInvalid));
      this.state = { ...next, history, imageHistory };
      try { await this.persist(new Set()); }
      catch (error) { this.state = previous; throw error; }
    });
    this.updateChain = update;
    return update;
  }

  async updateWithoutSnapshot(mutator: (state: AppState) => void): Promise<void> {
    const update = this.updateChain.catch(() => undefined).then(async () => {
      this.assertWritable();
      const previous = structuredClone(this.state);
      try { mutator(this.state); await this.persist(); }
      catch (error) { this.state = previous; throw error; }
    });
    this.updateChain = update;
    return update;
  }

  mutateTransient(mutator: (state: AppState) => void): void {
    mutator(this.state);
  }

  flush(): Promise<void> {
    return this.persist();
  }

  flushWorkspace(): Promise<void> {
    const update = this.updateChain.catch(() => undefined).then(() => this.persist(new Set()));
    this.updateChain = update;
    return update;
  }

  private snapshot(): AppState {
    return structuredClone(this.state);
  }

  private async persist(changedHistoryIds?: ReadonlySet<string>, metadataChanges?: HistoryMetadataChange[]): Promise<void> {
    this.assertWritable();
    // Scoped edits replace selected records and are serialized by updateChain.
    // Clone mutable non-history state, retaining untouched library records.
    const snapshot: AppState = changedHistoryIds ? {
      ...structuredClone({ ...this.state, history: [], imageHistory: [] }),
      history: this.state.history.slice(), imageHistory: this.state.imageHistory.slice()
    } : structuredClone(this.state);
    let resumePublication: void | (() => void);
    const write = this.writeChain.catch(() => undefined).then(() => withStateFileLock(this.filename, async () => {
      this.assertWritable();
      const previous = await readOptionalFile(this.filename);
      if (previous !== this.lastRaw) throw new StateRecoveryError(this.t(uiKeys.storageSafety.externalWriter));
      const requestedLibrary = snapshot.settings.libraryDirectory?.trim() || this.options.libraryDirectory || snapshot.libraryStorage?.directory;
      if (snapshot.libraryStorage && requestedLibrary && path.resolve(requestedLibrary).toLowerCase() !== path.resolve(snapshot.libraryStorage.directory).toLowerCase()) resumePublication = await this.options.beforeLibraryMove?.();
      const prepared = this.library && snapshot.libraryStorage ? await this.library.prepare(snapshot, changedHistoryIds) : undefined;
      const raw = prepared?.raw ?? JSON.stringify(snapshot, null, 2);
      validateStateFile(raw, this.t);
      if (previous === raw) return;
      if (previous !== undefined) await this.safety.backup(previous);
      const temporary = await durableCandidate(this.filename, raw, this.t);
      await replaceStateFile(temporary, this.filename);
      this.lastRaw = raw;
      if (prepared) {
        this.state.libraryStorage = prepared.pointer;
        this.state.settings.libraryDirectory = prepared.pointer.directory;
        await this.library!.committed(prepared.pointer);
      }
      // The primary is committed. A failed secondary backup is reported without
      // pretending the successful user edit failed or rolling back its memory.
      await this.safety.backup(raw).catch(error => this.warn(error));
      // Retention is maintenance after a successful commit. A cleanup failure
      // cannot turn a committed write into a reported save failure.
      await this.safety.prune(stateDigest(raw)).catch(error => this.warn(error));
      this.notifyCommitted(metadataChanges, snapshot.libraryStorage);
    })).catch(async error => {
      try { await this.library?.abortPrepare(); }
      catch (recoveryError) { resumePublication = undefined; throw recoveryError; }
      throw error;
    }).finally(() => { if (resumePublication) { try { resumePublication(); } catch (error) { this.warn(error); } } });
    this.writeChain = write;
    return write;
  }

  private assertWritable(): void {
    if (this.loadFailed) throw new StateRecoveryError(this.t(uiKeys.storageSafety.saveRecovery));
  }

  private notifyCommitted(metadataChanges?: HistoryMetadataChange[], parent?: AppState["libraryStorage"]): void {
    // Background projection must never reject or roll back a durable user edit.
    try {
      if (metadataChanges && this.options.onMetadataCommitted?.(metadataChanges, this.state.libraryStorage && { ...this.state.libraryStorage }, parent && { ...parent })) return;
      if (this.options.onCommitted && (this.options.onCommittedNeeded?.({ settings: this.state.settings, libraryStorage: this.state.libraryStorage }) ?? true)) {
        this.options.onCommitted(this.snapshot());
      }
    } catch { /* Publisher owns reporting/retry. */ }
  }

  private warn(error: unknown): void { try { this.options.onWarning?.(error); } catch { /* A committed write stays committed. */ } }

  async close(): Promise<void> { await this.updateChain.catch(() => undefined); await this.writeChain.catch(() => undefined); await this.library?.close(); }
}
