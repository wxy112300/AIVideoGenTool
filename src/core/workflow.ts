import type {
  Draft,
  ExtensionQueueTask,
  GenerationQueueTask,
  H3StepCount,
  QueueTask,
  UiLocale
} from "../types.js";
import {
  H3_AFTER_MIDNIGHT_LORA_ID,
  H3_TURBO_LORA_FILENAME,
  H3_TURBO_LORA_ID,
  H3_TURBO_8STEP_V1_LORA_ID,
  isH3Ref2vTurboEnabled,
  isH3Ref2vEightStepTurboLora,
  isH3PddLoraId,
  isH3SlaTurboLoraId,
  isH3TurboFourStepLoraId,
  isH3TurboV4LoraId,
  isH3TurboLoraId,
  usesCurrentH3LightX2vSampling,
  videoLoraCompatibleWithModel,
  videoLoraConfigurationIssues,
  videoLoraFilename,
  videoPromptForLoras
} from "./video-loras.js";
import { modelCatalog } from "./catalog/index.js";
import { h3ReferenceImageDimensions } from "./h3-reference.js";
import { isCustomVideoResolution } from "./video-resolution.js";
import { FASTH3_OMNI_MODEL_ID, FASTH3_OMNI_WORKFLOW_FILENAME } from "./catalog/models/minimax_h3_omni/definition.js";
import { TEN_EROS_MAX_CHECKPOINT, TEN_EROS_MAX_MODEL_ID } from "./catalog/models/ten_eros_max/definition.js";
import { PI_H3_ADAPTERS, PI_H3_MODEL_ID, PI_H3_WORKFLOW_FILENAME } from "./catalog/models/minimax_h3_pi/definition.js";
import { piH3MaxRawTime } from "./pi-h3.js";
import { isH3VsaCheckpoint } from "./h3-vsa-checkpoint.js";
import {
  H3_MAX_DURATION_SECONDS,
  H3_MAX_GENERATED_FRAMES,
  H3_CONTEXT_FRAMES,
  H3_MOTION_CONTEXT_MAX_FRAMES,
  h3FrameCountForSeconds,
  h3MotionContextFrameCountForSeconds,
  h3MaxDurationForFrameBudget,
  h3TemporalPlanForSeconds,
  type H3TemporalRoute
} from "./h3-temporal.js";
import {
  normalizeVideoSteps,
  resolveVideoGenerationPolicy,
  shouldApplySpectrum
} from "./video-policy.js";
import { normalizeMiniMaxH3ModelPatchChain } from "./h3-model-patch-workflow.js";
import { normalizeMiniMaxH3ModelPatchChain as normalizeLegacyMiniMaxH3ModelPatchChain } from "./h3-memory-workflow.js";
import { h3VideoVaeFilename } from "./h3-video-vae.js";
import { workflowMessage } from "./runtime/workflow-messages.js";
import { h3MotionContextSavePrefixForTask } from "./h3-motion-context.js";
import { attachH3TimedGuides, h3GuideSamplingPrompt, resolveH3TimedGuides } from "./h3-timed-guides.js";
import { isMiniMaxH3R2vModel } from "./h3-reference.js";
export { isMiniMaxH3R2vModel } from "./h3-reference.js";
import {
  h3LatentSaveModeFor,
  h3LatentSaveModeSavesJointAv,
  h3LatentSaveModeSavesMotionContext
} from "./h3-latent-save.js";

export interface WorkflowContext {
  inputImage: string;
  endImage: string;
  sourceVideo: string;
  h3ReferenceImages: string[];
  h3ReferenceVideos: string[];
  h3TimedGuideFiles: Record<number, string>;
  width: number;
  height: number;
  frames: number;
  fps: number;
  vramTotalBytes: number;
  vramAvailableBytes: number;
  h3ContextLatentPath: string;
  h3ContextSavePrefix: string;
  h3AvArtifactFilename?: string;
  h3AvInputArtifact?: string;
  h3AvSourceFrameIndex?: number;
  h3AvSourceWidth?: number;
  h3AvSourceHeight?: number;
  h3AvScaleBy?: number;
  h3ContinuumBoundaryFrame?: string;
  h3LearnedUpscalerModel?: string;
  h3PreviewTinyVae: string;
  locale?: UiLocale;
}

export interface WorkflowValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
  placeholders: string[];
  nodeCount: number;
}

interface ApiWorkflowNode {
  class_type?: string;
  inputs?: Record<string, unknown>;
}

export function attachH3JointAvSerializer(
  workflow: unknown,
  filename: string,
  locale: UiLocale = "zh-CN"
): string {
  if (!workflow || typeof workflow !== "object" || Array.isArray(workflow)) {
    throw new Error(workflowMessage("serializerApi", {}, locale) );
  }
  const graph = workflow as Record<string, ApiWorkflowNode>;
  const latentReferences = Object.values(graph)
    .filter((node) => node.class_type === "VAEDecode")
    .map((node) => node.inputs?.samples)
    .filter((value): value is [string, number] =>
      Array.isArray(value) && typeof value[0] === "string" && typeof value[1] === "number"
    );
  const uniqueReferences = new Map(
    latentReferences.map((reference) => [`${reference[0]}:${reference[1]}`, reference] as const)
  );
  if (uniqueReferences.size !== 1) {
    throw new Error(workflowMessage("serializerUnique", { count: uniqueReferences.size }, locale));
  }
  const numericIds = Object.keys(graph)
    .map((id) => Number(id))
    .filter(Number.isSafeInteger);
  let nodeId = String((numericIds.length ? Math.max(...numericIds) : 0) + 1);
  while (graph[nodeId]) nodeId = String(Number(nodeId) + 1);
  graph[nodeId] = {
    class_type: "LocalVideoStudioH3SaveJointAV",
    inputs: {
      joint_av: [...uniqueReferences.values()][0],
      filename
    }
  };
  return nodeId;
}

export interface GenerationSafety {
  safe: boolean;
  generatedFrames: number;
  maxGeneratedFrames: number;
  maxDurationSeconds: number;
  message: string;
}

export interface ExtensionSafety extends GenerationSafety {
  minimumContextSeconds: number;
}

interface GenerationSafetyProfile {
  label: string;
  maxGeneratedFrames: number;
  maxDurationSeconds: number;
  resolutions?: readonly number[];
}

export function isMiniMaxH3Fl2vaModel(modelId: string): boolean {
  return modelCatalog.get(modelId)?.definition.variant === "fl2va";
}

export function isMiniMaxH3ContinuumModel(modelId: string): boolean {
  return modelCatalog.get(modelId)?.definition.variant === "continuum";
}

export function isMiniMaxH3BoundaryExtensionModel(modelId: string): boolean {
  const variant = modelCatalog.get(modelId)?.definition.variant;
  return variant === "fl2va" || variant === "turbo";
}

export function h3BoundaryWorkflowFilename(modelId: string): string {
  if (modelId === PI_H3_MODEL_ID) return PI_H3_WORKFLOW_FILENAME;
  if (isMiniMaxH3Q3GgufModel(modelId)) return "minimax_h3_i2v_gguf_q3_api.json";
  return "minimax_h3_i2v_api.json";
}
export const retiredVideoModelIds = [
  "wan22_5b",
  "hunyuan15",
  "hunyuan15_sr",
  "wan22_remix",
  "wan22_smoothmix",
  "wan22_dasiwa"
] as const;

export function isRetiredVideoModel(modelId: string): boolean {
  return (retiredVideoModelIds as readonly string[]).includes(modelId);
}

export function isMiniMaxH3TurboModel(modelId: string): boolean {
  return modelCatalog.get(modelId)?.definition.variant === "turbo";
}

export function isMiniMaxH3Model(modelId: string): boolean {
  return modelCatalog.isFamily(modelId, "minimax-h3");
}

export const H3_CONTINUUM_CONTEXT_FRAMES = H3_CONTEXT_FRAMES;
export const H3_CONTINUUM_V38_MIN_DURATION_SECONDS = 4;
export const H3_CONTINUUM_V38_WORKFLOW_FILENAME = "minimax_h3_continuum_v38_extend_api.json";
export const H3_CONTINUUM_MANAGED_V38_WORKFLOW_FILENAME = "minimax_h3_continuum_v38_managed_extend_api.json";
export const H3_CONTINUUM_LEGACY_WORKFLOW_FILENAME = "minimax_h3_continuum_extend_api.json";

function workflowBasename(workflowPath: string): string {
  return workflowPath.replaceAll("\\", "/").split("/").pop() ?? workflowPath;
}

const knownBundledH3WorkflowFilenames = new Set([
  FASTH3_OMNI_WORKFLOW_FILENAME,
  PI_H3_WORKFLOW_FILENAME,
  "minimax_h3_t2va_api.json",
  "minimax_h3_t2va_gguf_q3_api.json",
  "minimax_h3_t2va_turbo_api.json",
  "minimax_h3_i2v_api.json",
  "minimax_h3_i2v_gguf_q3_api.json",
  "minimax_h3_r2v_api.json",
  "minimax_h3_r2v_extend_api.json",
  "minimax_h3_continuum_extend_api.json",
  "minimax_h3_continuum_v38_extend_api.json",
  "minimax_h3_continuum_v38_managed_extend_api.json"
]);

export function isKnownBundledH3WorkflowPath(workflowPath?: string): boolean {
  return knownBundledH3WorkflowFilenames.has(workflowBasename(workflowPath ?? ""));
}

export function isMiniMaxH3ContinuumV38Workflow(workflowPath?: string): boolean {
  const basename = workflowBasename(workflowPath ?? "");
  return basename === H3_CONTINUUM_V38_WORKFLOW_FILENAME ||
    basename === H3_CONTINUUM_MANAGED_V38_WORKFLOW_FILENAME;
}

export function isMiniMaxH3ContinuumManagedWorkflow(workflowPath?: string): boolean {
  return workflowBasename(workflowPath ?? "") === H3_CONTINUUM_MANAGED_V38_WORKFLOW_FILENAME;
}

export function h3ContinuumModeForSource(source: {
  workflowPath?: string;
  h3ContinuumMode?: "managed" | "bootstrap";
  h3ContinuumSequence?: { acceptedChunks: number };
  h3ContinuumArtifact?: unknown;
  h3ContinuumArtifactPath?: string;
}): "managed" | "bootstrap" {
  if (source.h3ContinuumSequence && source.h3ContinuumSequence.acceptedChunks > 0) return "managed";
  if (source.h3ContinuumMode === "bootstrap" || source.h3ContinuumArtifact || source.h3ContinuumArtifactPath?.trim()) {
    return "bootstrap";
  }
  return source.h3ContinuumMode === "managed" || isMiniMaxH3ContinuumManagedWorkflow(source.workflowPath)
    ? "managed"
    : "bootstrap";
}

export function h3ContinuumWorkflowPathForInput(workflowPath: string): string {
  if (workflowPath.trim() && !isKnownBundledH3WorkflowPath(workflowPath)) {
    return workflowPath;
  }
  const separatorIndex = Math.max(workflowPath.lastIndexOf("/"), workflowPath.lastIndexOf("\\"));
  return `${workflowPath.slice(0, separatorIndex + 1)}${H3_CONTINUUM_V38_WORKFLOW_FILENAME}`;
}

export function h3ContinuumManagedWorkflowPathForInput(workflowPath: string): string {
  if (workflowPath.trim() && !isKnownBundledH3WorkflowPath(workflowPath)) return workflowPath;
  const separatorIndex = Math.max(workflowPath.lastIndexOf("/"), workflowPath.lastIndexOf("\\"));
  return `${workflowPath.slice(0, separatorIndex + 1)}${H3_CONTINUUM_MANAGED_V38_WORKFLOW_FILENAME}`;
}

const h3WorkflowPairs = [
  ["minimax_h3_i2v_api.json", "minimax_h3_t2va_api.json"],
  ["minimax_h3_fl2va_turbo_api.json", "minimax_h3_t2va_turbo_api.json"],
  ["minimax_h3_i2v_gguf_q3_api.json", "minimax_h3_t2va_gguf_q3_api.json"]
] as const;

export function h3WorkflowPathForInput(
  workflowPath: string,
  modelId: string,
  hasReference: boolean
): string {
  if (
    !isMiniMaxH3Model(modelId) ||
    isMiniMaxH3R2vModel(modelId) ||
    isMiniMaxH3ContinuumModel(modelId)
  ) return workflowPath;
  const separatorIndex = Math.max(workflowPath.lastIndexOf("/"), workflowPath.lastIndexOf("\\"));
  const filename = workflowPath.slice(separatorIndex + 1);
  const pair = hasReference
    ? h3WorkflowPairs.find(([, textOnlyFilename]) => textOnlyFilename === filename)
    : h3WorkflowPairs.find(([imageFilename]) => imageFilename === filename);
  const targetFilename = hasReference ? pair?.[0] : pair?.[1];
  return targetFilename
    ? `${workflowPath.slice(0, separatorIndex + 1)}${targetFilename}`
    : workflowPath;
}

export function isMiniMaxH3Q3GgufModel(modelId: string): boolean {
  return modelCatalog.get(modelId)?.definition.runtimeProfile === "h3-q3-3080";
}

export function isMiniMaxH3SpectrumEligible(modelId: string): boolean {
  return modelCatalog.get(modelId)?.definition.capabilities?.supportsSpectrum === true;
}

export function isMiniMaxH3LivePreviewSupported(modelId: string): boolean {
  return modelCatalog.get(modelId)?.definition.capabilities?.supportsLivePreview !== false;
}

