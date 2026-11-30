/** Internal group executor. Queue/lease ownership is supplied by the caller. */
import crypto from "node:crypto";
import { promises as fs } from "node:fs";
import type { Settings } from "../../src/types.js";
import { compileContinuumGroupWorkflow, type ContinuumGroupProfile } from "../../src/core/long-video/group-workflow.js";
import { acceptContinuumGroupCheckpoint, type ContinuumGroupRequest } from "../../src/core/long-video/group-checkpoint.js";
import { assertImageWorkflowRuntimeCompatible, jsonRequest, waitForTask } from "./comfy-ui.js";
import { PI_H3_CONTINUUM_ADAPTERS, PI_H3_MODEL_ID } from "../../src/core/catalog/models/minimax_h3_pi/definition.js";

export async function submitContinuumGroup(settings: Settings, templatePath: string, request: ContinuumGroupRequest, profile: ContinuumGroupProfile, signal: AbortSignal, beforePost: () => Promise<void> = async () => {}, outputFilename?: string) {
  const frozenRequest = structuredClone(request);
  const graph = compileContinuumGroupWorkflow(JSON.parse(await fs.readFile(templatePath, "utf8")), frozenRequest, structuredClone(profile), outputFilename);
  const base = settings.comfyUrl.replace(/\/+$/u, "");
  const objectInfo = await jsonRequest<Record<string, unknown>>(`${base}/object_info`, { signal });
  const samplerType = graph["12"]?.class_type ?? "H3ContinuumSamplerV38";
  if (samplerType === "H3ContinuumSamplerV39" && (!objectInfo.H3ContinuumSamplerV39 || !objectInfo.H3ContinuumReferenceImagesV39)) {
    throw new Error("Continuum runtime lacks V3.9 per-chunk reference routing (H3ContinuumSamplerV39 / H3ContinuumReferenceImagesV39); update ComfyUI-H3-Continuum.");
  }
  if (Array.isArray(graph["12"]?.inputs.guide)) {
    const sampler = objectInfo[samplerType] as { input?: { optional?: Record<string, unknown> } } | undefined;
    const guideSchema = sampler?.input?.optional?.guide;
    if (!Array.isArray(guideSchema) || guideSchema[0] !== "H3_CONTINUUM_STILL_IMAGE_GUIDE" ||
        !objectInfo.LocalVideoStudioH3ContinuumTimedGuide) {
      throw new Error("Continuum runtime lacks timed keyframes; update the Local Video Studio H3 nodes and check Continuum Still Image Guide support.");
    }
  }
  assertImageWorkflowRuntimeCompatible(profile.h3?.modelId ?? "minimax_h3_fl2va", graph, objectInfo);
  if (profile.h3?.modelId === PI_H3_MODEL_ID) {
    const loader = objectInfo["Load LakonLab Adapter"] as { input?: { required?: { adapter_name?: unknown[] } } } | undefined;
    const choices = loader?.input?.required?.adapter_name?.[0];
    const adapter = PI_H3_CONTINUUM_ADAPTERS[profile.steps === 2 ? 2 : 4];
    if (Array.isArray(choices) && !choices.includes(adapter)) {
      throw new Error(`Pi-H3 Continuum adapter missing from ComfyUI loras: ${adapter}`);
    }
  }
  const receiptSchema = objectInfo.LocalVideoStudioH3ContinuumGroupReceipt as { input?: { optional?: Record<string, unknown> } } | undefined;
  for (const input of ["expected_prefix_chunks", "expected_parent_revision_id", "sampling_evidence_version", ...(profile.executionMode === "full_run" ? ["execution_mode"] : [])]) {
    if (!receiptSchema?.input?.optional?.[input]) throw new Error("Continuum group runtime lacks the registered Run-lock guard; update app H3 nodes and restart");
  }
  const queue = await jsonRequest<{ queue_running?: unknown[]; queue_pending?: unknown[] }>(`${base}/queue`, { signal });
  if (!Array.isArray(queue.queue_running) || !Array.isArray(queue.queue_pending) || queue.queue_running.length || queue.queue_pending.length) {
    throw new Error("Continuum group requires an idle owned runtime");
  }
  const clientId = `local-video-studio-${crypto.randomUUID()}`;
  // The parent persists its intent before any request that can start sampling.
  await beforePost();
  signal.throwIfAborted();
  const result = await jsonRequest<{ prompt_id?: string }>(`${base}/prompt`, {
    method: "POST", headers: { "Content-Type": "application/json" }, signal,
    body: JSON.stringify({ prompt: graph, client_id: clientId })
  });
  if (!result.prompt_id) throw new Error("ComfyUI did not return a group prompt ID");
  return { promptId: result.prompt_id, clientId, nodeTypes: Object.fromEntries(Object.entries(graph).map(([id, node]) => [id, node.class_type])), request: frozenRequest };
}

