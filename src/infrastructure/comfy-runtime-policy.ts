import path from "node:path";
import { freemem } from "node:os";
import { H3_IMAGE_W4A8_ID } from "../core/minimax-h3-image-spec.js";
import { isH3PixelRefiner } from "../core/h3-upscale-performance.js";
import { TEN_EROS_MAX_MODEL_ID } from "../core/catalog/models/ten_eros_max/definition.js";
import type {
  ExtensionQueueTask,
  QueueTask,
  Settings
} from "../types.js";

export type ComfyUiRuntimeProfile =
  | "standard"
  | "prompt-resident"
  | "qwen-image"
  | "h3-image-w4a8"
  | "h3-native"
  | "h3-upscale-streaming"
  | "h3-q3-3080";

type RuntimeProfileSettings = Partial<
  Pick<Settings, "defaultImageModel" | "defaultVideoModel" | "vramReserveGb" | "h3RuntimeMode" | "h3ComfyCompilerMode">
> & {
  comfyRuntimeProfileOverride?: ComfyUiRuntimeProfile;
};

export function comfyUiSettingsForPromptRuntime(settings: Settings): Settings {
  return {
    ...settings,
    comfyRuntimeProfileOverride: "prompt-resident"
  } as Settings;
}

export function comfyUiSettingsForQueueTask(
  task: (Pick<QueueTask, "taskType" | "modelId"> & {
    attentionMode?: Settings["h3AttentionMode"];
    h3SparseAttentionMode?: Settings["h3SparseAttentionMode"];
    h3RuntimeMode?: Settings["h3RuntimeMode"];
    h3ComfyCompilerMode?: Settings["h3ComfyCompilerMode"];
    upscaleMode?: "pixel" | "h3-native";
    modelDirectories?: string[];
    longVideoRunSource?: ExtensionQueueTask["longVideoRunSource"];
  }) | undefined,
  settings: Settings,
  resources: { ramAvailableBytes?: number } = { ramAvailableBytes: freemem() }
): Settings {
  const isImageTask = task?.taskType === "image-generation";
  const isPixelRefiner = task?.taskType === "upscale" && isH3PixelRefiner(task.modelId);
  const hostRoom = typeof resources.ramAvailableBytes === "number" && Number.isFinite(resources.ramAvailableBytes) && resources.ramAvailableBytes >= 32 * 1024 ** 3;
  const { comfyRuntimeProfileOverride: _previousOverride, ...baseSettings } = settings as Settings & RuntimeProfileSettings;
  const isVideoTask = task?.taskType === "generation" ||
    task?.taskType === "extension" ||
    (task?.taskType === "upscale" && task.upscaleMode === "h3-native") || isPixelRefiner;
  const videoModelId = task?.taskType === "extension"
    ? task.longVideoRunSource?.profile.h3?.modelId ?? task.modelId
    : task?.modelId;
  const isH3VideoTask = isVideoTask && Boolean(videoModelId?.startsWith("minimax_h3_") || videoModelId === TEN_EROS_MAX_MODEL_ID);
  return {
    ...baseSettings,
    ...(task?.modelDirectories?.length ? { modelDirectories: [...task.modelDirectories], modelDirectory: task.modelDirectories[0] } : {}),
    defaultImageModel: isImageTask ? task.modelId : "",
    defaultVideoModel: isVideoTask
      ? videoModelId ?? task.modelId
      : task
        ? ""
        : settings.defaultVideoModel,
    ...(isPixelRefiner ? {
      // Dense INT8 tiled refiners use native transfers, independently of the
      // Create policy. Compiler caching is inappropriate for changing tile
      // shapes and Tessera's head/tail LoRA model switches.
      h3RuntimeMode: "native" as const,
      h3ComfyCompilerMode: "disabled" as const,
      comfyRuntimeProfileOverride: hostRoom ? "h3-native" as const : "h3-upscale-streaming" as const
    } : isH3VideoTask
      ? {
          // Legacy queue records predate the execution-policy snapshot. A
          // waiting legacy task follows the current saved settings when it is
          // claimed, matching the settings contract for unfinished work.
          h3AttentionMode: task.attentionMode ?? settings.h3AttentionMode,
          h3SparseAttentionMode: task.h3SparseAttentionMode ?? settings.h3SparseAttentionMode,
          h3RuntimeMode: task.h3RuntimeMode ?? settings.h3RuntimeMode,
          h3ComfyCompilerMode: task.h3ComfyCompilerMode ?? settings.h3ComfyCompilerMode
        }
      : {})
  };
}