export function applyMiniMaxH3Spectrum(
  workflow: Record<string, { class_type?: string; inputs?: Record<string, unknown> }>,
  locale: UiLocale = "zh-CN",
  modelAwareMode: GenerationQueueTask["spectrumModelAwareMode"] = "off"
): void {
  const consumers = Object.entries(workflow).filter(([, node]) =>
    (node.class_type === "BasicScheduler" || node.class_type === "BasicGuider" || node.class_type === "H3ContinuumSamplerV38" || node.class_type === "H3ContinuumSamplerV39" || node.class_type === "LocalVideoStudioH3ContinuumSamplerV38") &&
    Array.isArray(node.inputs?.model)
  );
  if (!consumers.length) {
    throw new Error(workflowMessage("spectrumConsumersMissing", {}, locale));
  }
  const existing = Object.entries(workflow).find(([, node]) =>
    node.class_type === "SpectrumApplyMiniMaxH3"
  );
  const upstream = existing?.[1].inputs?.model ?? consumers[0]?.[1].inputs?.model;
  if (!Array.isArray(upstream) || typeof upstream[0] !== "string") {
    throw new Error(workflowMessage("spectrumOutputUnknown", {}, locale));
  }
  if (!existing && consumers.some(([, node]) => JSON.stringify(node.inputs?.model) !== JSON.stringify(upstream))) {
    throw new Error(workflowMessage("spectrumOutputsDiffer", {}, locale));
  }
  const numericIds = Object.keys(workflow)
    .map(Number)
    .filter(Number.isFinite);
  const nodeId = existing?.[0] ?? String((numericIds.length ? Math.max(...numericIds) : 0) + 1);
  workflow[nodeId] = {
    class_type: "SpectrumApplyMiniMaxH3",
    inputs: {
      model: upstream,
      enabled: true,
      blend_weight: 0.5,
      degree: 1,
      ridge_lambda: 0.1,
      window_size: 2,
      flex_window: 0.75,
      warmup_steps: 1,
      tail_actual_steps: 1,
      max_history: 8,
      debug: true,
      history_storage: "system_ram",
      offline_archive_storage: "system_ram",
      bootstrap_first_forecast: true,
      anchor_residual_feedback: false,
      selective_rollback_correction: false,
      // Keep application-generated Spectrum graphs single-pass on the
      // 4090/native VRAM path. Offline replay retains a multi-GB feature
      // archive and reloads the H3 model for a second pass; on ComfyUI 0.35
      // this can stall during dynamic-VRAM model staging. Spectrum's adaptive
      // forecast remains enabled for the first pass.
      offline_smoothing_replay: false,
      audio_blend_weight: 0,
      ...(modelAwareMode && modelAwareMode !== "off"
        ? {
            model_aware_mode: modelAwareMode,
            model_aware_risk_threshold: 0.65
          }
        : {})
    }
  };
  for (const [, node] of consumers) node.inputs!.model = [nodeId, 0];
}

function applyMiniMaxH3LivePreview(
  workflow: Record<string, { class_type?: string; inputs?: Record<string, unknown> }>,
  tinyVae: string
): void {
  if (!tinyVae) return;
  const consumers = Object.values(workflow).filter((node) =>
    (node.class_type === "BasicScheduler" || node.class_type === "BasicGuider" || node.class_type === "H3ContinuumSamplerV38" || node.class_type === "H3ContinuumSamplerV39" || node.class_type === "LocalVideoStudioH3ContinuumSamplerV38") &&
    Array.isArray(node.inputs?.model)
  );
  const modelInput = consumers[0]?.inputs?.model;
  if (!Array.isArray(modelInput) || typeof modelInput[0] !== "string") return;
  if (consumers.some((node) => JSON.stringify(node.inputs?.model) !== JSON.stringify(modelInput))) return;

  const numericIds = Object.keys(workflow)
    .map(Number)
    .filter(Number.isFinite);
  const nodeId = String((numericIds.length ? Math.max(...numericIds) : 0) + 1);
  workflow[nodeId] = {
    class_type: "ModelPreviewOverrideKJ",
    inputs: {
      model: modelInput,
      max_resolution: 512,
      jpeg_quality: 72,
      suppress_default_preview: true,
      preview_frames: 1,
      preview_fps: 12,
      tiny_vae: tinyVae
    }
  };
  for (const node of consumers) node.inputs!.model = [nodeId, 0];
}

export function applyVideoLoraStack(
  workflow: Record<string, { class_type?: string; inputs?: Record<string, unknown> }>,
  task: Pick<GenerationQueueTask | ExtensionQueueTask, "taskType" | "modelId" | "videoLoras" | "h3ReferenceSlots" | "spectrumMode" | "attentionMode">,
  locale: UiLocale = "zh-CN"
): void {
  const selected = task.videoLoras ?? [];
  if (!isMiniMaxH3Model(task.modelId) || selected.length === 0) return;
  const referenceIssue = videoLoraConfigurationIssues({
    modelId: task.modelId, inputMode: task.taskType === "extension" ? "video" : "image",
    videoLoras: selected, h3ReferenceSlots: task.h3ReferenceSlots,
    spectrumMode: task.spectrumMode ?? "off", attentionMode: task.attentionMode ?? "sage", locale
  }).find((issue) => issue.code.startsWith("references:") && issue.severity === "error");
  if (referenceIssue) throw new Error(referenceIssue.message);

  const attentionNodes = Object.values(workflow).filter((node) =>
    (node.class_type === "PathchSageAttentionKJ" ||
      node.class_type === "H3SLAAttention" ||
      node.class_type === "ModelAttentionBackend" ||
      node.class_type === "BlockSparseAttention") &&
    Array.isArray(node.inputs?.model)
  );
  const directConsumers = Object.values(workflow).filter((node) =>
    (node.class_type === "BasicScheduler" || node.class_type === "BasicGuider" || node.class_type === "H3ContinuumSamplerV38" || node.class_type === "H3ContinuumSamplerV39" || node.class_type === "LocalVideoStudioH3ContinuumSamplerV38") &&
    Array.isArray(node.inputs?.model)
  );
  const piAdapter = task.modelId === PI_H3_MODEL_ID
    ? Object.values(workflow).find((node) => node.class_type === "Load LakonLab Adapter")
    : undefined;
  const targets = piAdapter ? [piAdapter] : attentionNodes.length ? attentionNodes : directConsumers;
  const targetInput = targets[0]?.inputs?.model;
  if (!Array.isArray(targetInput) || typeof targetInput[0] !== "string") {
    throw new Error(workflowMessage("loraChainUnknown", {}, locale));
  }
  if (targets.some((node) => JSON.stringify(node.inputs?.model) !== JSON.stringify(targetInput))) {
    throw new Error(workflowMessage("loraChainsDiffer", {}, locale));
  }

  const existingChain: string[] = [];
  const selectedFilenames = new Set(selected.map((lora) => lora.filename.toLowerCase()));
  const visited = new Set<string>();
  let rootInput: unknown[] = [...targetInput];
  while (typeof rootInput[0] === "string") {
    const nodeId = rootInput[0];
    if (visited.has(nodeId)) {
      throw new Error(workflowMessage("loraChainCycle", {}, locale));
    }
    const node = workflow[nodeId];
    const loraName = typeof node?.inputs?.lora_name === "string"
      ? node.inputs.lora_name.toLowerCase()
      : "";
    if (
      node?.class_type !== "LoraLoaderModelOnly" ||
      !Array.isArray(node.inputs?.model) ||
      !selectedFilenames.has(loraName)
    ) break;
    visited.add(nodeId);
    existingChain.unshift(nodeId);
    rootInput = [...node.inputs.model];
  }

  let nextNodeId = Math.max(
    0,
    ...Object.keys(workflow).map((id) => Number.parseInt(id, 10) || 0)
  ) + 1;
  while (workflow[String(nextNodeId)]) nextNodeId += 1;
  let output: unknown[] = rootInput;
  selected.forEach((lora, index) => {
    const nodeId = existingChain[index] ?? String(nextNodeId++);
    workflow[nodeId] = {
      class_type: "LoraLoaderModelOnly",
      inputs: {
        model: output,
        lora_name: lora.filename,
        strength_model: lora.strength
      }
    };
    output = [nodeId, 0];
  });
  for (const obsoleteNodeId of existingChain.slice(selected.length)) {
    delete workflow[obsoleteNodeId];
  }
  for (const target of targets) target.inputs!.model = output;
}

const h3SlaAttentionInputs = (model: unknown[]): Record<string, unknown> => ({
  model,
  sparsity_ratio: 0.85,
  block_size: "64",
  min_seq_len: 4096,
  dense_last_steps: 1,
  protect_audio: true,
  enabled: true,
  dense_steps: "0",
  dense_backend: "comfy_kitchen",
  disable_fp16_accum: true,
  stabilize_motion: true
});

function applyMiniMaxH3SlaAttention(
  workflow: Record<string, { class_type?: string; inputs?: Record<string, unknown> }>,
  task: GenerationQueueTask | ExtensionQueueTask,
  locale: UiLocale = "zh-CN"
): void {
  const enabled = isMiniMaxH3Model(task.modelId) &&
    !isMiniMaxH3R2vModel(task.modelId) &&
    task.videoLoras?.some((lora) =>
      isH3SlaTurboLoraId(lora.id) && videoLoraCompatibleWithModel(lora, task.modelId)
    ) === true;
  if (!enabled) return;

  const consumers = Object.entries(workflow).filter(([, node]) =>
    (node.class_type === "BasicScheduler" || node.class_type === "BasicGuider" || node.class_type === "H3ContinuumSamplerV38" || node.class_type === "H3ContinuumSamplerV39" || node.class_type === "LocalVideoStudioH3ContinuumSamplerV38") &&
    Array.isArray(node.inputs?.model)
  );
  if (!consumers.length) {
    throw new Error(workflowMessage("slaConsumersMissing", {}, locale));
  }

  const existing = Object.entries(workflow).find(([, node]) =>
    node.class_type === "H3SLAAttention" && Array.isArray(node.inputs?.model)
  );
  if (existing) {
    const [nodeId, node] = existing;
    const upstream = node.inputs?.model;
    if (!Array.isArray(upstream) || typeof upstream[0] !== "string" || upstream[0] === nodeId) {
      throw new Error(workflowMessage("slaOutputUnknown", {}, locale));
    }
    node.inputs = h3SlaAttentionInputs(upstream);
    return;
  }

  const sageNodes = Object.entries(workflow).filter(([, node]) =>
    node.class_type === "PathchSageAttentionKJ" && Array.isArray(node.inputs?.model)
  );
  const sigmaNodes = Object.entries(workflow).filter(([, node]) =>
    (node.class_type === "MiniMaxH3SigmaShift" || node.class_type === "ModelSamplingMiniMaxH3") &&
    Array.isArray(node.inputs?.model)
  );
  const targets = sageNodes.length ? sageNodes : sigmaNodes.length ? sigmaNodes : consumers;
  const upstream = targets[0]?.[1].inputs?.model;
  if (!Array.isArray(upstream) || typeof upstream[0] !== "string") {
    throw new Error(workflowMessage("slaOutputUnknown", {}, locale));
  }
  if (targets.some(([, node]) => JSON.stringify(node.inputs?.model) !== JSON.stringify(upstream))) {
    throw new Error(workflowMessage("slaOutputsDiffer", {}, locale));
  }

  if (sageNodes.length) {
    const [nodeId, node] = sageNodes[0]!;
    node.class_type = "H3SLAAttention";
    node.inputs = h3SlaAttentionInputs(upstream);
    for (const [obsoleteId] of sageNodes.slice(1)) {
      for (const candidate of Object.values(workflow)) {
        if (!candidate.inputs) continue;
        for (const [name, input] of Object.entries(candidate.inputs)) {
          if (Array.isArray(input) && input[0] === obsoleteId) {
            candidate.inputs[name] = [nodeId, 0];
          }
        }
      }
      delete workflow[obsoleteId];
    }
    return;
  }

  if (sigmaNodes.length) {
    const numericIds = Object.keys(workflow)
      .map(Number)
      .filter(Number.isFinite);
    let nodeId = String((numericIds.length ? Math.max(...numericIds) : 0) + 1);
    while (workflow[nodeId]) nodeId = String(Number(nodeId) + 1);
    workflow[nodeId] = {
      class_type: "H3SLAAttention",
      inputs: h3SlaAttentionInputs(upstream)
    };
    for (const [, sigma] of sigmaNodes) sigma.inputs!.model = [nodeId, 0];
    return;
  }

  const numericIds = Object.keys(workflow)
    .map(Number)
    .filter(Number.isFinite);
  let nodeId = String((numericIds.length ? Math.max(...numericIds) : 0) + 1);
  while (workflow[nodeId]) nodeId = String(Number(nodeId) + 1);
  workflow[nodeId] = {
    class_type: "H3SLAAttention",
    inputs: h3SlaAttentionInputs(upstream)
  };
  for (const [, consumer] of consumers) consumer.inputs!.model = [nodeId, 0];
}

/**
 * The bundled H3 graphs are kept as conservative baselines and receive the
 * model-specific Turbo sampler patch at render time. Ref2VA Turbo uses the
 * original v0.1 shift, the current official FL2VA 768p LoRAs use the
 * updated shift, and the optional v4 step600 quality variant uses its own
 * 6–8-step shift contract. This keeps old persisted tasks renderable without
 * allowing one Turbo variant's settings to leak into another path.
 */
export function applyMiniMaxH3Ref2vTurboSampling(
  workflow: Record<string, { class_type?: string; inputs?: Record<string, unknown> }>,
  task: Pick<GenerationQueueTask | ExtensionQueueTask, "taskType" | "modelId" | "videoLoras">
): void {
  if (task.taskType === "generation" && task.videoLoras?.some((lora) =>
    isH3PddLoraId(lora.id) && videoLoraCompatibleWithModel(lora, task.modelId)
  )) return;
  const ref2vTurbo = isH3Ref2vTurboEnabled(task);
  const ref2vEightStepTurbo = ref2vTurbo && task.videoLoras?.some((lora) =>
    isH3Ref2vEightStepTurboLora(lora) && videoLoraCompatibleWithModel(lora, task.modelId));
  const currentLightX2v = task.videoLoras?.some((lora) =>
    usesCurrentH3LightX2vSampling(lora) && videoLoraCompatibleWithModel(lora, task.modelId)
  ) === true;
  const fl2vaEightStepTurbo = isMiniMaxH3Fl2vaModel(task.modelId) && Boolean(task.videoLoras?.some(lora =>
    lora.id === H3_TURBO_8STEP_V1_LORA_ID && videoLoraCompatibleWithModel(lora, task.modelId)));
  const fl2vaFourStepTurbo = isMiniMaxH3Fl2vaModel(task.modelId) &&
    Boolean(task.videoLoras?.some((lora) =>
      isH3TurboFourStepLoraId(lora.id) && videoLoraCompatibleWithModel(lora, task.modelId)
    ));
  const fl2vaV4Turbo = isMiniMaxH3Fl2vaModel(task.modelId) &&
    Boolean(task.videoLoras?.some((lora) =>
      isH3TurboV4LoraId(lora.id) && videoLoraCompatibleWithModel(lora, task.modelId)
    ));
  const fl2vaSlaTurbo = isMiniMaxH3Model(task.modelId) &&
    !isMiniMaxH3R2vModel(task.modelId) &&
    Boolean(task.videoLoras?.some((lora) =>
      isH3SlaTurboLoraId(lora.id) && videoLoraCompatibleWithModel(lora, task.modelId)
    ));
  const afterMidnight = Boolean(task.videoLoras?.some((lora) =>
    lora.id === H3_AFTER_MIDNIGHT_LORA_ID && videoLoraCompatibleWithModel(lora, task.modelId)
  ));
  if (!ref2vTurbo && !fl2vaEightStepTurbo && !fl2vaFourStepTurbo && !fl2vaV4Turbo && !fl2vaSlaTurbo && !afterMidnight) return;
  const sampler = Object.values(workflow).find((node) => node.class_type === "KSamplerSelect");
  const schedulers = Object.values(workflow).filter((node) => node.class_type === "BasicScheduler");
  const consumers = Object.values(workflow).filter((node) =>
    (node.class_type === "BasicScheduler" || node.class_type === "BasicGuider" || node.class_type === "H3ContinuumSamplerV38" || node.class_type === "H3ContinuumSamplerV39" || node.class_type === "LocalVideoStudioH3ContinuumSamplerV38") &&
    Array.isArray(node.inputs?.model)
  );
  if (!sampler?.inputs || !schedulers.length || !consumers.length) return;
  sampler.inputs.sampler_name = fl2vaEightStepTurbo && !currentLightX2v ? "er_sde" : "euler";
  for (const scheduler of schedulers) scheduler.inputs!.scheduler = currentLightX2v ? "simple" : "beta";
  if (!ref2vTurbo && !fl2vaEightStepTurbo && !fl2vaFourStepTurbo && !fl2vaV4Turbo && !fl2vaSlaTurbo) return;
  upsertMiniMaxH3SamplingShift(workflow, consumers, {
    shiftVideo: ref2vEightStepTurbo || fl2vaFourStepTurbo || fl2vaSlaTurbo || (currentLightX2v && fl2vaEightStepTurbo) ? 6 : 12,
    shiftAudio: fl2vaFourStepTurbo || fl2vaSlaTurbo ? 3 : fl2vaV4Turbo ? 6 : 3
  });
}

