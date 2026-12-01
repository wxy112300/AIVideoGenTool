import { isContinuumIdentity, type ContinuumGroupRequest } from "./group-checkpoint.js";
import { applyMiniMaxH3Spectrum, applyVideoLoraStack, applyMiniMaxH3PddSampling, applyMiniMaxH3Ref2vTurboSampling, validateApiWorkflow } from "../workflow.js";
import { normalizeMiniMaxH3ModelPatchChain } from "../h3-model-patch-workflow.js";
import { appendContinuumDelivery, type ContinuumDelivery } from "./delivery.js";
import { assertContinuumReferenceRouting, type ContinuumReferenceRouting } from "./reference-routing.js";
import { PI_H3_CONTINUUM_ADAPTERS, PI_H3_MODEL_ID } from "../catalog/models/minimax_h3_pi/definition.js";
import { PI_H3_SAMPLER, PI_H3_SCHEDULER, piH3MaxRawTime } from "../pi-h3.js";
import { videoLoraCompatibleWithDraft, videoLoraMaxStrength, videoLoraMinStrength } from "../video-loras.js";
import { FASTH3_OMNI_MODEL_ID } from "../catalog/models/minimax_h3_omni/definition.js";
import { TEN_EROS_MAX_MODEL_ID } from "../catalog/models/ten_eros_max/definition.js";
import type { H3SpectrumMode, H3AttentionMode, H3SparseAttentionMode, H3RuntimeMode, H3ComfyCompilerMode, VideoLoraSelection, H3SpectrumModelAwareMode } from "../../types.js";

type ContinuumReferenceModel = "minimax_h3_ref2va" | "minimax_h3_ref2va_int4" | typeof FASTH3_OMNI_MODEL_ID | typeof TEN_EROS_MAX_MODEL_ID;
type ContinuumFl2vaModel = "minimax_h3_fl2va" | "minimax_h3_fl2va_int4" | "minimax_h3_fl2va_q3_gguf" | typeof PI_H3_MODEL_ID;

export function isContinuumFl2vaModel(modelId: string): modelId is ContinuumFl2vaModel {
  return modelId === "minimax_h3_fl2va" || modelId === "minimax_h3_fl2va_int4" || modelId === "minimax_h3_fl2va_q3_gguf" || modelId === PI_H3_MODEL_ID;
}

export function isContinuumReferenceModel(modelId: string): modelId is ContinuumReferenceModel {
  return modelId === "minimax_h3_ref2va" || modelId === "minimax_h3_ref2va_int4" || modelId === FASTH3_OMNI_MODEL_ID || modelId === TEN_EROS_MAX_MODEL_ID;
}

/** Optional for old Runs: absent retains the original adapter graph exactly. */
export interface ContinuumH3Options {
  modelId: ContinuumFl2vaModel | ContinuumReferenceModel;
  videoLoras: VideoLoraSelection[];
  sparseAttentionMode: H3SparseAttentionMode;
  runtimeMode: H3RuntimeMode;
  comfyCompilerMode: H3ComfyCompilerMode;
  spectrumModelAwareMode: H3SpectrumModelAwareMode;
}

export interface ContinuumGroupProfile {
  /** Absent on saved executions retains the original per-group Review route. */
  executionMode?: "full_run";
  diffusionModel: string;
  textEncoder: string;
  videoVae: string;
  width: number;
  height: number;
  seed: number;
  steps: number;
  sampler: string;
  scheduler: string;
  chunkSeconds: number;
  prompts: string[];
  /** Stable uploaded input retained for every group of the Run. */
  firstImage?: string;
  lastImage?: string;
  referenceImages?: string[];
  /** Optional V3.9 per-chunk routing; absent keeps V3.8 all-chunks reference wiring. */
  referenceRouting?: ContinuumReferenceRouting;
  /** Uploaded images anchored to the final assembled 24fps timeline. */
  timedGuides?: { picture: number; filename: string; absoluteFrame: number }[];
  attention: "sage" | "sage-triton" | "comfy-kitchen" | "sdpa";
  h3?: ContinuumH3Options;
  /** Output-only processing, excluded from the sampling Run identity. */
  delivery?: ContinuumDelivery;
  /** Absent on older frozen runs means off; never read live settings on resume. */
  spectrumMode?: H3SpectrumMode;
  lora?: { filename: string; strength: number };
}

export type ContinuumApiGraph = Record<string, { class_type: string; inputs: Record<string, unknown> }>;