export function comfyUiMemoryArgs(
  settings: RuntimeProfileSettings
): string[] {
  const requestedReserve = settings.vramReserveGb;
  const configuredReserve = typeof requestedReserve === "number" && Number.isFinite(requestedReserve)
    ? requestedReserve
    : 1;
  const runtimeProfile = comfyUiRuntimeProfileForSettings(settings);
  const args = [
    runtimeProfile === "prompt-resident" ? "--cache-lru" : "--cache-none",
    ...(runtimeProfile === "prompt-resident" ? ["1"] : []),
    "--reserve-vram",
    String(Math.max(0.5, Math.min(1, configuredReserve)))
  ];
  if (runtimeProfile === "qwen-image") {
    args.push(
      "--disable-smart-memory",
      "--vram-headroom",
      "0.5"
    );
  } else if (runtimeProfile === "h3-image-w4a8") {
    // Windows/Ada DynamicVRAM can stall in quantized weight transfers. Keep
    // this compatibility path scoped to the W4A8 still-image recipe.
    args.push("--disable-dynamic-vram", "--disable-smart-memory",
      "--disable-pinned-memory", "--disable-async-offload", "--disable-comfy-compiler");
  } else if (runtimeProfile === "h3-q3-3080") {
    args.push(
      "--lowvram",
      "--cpu-vae",
      "--disable-smart-memory",
      "--disable-pinned-memory",
      "--disable-async-offload"
    );
  } else if (runtimeProfile === "standard") {
    args.push("--disable-pinned-memory", "--disable-async-offload");
  } else if (runtimeProfile === "h3-native") {
    args.push("--enable-dynamic-vram", "--async-offload", "2");
  } else if (runtimeProfile === "h3-upscale-streaming") {
    // Avoid pinning up to 40% of total host RAM when other work already owns
    // that memory. Keep native offload, with one in-flight transfer stream.
    args.push("--enable-dynamic-vram", "--async-offload", "1", "--disable-pinned-memory");
  }
  if (
    settings.h3ComfyCompilerMode === "disabled" &&
    typeof settings.defaultVideoModel === "string" &&
    (settings.defaultVideoModel.startsWith("minimax_h3_") || settings.defaultVideoModel === TEN_EROS_MAX_MODEL_ID)
  ) {
    args.push("--disable-comfy-compiler");
  }
  return args;
}

export function comfyUiRuntimeProfileForSettings(
  settings: RuntimeProfileSettings
): ComfyUiRuntimeProfile {
  if (settings.comfyRuntimeProfileOverride) return settings.comfyRuntimeProfileOverride;
  if (settings.defaultImageModel === H3_IMAGE_W4A8_ID) return "h3-image-w4a8";
  if (settings.defaultVideoModel === "minimax_h3_fl2va_q3_gguf") return "h3-q3-3080";
  if (typeof settings.defaultVideoModel === "string" &&
    (settings.defaultVideoModel.startsWith("minimax_h3_") || settings.defaultVideoModel === TEN_EROS_MAX_MODEL_ID)) {
    return settings.h3RuntimeMode === "native" ? "h3-native" : "standard";
  }
  return settings.defaultImageModel === "qwen-image-edit-2511"
    ? "qwen-image"
    : "standard";
}

export function comfyUiRuntimeProfileFromCommandLine(
  commandLine: string
): ComfyUiRuntimeProfile | "unknown" {
  const normalized = commandLine.toLowerCase();
  if (normalized.includes("--enable-dynamic-vram") && normalized.includes("--async-offload") &&
      normalized.includes("--disable-pinned-memory") && !normalized.includes("--disable-async-offload")) return "h3-upscale-streaming";
  if (normalized.includes("--cache-lru")) return "prompt-resident";
  if (normalized.includes("--disable-dynamic-vram") &&
      normalized.includes("--disable-smart-memory") &&
      normalized.includes("--disable-comfy-compiler") &&
      !normalized.includes("--cpu-vae")) return "h3-image-w4a8";
  if (
    normalized.includes("--lowvram") &&
    normalized.includes("--cpu-vae") &&
    normalized.includes("--disable-smart-memory")
  ) {
    return "h3-q3-3080";
  }
  if (
    !normalized.includes("--cpu-vae") &&
    normalized.includes("--disable-smart-memory") &&
    normalized.includes("--vram-headroom")
  ) {
    return "qwen-image";
  }
  if (
    normalized.includes("--enable-dynamic-vram") &&
    normalized.includes("--async-offload") &&
    !normalized.includes("--disable-pinned-memory")
  ) {
    return "h3-native";
  }
  if (
    normalized.includes("--disable-pinned-memory") &&
    normalized.includes("--disable-async-offload")
  ) {
    return "standard";
  }
  return "unknown";
}

export function availableVramBytesForReserve(
  totalBytes: number,
  reserveGb: number
): number {
  const configuredReserve = Number.isFinite(reserveGb)
    ? Math.max(0.5, Math.min(1, reserveGb))
    : 1;
  return Math.max(0, totalBytes - configuredReserve * 1024 ** 3);
}

export function comfyUiBundledFrontendArgs(
  sourceRoot: string,
  bundledFrontendAvailable: boolean
): string[] {
  return bundledFrontendAvailable
    ? [
        "--front-end-root",
        path.join(sourceRoot, "web_custom_versions", "desktop_app")
      ]
    : [];
}