type H3ModelLink = [string, number];

const h3PostShiftPatchClasses = new Set([
  "SpectrumApplyMiniMaxH3",
  "ModelPreviewOverrideKJ"
]);

function h3ModelLink(value: unknown): H3ModelLink | null {
  if (!Array.isArray(value) || typeof value[0] !== "string") return null;
  const output = value[1] === undefined ? 0 : value[1];
  return typeof output === "number" && Number.isInteger(output)
    ? [value[0], output]
    : null;
}

function h3SamplingShiftIsReachable(
  workflow: Record<string, { class_type?: string; inputs?: Record<string, unknown> }>,
  consumer: { inputs?: Record<string, unknown> },
  shiftId: string
): boolean {
  let current = h3ModelLink(consumer.inputs?.model);
  const visited = new Set<string>();
  while (current) {
    const [nodeId] = current;
    if (nodeId === shiftId) return true;
    if (visited.has(nodeId)) return false;
    visited.add(nodeId);
    const node = workflow[nodeId];
    if (!node) return false;
    current = h3ModelLink(node.inputs?.model);
  }
  return false;
}

function samplingShiftInsertionPoint(
  workflow: Record<string, { class_type?: string; inputs?: Record<string, unknown> }>,
  consumer: { inputs?: Record<string, unknown> }
): { postNodeId?: string; upstream: H3ModelLink } | null {
  let current = h3ModelLink(consumer.inputs?.model);
  const visited = new Set<string>();
  let deepestPostNodeId: string | undefined;
  let deepestPostUpstream: H3ModelLink | undefined;
  while (current) {
    const [nodeId] = current;
    if (visited.has(nodeId)) return null;
    visited.add(nodeId);
    const node = workflow[nodeId];
    if (!node) return null;
    if (h3PostShiftPatchClasses.has(node.class_type ?? "")) {
      const upstream = h3ModelLink(node.inputs?.model);
      if (!upstream) return null;
      // The graph is traversed from the sampler backwards, so the last
      // wrapper encountered is the deepest wrapper, immediately after the
      // attention/LoRA/sigma portion of the model chain.
      deepestPostNodeId = nodeId;
      deepestPostUpstream = upstream;
    }
    current = h3ModelLink(node.inputs?.model);
  }
  const upstream = deepestPostUpstream ?? h3ModelLink(consumer.inputs?.model);
  return upstream
    ? { ...(deepestPostNodeId ? { postNodeId: deepestPostNodeId } : {}), upstream }
    : null;
}

function upsertMiniMaxH3SamplingShift(
  workflow: Record<string, { class_type?: string; inputs?: Record<string, unknown> }>,
  consumers: Array<{ inputs?: Record<string, unknown> }>,
  shift: { shiftVideo: number; shiftAudio: number }
): void {
  const existing = Object.entries(workflow).find(([, node]) =>
    node.class_type === "MiniMaxH3SigmaShift" || node.class_type === "ModelSamplingMiniMaxH3"
  );
  if (existing && consumers.every((consumer) =>
    h3SamplingShiftIsReachable(workflow, consumer, existing[0])
  )) {
    existing[1].inputs = {
      ...(existing[1].inputs ?? {}),
      shift_video: shift.shiftVideo,
      shift_audio: shift.shiftAudio
    };
    return;
  }

  const insertionPoints = consumers.map((consumer) => samplingShiftInsertionPoint(workflow, consumer));
  if (insertionPoints.some((point) => !point)) return;
  const first = insertionPoints[0]!;
  if (insertionPoints.some((point) =>
    point!.postNodeId !== first.postNodeId || JSON.stringify(point!.upstream) !== JSON.stringify(first.upstream)
  )) return;

  const nodeId = existing?.[0] ?? String(
    Math.max(0, ...Object.keys(workflow).map((id) => Number.parseInt(id, 10) || 0)) + 1
  );
  workflow[nodeId] = {
    class_type: existing?.[1].class_type ?? "MiniMaxH3SigmaShift",
    inputs: {
      ...(existing?.[1].inputs ?? {}),
      model: first.upstream,
      shift_video: shift.shiftVideo,
      shift_audio: shift.shiftAudio
    }
  };
  if (first.postNodeId) {
    workflow[first.postNodeId]!.inputs!.model = [nodeId, 0];
  } else {
    for (const consumer of consumers) consumer.inputs!.model = [nodeId, 0];
  }
}

/**
 * PDD Acc is a native ComfyUI 0.35 output-head-bank LoRA path. It deliberately
 * uses the stock loader and changes the sampler contract around the loaded
 * model. Native turbo checkpoints share the shift but choose their own sampler.
 */
export function applyMiniMaxH3PddSampling(
  workflow: Record<string, { class_type?: string; inputs?: Record<string, unknown> }>,
  task: Pick<GenerationQueueTask | ExtensionQueueTask, "taskType" | "modelId" | "videoLoras"> & { steps?: number }
): void {
  if (task.taskType !== "generation") return;
  const pdd = task.videoLoras?.find((lora) =>
    isH3PddLoraId(lora.id) && videoLoraCompatibleWithModel(lora, task.modelId)
  );
  if (!pdd && !isH3VsaCheckpoint(task.modelId)) return;
  const eros = task.modelId === TEN_EROS_MAX_MODEL_ID;

  const sampler = Object.values(workflow).find((node) => node.class_type === "KSamplerSelect");
  const schedulers = Object.values(workflow).filter((node) => node.class_type === "BasicScheduler");
  const consumers = Object.values(workflow).filter((node) =>
    (node.class_type === "BasicScheduler" || node.class_type === "BasicGuider" || node.class_type === "H3ContinuumSamplerV38" || node.class_type === "H3ContinuumSamplerV39" || node.class_type === "LocalVideoStudioH3ContinuumSamplerV38") &&
    Array.isArray(node.inputs?.model)
  );
  if (!sampler?.inputs || !schedulers.length || !consumers.length) return;

  sampler.inputs.sampler_name = eros ? "lcm" : "euler";
  for (const scheduler of schedulers) {
    scheduler.inputs!.scheduler = "simple";
    scheduler.inputs!.steps = eros ? normalizeH3Steps(task.steps, task.modelId) : 8;
  }
  upsertMiniMaxH3SamplingShift(workflow, consumers, {
    shiftVideo: 12,
    shiftAudio: 3
  });
}

export function normalizeH3Steps(
  value: unknown,
  modelId = "",
  videoLoras?: GenerationQueueTask["videoLoras"]
): H3StepCount {
  if (videoLoras?.some((lora) =>
    isH3PddLoraId(lora.id) && videoLoraCompatibleWithModel(lora, modelId)
  )) return 8;
  return normalizeVideoSteps(value, resolveVideoGenerationPolicy({
    modelId,
    inputMode: "image",
    videoLoras
  }));
}

function generationSafetyProfileForModel(
  modelId: string
): GenerationSafetyProfile {
  if (isMiniMaxH3Model(modelId)) {
    const capabilities = modelCatalog.get(modelId)?.definition.capabilities;
    return {
      label: isMiniMaxH3ContinuumModel(modelId)
        ? "MiniMax H3 Continuum"
        : isMiniMaxH3R2vModel(modelId)
          ? "MiniMax H3 R2V"
        : isMiniMaxH3TurboModel(modelId)
          ? "MiniMax H3 Turbo FL2VA"
          : "MiniMax H3 FL2VA",
      maxGeneratedFrames: capabilities?.maxGeneratedFrames ?? 362,
      maxDurationSeconds: capabilities?.maxDurationSeconds ?? 15,
      resolutions: capabilities?.resolutions
    };
  }
  if (modelId === "wan22_5b") {
    return {
      label: "Wan 2.2 TI2V-5B",
      maxGeneratedFrames: 121,
      maxDurationSeconds: 10
    };
  }
  if (modelId.startsWith("wan22_")) {
    return {
      label: "Wan 2.2 14B",
      maxGeneratedFrames: 81,
      maxDurationSeconds: 10
    };
  }
  if (modelId.startsWith("hunyuan15")) {
    return {
      label: "HunyuanVideo 1.5",
      maxGeneratedFrames: 121,
      maxDurationSeconds: 10
    };
  }
  if (modelId === "sulphur2") {
    return {
      label: "Sulphur 2 / LTX 2.3",
      maxGeneratedFrames: 121,
      maxDurationSeconds: 10
    };
  }
  return {
    label: workflowMessage("currentModel"),
    maxGeneratedFrames: 81,
    maxDurationSeconds: 10
  };
}

export function workflowSupportsEndImage(source: unknown): boolean {
  return JSON.stringify(source).includes("{{END_IMAGE}}");
}

export function workflowSupportsH3TurboSampling(
  source: unknown,
  options: {
    modelId?: string;
    videoLoras?: GenerationQueueTask["videoLoras"];
    /** Enqueue checks an uncompiled template; execute checks the patched graph. */
    applySamplingRecipe?: boolean;
  } = {}
): boolean {
  if (!source || typeof source !== "object" || Array.isArray(source)) return false;
  if (options.applySamplingRecipe) {
    const prepared = structuredClone(source) as Record<string, { class_type?: string; inputs?: Record<string, unknown> }>;
    applyMiniMaxH3Ref2vTurboSampling(prepared, {
      taskType: "generation", modelId: options.modelId ?? "", videoLoras: options.videoLoras
    });
    return workflowSupportsH3TurboSampling(prepared, { ...options, applySamplingRecipe: false });
  }
  const nodes = Object.values(source as Record<string, unknown>).filter(
    (node): node is Record<string, unknown> =>
      Boolean(node) && typeof node === "object" && !Array.isArray(node)
  );
  const hasNode = (classType: string, predicate: (inputs: Record<string, unknown>) => boolean) =>
    nodes.some((node) => {
      if (node.class_type !== classType) return false;
      const inputs = node.inputs;
      return Boolean(inputs) && typeof inputs === "object" && !Array.isArray(inputs) &&
        predicate(inputs as Record<string, unknown>);
    });
  const currentLightX2v = options.videoLoras?.find((lora) =>
    usesCurrentH3LightX2vSampling(lora) && videoLoraCompatibleWithModel(lora, options.modelId ?? "")
  );
  const currentRef2v = currentLightX2v && isH3Ref2vTurboEnabled({
    modelId: options.modelId ?? "", videoLoras: [currentLightX2v]
  });
  if (currentLightX2v &&
    (!currentRef2v || hasNode("MiniMaxH3ReferenceToVideo", () => true)) &&
    hasNode("KSamplerSelect", (inputs) => inputs.sampler_name === "euler") &&
    hasNode("BasicScheduler", (inputs) => inputs.scheduler === "simple") &&
    nodes.some((node) =>
      (node.class_type === "MiniMaxH3SigmaShift" || node.class_type === "ModelSamplingMiniMaxH3") &&
      Boolean(node.inputs) && typeof node.inputs === "object" && !Array.isArray(node.inputs) &&
      (node.inputs as Record<string, unknown>).shift_video === (currentRef2v && !isH3Ref2vEightStepTurboLora(currentLightX2v) ? 12 : 6) &&
      (node.inputs as Record<string, unknown>).shift_audio === 3
    )) return true;
  if (currentLightX2v) return false;
  const nativeTurbo = hasNode("KSamplerSelect", (inputs) => inputs.sampler_name === "er_sde") &&
    hasNode("BasicScheduler", (inputs) => inputs.scheduler === "beta") &&
    nodes.some((node) =>
      (node.class_type === "MiniMaxH3SigmaShift" || node.class_type === "ModelSamplingMiniMaxH3") &&
      Boolean(node.inputs) && typeof node.inputs === "object" && !Array.isArray(node.inputs) &&
      typeof (node.inputs as Record<string, unknown>).shift_video === "number" &&
      typeof (node.inputs as Record<string, unknown>).shift_audio === "number"
    );
  if (nativeTurbo) return true;
  const fl2vaFourStepTurbo = options.videoLoras?.some((lora) =>
    isH3TurboFourStepLoraId(lora.id) && videoLoraCompatibleWithModel(lora, options.modelId ?? "")
  ) === true;
  if (fl2vaFourStepTurbo &&
    hasNode("KSamplerSelect", (inputs) => inputs.sampler_name === "euler") &&
    hasNode("BasicScheduler", (inputs) => inputs.scheduler === "beta") &&
    nodes.some((node) =>
      (node.class_type === "MiniMaxH3SigmaShift" || node.class_type === "ModelSamplingMiniMaxH3") &&
      Boolean(node.inputs) && typeof node.inputs === "object" && !Array.isArray(node.inputs) &&
      (node.inputs as Record<string, unknown>).shift_video === 6 &&
       (node.inputs as Record<string, unknown>).shift_audio === 3
     )) return true;
  const fl2vaSlaTurbo = options.videoLoras?.some((lora) =>
    isH3SlaTurboLoraId(lora.id) && videoLoraCompatibleWithModel(lora, options.modelId ?? "")
  ) === true;
  if (fl2vaSlaTurbo &&
    hasNode("KSamplerSelect", (inputs) => inputs.sampler_name === "euler") &&
    hasNode("BasicScheduler", (inputs) => inputs.scheduler === "beta") &&
    nodes.some((node) =>
      (node.class_type === "MiniMaxH3SigmaShift" || node.class_type === "ModelSamplingMiniMaxH3") &&
      Boolean(node.inputs) && typeof node.inputs === "object" && !Array.isArray(node.inputs) &&
      (node.inputs as Record<string, unknown>).shift_video === 6 &&
      (node.inputs as Record<string, unknown>).shift_audio === 3
    )) return true;
  const fl2vaV4Turbo = options.videoLoras?.some((lora) =>
    isH3TurboV4LoraId(lora.id) && videoLoraCompatibleWithModel(lora, options.modelId ?? "")
  ) === true;
  if (fl2vaV4Turbo &&
    hasNode("KSamplerSelect", (inputs) => inputs.sampler_name === "euler") &&
    hasNode("BasicScheduler", (inputs) => inputs.scheduler === "beta") &&
    nodes.some((node) =>
      (node.class_type === "MiniMaxH3SigmaShift" || node.class_type === "ModelSamplingMiniMaxH3") &&
      Boolean(node.inputs) && typeof node.inputs === "object" && !Array.isArray(node.inputs) &&
      (node.inputs as Record<string, unknown>).shift_video === 12 &&
      (node.inputs as Record<string, unknown>).shift_audio === 6
    )) return true;
  if (!isH3Ref2vTurboEnabled({
    modelId: options.modelId ?? "",
    videoLoras: options.videoLoras
  })) return false;
  return hasNode("MiniMaxH3ReferenceToVideo", () => true) &&
    hasNode("KSamplerSelect", () => true) &&
    hasNode("BasicScheduler", () => true) &&
    hasNode("BasicGuider", (inputs) => Array.isArray(inputs.model));
}

