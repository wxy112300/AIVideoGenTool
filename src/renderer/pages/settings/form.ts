import { modelLibrariesFromForm } from "./model-libraries";
import type { H3PromptPreset, ImagePromptPreset, Settings } from "../../../types";
import { imageOutputCountMax } from "../../../core/image-workflow";
import { LAN_BROWSER_DEFAULT_PORT } from "../../../core/lan-browser";
import { normalizeStrataUncensoredMode } from "../../../core/strata-uncensored";
import { isStrataQwen4, normalizeQwen4Drafting } from "../../../core/catalog/models/strata-qwen4";
import { normalizeStrataQwen4ReasoningEffort, normalizeStrataReasoningEffort } from "../../../core/strata-reasoning";
import { modelDownloadSource, modelDownloadSources } from "../../../core/download-url";

function value(id: string, fallback: string): string {
  const input = document.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`#${id}`);
  // A model list may still be waiting for its first scan. It is not a user clear.
  if (input?.tagName === "SELECT" && (input as HTMLSelectElement).selectedIndex < 0) return fallback;
  return input?.value.trim() ?? fallback;
}

function directoryValue(id: string, fallback: string): string {
  const input = document.querySelector<HTMLInputElement>(`#${id}`);
  const raw = input?.value.trim() ?? fallback;
  const automatic = input?.dataset.autoDirectory?.trim() ?? "";
  return !fallback.trim() && automatic && raw.toLowerCase() === automatic.toLowerCase()
    ? ""
    : raw;
}

function checked(id: string, fallback: boolean): boolean {
  return document.querySelector<HTMLInputElement>(`#${id}`)?.checked ?? fallback;
}