export function assertContinuumGroupProfile(profile: ContinuumGroupProfile, plannedChunks: number): void {
  if (profile.prompts.length !== plannedChunks || profile.prompts.some(p => !p.trim()) ||
      !Number.isFinite(profile.chunkSeconds) || profile.chunkSeconds < 4 || profile.chunkSeconds > 15 ||
      ![profile.width, profile.height].every(v => Number.isInteger(v) && v >= 32 && v <= 16384 && v % 16 === 0) ||
      !Number.isSafeInteger(profile.seed) || profile.seed < 0 || !Number.isInteger(profile.steps) || profile.steps < 1 || profile.steps > 100 ||
      ![profile.diffusionModel, profile.textEncoder, profile.videoVae, profile.sampler, profile.scheduler].every(v => v.trim()) ||
      !["sage", "sage-triton", "comfy-kitchen", "sdpa"].includes(profile.attention) ||
      (profile.spectrumMode !== undefined && !["off", "balanced"].includes(profile.spectrumMode)) ||
      (profile.executionMode !== undefined && profile.executionMode !== "full_run") ||
      (profile.delivery !== undefined && !["off", "rife2x", "rife4x"].includes(profile.delivery.frameInterpolation)) ||
      (profile.lora && (!profile.lora.filename.trim() || !Number.isFinite(profile.lora.strength) || profile.lora.strength < 0 || profile.lora.strength > 2))) {
    throw new Error("Continuum group frozen execution profile invalid");
  }
  if (profile.h3) {
    const h = profile.h3;
    if ((!isContinuumFl2vaModel(h.modelId) && !isContinuumReferenceModel(h.modelId)) || !Array.isArray(h.videoLoras) ||
        h.videoLoras.some(l => !l || !l.id?.trim() || !l.filename?.trim() || !Number.isFinite(l.strength) || l.strength < videoLoraMinStrength(l.id) || l.strength > videoLoraMaxStrength(l.id)) ||
        !["off", "auto", "sol-attn", "native-sla", "vsa"].includes(h.sparseAttentionMode) ||
        !["compatibility", "native"].includes(h.runtimeMode) || !["auto", "disabled"].includes(h.comfyCompilerMode) ||
        !["off", "schedule", "schedule_confidence", "full"].includes(h.spectrumModelAwareMode) || profile.lora) throw new Error("Invalid frozen H3 options");
    if (h.modelId === PI_H3_MODEL_ID && ((profile.steps !== 2 && profile.steps !== 4) ||
        profile.sampler !== PI_H3_SAMPLER || profile.scheduler !== PI_H3_SCHEDULER || profile.attention !== "sdpa" ||
        (profile.spectrumMode ?? "off") !== "off" || h.sparseAttentionMode !== "off" ||
        h.videoLoras.some(lora => !videoLoraCompatibleWithDraft(lora, h.modelId, "image")))) {
      throw new Error("Invalid frozen Pi-H3 Continuum sampling profile");
    }
  }
  const referenceModel = Boolean(profile.h3 && isContinuumReferenceModel(profile.h3.modelId));
  if ((referenceModel && (profile.firstImage || profile.lastImage)) ||
      (profile.referenceImages !== undefined && (!referenceModel || !Array.isArray(profile.referenceImages) ||
        profile.referenceImages.length > 12 || profile.referenceImages.filter(Boolean).length > 9 ||
        profile.referenceImages.some(filename => typeof filename !== "string" || filename && !filename.trim()))) ||
      (profile.lastImage !== undefined && (!profile.lastImage.trim() || profile.timedGuides))) {
    throw new Error("Invalid frozen Continuum reference images or tail frame");
  }
  if (profile.referenceRouting !== undefined) {
    if (!referenceModel || !profile.referenceImages?.length) {
      throw new Error("Continuum V3.9 reference routing requires a reference model with reference images");
    }
    assertContinuumReferenceRouting(profile.referenceRouting, profile.referenceImages, plannedChunks);
  }
  const lastFrame = Math.round(plannedChunks * profile.chunkSeconds * 24) - 1;
  if (profile.timedGuides !== undefined && (!Array.isArray(profile.timedGuides) || !profile.timedGuides.length ||
      profile.timedGuides.some((guide, index, guides) => !guide?.filename?.trim() ||
        !Number.isSafeInteger(guide.picture) || guide.picture < 1 ||
        (referenceModel && profile.referenceImages?.[guide.picture - 1] !== guide.filename) ||
        !Number.isInteger(guide.absoluteFrame) || guide.absoluteFrame < 0 || guide.absoluteFrame > lastFrame ||
        (index > 0 && guide.absoluteFrame <= guides[index - 1]!.absoluteFrame)) ||
      new Set(profile.timedGuides.map(guide => guide.picture)).size !== profile.timedGuides.length)) {
    throw new Error("Invalid Continuum output-timeline keyframes");
  }
}