export function workflowSupportsH3PddSampling(
  source: unknown,
  options: { modelId?: string } = {}
): boolean {
  if (!source || typeof source !== "object" || Array.isArray(source)) return false;
  const nodes = Object.values(source as Record<string, unknown>).filter(
    (node): node is Record<string, unknown> =>
      Boolean(node) && typeof node === "object" && !Array.isArray(node)
  );
  const hasNode = (classType: string, predicate: (inputs: Record<string, unknown>) => boolean = () => true) =>
    nodes.some((node) => {
      if (node.class_type !== classType) return false;
      const inputs = node.inputs;
      return Boolean(inputs) && typeof inputs === "object" && !Array.isArray(inputs) &&
        predicate(inputs as Record<string, unknown>);
    });
  return hasNode("KSamplerSelect") &&
    hasNode("BasicScheduler") &&
    hasNode("BasicGuider", (inputs) => Array.isArray(inputs.model)) &&
    (!isMiniMaxH3R2vModel(options.modelId ?? "") || hasNode("MiniMaxH3ReferenceToVideo"));
}

export function workflowSupportsVideoExtension(source: unknown): boolean {
  if (!source || typeof source !== "object" || Array.isArray(source)) return false;
  const inputValues = Object.values(source as Record<string, unknown>).flatMap(
    (node) => {
      if (!node || typeof node !== "object" || Array.isArray(node)) return [];
      const inputs = (node as Record<string, unknown>).inputs;
      return inputs && typeof inputs === "object" && !Array.isArray(inputs)
        ? Object.values(inputs as Record<string, unknown>)
        : [];
    }
  );
  const serializedInputs = JSON.stringify(inputValues);
  return ["{{SOURCE_VIDEO}}", "{{EXTENSION_FRAMES}}", "{{OVERLAP_FRAMES}}"].every(
    (placeholder) => serializedInputs.includes(placeholder)
  );
}

export function extensionWorkflowSafetyErrors(
  source: unknown,
  locale: UiLocale = "zh-CN"
): string[] {
  const message = (key: Parameters<typeof workflowMessage>[0]) =>
    workflowMessage(key, {}, locale);
  const errors: string[] = [];
  if (!workflowSupportsVideoExtension(source)) {
    errors.push(message("missingExtensionPlaceholders"));
  }
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    return errors.length ? errors : [message("workflowRootInvalid")];
  }
  const nodes = Object.values(source as Record<string, unknown>).filter(
    (node): node is Record<string, unknown> =>
      Boolean(node) && typeof node === "object" && !Array.isArray(node)
  );
  const classTypes = nodes.flatMap(
    (node) => {
      const classType = node.class_type;
      return typeof classType === "string" ? [classType] : [];
    }
  );
  if (!classTypes.some((value) =>
    value === "LTXVExtendSampler" || value === "LTXVLoopingSampler"
  )) {
    errors.push(message("missingExtensionSampler"));
  }
  const usesCheckpointLoader = classTypes.includes("LowVRAMCheckpointLoader");
  const ggufLoader = nodes.find(
    (node) => node.class_type === "UnetLoaderGGUFAdvanced" ||
      node.class_type === "H3UnetLoaderGGUFAdvanced"
  );
  if (!usesCheckpointLoader && !ggufLoader) {
    errors.push(message("missingWorkflowLoader"));
  }
  if (ggufLoader) {
    const inputs = ggufLoader.inputs;
    const patchOnDevice = inputs && typeof inputs === "object" && !Array.isArray(inputs)
      ? (inputs as Record<string, unknown>).patch_on_device
      : undefined;
    if (patchOnDevice !== false) {
      errors.push(message("ggufPatchOnDevice"));
    }
    if (!classTypes.includes("DualCLIPLoader")) {
      errors.push(message("missingDualClipLoader"));
    }
    if (!classTypes.includes("VAELoader")) {
      errors.push(message("missingVaeLoader"));
    }
  }
  if (!classTypes.includes("VRAM_Debug")) {
    errors.push(message("missingVramDebug"));
  }
  if (!classTypes.some((value) =>
    value === "VAEDecodeTiled" || value.includes("TiledVAEDecode")
  )) {
    errors.push(message("missingTiledVae"));
  }
  return errors;
}

function frameIntervalForModel(modelId: string): 1 | 4 | 8 | 17 {
  if (isMiniMaxH3Model(modelId)) return 17;
  if (modelId === "sulphur2") return 8;
  if (modelId.startsWith("wan22_") || modelId.startsWith("hunyuan15")) return 4;
  return 1;
}

export function frameCountForTask(
  task: Pick<GenerationQueueTask, "modelId" | "duration">,
  fps: number
): number {
  if (task.modelId && isMiniMaxH3Model(task.modelId)) {
    return h3FrameCountForSeconds(task.duration);
  }
  const requested = Math.max(1, Math.round(task.duration * fps));
  const interval = frameIntervalForModel(task.modelId);
  return Math.max(1, Math.round((requested - 1) / interval) * interval + 1);
}

/**
 * Continuum samples the overlap and the newly requested segment together.
 * H3's temporal grid is 5 + 17*n frames, so choose the nearest valid grid
 * point instead of rounding the visible segment independently.
 */
function continuumFrameCountForSeconds(
  durationSeconds: number,
  contextFrames = H3_CONTINUUM_CONTEXT_FRAMES
): number {
  const safeDuration = Number.isFinite(durationSeconds)
    ? Math.max(1, durationSeconds)
    : 1;
  return h3TemporalPlanForSeconds(safeDuration, "continuum", Math.max(0, Math.floor(contextFrames))).sampledFrames;
}

export function h3TemporalPlanForTask(task: {
  modelId: string;
  duration: number;
  taskType?: QueueTask["taskType"];
  inputMode?: Draft["inputMode"];
  workflowPath?: string;
  h3ContinuumSequence?: ExtensionQueueTask["h3ContinuumSequence"];
}) {
  let route: H3TemporalRoute = "generation";
  const contextFrames = H3_CONTEXT_FRAMES;
  if (isMiniMaxH3ContinuumModel(task.modelId)) {
    route = isMiniMaxH3ContinuumV38Workflow(task.workflowPath) ? "continuum" : "continuum-legacy";
  } else if (task.taskType === "extension" || task.inputMode === "video") {
    route = isMiniMaxH3R2vModel(task.modelId) ? "motion-context" : "boundary";
  }
  return h3TemporalPlanForSeconds(task.duration, route, contextFrames);
}

export function continuumSampledFrameCountForSeconds(
  durationSeconds: number,
  contextFrames = H3_CONTINUUM_CONTEXT_FRAMES
): number {
  return continuumFrameCountForSeconds(durationSeconds, contextFrames);
}

/**
 * Continuum V3.8 owns seam assembly, but its raw sampler latent still contains
 * the selected 22-frame continuity prefix. H3ContinuumAssembleSeamV35 removes
 * that prefix from the visible video; JointAV serialization happens before
 * assembly and therefore must retain it in the sampled-frame contract.
 */
export function continuumV38SampledFrameCountForSeconds(durationSeconds: number): number {
  return continuumFrameCountForSeconds(
    durationSeconds,
    H3_CONTINUUM_CONTEXT_FRAMES
  );
}

export function continuumV38MaxDurationSeconds(
  maxGeneratedFrames = H3_MAX_GENERATED_FRAMES,
  maxDurationSeconds = H3_MAX_DURATION_SECONDS
): number {
  const frameBudget = Number.isFinite(maxGeneratedFrames)
    ? Math.max(1, Math.floor(maxGeneratedFrames))
    : 362;
  return h3MaxDurationForFrameBudget(
    continuumV38SampledFrameCountForSeconds,
    frameBudget,
    maxDurationSeconds,
    H3_CONTINUUM_V38_MIN_DURATION_SECONDS
  );
}

export function continuumVisibleFrameCountForTask(
  task: Pick<ExtensionQueueTask, "duration">
): number {
  return Math.max(
    1,
    continuumSampledFrameCountForSeconds(task.duration) - H3_CONTINUUM_CONTEXT_FRAMES
  );
}

export function continuumMaxDurationSeconds(
  maxGeneratedFrames = H3_MAX_GENERATED_FRAMES,
  contextFrames = H3_CONTINUUM_CONTEXT_FRAMES,
  maxDurationSeconds = H3_MAX_DURATION_SECONDS
): number {
  const frameBudget = Number.isFinite(maxGeneratedFrames)
    ? Math.max(1, Math.floor(maxGeneratedFrames))
    : 362;
  return h3MaxDurationForFrameBudget(
    duration => continuumSampledFrameCountForSeconds(duration, contextFrames),
    frameBudget,
    maxDurationSeconds
  );
}

export function frameInterpolationMultiplier(
  task: Pick<GenerationQueueTask, "frameInterpolation">
): 1 | 2 | 4 {
  if (task.frameInterpolation === "rife2x") return 2;
  if (task.frameInterpolation === "rife4x") return 4;
  return 1;
}

/** Shared RIFE node settings. Optional tail padding retains the source duration. */
export function appendRifeFrames(workflow: Record<string, { class_type?: string; inputs?: Record<string, unknown> }>, frames: unknown, multiplier: 2 | 4, padLastFrame = false): [string, number] {
  if (!Array.isArray(frames)) throw new Error("RIFE requires an image connection");
  let id = Math.max(0, ...Object.keys(workflow).map(k => Number(k) || 0)) + 1;
  const rife = String(id++);
  workflow[rife] = { class_type: "RIFE VFI", inputs: { ckpt_name: "rife47.pth", frames, clear_cache_after_n_frames: 1,
    multiplier, fast_mode: true, ensemble: false, scale_factor: 1, dtype: "bfloat16", torch_compile: false, batch_size: 1 } };
  if (!padLastFrame) return [rife, 0];
  const size = String(id++), last = String(id++), tail = String(id++), repeat = String(id++), joined = String(id++);
  workflow[size] = { class_type: "GetImageSize", inputs: { image: frames } };
  workflow[last] = { class_type: "ComfyMathExpression", inputs: { expression: "a - 1", "values.a": [size, 2] } };
  workflow[tail] = { class_type: "ImageFromBatch", inputs: { image: frames, batch_index: [last, 1], length: 1 } };
  workflow[repeat] = { class_type: "RepeatImageBatch", inputs: { image: [tail, 0], amount: multiplier - 1 } };
  workflow[joined] = { class_type: "ImageBatch", inputs: { image1: [rife, 0], image2: [repeat, 0] } };
  return [joined, 0];
}

export function outputFrameCountForTask(
  task: Pick<GenerationQueueTask, "duration" | "fps"> &
    Partial<Pick<GenerationQueueTask, "modelId" | "workflowPath">> &
    { taskType?: QueueTask["taskType"]; inputMode?: Draft["inputMode"] }
): number {
  if (task.modelId && isMiniMaxH3Model(task.modelId)) {
    return h3TemporalPlanForTask({ ...task, modelId: task.modelId }).outputFrames;
  }
  return Math.max(1, Math.round(task.duration * task.fps));
}

export function workflowSupportsH3BoundaryExtension(source: unknown): boolean {
  if (!source || typeof source !== "object" || Array.isArray(source)) return false;
  const nodes = Object.values(source as Record<string, unknown>).filter(
    (node): node is Record<string, unknown> =>
      Boolean(node) && typeof node === "object" && !Array.isArray(node)
  );
  const classTypes = new Set(
    nodes.flatMap((node) =>
      typeof node.class_type === "string" ? [node.class_type] : []
    )
  );
  return JSON.stringify(source).includes("{{INPUT_IMAGE}}") &&
    classTypes.has("MiniMaxH3ImageToVideo") &&
    classTypes.has("CreateVideo") &&
    classTypes.has("SaveVideo");
}

export function workflowSupportsH3MotionContextExtension(source: unknown): boolean {
  if (!source || typeof source !== "object" || Array.isArray(source)) return false;
  const serialized = JSON.stringify(source);
  const classTypes = new Set(
    Object.values(source as Record<string, unknown>).flatMap((node) => {
      if (!node || typeof node !== "object" || Array.isArray(node)) return [];
      const classType = (node as Record<string, unknown>).class_type;
      return typeof classType === "string" ? [classType] : [];
    })
  );
  return serialized.includes("{{SOURCE_VIDEO}}") &&
    classTypes.has("MiniMaxH3ReferenceToVideo") &&
    classTypes.has("MiniMaxH3MotionContext") &&
    classTypes.has("MiniMaxH3MotionContextTrim") &&
    classTypes.has("MiniMaxH3MotionContextSaveLatent") &&
    classTypes.has("CreateVideo") &&
    classTypes.has("SaveVideo");
}