export function readSettingsFromForm(
  base: Settings,
  h3PromptPreset: H3PromptPreset,
  imagePromptPreset: ImagePromptPreset
): Settings {
  const selectedSource = value("model-download-source", modelDownloadSource(base));
  const downloadSource = modelDownloadSources.find(source => source.id === selectedSource)?.id ?? modelDownloadSource(base);
  const customDownloadUrl = value("model-download-custom-url", base.modelDownloadCustomUrl ?? "");
  const h3PromptPresets = {
    ...base.h3PromptPresets,
    [h3PromptPreset]: value("h3-prompt-preset-text", base.h3PromptPresets[h3PromptPreset])
  };
  const imagePromptPresets = {
    ...base.imagePromptPresets,
    [imagePromptPreset]: value("image-prompt-preset-text", base.imagePromptPresets[imagePromptPreset])
  };
  const h3AutoPromptSeedId = value("h3-auto-prompt-seed-setting", base.h3AutoPromptSeedId);
  const h3AutoPromptSeedInstructions = { ...base.h3AutoPromptSeedInstructions };
  if (h3AutoPromptSeedId) {
    h3AutoPromptSeedInstructions[h3AutoPromptSeedId] = value(
      "h3-auto-prompt-seed-text",
      base.h3AutoPromptSeedInstructions[h3AutoPromptSeedId] ?? ""
    );
  }
  // The select still belongs to the previously rendered model during a model change event.
  const projection = document.querySelector<HTMLSelectElement>("#strata-uncensored");
  const qwen4Projection = isStrataQwen4(projection?.dataset?.model);
  const reasoning = document.querySelector<HTMLSelectElement>("#strata-reasoning-effort");
  const qwen4Reasoning = isStrataQwen4(reasoning?.dataset?.model);
  const uncensoredMode = normalizeStrataUncensoredMode(qwen4Projection || projection?.disabled ? base.strataUncensoredMode : projection?.value ?? base.strataUncensoredMode, base.strataUncensored);
  return {
    appearance: base.appearance,
    lanBrowserEnabled: checked("lan-browser-enabled", base.lanBrowserEnabled ?? false),
    lanBrowserPort: Number(value("lan-browser-port", String(base.lanBrowserPort ?? LAN_BROWSER_DEFAULT_PORT))),
    comfyUrl: value("comfy-url", base.comfyUrl),
    comfyInstallDirectory: directoryValue("comfy-install-directory", base.comfyInstallDirectory),
    comfyPythonPath: directoryValue("comfy-python-path", base.comfyPythonPath),
    lmStudioUrl: value("lm-url", base.lmStudioUrl),
    lmStudioModel: value("lm-model", base.lmStudioModel),
    lmStudioInstallDirectory: value("lm-install-directory", base.lmStudioInstallDirectory),
    promptRuntime: "comfyui",
    promptUseLmStudio: false,
    promptModelId: value("prompt-model-id", base.promptModelId),
    h3AutoPromptSeedId,
    h3AutoPromptSeedInstructions,
    promptModelDirectory: value("prompt-model-directory", base.promptModelDirectory),
    strataInstallDirectory: value("strata-install-directory", base.strataInstallDirectory),
    strataModelDirectory: base.strataModelDirectory,
    strataPort: Number(value("strata-port", String(base.strataPort))),
    strataUncensored: uncensoredMode !== "off",
    strataUncensoredMode: uncensoredMode,
    strataQwen4Community: qwen4Projection ? projection?.value === "community" : base.strataQwen4Community,
    strataQwen4Drafting: normalizeQwen4Drafting(document.querySelector("#strata-qwen4-drafting")?.getAttribute("data-preference") ?? base.strataQwen4Drafting),
    strataReasoningEffort: normalizeStrataReasoningEffort(qwen4Reasoning ? base.strataReasoningEffort : reasoning?.value ?? base.strataReasoningEffort),
    ...(qwen4Reasoning
      ? { strataQwen4ReasoningEffort: normalizeStrataQwen4ReasoningEffort(reasoning?.value, base.strataReasoningEffort) }
      : base.strataQwen4ReasoningEffort === undefined ? {} : { strataQwen4ReasoningEffort: base.strataQwen4ReasoningEffort }),
    promptLlamaServerPath: value("prompt-llama-server-path", base.promptLlamaServerPath),
    promptLlamaPort: base.promptLlamaPort,
    h3PromptPresets,
    imagePromptPresets,
    modelDirectory: directoryValue("model-directory", base.modelDirectory),
    modelDirectories: base.modelDirectories,
    modelDownloadDirectory: base.modelDownloadDirectory,
    ...(modelLibrariesFromForm(base) ?? {}),
    outputDirectory: directoryValue("output-directory", base.outputDirectory),
    libraryDirectory: directoryValue("library-directory", base.libraryDirectory ?? ""),
    imageOutputDirectory: directoryValue("image-output-directory", base.imageOutputDirectory),
    imageInputLibraryDirectory: directoryValue("image-input-library-directory", base.imageInputLibraryDirectory),
    defaultVideoModel: value("default-video-model", base.defaultVideoModel),
    defaultExtensionModel: value("default-extension-model", base.defaultExtensionModel),
    defaultImageModel: value("default-image-model", base.defaultImageModel),
    defaultImageQualityProfile: value("image-quality-profile", base.defaultImageQualityProfile),
    imageOutputCount: Math.min(imageOutputCountMax, Math.max(1, Number(value("image-output-count-number", String(base.imageOutputCount))))),
    imageOutputFormat: "png",
    vramReserveGb: Number(value("vram-reserve", String(base.vramReserveGb))),
    h3AttentionMode: value("h3-attention-mode", base.h3AttentionMode) as Settings["h3AttentionMode"],
    h3SparseAttentionMode: value("h3-sparse-attention-mode", base.h3SparseAttentionMode) as Settings["h3SparseAttentionMode"],
    h3RuntimeMode: value("h3-runtime-mode", base.h3RuntimeMode) as Settings["h3RuntimeMode"],
    h3ComfyCompilerMode: value("h3-comfy-compiler-mode", base.h3ComfyCompilerMode) as Settings["h3ComfyCompilerMode"],
    h3VideoVaeMode: value("h3-video-vae-mode", base.h3VideoVaeMode) as Settings["h3VideoVaeMode"],
    h3LivePreview: base.h3LivePreview,
    autoOffload: checked("auto-offload", base.autoOffload),
    ltxExtensionModelProfile: value("ltx-extension-model-profile", base.ltxExtensionModelProfile) as Settings["ltxExtensionModelProfile"],
    ltxExtensionResolution: Number(value("ltx-extension-resolution", String(base.ltxExtensionResolution))) as Settings["ltxExtensionResolution"],
    ltxExtensionFrames: Number(value("ltx-extension-frames", String(base.ltxExtensionFrames))) as Settings["ltxExtensionFrames"],
    ltxExtensionOverlapFrames: 16,
    ltxExtensionUnloadBetweenStages: true,
    ltxExtensionTimeoutMinutes: Number(value("ltx-extension-timeout", String(base.ltxExtensionTimeoutMinutes))) as Settings["ltxExtensionTimeoutMinutes"],
    safeCancel: checked("safe-cancel", base.safeCancel),
    autoRetryFailedTasks: checked("auto-retry-failed-tasks", base.autoRetryFailedTasks),
    autoRetryCount: Number(value("auto-retry-count", String(base.autoRetryCount))) as Settings["autoRetryCount"],
    vramStallWatchdogMinutes: Number(value("vram-stall-watchdog-minutes", String(base.vramStallWatchdogMinutes))) as Settings["vramStallWatchdogMinutes"],
    queueIsolationMode: value("queue-isolation-mode", base.queueIsolationMode) as Settings["queueIsolationMode"],
    keepComfyUiRunningAfterQueue: checked("keep-comfyui-running-after-queue", base.keepComfyUiRunningAfterQueue ?? false),
    uiLocale: value("ui-locale", base.uiLocale ?? "zh-CN") as Settings["uiLocale"],
    promptLanguage: value("prompt-language", base.promptLanguage) as Settings["promptLanguage"],
    promptCreativity: Number(value("prompt-creativity", String(base.promptCreativity))),
    defaultUpscaleModel: value("default-upscale-model", base.defaultUpscaleModel),
    upscaleTileMode: value("upscale-tile-mode", base.upscaleTileMode) as Settings["upscaleTileMode"],
    upscaleFaceRestore: checked("upscale-face-restore", base.upscaleFaceRestore),
    seedVr2Model: value("seedvr2-model", base.seedVr2Model),
    realEsrganModel: value("realesrgan-model", base.realEsrganModel),
    proxyEnabled: checked("proxy-enabled", base.proxyEnabled),
    proxyUrl: value("proxy-url", base.proxyUrl),
    ...(base.modelDownloadSource !== undefined || downloadSource !== modelDownloadSource(base) ? { modelDownloadSource: downloadSource } : {}),
    ...(base.modelDownloadCustomUrl !== undefined || customDownloadUrl ? { modelDownloadCustomUrl: customDownloadUrl } : {}),
    hfMirrorEnabled: downloadSource !== "huggingface"
  };
}