export async function waitForContinuumGroup(submission: Awaited<ReturnType<typeof submitContinuumGroup>>, settings: Settings, signal: AbortSignal, onProgress: (value: number, stage: string) => void = () => {}) {
  const fullRun = submission.request.execution_mode === "full_run";
  let completedChunks = 0;
  let chunkFinished = false;
  let samplingSeen = false;
  let samplerStartedAt: number | undefined;
  const samplingEnds: number[] = [];
  const history = await waitForTask(
    submission.promptId, submission.clientId, submission.nodeTypes, settings,
    // A responsive Full Run can compute for longer than a fixed silence window.
    // Transport/process failures and explicit cancellation remain independently checked.
    fullRun ? Number.POSITIVE_INFINITY : 20, signal,
    (value, stage, _determinate, work) => {
      if (fullRun && samplingSeen && work?.unit === "step") return;
      onProgress(value, stage);
    },
    () => {}, undefined, undefined, undefined, undefined,
    event => {
      if (!event.nodeId || !["H3ContinuumSamplerV38", "H3ContinuumSamplerV39", "LocalVideoStudioH3ContinuumSamplerV38"].includes(submission.nodeTypes[event.nodeId])) return;
      if (event.type === "active-node") samplerStartedAt ??= event.atMs;
      if (event.type !== "progress" || event.unit !== "step" ||
          !Number.isFinite(event.value) || !Number.isFinite(event.max) || event.max! <= 0) return;
      samplingSeen = true;
      const value = Math.max(0, Math.min(event.max!, event.value!));
      if (value < event.max!) chunkFinished = false;
      if (value === event.max! && !chunkFinished) {
        completedChunks = Math.min(submission.request.planned_chunks, completedChunks + 1);
        chunkFinished = true;
        samplingEnds.push(event.atMs);
      }
      if (!fullRun) return;
      const fraction = Math.min(1, (completedChunks + (chunkFinished ? 0 : value / event.max!)) / submission.request.planned_chunks);
      onProgress(14 + fraction * 66, `Continuum ${completedChunks}/${submission.request.planned_chunks} · ${value}/${event.max}`);
    }
  );
  const outputs = (history as { outputs?: Record<string, { h3_continuum_group_receipt?: unknown[] }> }).outputs;
  const receipts = outputs?.["24"]?.h3_continuum_group_receipt;
  if (!Array.isArray(receipts) || receipts.length !== 1) throw new Error("Continuum group is missing a unique checkpoint receipt");
  const receipt = acceptContinuumGroupCheckpoint(submission.request, receipts[0]);
  const generatedGroups = receipt.output_groups?.filter(group => group.logical_chunks.every(index => index > submission.request.expected_prefix_chunks)) ?? [];
  // Progress cycles are physical sampler groups. Persist spans only when all cycles
  // were observed from node entry and match the actual accepted output projection.
  const sampling = samplerStartedAt !== undefined && samplingEnds.length === generatedGroups.length &&
    samplingEnds.every((end, index) => end > (samplingEnds[index - 1] ?? samplerStartedAt!))
    ? generatedGroups.map((group, index) => ({
      physicalGroup: group.physical_group,
      seconds: (samplingEnds[index] - (samplingEnds[index - 1] ?? samplerStartedAt!)) / 1000
    })) : [];
  const messages = (history as { status?: { messages?: unknown } }).status?.messages;
  const timestamp = (type: string): number | undefined => {
    if (!Array.isArray(messages)) return undefined;
    const value = messages.find(message => Array.isArray(message) && message[0] === type && message[1]?.prompt_id === submission.promptId)?.[1]?.timestamp;
    return typeof value === "number" && Number.isFinite(value) ? value : undefined;
  };
  const start = timestamp("execution_start"), end = timestamp("execution_success");
  const executionSeconds = start !== undefined && end !== undefined && end > start ? (end - start) / 1000 : undefined;
  return { receipt, outputs, ...(sampling.length ? { sampling } : {}), ...(executionSeconds === undefined ? {} : { executionSeconds }) };
}