export function workflowSupportsH3ContinuumExtension(source: unknown): boolean {
  if (!source || typeof source !== "object" || Array.isArray(source)) return false;
  const serialized = JSON.stringify(source);
  const classTypes = new Set(
    Object.values(source as Record<string, unknown>).flatMap((node) => {
      if (!node || typeof node !== "object" || Array.isArray(node)) return [];
      const classType = (node as Record<string, unknown>).class_type;
      return typeof classType === "string" ? [classType] : [];
    })
  );
  if (classTypes.has("LocalVideoStudioH3ContinuumSamplerV38")) {
    return [
      "H3_AV_INPUT_ARTIFACT",
      "H3_AV_ARTIFACT_FILENAME",
      "PROMPT",
      "WIDTH",
      "HEIGHT",
      "H3_CONTINUUM_CHUNKS",
      "H3_CONTINUUM_CHUNK_SECONDS",
      "H3_SPECTRUM_MODE",
      "H3_SPECTRUM_MODEL_AWARE_MODE",
      "SEED",
      "OUTPUT_FILENAME"
    ].every((placeholder) => serialized.includes(`{{${placeholder}}}`)) &&
      [
        "LocalVideoStudioH3LoadJointAV",
        "LocalVideoStudioH3ArtifactToContinuumState",
        "LocalVideoStudioH3ContinuumSamplerV38",
        "VAEDecode",
        "VAEDecodeAudio",
        "H3ContinuumAssembleSeamV35",
        "LocalVideoStudioH3ContinuumDiagnostics",
        "CreateVideo",
        "SaveVideo",
        "LocalVideoStudioH3SaveJointAV"
      ].every((classType) => classTypes.has(classType));
  }
  return [
    "H3_AV_INPUT_ARTIFACT",
    "H3_AV_ARTIFACT_FILENAME",
    "PROMPT",
    "WIDTH",
    "HEIGHT",
    "FRAMES",
    "DURATION"
  ].every((placeholder) => serialized.includes(`{{${placeholder}}}`)) &&
    [
      "LocalVideoStudioH3LoadJointAV",
      "LocalVideoStudioH3ArtifactToContinuumState",
      "MiniMaxH3ImageToVideo",
      "H3ContinuumJoin",
      "SamplerCustomAdvanced",
      "VAEDecode",
      "VAEDecodeAudio",
      "H3ContinuumFinish",
      "CreateVideo",
      "SaveVideo",
      "LocalVideoStudioH3SaveJointAV"
    ].every((classType) => classTypes.has(classType));
}

/**
 * Managed Continuum is a separate graph contract. It deliberately has no
 * legacy JointAV/state bridge, concat node, or app-owned duplicate saver.
 */
export function workflowSupportsH3ContinuumManagedExtension(source: unknown): boolean {
  if (!source || typeof source !== "object" || Array.isArray(source)) return false;
  const serialized = JSON.stringify(source);
  const classTypes = new Set(
    Object.values(source as Record<string, unknown>).flatMap((node) => {
      if (!node || typeof node !== "object" || Array.isArray(node)) return [];
      const classType = (node as Record<string, unknown>).class_type;
      return typeof classType === "string" ? [classType] : [];
    })
  );
  return [
    "PROMPT",
    "H3_BOUNDARY_FRAME",
    "WIDTH",
    "HEIGHT",
    "H3_CONTINUUM_CHUNKS",
    "H3_CONTINUUM_CHUNK_SECONDS",
    "H3_CONTINUUM_RUN_NAME",
    "H3_CONTINUUM_PROJECT_ID",
    "H3_CONTINUUM_REVIEW_ACTION",
    "H3_CONTINUUM_REROLL_FROM",
    "H3_CONTINUUM_TAKE_GROUP",
    "H3_CONTINUUM_TAKE_REVISION_ID",
    "H3_CONTINUUM_TAKE_ACTION",
    "H3_SPECTRUM_MODE",
    "H3_SPECTRUM_MODEL_AWARE_MODE",
    "SEED",
    "OUTPUT_FILENAME"
  ].every((placeholder) => serialized.includes(`{{${placeholder}}}`)) &&
    [
      "H3ContinuumSamplerV38",
      "LoadImage",
      "VAEDecode",
      "VAEDecodeAudio",
      "H3ContinuumAssembleSeamV35",
      "LocalVideoStudioH3ContinuumManagedReceipt",
      "CreateVideo",
      "SaveVideo"
    ].every((classType) => classTypes.has(classType)) &&
    ![
      "LocalVideoStudioH3LoadJointAV",
      "LocalVideoStudioH3ArtifactToContinuumState",
      "LocalVideoStudioH3SaveJointAV",
      "LTXVConcat",
      "H3ContinuumJoin",
      "LocalVideoStudioH3ContinuumDiagnostics"
    ].some((classType) => classTypes.has(classType));
}

export function continuumFirstFrameTask(task: ExtensionQueueTask, locale: UiLocale = "zh-CN"): ExtensionQueueTask {
  const source = task.h3ContinuumSequence?.firstFrameSource;
  if (!source && task.h3ContinuumSequence?.acceptedChunks) {
    throw new Error(workflowMessage("continuumFirstSource", {}, locale));
  }
  if (!source) return task;
  if (source.resolution === 1080 || source.resolution === 1440) throw new Error(workflowMessage("continuumFirstResolution", {}, locale));
  return { ...task, ...source, resolution: source.resolution };
}