export function continuumAttentionMode(profile: ContinuumGroupProfile): H3AttentionMode {
  return profile.attention === "sdpa" ? "pytorch" : profile.attention;
}

export function continuumProfileLoras(profile: ContinuumGroupProfile): VideoLoraSelection[] {
  return structuredClone(profile.h3?.videoLoras ?? (profile.lora ? [{ id: "continuum-legacy-lora", name: profile.lora.filename,
    ...profile.lora, modelFamily: "minimax-h3", compatibleModelIds: [], compatibleInputModes: ["image", "video"],
    purpose: "style" as const }] : []));
}

export function continuumRuntimeSettings(profile: ContinuumGroupProfile) {
  return { h3AttentionMode: continuumAttentionMode(profile), h3SparseAttentionMode: profile.h3?.sparseAttentionMode ?? "off" as const,
    h3RuntimeMode: profile.h3?.runtimeMode ?? "compatibility" as const, h3ComfyCompilerMode: profile.h3?.comfyCompilerMode ?? "disabled" as const };
}

/** Derive an internal new-Run/next-group graph from the existing V38 template. */
export function compileContinuumGroupWorkflow(template: unknown, request: ContinuumGroupRequest, profile: ContinuumGroupProfile, outputFilename?: string): ContinuumApiGraph {
  const validation = validateApiWorkflow(template);
  if (!validation.valid) throw new Error(`Continuum group template invalid: ${validation.errors.join("; ")}`);
  const identifier = isContinuumIdentity;
  if (![request.execution_id, request.step_id, request.attempt_id, request.project_id, request.run_name].every(identifier) ||
      !Number.isInteger(request.planned_chunks) || request.planned_chunks < 1 || request.planned_chunks > 16 ||
      !Number.isInteger(request.expected_prefix_chunks) || request.expected_prefix_chunks < 0 || request.expected_prefix_chunks >= request.planned_chunks ||
      (request.expected_prefix_chunks ? !identifier(request.expected_parent_revision_id) : request.expected_parent_revision_id !== "")) {
    throw new Error("Continuum group request has invalid Run/prefix identity");
  }
  assertContinuumGroupProfile(profile, request.planned_chunks);
  if ((request.execution_mode === "full_run") !== (profile.executionMode === "full_run") ||
      (request.execution_mode === "full_run" && request.expected_prefix_chunks !== 0)) throw new Error("Full Run requires a new complete sequence request");
  const tokens: Record<string, unknown> = {
    H3_DIFFUSION_MODEL: profile.diffusionModel, H3_TEXT_ENCODER: profile.textEncoder, H3_VIDEO_VAE: profile.videoVae,
    H3_BOUNDARY_FRAME: profile.firstImage || "", WIDTH: profile.width, HEIGHT: profile.height, SEED: profile.seed,
    PROMPT: JSON.stringify(profile.prompts), H3_CONTINUUM_CHUNKS: request.planned_chunks,
    H3_CONTINUUM_CHUNK_SECONDS: profile.chunkSeconds, H3_CONTINUUM_RUN_NAME: request.run_name,
    H3_CONTINUUM_PROJECT_ID: request.project_id, H3_CONTINUUM_REVIEW_ACTION: "Continue / Next",
    H3_CONTINUUM_REROLL_FROM: 0, H3_CONTINUUM_TAKE_ACTION: "Automatic", H3_CONTINUUM_TAKE_GROUP: 0,
    H3_CONTINUUM_TAKE_REVISION_ID: "", H3_SPECTRUM_MODE: profile.spectrumMode ?? "off", H3_SPECTRUM_MODEL_AWARE_MODE: "off",
    OUTPUT_FILENAME: outputFilename && /^[\w.-]+\.mp4$/iu.test(outputFilename)
      ? (request.execution_mode === "full_run" ? "" : `long-video/${request.execution_id}/${request.step_id}-${request.attempt_id}/`) + outputFilename.replace(/\.mp4$/iu, "")
      : `long-video/${request.execution_id}/${request.step_id}-${request.attempt_id}`
  };
  const replace = (value: unknown): unknown => {
    if (typeof value === "string") {
      const token = /^\{\{([A-Z0-9_]+)\}\}$/u.exec(value)?.[1];
      if (!token) return value;
      if (!(token in tokens)) throw new Error(`Unknown Continuum template token ${token}`);
      return tokens[token];
    }
    if (Array.isArray(value)) return value.map(replace);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replace(item)]));
    return value;
  };
  const graph = replace(template) as ContinuumApiGraph;
  if (graph?.["12"]?.class_type !== "H3ContinuumSamplerV38" || graph?.["24"]?.class_type !== "LocalVideoStudioH3ContinuumManagedReceipt") {
    throw new Error("Continuum group compiler requires the bundled managed V38 template");
  }
  const sampler = graph["6"], scheduler = graph["7"], attention = graph["5"];
  if (!sampler || !scheduler || !attention) throw new Error("Continuum group template lacks its sampling profile nodes");
  if (profile.h3?.modelId === "minimax_h3_fl2va_q3_gguf") {
    graph["1"] = { class_type: "H3UnetLoaderGGUFAdvanced", inputs: {
      unet_name: profile.diffusionModel, dequant_dtype: "default", patch_dtype: "default", patch_on_device: false
    } };
    graph["2"] = { class_type: "H3CLIPLoaderGGUF", inputs: { clip_name: profile.textEncoder, type: "minimax" } };
  }
  graph["12"].inputs.prompt_mode = "List";
  // Frontend seed widget metadata is not a Python/API input in current V38.
  delete graph["12"].inputs.control_after_generate;
  // Official preview callbacks also publish step progress. Retain the template
  // choice for Full Run; only old Review snapshots keep the original override.
  if (profile.executionMode !== "full_run") graph["12"].inputs.show_preview = false;
  sampler.inputs.sampler_name = profile.sampler;
  scheduler.inputs.scheduler = profile.scheduler;
  scheduler.inputs.steps = profile.steps;
  if (!profile.firstImage) {
    delete graph["8"];
    delete graph["12"].inputs.first_frame;
    graph["12"].inputs.aspect = "16:9";
  }
  let nextMediaId = Math.max(100, ...Object.keys(graph).map(id => Number(id) || 0)) + 1;
  const loadImage = (filename: string): [string, number] => {
    const id = String(nextMediaId++);
    graph[id] = { class_type: "LoadImage", inputs: { image: filename } };
    return [id, 0];
  };
  if (profile.lastImage) graph["12"].inputs.last_frame = loadImage(profile.lastImage);
  const referenceLinks = profile.referenceImages?.map(filename => filename ? loadImage(filename) : undefined) ?? [];
  if (profile.referenceRouting?.mode === "per_chunk" && profile.referenceImages?.length) {
    graph["12"].class_type = "H3ContinuumSamplerV39";
    for (let index = 1; index <= 5; index++) delete graph["12"].inputs[`reference_image_${index}`];
    delete graph["12"].inputs.image_references;
    const refId = String(nextMediaId++);
    const refInputs: Record<string, unknown> = { reference_use: "Per chunk" };
    for (let index = 1; index <= 9; index++) {
      refInputs[`reference_r${index}_chunks`] = profile.referenceRouting.selectors[`R${index}`] ?? "off";
      const link = referenceLinks[index - 1];
      if (link) refInputs[`reference_image_${index}`] = link;
    }
    graph[refId] = { class_type: "H3ContinuumReferenceImagesV39", inputs: refInputs };
    graph["12"].inputs.reference_images = [refId, 0];
  } else {
    const filledReferenceLinks = referenceLinks.filter(link => link !== undefined);
    for (const [index, link] of filledReferenceLinks.slice(0, 3).entries()) graph["12"].inputs[`reference_image_${index + 1}`] = link;
    if (filledReferenceLinks.length > 3) {
      const id = String(nextMediaId++);
      graph[id] = { class_type: "H3ContinuumReferenceImages", inputs:
        Object.fromEntries(filledReferenceLinks.slice(3).map((link, index) => [`reference_image_${index + 4}`, link])) };
      graph["12"].inputs.image_references = [id, 0];
    }
  }
  if (profile.timedGuides?.length) {
    let previous: [string, number] | undefined;
    for (const guide of profile.timedGuides.filter(guide => guide.absoluteFrame !== 0 || !profile.firstImage)) {
      const image = profile.referenceImages?.[guide.picture - 1] === guide.filename
        ? referenceLinks[guide.picture - 1]! : loadImage(guide.filename);
      const guideId = String(nextMediaId++);
      graph[guideId] = { class_type: "LocalVideoStudioH3ContinuumTimedGuide", inputs: {
        image, absolute_frame: guide.absoluteFrame, ...(previous ? { previous } : {})
      } };
      previous = [guideId, 0];
    }
    if (previous) graph["12"].inputs.guide = previous;
  }
  graph["24"] = { class_type: "LocalVideoStudioH3ContinuumGroupReceipt", inputs: {
    status: ["12", 3], assembly_plan: ["12", 2], ...structuredClone(request), sampling_evidence_version: 2
  } };
  if (profile.executionMode === "full_run" && Array.isArray(graph["12"].inputs.guide)) {
    const checkId = String(nextMediaId++);
    for (const node of Object.values(graph)) {
      for (const [name, link] of Object.entries(node.inputs)) {
        if (Array.isArray(link) && link[0] === "12" && link[1] === 2) node.inputs[name] = [checkId, 0];
      }
    }
    graph[checkId] = { class_type: "LocalVideoStudioH3ContinuumGuidePlanCheck", inputs: {
      plan: ["12", 2], guide: graph["12"].inputs.guide
    } };
  }
  if (profile.executionMode === "full_run") graph["12"].inputs.generation_mode = "Full Run";
  if (profile.h3) {
    const task = { taskType: "generation" as const, modelId: profile.h3.modelId, videoLoras: profile.h3.videoLoras,
      attentionMode: continuumAttentionMode(profile), spectrumMode: profile.spectrumMode ?? "off", h3ReferenceSlots: [] };
    applyVideoLoraStack(graph, task);
    normalizeMiniMaxH3ModelPatchChain(graph, { modelId: task.modelId, inputMode: "image", attentionMode: task.attentionMode,
      sparseAttentionMode: profile.h3.sparseAttentionMode, runtimeMode: profile.h3.runtimeMode, comfyCompilerMode: profile.h3.comfyCompilerMode,
      videoLoras: task.videoLoras, spectrumEnabled: task.spectrumMode === "balanced", spectrumModelAwareMode: profile.h3.spectrumModelAwareMode });
    if (task.modelId === PI_H3_MODEL_ID) {
      // Continuum stores AV latents for each group, so use the upstream VAE variant.
      const adapter = String(nextMediaId++);
      const shift = String(nextMediaId++);
      const steps = profile.steps === 2 ? 2 : 4;
      const model = [shift, 0];
      graph[adapter] = { class_type: "Load LakonLab Adapter", inputs: {
        model: graph["12"].inputs.model, adapter_name: PI_H3_CONTINUUM_ADAPTERS[steps], adapter_strength: 1
      } };
      graph[shift] = { class_type: "MiniMaxH3SigmaShift", inputs: { model: [adapter, 0], shift_video: 12, shift_audio: 3 } };
      graph["7"] = { class_type: PI_H3_SCHEDULER, inputs: {
        model, steps, min_raw_t: 0, max_raw_t: piH3MaxRawTime(steps), final_step_size_scale: 0.6
      } };
      graph["12"].inputs.model = model;
    } else {
      applyMiniMaxH3PddSampling(graph, { ...task, steps: profile.steps });
      applyMiniMaxH3Ref2vTurboSampling(graph, task);
    }
    appendContinuumDelivery(graph, profile, request.planned_chunks);
    return graph;
  }
  if (profile.lora) graph["30"] = { class_type: "LoraLoaderModelOnly", inputs: {
    model: ["1", 0], lora_name: profile.lora.filename, strength_model: profile.lora.strength
  } };
  const model = [profile.lora ? "30" : "1", 0];
  if (profile.attention === "comfy-kitchen") {
    attention.class_type = "ModelAttentionBackend";
    attention.inputs = { model, attention: "comfy kitchen attention" };
  } else if (profile.attention !== "sdpa") {
    attention.class_type = "LocalVideoStudioH3ManagedSageAttention";
    attention.inputs.model = model;
    attention.inputs.sage_attention = profile.attention === "sage-triton" ? "sageattn_qk_int8_pv_fp16_triton" : "sageattn_qk_int8_pv_fp16_cuda";
    attention.inputs.allow_compile = true;
  } else {
    delete graph["5"];
    scheduler.inputs.model = model;
    graph["12"].inputs.model = model;
  }
  if (profile.spectrumMode === "balanced") applyMiniMaxH3Spectrum(graph);
  appendContinuumDelivery(graph, profile, request.planned_chunks);
  return graph;
}
