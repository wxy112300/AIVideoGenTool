import type { AppState, Draft, Settings } from "../types.js";
import { STRATA_DEFAULT_PORT } from "./catalog/dependencies/strata.js";
import { DEFAULT_QWEN4_DRAFTING } from "./catalog/models/strata-qwen4.js";
import { LAN_BROWSER_DEFAULT_PORT } from "./lan-browser.js";
import {
  createDefaultH3PromptPresets,
  createDefaultQwenImagePromptPresets,
  createDefaultH3AutoPromptSeedInstructions
} from "./prompts/index.js";
import { createDefaultImageEditDraft } from "./draft-defaults.js";
import {
  H3_MEMORY_DEFAULT_CHUNK_ROWS,
  H3_MEMORY_DEFAULT_MODE
} from "./h3-memory-policy.js";

export const defaultPrompt =
  "The subject naturally looks toward the camera as a light breeze moves their hair; the camera slowly pushes in with realistic, fluid motion.";
export const APP_SCHEMA_VERSION = 16;

export { createDefaultImageEditDraft } from "./draft-defaults.js";

export function createDefaultImagePromptPresets(): Record<"faithful" | "detail-enhance", string> {
  return createDefaultQwenImagePromptPresets();
}

export function createDefaultDraft(): Draft {
  return {
    inputMode: "image",
    startImagePath: "",
    sourceWidth: 0,
    sourceHeight: 0,
    endImagePath: "",
    endImageWidth: 0,
    endImageHeight: 0,
    sourceVideoPath: "",
    sourceVideoDuration: 0,
    trimStartSeconds: 0,
    trimEndSeconds: 0,
    promptVersions: [
      {
        id: crypto.randomUUID(),
        label: "原始",
        text: defaultPrompt,
        createdAt: new Date().toISOString()
      }
    ],
    activePromptVersion: 0,
    extensionPromptVersions: [
      {
        id: crypto.randomUUID(),
        label: "原始",
        text: defaultPrompt,
        createdAt: new Date().toISOString()
      }
    ],
    extensionActivePromptVersion: 0,
    h3ReferenceSlots: [],
    modelId: "minimax_h3_fl2va",
    videoLoras: [],
    workflowPath: "",
    ratio: "source",
    resolution: 480,
    duration: 5,
    steps: 20,
    fps: 24,
    frameInterpolation: "off",
    motion: "natural",
    seed: null,
    keepSeedOnCopy: false,
    spectrumMode: "off",
    spectrumModelAwareMode: "off",
    spectrumModeUserSet: false,
    h3LatentSaveMode: "all",
    h3SaveJointAv: true,
    // Kept at the withdrawn value so pre-upgrade renderers and state files
    // remain readable; no new workflow consumes these fields.
    h3MemoryOptimizationMode: H3_MEMORY_DEFAULT_MODE,
    h3MemoryOptimizationUserSet: false,
    h3MemoryChunkRows: H3_MEMORY_DEFAULT_CHUNK_ROWS
  };
}

export { createClearedDraft } from "./draft-defaults.js";

export function createDefaultSettings(): Settings {
  return {
    lanBrowserEnabled: false,
    lanBrowserPort: LAN_BROWSER_DEFAULT_PORT,
    comfyUrl: "http://127.0.0.1:8188",
    comfyInstallDirectory: "",
    comfyPythonPath: "",
    lmStudioUrl: "http://127.0.0.1:1234/v1",
    lmStudioModel: "",
    lmStudioInstallDirectory: "",
    promptUseLmStudio: false,
    promptRuntime: "comfyui",
    promptModelId: "community/gemma-4-e4b-unconcerned-q5",
    h3AutoPromptSeedId: "",
    h3AutoPromptSeedInstructions: createDefaultH3AutoPromptSeedInstructions(),
    promptModelDirectory: "",
    strataInstallDirectory: "",
    strataModelDirectory: "",
    strataPort: STRATA_DEFAULT_PORT,
    strataUncensored: false,
    strataUncensoredMode: "off",
    strataQwen4Community: false,
    strataQwen4Drafting: DEFAULT_QWEN4_DRAFTING,
    strataReasoningEffort: "medium",
    strataQwen4ReasoningEffort: "high",
    promptLlamaServerPath: "",
    promptLlamaPort: 8091,
    h3PromptPresets: createDefaultH3PromptPresets(),
    imagePromptPresets: createDefaultImagePromptPresets(),
    outputDirectory: "",
    libraryDirectory: "",
    imageOutputDirectory: "",
    imageInputLibraryDirectory: "",
    modelDirectory: "",
    defaultVideoModel: "minimax_h3_fl2va",
    defaultExtensionModel: "minimax_h3_ref2va",
    defaultImageModel: "qwen-image-edit-2511",
    defaultImageQualityProfile: "balanced-20",
    imageOutputCount: 1,
    imageOutputFormat: "png",
    vramReserveGb: 1,
    h3AttentionMode: "sage",
    h3SparseAttentionMode: "off",
    h3RuntimeMode: "compatibility",
    h3ComfyCompilerMode: "disabled",
    h3VideoVaeMode: "fp16",
    h3LivePreview: false,
    autoOffload: true,
    ltxExtensionModelProfile: "q3_k_m",
    ltxExtensionResolution: 360,
    ltxExtensionFrames: 49,
    ltxExtensionOverlapFrames: 16,
    ltxExtensionUnloadBetweenStages: true,
    ltxExtensionTimeoutMinutes: 20,
    safeCancel: true,
    autoRetryFailedTasks: true,
    autoRetryCount: 2,
    vramStallWatchdogMinutes: 0,
    queueIsolationMode: "lora",
    keepComfyUiRunningAfterQueue: false,
    uiLocale: "zh-CN",
    appearance: { accent: "azure", palette: "graphite", depth: "1", motion: "system", historyMasonryColumns: 3, historyAlbumColumns: 5, showPerformanceMonitor: true },
    promptLanguage: "auto",
    promptCreativity: 0.7,
    defaultUpscaleModel: "seedvr2",
    upscaleTileMode: "safe",
    upscaleFaceRestore: false,
    seedVr2Model: "seedvr2_ema_3b_fp8_e4m3fn.safetensors",
    realEsrganModel: "RealESRGAN_x4plus.safetensors",
    proxyEnabled: false,
    proxyUrl: "http://127.0.0.1:7890",
    hfMirrorEnabled: false,
  };
}

export function createDefaultState(): AppState {
  const draft = createDefaultDraft();
  return {
    schemaVersion: APP_SCHEMA_VERSION,
    draft,
    imageToVideoDraft: structuredClone(draft),
    imageDraft: createDefaultImageEditDraft(),
    settings: createDefaultSettings(),
    queue: [],
    history: [],
    imageHistory: [],
    queueRunning: false,
    queueStartedAt: undefined,
    queuePauseBoundary: undefined,
    queueLifecycle: "idle",
    queueLifecycleStartedAt: undefined
  };
}