export function continuumTimelinePromptForTask(
  task: Pick<ExtensionQueueTask, "prompt" | "h3ContinuumSequence" | "h3ContinuumReviewAction">,
  _chunkSeconds: number,
  locale: UiLocale = "zh-CN"
): string {
  const accepted = task.h3ContinuumSequence?.chunks
    .filter((chunk) => chunk.status === "accepted" || chunk.status === "review-ready")
    .map((chunk) => chunk.prompt.finalPrompt) ?? [];
  if (task.h3ContinuumReviewAction === "Regenerate Current" && task.prompt !== accepted.at(-1)) {
    throw new Error(workflowMessage("continuumRegeneratePrompt", {}, locale));
  }
  const prefix = task.h3ContinuumReviewAction === "Regenerate Current" ? accepted.slice(0, -1) : accepted;
  const prompts = [...prefix, task.prompt];
  if (prompts.some((prompt) => !prompt.trim() || /^\s*\[(?:chunk|clip)\s+\d+\]|^\s*\[\d+(?:\.\d+)?\s*(?:s|sec|seconds)?\s*[-–—]/imu.test(prompt))) {
    throw new Error(workflowMessage("continuumChunkBody", {}, locale));
  }
  const preamble = task.h3ContinuumSequence?.globalPromptPreamble;
  const sections = prompts.map((prompt, index) => `[Chunk ${index + 1}]\n${prompt}`);
  return [preamble, sections.join("\n\n")].filter(Boolean).join("\n\n");
}

export function workflowSupportsExtensionForModel(
  source: unknown,
  modelId: string
): boolean {
  if (isMiniMaxH3Fl2vaModel(modelId)) {
    return workflowSupportsH3BoundaryExtension(source);
  }
  if (isMiniMaxH3ContinuumModel(modelId)) {
    return workflowSupportsH3ContinuumExtension(source) ||
      workflowSupportsH3ContinuumManagedExtension(source);
  }
  if (isMiniMaxH3R2vModel(modelId)) {
    return workflowSupportsH3MotionContextExtension(source);
  }
  return extensionWorkflowSafetyErrors(source).length === 0;
}

export function workflowSupportsH3MotionContextReferences(
  source: unknown,
  imageCount: number,
  extraVideoCount: number
): boolean {
  if (!workflowSupportsH3MotionContextExtension(source)) return false;
  const serialized = JSON.stringify(source);
  for (let index = 0; index < Math.max(0, imageCount); index += 1) {
    if (!serialized.includes(`{{H3_REF_IMAGE_${index}}}`)) return false;
  }
  for (let index = 1; index <= Math.max(0, extraVideoCount); index += 1) {
    if (!serialized.includes(`{{H3_REF_VIDEO_${index}}}`)) return false;
  }
  return true;
}

export function generationFrameCountForTask(
  task: Pick<
    GenerationQueueTask,
    "modelId" | "duration" | "fps" | "frameInterpolation"
  >
): number {
  if (isMiniMaxH3Model(task.modelId)) {
    return frameCountForTask(task, 24);
  }
  const multiplier = frameInterpolationMultiplier(task);
  if (multiplier === 1) return frameCountForTask(task, task.fps);
  const requiredSourceFrames =
    Math.ceil((outputFrameCountForTask(task) - 1) / multiplier) + 1;
  const interval = frameIntervalForModel(task.modelId);
  return Math.max(
    1,
    Math.ceil((requiredSourceFrames - 1) / interval) * interval + 1
  );
}

export function generationSafetyForTask(
  task: Pick<
    GenerationQueueTask,
    "modelId" | "duration" | "fps" | "frameInterpolation"
  > & { resolution?: number; workflowPath?: string },
  locale: UiLocale = "zh-CN"
): GenerationSafety {
  const message = (
    key: Parameters<typeof workflowMessage>[0],
    params: Record<string, string | number> = {}
  ) => workflowMessage(key, params, locale);
  const profile = generationSafetyProfileForModel(task.modelId);
  const { maxDurationSeconds, maxGeneratedFrames } = profile;
  if (
    !Number.isFinite(task.duration) ||
    !Number.isFinite(task.fps) ||
    task.duration <= 0 ||
    task.fps <= 0
  ) {
    return {
      safe: false,
      generatedFrames: 0,
      maxGeneratedFrames,
      maxDurationSeconds,
      message: message("durationFpsInvalid")
    };
  }
  const generatedFrames = generationFrameCountForTask(task);
  if (task.duration > maxDurationSeconds) {
    return {
      safe: false,
      generatedFrames,
      maxGeneratedFrames,
      maxDurationSeconds,
      message: message("durationLimit", { maxDurationSeconds })
    };
  }
  if (
    task.resolution !== undefined &&
    profile.resolutions?.length &&
    !profile.resolutions.includes(task.resolution) &&
    !isCustomVideoResolution(task.resolution, modelCatalog.get(task.modelId)?.definition.capabilities?.customResolution)
  ) {
    return {
      safe: false,
      generatedFrames,
      maxGeneratedFrames,
      maxDurationSeconds,
      message: message("resolutionLimit", {
        label: profile.label,
        resolutions: profile.resolutions.join("/")
      })
    };
  }
  if (generatedFrames > maxGeneratedFrames) {
    return {
      safe: false,
      generatedFrames,
      maxGeneratedFrames,
      maxDurationSeconds,
      message: message("frameBudget", { generatedFrames, label: profile.label, maxGeneratedFrames })
    };
  }
  if (isMiniMaxH3Model(task.modelId)) {
    const resolution = task.resolution ?? 480;
    const guidance = task.duration <= 5 && resolution <= 540
      ? message("h3SafeGuidance")
      : task.duration <= 10 && resolution <= 720
        ? message("h3BalancedGuidance")
        : message("h3HeavyGuidance");
    return {
      safe: true,
      generatedFrames,
      maxGeneratedFrames,
      maxDurationSeconds,
      message: message("h3FrameRange", {
        label: profile.label,
        generatedFrames,
        maxGeneratedFrames,
        guidance
      })
    };
  }
  return {
    safe: true,
    generatedFrames,
    maxGeneratedFrames,
    maxDurationSeconds,
    message: message("modelFrameBudget", { label: profile.label, generatedFrames, maxGeneratedFrames })
  };
}

export function activityTimeoutMinutesForTask(
  task: Pick<QueueTask, "taskType" | "modelId">,
  ltxExtensionTimeoutMinutes: number
): number {
  if (isMiniMaxH3Model(task.modelId) || modelCatalog.isFamily(task.modelId, "h3-refiner") || task.modelId === "minimax_h3_tessera") return 90;
  if (task.modelId === "seedvr2-native-int8") return 90;
  if (task.modelId === "dlss5-sr" || task.modelId === "dlss5-konohamaru") return 90;
  if (task.taskType === "extension") return ltxExtensionTimeoutMinutes;
  return 10;
}

/**
 * Motion Context reserves a fixed prefix of the sampled sequence for the
 * previous segment. Convert that frame budget into the largest tenth-second
 * duration the creation UI can safely offer.
 */
export function motionContextMaxDurationSeconds(
  maxGeneratedFrames = H3_MOTION_CONTEXT_MAX_FRAMES,
  contextFrames = 22,
  maxDurationSeconds = H3_MAX_DURATION_SECONDS
): number {
  const frameBudget = Number.isFinite(maxGeneratedFrames)
    ? Math.max(1, Math.floor(maxGeneratedFrames))
    : 362;
  const reservedFrames = Number.isFinite(contextFrames)
    ? Math.max(0, Math.floor(contextFrames))
    : 22;
  return h3MaxDurationForFrameBudget(
    duration => h3MotionContextFrameCountForSeconds(duration, reservedFrames),
    frameBudget,
    maxDurationSeconds
  );
}

export function extensionSafetyForTask(
  task: Pick<
    ExtensionQueueTask,
    | "modelId"
    | "duration"
    | "fps"
    | "frameInterpolation"
    | "sourceVideoPath"
    | "sourceVideoDuration"
    | "trimStartSeconds"
    | "trimEndSeconds"
    | "maxGeneratedFrames"
    | "overlapFrames"
    | "resolution"
    | "unloadBetweenStages"
    | "spectrumMode"
  > & Partial<Pick<ExtensionQueueTask, "workflowPath" | "h3ContinuumSequence">>,
  locale: UiLocale = "zh-CN"
): ExtensionSafety {
  const message = (
    key: Parameters<typeof workflowMessage>[0],
    params: Record<string, string | number> = {}
  ) => workflowMessage(key, params, locale);
  if (isMiniMaxH3Fl2vaModel(task.modelId)) {
    const generationSafety = generationSafetyForTask(task, locale);
    const maxDurationSeconds = h3MaxDurationForFrameBudget(
      h3FrameCountForSeconds,
      task.maxGeneratedFrames,
      Math.min(generationSafety.maxDurationSeconds, task.maxGeneratedFrames <= 362 ? 15 : H3_MAX_DURATION_SECONDS)
    );
    const minimumContextSeconds = 1 / 24;
    const result = (safe: boolean, message: string): ExtensionSafety => ({
      ...generationSafety,
      maxGeneratedFrames: task.maxGeneratedFrames,
      maxDurationSeconds,
      safe,
      minimumContextSeconds,
      message
    });
    if (task.modelId === "minimax_h3_fl2va_q3_gguf") {
      return result(false, message("q3NoExtension"));
    }
    if (!task.sourceVideoPath || task.sourceVideoDuration <= 0) {
      return result(false, message("sourceVideoMissing"));
    }
    if (
      !Number.isFinite(task.trimStartSeconds) ||
      !Number.isFinite(task.trimEndSeconds) ||
      task.trimStartSeconds < 0 ||
      task.trimEndSeconds > task.sourceVideoDuration ||
      task.trimEndSeconds <= task.trimStartSeconds
    ) {
      return result(false, message("trimInvalid"));
    }
    if (!generationSafety.safe) return result(false, generationSafety.message);
    if (task.duration > maxDurationSeconds || generationSafety.generatedFrames > task.maxGeneratedFrames) {
      return result(false, message("durationLimit", { maxDurationSeconds }));
    }
    return result(
      true,
      message("h3BoundarySummary", {
        generatedFrames: generationSafety.generatedFrames,
        maxGeneratedFrames: task.maxGeneratedFrames,
        message: generationSafety.message
      })
    );
  }
  if (isMiniMaxH3ContinuumModel(task.modelId)) {
    if (isMiniMaxH3ContinuumManagedWorkflow(task.workflowPath)) {
      const safety = generationSafetyForTask(task, locale);
      const maxDurationSeconds = task.h3ContinuumSequence?.chunkSeconds ??
        Math.min(safety.maxDurationSeconds, task.maxGeneratedFrames <= 362 ? 15 : H3_MAX_DURATION_SECONDS);
      const minimumContextSeconds = 1 / 24;
      const result = { ...safety, maxGeneratedFrames: task.maxGeneratedFrames, maxDurationSeconds, minimumContextSeconds };
      if (!task.sourceVideoPath || task.sourceVideoDuration <= 0) {
        return { ...result, safe: false, message: message("sourceVideoMissing") };
      }
      if (task.duration < H3_CONTINUUM_V38_MIN_DURATION_SECONDS) {
        return { ...result, safe: false, message: message("continuumDurationMinimum", { minimum: H3_CONTINUUM_V38_MIN_DURATION_SECONDS }) };
      }
      if (task.h3ContinuumSequence && task.duration !== maxDurationSeconds) {
        return { ...result, safe: false, message: message("continuumDurationFrozen", { duration: maxDurationSeconds }) };
      }
      if (task.duration > maxDurationSeconds) {
        return { ...result, safe: false, message: message("durationLimit", { maxDurationSeconds }) };
      }
      if (task.maxGeneratedFrames > 362 && continuumV38SampledFrameCountForSeconds(task.duration) > task.maxGeneratedFrames) {
        return { ...result, safe: false, message: message("continuumBudget", {
          sampledFrames: continuumV38SampledFrameCountForSeconds(task.duration),
          maxGeneratedFrames: task.maxGeneratedFrames
        }) };
      }
      return result;
    }
    const continuumV38 = isMiniMaxH3ContinuumV38Workflow(task.workflowPath);
    const contextFrames = H3_CONTINUUM_CONTEXT_FRAMES;
    const generationSafety = generationSafetyForTask(task, locale);
    const durationLimit = Math.min(generationSafety.maxDurationSeconds, task.maxGeneratedFrames <= 362 ? 14 : H3_MAX_DURATION_SECONDS);
    const maxDurationSeconds = continuumV38
      ? continuumV38MaxDurationSeconds(
          task.maxGeneratedFrames,
          durationLimit
        )
      : continuumMaxDurationSeconds(
          task.maxGeneratedFrames,
          contextFrames,
          durationLimit
        );
    const sampledFrames = continuumV38
      ? continuumV38SampledFrameCountForSeconds(task.duration)
      : continuumSampledFrameCountForSeconds(task.duration, contextFrames);
    const result = (safe: boolean, message: string): ExtensionSafety => ({
      ...generationSafety,
      maxGeneratedFrames: task.maxGeneratedFrames,
      maxDurationSeconds,
      safe,
      generatedFrames: sampledFrames,
      minimumContextSeconds: contextFrames / 24,
      message
    });
    if (!task.sourceVideoPath || task.sourceVideoDuration <= 0) {
      return result(false, message("sourceVideoMissing"));
    }
    if (
      !Number.isFinite(task.trimStartSeconds) ||
      !Number.isFinite(task.trimEndSeconds) ||
      task.trimStartSeconds < 0 ||
      task.trimEndSeconds > task.sourceVideoDuration ||
      task.trimEndSeconds <= task.trimStartSeconds
    ) {
      return result(false, message("trimInvalid"));
    }
    if (
      task.sourceVideoDuration > 0 &&
      task.trimEndSeconds + 0.05 < task.sourceVideoDuration
    ) {
      return result(false, message("continuumEndRequired"));
    }
    if (task.trimEndSeconds - task.trimStartSeconds < contextFrames / 24) {
      return result(false, message("continuumMinimum"));
    }
    if (continuumV38 && task.duration < H3_CONTINUUM_V38_MIN_DURATION_SECONDS) {
      return result(
        false,
        message("continuumDurationMinimum", {
          minimum: H3_CONTINUUM_V38_MIN_DURATION_SECONDS
        })
      );
    }
    if (!generationSafety.safe && task.duration <= maxDurationSeconds) {
      return result(false, generationSafety.message);
    }
    if (sampledFrames > task.maxGeneratedFrames || task.duration > maxDurationSeconds) {
      return result(
        false,
        message("continuumBudget", {
          sampledFrames,
          maxGeneratedFrames: task.maxGeneratedFrames
        })
      );
    }
    return result(
      true,
      continuumV38
        ? message("continuumV38Summary", {
            sampledFrames,
            visibleFrames: Math.max(1, Math.round(task.duration * 24)),
            maxGeneratedFrames: task.maxGeneratedFrames
          })
        : message("continuumSummary", {
            sampledFrames,
            visibleFrames: Math.max(1, sampledFrames - contextFrames),
            maxGeneratedFrames: task.maxGeneratedFrames
          })
    );
  }
  if (isMiniMaxH3R2vModel(task.modelId)) {
    const contextFrames = H3_CONTINUUM_CONTEXT_FRAMES;
    const generationSafety = generationSafetyForTask(task, locale);
    const maxDurationSeconds = motionContextMaxDurationSeconds(
      task.maxGeneratedFrames,
      contextFrames,
      Math.min(generationSafety.maxDurationSeconds, task.maxGeneratedFrames <= 362 ? 13 : H3_MAX_DURATION_SECONDS)
    );
    const sampledFrames = h3MotionContextFrameCountForSeconds(task.duration, contextFrames);
    const result = (safe: boolean, message: string): ExtensionSafety => ({
      ...generationSafety,
      maxGeneratedFrames: task.maxGeneratedFrames,
      maxDurationSeconds,
      safe,
      generatedFrames: sampledFrames,
      minimumContextSeconds: contextFrames / 24,
      message
    });
    if (!task.sourceVideoPath || task.sourceVideoDuration <= 0) {
      return result(false, message("sourceVideoMissing"));
    }
    if (
      !Number.isFinite(task.trimStartSeconds) ||
      !Number.isFinite(task.trimEndSeconds) ||
      task.trimStartSeconds < 0 ||
      task.trimEndSeconds > task.sourceVideoDuration ||
      task.trimEndSeconds <= task.trimStartSeconds
    ) {
      return result(false, message("trimInvalid"));
    }
    if (task.trimEndSeconds - task.trimStartSeconds < contextFrames / 24) {
      return result(false, message("motionContextMinimum"));
    }
    if (task.spectrumMode !== "off") {
      return result(false, message("motionContextSpectrum"));
    }
    if (!generationSafety.safe || sampledFrames > task.maxGeneratedFrames || task.duration > maxDurationSeconds) {
      return result(
        false,
        message("motionContextBudget", {
          sampledFrames,
          maxGeneratedFrames: task.maxGeneratedFrames
        })
      );
    }
    return result(
      true,
      message("motionContextSummary", {
        sampledFrames,
        maxGeneratedFrames: task.maxGeneratedFrames
      })
    );
  }
  const multiplier = frameInterpolationMultiplier(task);
  const sourceFps = task.fps / multiplier;
  const maxDurationSeconds = Math.max(
    1,
    Math.floor(((task.maxGeneratedFrames - 1) * multiplier + 1) / task.fps)
  );
  const minimumContextSeconds = task.overlapFrames / sourceFps;
  const generatedFrames = generationFrameCountForTask(task);
  const result = (safe: boolean, message: string): ExtensionSafety => ({
    safe,
    generatedFrames,
    maxGeneratedFrames: task.maxGeneratedFrames,
    maxDurationSeconds,
    minimumContextSeconds,
    message
  });
  if (task.modelId !== "sulphur2") {
    return result(false, message("sulphurOnly"));
  }
  if (!task.sourceVideoPath || task.sourceVideoDuration <= 0) {
    return result(false, message("sourceVideoMissing"));
  }
  if (
    !Number.isFinite(task.trimStartSeconds) ||
    !Number.isFinite(task.trimEndSeconds) ||
    task.trimStartSeconds < 0 ||
    task.trimEndSeconds > task.sourceVideoDuration ||
    task.trimEndSeconds <= task.trimStartSeconds
  ) {
    return result(false, message("trimInvalid"));
  }
  if (task.trimEndSeconds - task.trimStartSeconds < minimumContextSeconds) {
    return result(
      false,
      message("contextMinimum", {
        seconds: minimumContextSeconds.toFixed(1),
        frames: task.overlapFrames
      })
    );
  }
  if (![360, 480].includes(task.resolution)) {
    return result(false, message("sulphurResolution"));
  }
  if (!task.unloadBetweenStages) {
    return result(false, message("sulphurUnload"));
  }
  if (generatedFrames > task.maxGeneratedFrames) {
    return result(
      false,
      message("sulphurBudget", {
        generatedFrames,
        maxGeneratedFrames: task.maxGeneratedFrames
      })
    );
  }
  return result(
    true,
    message("sulphurSummary", {
      generatedFrames,
      maxGeneratedFrames: task.maxGeneratedFrames,
      frames: task.overlapFrames
    })
  );
}

export function h3ExtensionFrameBudgetForModel(modelId: string): number {
  return isMiniMaxH3R2vModel(modelId)
    ? H3_MOTION_CONTEXT_MAX_FRAMES
    : modelCatalog.get(modelId)?.definition.capabilities?.maxGeneratedFrames ?? 362;
}

export function extensionContextDuration(
  task: Pick<ExtensionQueueTask, "fps" | "frameInterpolation" | "overlapFrames">
): number {
  return task.overlapFrames /
    (task.fps / frameInterpolationMultiplier(task));
}

const wan14ModelAssets: Record<
  string,
  { high: string; low: string; textEncoder: string; vae: string }
> = {
  wan22_14b_nsfw: {
    high: "wan2.2_i2v_high_noise_14B_fp8_scaled.safetensors",
    low: "wan2.2_i2v_low_noise_14B_fp8_scaled.safetensors",
    textEncoder: "nsfw_wan_umt5-xxl_fp8_scaled.safetensors",
    vae: "wan_2.1_vae.safetensors"
  },
  wan22_remix: {
    high: "wan22RemixT2VI2V_i2vHighV30-Q5_K_M.gguf",
    low: "wan22RemixT2VI2V_i2vLowV30-Q5_K_M.gguf",
    textEncoder: "umt5_xxl_fp8_e4m3fn_scaled.safetensors",
    vae: "wan_2.1_vae.safetensors"
  },
  wan22_smoothmix: {
    high: "smoothMixWan22I2VT2V_i2vHigh-Q5_K_M.gguf",
    low: "smoothMixWan22I2VT2V_i2vLow-Q5_K_M.gguf",
    textEncoder: "umt5_xxl_fp8_e4m3fn_scaled.safetensors",
    vae: "wan_2.1_vae.safetensors"
  },
  wan22_dasiwa: {
    high: "DasiwaWAN22I2V14BSynthseduction_q4High.gguf",
    low: "DasiwaWAN22I2V14BSynthseduction_q4Low.gguf",
    textEncoder: "umt5_xxl_fp8_e4m3fn_scaled.safetensors",
    vae: "wan_2.1_vae.safetensors"
  }
};

const miniMaxH3ModelAssets: Record<string, { diffusionModel: string; textEncoder: string }> = {
  [TEN_EROS_MAX_MODEL_ID]: {
    diffusionModel: TEN_EROS_MAX_CHECKPOINT,
    textEncoder: "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors"
  },
  [FASTH3_OMNI_MODEL_ID]: {
    diffusionModel: "fasth3_omniref_8step_pruned_int8_convrot.safetensors",
    textEncoder: "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors"
  },
  minimax_h3_continuum: {
    diffusionModel: "minimax_h3_fl2va_pruned_int8_convrot.safetensors",
    textEncoder: "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors"
  },
  minimax_h3_fl2va: {
    diffusionModel: "minimax_h3_fl2va_pruned_int8_convrot.safetensors",
    textEncoder: "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors"
  },
  minimax_h3_fl2va_int4: {
    diffusionModel: "minimax_h3_fl2va_pruned_int4_convrot.safetensors",
    textEncoder: "qwen3vl_32b_minimax_h3_int4_convrot.safetensors"
  },
  minimax_h3_fl2va_q3_gguf: {
    diffusionModel: "minimax_h3_fl2va_pruned-Q3_K.gguf",
    textEncoder: "qwen3vl_32b_minimax_h3-Q2_K_M.gguf"
  },
  minimax_h3_fl2va_turbo: {
    diffusionModel: "minimax_h3_fl2va_pruned_int8_convrot.safetensors",
    textEncoder: "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors"
  },
  minimax_h3_ref2va: {
    diffusionModel: "minimax_h3_ref2va_pruned_int8_convrot.safetensors",
    textEncoder: "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors"
  },
  minimax_h3_ref2va_int4: {
    diffusionModel: "minimax_h3_ref2va_pruned_int4_convrot.safetensors",
    textEncoder: "qwen3vl_32b_minimax_h3_int4_convrot.safetensors"
  }
};

export function miniMaxH3ModelAssetNames(
  modelId: string
): { diffusionModel: string; textEncoder: string } | undefined {
  return miniMaxH3ModelAssets[modelId === PI_H3_MODEL_ID ? "minimax_h3_fl2va" : modelId];
}

const sulphurModelAssets = {
  q2_distilled: {
    transformer: "sulphur-2-distilled-Q2_K.gguf",
    distilled: true
  },
  q3_k_m: {
    transformer: "sulphur_dev-Q3_K_M.gguf",
    distilled: false
  },
  q4_k_m: {
    transformer: "sulphur_dev-Q4_K_M.gguf",
    distilled: false
  }
} as const;

export function missingWorkflowNodeTypes(
  source: unknown,
  objectInfo: unknown
): string[] {
  if (!source || typeof source !== "object" || Array.isArray(source)) return [];
  if (!objectInfo || typeof objectInfo !== "object" || Array.isArray(objectInfo)) {
    return [];
  }
  const available = new Set(Object.keys(objectInfo as Record<string, unknown>));
  return [
    ...new Set(
      Object.values(source as Record<string, unknown>)
        .map((node) =>
          node && typeof node === "object" && !Array.isArray(node)
            ? (node as Record<string, unknown>).class_type
            : undefined
        )
        .filter((value): value is string => typeof value === "string")
        .filter((value) => !available.has(value))
    )
  ].sort();
}

const ratios: Record<string, [number, number]> = {
  "16:9": [16, 9],
  "21:9": [21, 9],
  "9:16": [9, 16],
  "1:1": [1, 1],
  "4:3": [4, 3],
  "3:4": [3, 4],
  source: [16, 9]
};

type DimensionTask = Pick<
  GenerationQueueTask | ExtensionQueueTask,
  "ratio" | "sourceWidth" | "sourceHeight"
> & { resolution: Draft["resolution"]; h3ReferenceSlots?: Draft["h3ReferenceSlots"]; inputMode?: Draft["inputMode"] };

function baseGenerationDimensions(task: DimensionTask): [number, number] {
  const [rw, rh] =
    task.ratio === "source" && task.sourceWidth > 0 && task.sourceHeight > 0
      ? [task.sourceWidth, task.sourceHeight]
      : ratios[task.ratio] ?? ratios.source!;
  const shortEdge = Math.max(64, Math.floor(task.resolution / 16) * 16);
  const maxLongEdge = Math.max(
    64,
    Math.floor((task.resolution * 16) / 9 / 16) * 16
  );
  if (rw >= rh) {
    const width = Math.max(
      64,
      Math.round((shortEdge * rw) / rh / 16) * 16
    );
    if (width <= maxLongEdge) return [width, shortEdge];
    return [
      maxLongEdge,
      Math.max(64, Math.round((maxLongEdge * rh) / rw / 16) * 16)
    ];
  }

  const height = Math.max(
    64,
    Math.round((shortEdge * rh) / rw / 16) * 16
  );
  if (height <= maxLongEdge) return [shortEdge, height];
  return [
    Math.max(64, Math.round((maxLongEdge * rw) / rh / 16) * 16),
    maxLongEdge
  ];
}

function legacyVideoDimensions(task: DimensionTask): [number, number] {
  const [rw, rh] =
    task.ratio === "source" && task.sourceWidth > 0 && task.sourceHeight > 0
      ? [task.sourceWidth, task.sourceHeight]
      : ratios[task.ratio] ?? ratios.source!;
  const height = Math.max(64, Math.round(task.resolution / 16) * 16);
  const width = Math.max(64, Math.round((height * rw) / rh / 16) * 16);
  const maxWidth = Math.max(
    64,
    Math.round((task.resolution * 16) / 9 / 16) * 16
  );
  if (width <= maxWidth) return [width, height];
  return [
    maxWidth,
    Math.max(64, Math.round((height * maxWidth) / width / 16) * 16)
  ];
}

function miniMaxH3Dimensions(task: DimensionTask): [number, number] {
  const [rw, rh] =
    task.ratio === "source" && task.sourceWidth > 0 && task.sourceHeight > 0
      ? [task.sourceWidth, task.sourceHeight]
      : ratios[task.ratio] ?? ratios.source!;
  const ratio = rw / rh;
  const width = ratio >= 1 ? task.resolution * ratio : task.resolution;
  const height = ratio >= 1 ? task.resolution : task.resolution / ratio;
  return [
    Math.max(32, Math.round(width / 32) * 32),
    Math.max(32, Math.round(height / 32) * 32)
  ];
}

export function outputDimensions(
  task: DimensionTask & Pick<GenerationQueueTask, "modelId">
): [number, number] {
  if (isMiniMaxH3Model(task.modelId)) {
    const reference = isMiniMaxH3R2vModel(task.modelId) && task.inputMode !== "video"
      ? h3ReferenceImageDimensions(task.h3ReferenceSlots ?? []) : undefined;
    return miniMaxH3Dimensions(reference
      ? { ...task, sourceWidth: reference.width, sourceHeight: reference.height } : task);
  }
  const [width, height] = baseGenerationDimensions(task);
  if (task.modelId !== "hunyuan15_sr") return [width, height];
  return [
    Math.max(64, Math.round((width * 1.5) / 8) * 8),
    Math.max(64, Math.round((height * 1.5) / 8) * 8)
  ];
}

export function extensionOutputDimensions(
  task: ExtensionQueueTask
): [number, number] {
  // Motion Context (Ref2VA) uses the same H3 VAE spatial grid as native
  // I2V/T2V.  Routing it through the legacy video cap can turn a 480p 16:9
  // task into 848×464, which encodes to odd 53×29 spatial latents.  ComfyUI
  // pads the target latent but not reference latents, so that shape is not
  // patchifiable and fails inside SamplerCustomAdvanced. Keep every H3
  // extension variant on the native 32px canvas policy instead.
  if (
    isMiniMaxH3Fl2vaModel(task.modelId) ||
    isMiniMaxH3R2vModel(task.modelId) ||
    isMiniMaxH3ContinuumModel(task.modelId)
  ) {
    return miniMaxH3Dimensions(task);
  }
  return legacyVideoDimensions(task);
}

export function renderWorkflow(
  source: unknown,
  task: GenerationQueueTask | ExtensionQueueTask,
  context: Partial<WorkflowContext> = {}
): unknown {
  const piH3 = task.modelId === PI_H3_MODEL_ID;
  const piH3Steps = task.steps === 2 ? 2 : 4;
  const h3LatentSaveMode = h3LatentSaveModeFor(
    task,
    task.taskType === "extension" && isMiniMaxH3R2vModel(task.modelId)
  );
  const sharedAvOutput = task.h3AvOutputPolicy === "shared";
  const continuumV38 = task.taskType === "extension" &&
    isMiniMaxH3ContinuumModel(task.modelId) &&
    isMiniMaxH3ContinuumV38Workflow(task.workflowPath);
  const continuumManaged = task.taskType === "extension" &&
    isMiniMaxH3ContinuumModel(task.modelId) &&
    isMiniMaxH3ContinuumManagedWorkflow(task.workflowPath);
  const continuumSampledFrames = continuumV38
    ? continuumV38SampledFrameCountForSeconds(task.duration)
    : continuumSampledFrameCountForSeconds(task.duration);
  const [width, height] = task.taskType === "extension"
    ? extensionOutputDimensions(task)
    : outputDimensions(task);
  const [baseWidth, baseHeight] = task.taskType === "extension"
    ? extensionOutputDimensions(task)
    : baseGenerationDimensions(task);
  const outputWidth = context.width ?? width;
  const outputHeight = context.height ?? height;
  const fps = context.fps ?? task.fps ?? 8;
  const modelAssets = wan14ModelAssets[task.modelId];
  const h3Assets = miniMaxH3ModelAssetNames(task.modelId);
  const sulphurAssets = sulphurModelAssets[
    task.modelProfile ?? "q3_k_m"
  ];
  const interpolationMultiplier = isMiniMaxH3Model(task.modelId)
    ? 1
    : frameInterpolationMultiplier(task);
  const tokens: Record<string, string | number | boolean> = {
    PROMPT: videoPromptForLoras(
      continuumManaged
        ? continuumTimelinePromptForTask(
            task as ExtensionQueueTask,
            task.h3ContinuumSequence?.chunkSeconds ?? task.duration,
            context.locale
          )
        : task.taskType === "generation" && task.h3TimedGuides?.length && !isMiniMaxH3R2vModel(task.modelId)
          ? h3GuideSamplingPrompt(task.prompt, task.h3TimedGuides)
          : task.prompt,
      task.videoLoras
    ),
    NEGATIVE_PROMPT: "",
    SEED: task.seed,
    INPUT_IMAGE: context.inputImage ?? "",
    END_IMAGE: context.endImage ?? "",
    SOURCE_VIDEO: context.sourceVideo ?? "",
    H3_CONTEXT_LATENT_PATH: context.h3ContextLatentPath ?? "",
    H3_CONTEXT_SAVE_PREFIX: !sharedAvOutput && h3LatentSaveModeSavesMotionContext(h3LatentSaveMode)
      ? context.h3ContextSavePrefix ?? h3MotionContextSavePrefixForTask(task.id)
      : "",
    H3_AV_ARTIFACT_FILENAME: context.h3AvArtifactFilename ?? `h3-native-av/h3av_${task.id}`,
    H3_AV_INPUT_ARTIFACT: context.h3AvInputArtifact ?? "",
    H3_BOUNDARY_FRAME: context.h3ContinuumBoundaryFrame ?? "",
    H3_AV_SOURCE_FRAME_INDEX: context.h3AvSourceFrameIndex ?? (
      continuumV38 && !continuumManaged
        ? Math.max(0, ((task.taskType === "extension"
          ? task.h3ContinuumArtifact?.frameCount
          : undefined) ?? continuumSampledFrames) - 1)
        : 0
    ),
    H3_AV_SOURCE_WIDTH: context.h3AvSourceWidth ?? outputWidth,
    H3_AV_SOURCE_HEIGHT: context.h3AvSourceHeight ?? outputHeight,
    H3_AV_SCALE_BY: context.h3AvScaleBy ?? 2,
    H3_LEARNED_UPSCALER_MODEL: context.h3LearnedUpscalerModel ?? "",
    H3_REF_IMAGE_0: context.h3ReferenceImages?.[0] ?? "",
    H3_REF_IMAGE_1: context.h3ReferenceImages?.[1] ?? "",
    H3_REF_IMAGE_2: context.h3ReferenceImages?.[2] ?? "",
    H3_REF_IMAGE_3: context.h3ReferenceImages?.[3] ?? "",
    H3_REF_IMAGE_4: context.h3ReferenceImages?.[4] ?? "",
    H3_REF_IMAGE_5: context.h3ReferenceImages?.[5] ?? "",
    H3_REF_IMAGE_6: context.h3ReferenceImages?.[6] ?? "",
    H3_REF_IMAGE_7: context.h3ReferenceImages?.[7] ?? "",
    H3_REF_IMAGE_8: context.h3ReferenceImages?.[8] ?? "",
    H3_REF_VIDEO_0: context.h3ReferenceVideos?.[0] ?? "",
    H3_REF_VIDEO_1: context.h3ReferenceVideos?.[1] ?? "",
    H3_REF_VIDEO_2: context.h3ReferenceVideos?.[2] ?? "",
    TRIM_START: task.taskType === "extension" ? task.trimStartSeconds : 0,
    TRIM_END: task.taskType === "extension" ? task.trimEndSeconds : 0,
    EXTENSION_FRAMES: task.taskType === "extension"
      ? isMiniMaxH3ContinuumModel(task.modelId)
        ? continuumSampledFrames
        : generationFrameCountForTask(task)
      : 0,
    H3_CONTINUUM_CHUNKS: continuumManaged
      ? task.h3ContinuumTargetChunks ?? task.h3ContinuumSequence?.targetChunks ?? 1
      : continuumV38 ? 1 : 0,
    H3_CONTINUUM_CHUNK_SECONDS: continuumManaged
      ? task.h3ContinuumSequence?.chunkSeconds ?? task.duration
      : continuumV38 ? task.duration : 0,
    H3_CONTINUUM_RUN_NAME: continuumManaged
      ? task.h3ContinuumSequence?.runName ?? `lvs-${task.id}`
      : "",
    H3_CONTINUUM_PROJECT_ID: continuumManaged
      ? task.h3ContinuumSequence?.projectId ?? "local-video-studio"
      : "",
    H3_CONTINUUM_REVIEW_ACTION: continuumManaged
      ? task.h3ContinuumReviewAction ?? "Continue / Next"
      : "",
    H3_CONTINUUM_REROLL_FROM: continuumManaged
      ? task.h3ContinuumRerollFromChunk ?? 0
      : 0,
    H3_CONTINUUM_TAKE_GROUP: continuumManaged
      ? task.h3ContinuumTakeGroup ?? 0
      : 0,
    H3_CONTINUUM_TAKE_REVISION_ID: continuumManaged
      ? task.h3ContinuumTakeRevisionId ?? ""
      : "",
    H3_CONTINUUM_TAKE_ACTION: continuumManaged
      ? task.h3ContinuumTakeAction ?? "Automatic"
      : "",
    H3_SPECTRUM_MODE: task.spectrumMode ?? "off",
    H3_SPECTRUM_MODEL_AWARE_MODE: task.spectrumModelAwareMode ?? "off",
    OVERLAP_FRAMES: task.taskType === "extension" ? task.overlapFrames : 0,
    UNLOAD_BETWEEN_STAGES: task.taskType === "extension"
      ? task.unloadBetweenStages
      : true,
    WIDTH: outputWidth,
    HEIGHT: outputHeight,
    BASE_WIDTH: baseWidth,
    BASE_HEIGHT: baseHeight,
    DURATION: task.duration,
    FPS: fps,
    SOURCE_FPS: fps / interpolationMultiplier,
    FRAMES: context.frames ?? (
      isMiniMaxH3Model(task.modelId)
        ? h3TemporalPlanForTask(task).graphFrames
        : generationFrameCountForTask(task)
    ),
    OUTPUT_FRAMES: outputFrameCountForTask(task),
    OUTPUT_FILENAME: task.outputFilename.replace(/\.mp4$/i, ""),
    H3_DIFFUSION_MODEL: h3Assets?.diffusionModel ?? "",
    H3_TEXT_ENCODER: h3Assets?.textEncoder ?? "",
    PI_H3_STEPS: piH3Steps,
    PI_H3_ADAPTER: PI_H3_ADAPTERS[piH3Steps],
    PI_H3_MAX_RAW_T: piH3MaxRawTime(piH3Steps),
    H3_VIDEO_VAE: isMiniMaxH3Model(task.modelId)
      ? h3VideoVaeFilename(task.h3VideoVaeMode ?? "fp16")
      : "",
    H3_TURBO_LORA: task.videoLoras?.find((lora) =>
      isH3TurboLoraId(lora.id) && videoLoraCompatibleWithModel(lora, task.modelId)
    )?.filename || videoLoraFilename(task.videoLoras, H3_TURBO_LORA_ID) ||
      (isMiniMaxH3TurboModel(task.modelId) ? H3_TURBO_LORA_FILENAME : ""),
    HIGH_MODEL: modelAssets?.high ?? "",
    LOW_MODEL: modelAssets?.low ?? "",
    TEXT_ENCODER: modelAssets?.textEncoder ?? "",
    VAE_MODEL: modelAssets?.vae ?? "",
    HALF_WIDTH: Math.max(16, Math.round(outputWidth / 2 / 16) * 16),
    HALF_HEIGHT: Math.max(16, Math.round(outputHeight / 2 / 16) * 16),
    SULPHUR_GGUF: sulphurAssets.transformer,
    LTX_TEXT_ENCODER: "gemma_3_12B_it_fp4_mixed.safetensors",
    LTX_TEXT_CONNECTOR: "ltx-2-3-22b-text_encoder.safetensors",
    LTX_VIDEO_VAE: "ltx-2-3-22b-VAE.safetensors",
    LTX_AUDIO_VAE: "ltx-2-3-22b-audio_vae.safetensors",
    LTX_DISTILL_LORA:
      "ltx-2.3-22b-distilled-lora-1.1_fro90_ceil72_condsafe.safetensors",
    LTX_UPSCALER: "ltx-2-spatial-upscaler-x2-1.0.safetensors"
  };

  const visit = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(visit);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([key, child]) => [
          key,
          visit(child)
        ])
      );
    }
    if (typeof value !== "string") return value;
    const exact = value.match(/^\{\{([A-Z0-9_]+)\}\}$/);
    if (exact?.[1] && exact[1] in tokens) return tokens[exact[1]];
    return value.replace(/\{\{([A-Z0-9_]+)\}\}/g, (match, key: string) =>
      key in tokens ? String(tokens[key]) : match
    );
  };

  const rendered = visit(source);
  if (
    !rendered ||
    typeof rendered !== "object" ||
    Array.isArray(rendered)
  ) {
    return rendered;
  }

  const workflow = rendered as Record<
    string,
    { class_type?: string; inputs?: Record<string, unknown> }
  >;
  if (!piH3 && isMiniMaxH3Model(task.modelId)) {
    const outputNodeTypes = new Set<string>();
    if (!h3LatentSaveModeSavesJointAv(h3LatentSaveMode)) {
      outputNodeTypes.add("LocalVideoStudioH3SaveJointAV");
    }
    if (sharedAvOutput || !h3LatentSaveModeSavesMotionContext(h3LatentSaveMode)) {
      outputNodeTypes.add("MiniMaxH3MotionContextSaveLatent");
    }
    if (outputNodeTypes.size) {
      for (const [nodeId, node] of Object.entries(workflow)) {
        if (node.class_type && outputNodeTypes.has(node.class_type)) delete workflow[nodeId];
      }
    }
  }
  applyVideoLoraStack(workflow, task, context.locale);
  if (isMiniMaxH3Model(task.modelId)) {
    const steps = normalizeH3Steps(task.steps, task.modelId, task.videoLoras);
    for (const node of Object.values(workflow)) {
      if (node.class_type !== "BasicScheduler" || !node.inputs) continue;
      node.inputs.steps = steps;
    }
  }
  if (
    isMiniMaxH3Model(task.modelId) &&
    task.attentionMode === "sage-triton"
  ) {
    for (const node of Object.values(workflow)) {
      if (node.class_type !== "PathchSageAttentionKJ" || !node.inputs) continue;
      node.inputs.sage_attention = "sageattn_qk_int8_pv_fp16_triton";
      node.inputs.allow_compile = false;
    }
  }
  if (
    isMiniMaxH3Model(task.modelId) &&
    task.attentionMode === "pytorch"
  ) {
    const sageNodeIds = new Set(
      Object.entries(workflow)
        .filter(([, node]) => node.class_type === "PathchSageAttentionKJ")
        .map(([id]) => id)
    );
    for (const sageNodeId of sageNodeIds) {
      const upstreamModel = workflow[sageNodeId]?.inputs?.model;
      if (!Array.isArray(upstreamModel)) continue;
      for (const node of Object.values(workflow)) {
        if (!node.inputs) continue;
        for (const [name, input] of Object.entries(node.inputs)) {
          if (Array.isArray(input) && input[0] === sageNodeId) {
            node.inputs[name] = upstreamModel;
          }
        }
      }
      delete workflow[sageNodeId];
    }
  }
  const usesUpgradedH3ExecutionPolicy = isH3VsaCheckpoint(task.modelId) || task.h3ExecutionPolicy !== undefined ||
    task.h3SparseAttentionMode !== undefined ||
    task.h3RuntimeMode !== undefined ||
    task.h3ComfyCompilerMode !== undefined;
  if (!piH3 && !usesUpgradedH3ExecutionPolicy) {
    // Persisted pre-upgrade tasks remain renderable through the withdrawn
    // compatibility reader. Newly created tasks always carry the explicit
    // execution-policy snapshot and use native ComfyUI 0.35 nodes below.
    applyMiniMaxH3SlaAttention(workflow, task, context.locale);
  }
  if (!piH3 && isMiniMaxH3Model(task.modelId)) {
    const inputMode = task.taskType === "extension" ? "video" : "image";
    const spectrumEnabled = shouldApplySpectrum({
      modelId: task.modelId,
      inputMode,
      spectrumMode: task.spectrumMode,
      videoLoras: task.videoLoras
    });
    if (usesUpgradedH3ExecutionPolicy) {
      normalizeMiniMaxH3ModelPatchChain(workflow, {
        modelId: task.modelId,
        inputMode,
        attentionMode: task.attentionMode,
        sparseAttentionMode: task.h3SparseAttentionMode,
        runtimeMode: task.h3RuntimeMode,
        comfyCompilerMode: task.h3ComfyCompilerMode,
        videoLoras: task.videoLoras,
        spectrumEnabled,
        spectrumModelAwareMode: task.spectrumModelAwareMode ?? "off",
        previewEnabled: Boolean(context.h3PreviewTinyVae),
        tinyVae: context.h3PreviewTinyVae ?? "",
        locale: context.locale
      });
    } else {
      normalizeLegacyMiniMaxH3ModelPatchChain(workflow, {
        modelId: task.modelId,
        inputMode,
        attentionMode: task.attentionMode,
        videoLoras: task.videoLoras,
        // H3 Memory was withdrawn. Keep the legacy reader/rendering path for
        // old task snapshots, but never re-inject its retired nodes.
        memoryMode: "off",
        spectrumEnabled,
        spectrumModelAwareMode: task.spectrumModelAwareMode ?? "off",
        previewEnabled: Boolean(context.h3PreviewTinyVae),
        tinyVae: context.h3PreviewTinyVae ?? "",
        locale: context.locale
      });
    }
  }
  if (isH3VsaCheckpoint(task.modelId) || (isMiniMaxH3Model(task.modelId) && task.videoLoras?.some((lora) =>
    isH3PddLoraId(lora.id) && videoLoraCompatibleWithModel(lora, task.modelId)
  ))) {
    if (!workflowSupportsH3PddSampling(workflow, { modelId: task.modelId })) {
      throw new Error(workflowMessage("pddWorkflowRequired", {}, context.locale));
    }
  }
  applyMiniMaxH3PddSampling(workflow, task);
  applyMiniMaxH3Ref2vTurboSampling(workflow, task);
  const emptyReferenceNodeIds = new Set(
    Object.entries(workflow)
      .filter(([, node]) =>
        (node.class_type === "LoadImage" && node.inputs?.image === "") ||
        (node.class_type === "VHS_LoadVideoFFmpeg" && node.inputs?.video === "") ||
        (node.class_type === "MiniMaxH3MotionContextLoadLatent" &&
          node.inputs?.latent_path === "")
      )
      .map(([id]) => id)
  );
  for (const nodeId of emptyReferenceNodeIds) delete workflow[nodeId];
  if (emptyReferenceNodeIds.size) {
    for (const node of Object.values(workflow)) {
      if (!node.inputs) continue;
      for (const [inputName, input] of Object.entries(node.inputs)) {
        if (
          Array.isArray(input) &&
          typeof input[0] === "string" &&
          emptyReferenceNodeIds.has(input[0])
        ) {
          delete node.inputs[inputName];
        }
      }
    }
  }
  if (piH3) return workflow;
  const h3HeavyDecode =
    isMiniMaxH3Model(task.modelId) &&
    (
      (task.taskType === "extension" && isMiniMaxH3ContinuumModel(task.modelId)
        ? continuumSampledFrames
        : generationFrameCountForTask(task)) > 124 ||
      outputWidth * outputHeight > 960 * 544
    );
  const availableVramBytes = context.vramAvailableBytes ?? context.vramTotalBytes ?? 0;
  const highVramDecode =
    availableVramBytes >= 20 * 1024 ** 3 && !h3HeavyDecode;
  const tiledDecodeInputs = highVramDecode
    ? {
        // Keep spatial tiling, but make the temporal tile larger than every
        // supported clip so the VAE sees the whole sequence at once.
        tile_size: 512,
        overlap: 64,
        temporal_size: 4096,
        temporal_overlap: 16
      }
    : {
        tile_size: 256,
        overlap: 64,
        temporal_size: 64,
        temporal_overlap: 16
      };
  let nextNodeId =
    Math.max(
      0,
      ...Object.keys(workflow).map((id) => Number.parseInt(id, 10) || 0)
    ) + 1;
  const isUnloadConnection = (value: unknown): boolean => {
    if (!Array.isArray(value) || typeof value[0] !== "string") return false;
    const upstream = workflow[value[0]];
    return (
      upstream?.class_type === "VRAM_Debug" &&
      upstream.inputs?.unload_all_models === true
    );
  };

  for (const node of Object.values(workflow)) {
    if (!node.inputs || !node.class_type?.includes("VAEDecode")) continue;
    let latentInputKey: "samples" | "latents";
    if (node.class_type === "LTXVSpatioTemporalTiledVAEDecode") {
      Object.assign(node.inputs, {
        // This node counts latent frames. 1000 therefore disables temporal
        // splitting for our bounded generation/extension clips.
        temporal_tile_length: highVramDecode ? 1000 : 32,
        temporal_overlap: 4
      });
      latentInputKey = "latents";
    } else if (
      node.class_type === "VAEDecode" ||
      node.class_type === "VAEDecodeTiled"
    ) {
      if (!isMiniMaxH3Model(task.modelId)) {
        if (node.class_type === "VAEDecode") {
          node.class_type = "VAEDecodeTiled";
        }
        Object.assign(node.inputs, tiledDecodeInputs);
      }
      latentInputKey = "samples";
    } else {
      continue;
    }
    const samples = node.inputs[latentInputKey];
    if (!Array.isArray(samples) || isUnloadConnection(samples)) continue;
    const unloadId = String(nextNodeId++);
    workflow[unloadId] = {
      class_type: "VRAM_Debug",
      inputs: {
        empty_cache: true,
        gc_collect: true,
        unload_all_models: true,
        any_input: samples
      }
    };
    node.inputs[latentInputKey] = [unloadId, 0];
  }

  for (const node of Object.values(workflow)) {
    if (node.class_type !== "CreateVideo" || !node.inputs) continue;
    let decodedImages = node.inputs.images;
    if (!Array.isArray(decodedImages)) continue;
    if (!isUnloadConnection(decodedImages)) {
      const unloadId = String(nextNodeId++);
      workflow[unloadId] = {
        class_type: "VRAM_Debug",
        inputs: {
          empty_cache: true,
          gc_collect: true,
          unload_all_models: true,
          image_pass: decodedImages
        }
      };
      decodedImages = [unloadId, 1];
      node.inputs.images = decodedImages;
    }
    if (interpolationMultiplier === 1) continue;
    const interpolated = appendRifeFrames(workflow, decodedImages, interpolationMultiplier);
    nextNodeId = Math.max(nextNodeId, ...Object.keys(workflow).map(id => Number(id) + 1 || 0));
    const trimId = String(nextNodeId++);
    workflow[trimId] = {
      class_type: "ImageFromBatch",
      inputs: {
        image: interpolated,
        batch_index: 0,
        length: task.taskType === "extension"
          ? task.overlapFrames * interpolationMultiplier +
            outputFrameCountForTask(task)
          : outputFrameCountForTask(task)
      }
    };
    node.inputs.images = [trimId, 0];
  }
  if (task.taskType === "generation" && task.h3TimedGuides?.length) {
    const guides = resolveH3TimedGuides(task.h3TimedGuides, task.duration, context.frames);
    if (isMiniMaxH3R2vModel(task.modelId)) {
      attachH3TimedGuides(workflow, guides, true);
    } else if (context.h3TimedGuideFiles) attachH3TimedGuides(workflow, guides.map(guide => {
      const filename = context.h3TimedGuideFiles?.[guide.picture];
      if (!filename) throw new Error(`Missing upload for Picture ${guide.picture}.`);
      return { filename, frame: guide.frame };
    }));
  }
  return workflow;
}

export function validateApiWorkflow(
  source: unknown,
  locale: UiLocale = "zh-CN"
): WorkflowValidation {
  const message = (
    key: Parameters<typeof workflowMessage>[0],
    params: Record<string, string | number> = {}
  ) => workflowMessage(key, params, locale);
  const errors: string[] = [];
  const warnings: string[] = [];
  const placeholders = new Set<string>();
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    return {
      valid: false,
      errors: [message("apiRootInvalid")],
      warnings,
      placeholders: [],
      nodeCount: 0
    };
  }

  const entries = Object.entries(source as Record<string, unknown>);
  if (Array.isArray((source as Record<string, unknown>).nodes)) {
    errors.push(message("uiWorkflowDetected"));
  }
  if (entries.length === 0) errors.push(message("workflowEmpty"));
  for (const [nodeId, value] of entries) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      errors.push(message("nodeNotObject", { nodeId }));
      continue;
    }
    const node = value as Record<string, unknown>;
    if (typeof node.class_type !== "string" || !node.class_type) {
      errors.push(message("nodeClassMissing", { nodeId }));
    }
    if (!node.inputs || typeof node.inputs !== "object" || Array.isArray(node.inputs)) {
      errors.push(message("nodeInputsMissing", { nodeId }));
    }
  }

  const serialized = JSON.stringify(source);
  for (const match of serialized.matchAll(/\{\{([A-Z0-9_]+)\}\}/g)) {
    if (match[1]) placeholders.add(match[1]);
  }
  if (!placeholders.has("PROMPT")) {
    errors.push(message("promptPlaceholderMissing"));
  }
  const hasH3ReferenceImage = [...placeholders].some((token) =>
    /^H3_REF_IMAGE_\d+$/u.test(token)
  );
  const hasH3ReferenceVideo = [...placeholders].some((token) =>
    /^H3_REF_VIDEO_\d+$/u.test(token)
  );
  const hasH3ArtifactInput = placeholders.has("H3_AV_INPUT_ARTIFACT");
  const hasH3BoundaryFrame = placeholders.has("H3_BOUNDARY_FRAME");
  const hasTextOnlyH3Conditioning = entries.some(([, value]) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const node = value as Record<string, unknown>;
    if (node.class_type !== "MiniMaxH3ImageToVideo") return false;
    const inputs = node.inputs;
    return inputs !== null && typeof inputs === "object" && !Array.isArray(inputs) &&
      !("first_frame" in inputs) && !("last_frame" in inputs);
  });
  if (!placeholders.has("INPUT_IMAGE") && !placeholders.has("SOURCE_VIDEO") && !hasH3ReferenceImage && !hasH3ReferenceVideo && !hasTextOnlyH3Conditioning && !hasH3ArtifactInput && !hasH3BoundaryFrame) {
    errors.push(message("mediaPlaceholderMissing"));
  }
  if (!placeholders.has("SEED")) warnings.push(message("seedPlaceholderMissing"));
  if (!placeholders.has("OUTPUT_FILENAME")) {
    warnings.push(message("filenamePlaceholderMissing"));
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    placeholders: [...placeholders].sort(),
    nodeCount: entries.length
  };
}
