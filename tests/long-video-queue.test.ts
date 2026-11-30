import { afterEach, expect, it, vi } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { JsonStore } from "../electron/store";
import { createDefaultState } from "../src/core/defaults";
import { queueTaskFromDraft } from "../src/core/queue-task-factory";
import { createLongVideoLayout } from "../src/core/long-video/layout";
import { createLongVideoScript, editLongVideoScript, freezeLongVideoScript } from "../src/core/long-video/script";
import type { LongVideoExecutionSnapshot, LongVideoMediaEvidence } from "../src/core/long-video/execution";
import type { LongVideoExecutionPorts } from "../electron/services/long-video-execution";
import { executeQueuedLongVideo, LongVideoPausedError } from "../electron/services/long-video-queue";
import { compileContinuumGroupWorkflow } from "../src/core/long-video/group-workflow";
import { estimateQueueTaskSeconds } from "../src/core/queue-estimator";
import { PI_H3_CONTINUUM_ADAPTERS, PI_H3_MODEL_ID } from "../src/core/catalog/models/minimax_h3_pi/definition";
import type { HistoryFile, TaskPerformanceStats } from "../src/types";

const execution = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock("../electron/services/long-video-execution.js", () => ({ runLongVideoExecution: execution.run, continuumParentTransport: () => ({}) }));
vi.mock("../electron/services/comfy-ui.js", async importOriginal => ({ ...await importOriginal<typeof import("../electron/services/comfy-ui")>(), uploadInput: vi.fn(async () => "uploaded-first.png") }));
const directories: string[] = [];
afterEach(async () => { execution.run.mockReset(); await Promise.all(directories.splice(0).map(d => fs.rm(d, { recursive: true, force: true }))); });
async function fixture() {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "lvs-parent-queue-")); directories.push(directory);
  const initial = createDefaultState();
  let i = 0; const id = () => `page-${++i}`;
  const base = createLongVideoScript(createLongVideoLayout(10, 2), id);
  const script = editLongVideoScript(base, base.segments.map((p, i) => ({ pageId: p.id, text: `Action ${i}` })), 0, "user", id);
  // Native factory supplies the established History-compatible task fields.
  const task = queueTaskFromDraft(initial.draft, initial);
  task.longVideoRoot = path.join(directory, "runs"); task.longVideoPlan = freezeLongVideoScript(script); task.duration = 10; task.status = "running";
  task.longVideoExecution = { schemaVersion: 1, taskId: task.id, executionId: task.id, projectId: `lvs_${task.id}`, runName: `lvs_${task.id}`,
    script: task.longVideoPlan, profile: { diffusionModel: "model", textEncoder: "clip", videoVae: "vae", width: 256, height: 256, seed: 42,
      steps: 20, sampler: "euler", scheduler: "simple", chunkSeconds: 5, prompts: ["Action 0", "Action 1"], firstImage: "first.png", attention: "sdpa" } };
  const movie = path.join(directory, "movie.mp4"); await fs.writeFile(movie, "validated fixture bytes");
  const file: HistoryFile = { filename: "movie.mp4", absolutePath: movie, subfolder: "", type: "output" };
  const bytes = await fs.readFile(movie);
  const media: LongVideoMediaEvidence = { files: [{ path: movie, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") }],
    videoFrames: 240, audioContentSamples: 480000, audioSampleRate: 48000, codecPaddingSamples: 0, fullDecode: true };
  initial.queue = [task]; initial.queueRunning = true;
  const filename = path.join(directory, "state.json"); await fs.writeFile(filename, JSON.stringify(initial));
  const store = new JsonStore(filename); await store.load();
  await store.update(s => { s.queue[0]!.status = "running"; s.queueRunning = true; });
  const deps = { store, sendState: vi.fn(), updateTask: vi.fn(), updateTaskProgress: vi.fn(), requireExistingVideoOutput: vi.fn(async () => [file]) };
  return { directory, filename, task, media, deps, signal: new AbortController().signal };
}
it("claims a text-only Full Run without uploading a first frame", async () => {
  const f = await fixture();
  Object.assign(f.task, { longVideoExecution: undefined, modelId: "minimax_h3_fl2va", startImagePath: "", endImagePath: "",
    h3ReferenceSlots: [], videoLoras: [], attentionMode: "pytorch", spectrumMode: "off" });
  execution.run.mockImplementation(async (_root: string, snapshot: LongVideoExecutionSnapshot) => {
    expect(snapshot.profile.firstImage).toBeUndefined();
    expect(snapshot.profile).toMatchObject({ executionMode: "full_run", prompts: ["Action 0", "Action 1"] });
    return { phase: "published" };
  });
  await executeQueuedLongVideo(f.task, f.deps.store.get().settings, f.deps, f.signal);
  expect(execution.run).toHaveBeenCalledOnce();
});

it.each([2, 4] as const)("freezes and compiles a Pi-H3 %i-step Full Run with latent continuation", async (steps) => {
  const f = await fixture();
  Object.assign(f.task, { longVideoExecution: undefined, modelId: PI_H3_MODEL_ID, steps, startImagePath: "", endImagePath: "tail.png",
    h3ReferenceSlots: [], videoLoras: [], attentionMode: "pytorch", h3SparseAttentionMode: "off", spectrumMode: "off" });
  execution.run.mockImplementation(async (_root: string, snapshot: LongVideoExecutionSnapshot) => {
    expect(snapshot.profile).toMatchObject({ executionMode: "full_run", sampler: "euler", scheduler: "pi-Flow Scheduler",
      steps, attention: "sdpa", h3: { modelId: PI_H3_MODEL_ID }, lastImage: "uploaded-first.png" });
    const template = JSON.parse(await fs.readFile(new URL("../workflows/minimax_h3_continuum_v38_managed_extend_api.json", import.meta.url), "utf8"));
    const graph = compileContinuumGroupWorkflow(template, {
      execution_id: snapshot.executionId, step_id: "group-1", attempt_id: "attempt-1", project_id: snapshot.projectId,
      run_name: snapshot.runName, execution_mode: "full_run", expected_prefix_chunks: 0, expected_parent_revision_id: "", planned_chunks: 2
    }, snapshot.profile);
    const model = graph["12"].inputs.model as [string, number];
    const shift = graph[model[0]];
    const adapter = graph[(shift.inputs.model as [string, number])[0]];
    expect(adapter).toEqual({ class_type: "Load LakonLab Adapter", inputs: { model: ["1", 0], adapter_name: PI_H3_CONTINUUM_ADAPTERS[steps], adapter_strength: 1 } });
    expect(shift).toMatchObject({ class_type: "MiniMaxH3SigmaShift", inputs: { shift_video: 12, shift_audio: 3 } });
    expect(graph["7"]).toEqual({ class_type: "pi-Flow Scheduler", inputs: {
      model, steps, min_raw_t: 0, max_raw_t: steps === 2 ? 0.93 : 0.96, final_step_size_scale: 0.6
    } });
    expect(graph["12"].inputs).toMatchObject({ generation_mode: "Full Run", sigmas: ["7", 0], audio_continuity: true });
    expect(graph["13"].class_type).toBe("VAEDecode");
    expect(graph["14"].class_type).toBe("VAEDecodeAudio");
    expect(Object.values(graph).some(node => node.class_type === "DWD Decode")).toBe(false);
    return { phase: "published" };
  });
  await executeQueuedLongVideo(f.task, f.deps.store.get().settings, f.deps, f.signal);
  expect(execution.run).toHaveBeenCalledOnce();
});

it("freezes V3.9 per-chunk reference routing and rewrites Picture tags to @RN when multi-ref slots target different chunks", async () => {
  const f = await fixture();
  f.task.longVideoExecution = undefined;
  Object.assign(f.task, {
    modelId: "minimax_h3_ref2va", startImagePath: "", endImagePath: "", videoLoras: [],
    attentionMode: "pytorch", spectrumMode: "off",
    h3ReferenceSlots: [
      { id: "r1", mediaType: "image", mediaPath: "hero.png", role: "subject", note: "" },
      { id: "r2", mediaType: "image", mediaPath: "villain.png", role: "subject", note: "" },
      { id: "r3", mediaType: "image", mediaPath: "alley.png", role: "scene", note: "" }
    ]
  });
  f.task.longVideoPlan!.pages[1]!.text = "<Picture 1> enters alone.";
  f.task.longVideoPlan!.pages[2]!.text = "<Picture 1> confronts <Picture 2>.";
  execution.run.mockImplementation(async (_root: string, snapshot: LongVideoExecutionSnapshot) => {
    expect(snapshot.profile.executionMode).toBe("full_run");
    expect(snapshot.profile.referenceRouting).toEqual({
      mode: "per_chunk",
      selectors: { R1: "all", R2: "2", R3: "all", R4: "off", R5: "off", R6: "off", R7: "off", R8: "off", R9: "off" }
    });
    expect(snapshot.profile.prompts).toEqual(["@R1 enters alone.", "@R1 confronts @R2."]);
    return { phase: "published" };
  });
  await executeQueuedLongVideo(f.task, f.deps.store.get().settings, f.deps, f.signal);
  expect(execution.run).toHaveBeenCalledOnce();
});

it("freezes R2V picture uploads and an output-timeline guide without rewriting Picture tags", async () => {
  const f = await fixture();
  f.task.longVideoExecution = undefined;
  Object.assign(f.task, {
    modelId: "minimax_h3_ref2va", startImagePath: "", endImagePath: "", videoLoras: [],
    attentionMode: "pytorch", spectrumMode: "off",
    h3ReferenceSlots: [
      { id: "empty", mediaType: "image", mediaPath: "", role: "subject", note: "" },
      { id: "reference", mediaType: "image", mediaPath: "picture.png", role: "subject", note: "" }
    ],
    h3TimedGuides: [{ picture: 2, mediaPath: "picture.png", seconds: 5.2 }]
  });
  f.task.longVideoPlan!.pages[2]!.text = "<Picture 2> turns to camera.";
  execution.run.mockImplementation(async (_root: string, snapshot: LongVideoExecutionSnapshot) => {
    expect(snapshot.profile.firstImage).toBeUndefined();
    expect(snapshot.profile).toMatchObject({
      h3: { modelId: "minimax_h3_ref2va" },
      referenceImages: ["", "uploaded-first.png"],
      timedGuides: [{ picture: 2, filename: "uploaded-first.png", absoluteFrame: 125 }],
      prompts: ["Action 0", "<Picture 1> turns to camera."]
    });
    return { phase: "published" };
  });
  await executeQueuedLongVideo(f.task, f.deps.store.get().settings, f.deps, f.signal);
  expect(execution.run).toHaveBeenCalledOnce();
});
it.each(["off", "rife2x", "rife4x"] as const)("claims 1080p with %s, Sage Triton and Spectrum before executing groups", async frameInterpolation => {
  const f = await fixture();
  f.task.longVideoExecution = undefined;
  Object.assign(f.task, { modelId: "minimax_h3_fl2va", startImagePath: "first.png", endImagePath: "", videoLoras: [], h3ReferenceSlots: [],
    attentionMode: "sage-triton", spectrumMode: "balanced", h3SparseAttentionMode: "off", h3RuntimeMode: "compatibility", h3ComfyCompilerMode: "disabled", frameInterpolation, resolution: 1080 });
  execution.run.mockImplementation(async (_root: string, snapshot: LongVideoExecutionSnapshot) => {
    expect(snapshot.profile.attention).toBe("sage-triton");
    expect(snapshot.profile.spectrumMode).toBe("balanced");
    expect(snapshot.profile.firstImage).toBe("uploaded-first.png");
    expect(snapshot.profile.delivery?.frameInterpolation).toBe(frameInterpolation);
    expect(Math.min(snapshot.profile.width, snapshot.profile.height)).toBe(1088);
    return { phase: "published" };
  });
  await executeQueuedLongVideo(f.task, f.deps.store.get().settings, f.deps, f.signal);
  expect(execution.run).toHaveBeenCalledOnce();
  expect(f.deps.updateTask).toHaveBeenCalledWith(f.task.id, expect.objectContaining({ longVideoExecution: expect.objectContaining({ profile: expect.objectContaining({ attention: "sage-triton", spectrumMode: "balanced" }) }) }));
});

it("freezes the complete LoRA, SOL, Kitchen and launch configuration on claim", async () => {
  const f = await fixture(); f.task.longVideoExecution = undefined;
  const lora = { id: "style", name: "style", filename: "style.safetensors", strength: .7, purpose: "style" as const,
    modelFamily: "minimax-h3", compatibleModelIds: ["minimax_h3_fl2va"], compatibleInputModes: ["image" as const], promptPrefixes: ["film look"] };
  Object.assign(f.task, { modelId: "minimax_h3_fl2va", startImagePath: "first.png", endImagePath: "", h3ReferenceSlots: [], videoLoras: [lora],
    attentionMode: "comfy-kitchen", spectrumMode: "balanced", h3SparseAttentionMode: "sol-attn", h3RuntimeMode: "native", h3ComfyCompilerMode: "auto", frameInterpolation: "off", resolution: 360 });
  execution.run.mockImplementation(async (_root: string, snapshot: LongVideoExecutionSnapshot) => {
    expect(snapshot.profile).toMatchObject({ attention: "comfy-kitchen", spectrumMode: "balanced", h3: { videoLoras: [lora], sparseAttentionMode: "sol-attn", runtimeMode: "native", comfyCompilerMode: "auto" } });
    expect(snapshot.profile.prompts.every(p=>p.startsWith("film look"))).toBe(true);
    return { phase: "published" };
  });
  await executeQueuedLongVideo(f.task, f.deps.store.get().settings, f.deps, f.signal);
  expect(execution.run).toHaveBeenCalledOnce();
});

it.each([1, 2, 4] as const)("publishes %sx delivery with stable duration and IDs when publication is retried", async multiplier => {
  const f = await fixture();
  if (multiplier > 1) {
    f.task.longVideoExecution!.profile.delivery = { frameInterpolation: multiplier === 2 ? "rife2x" : "rife4x" };
    f.media.videoFrames *= multiplier; f.media.videoFps = 24 * multiplier;
  }
  execution.run.mockImplementation(async (_root: string, snapshot: LongVideoExecutionSnapshot, ports: LongVideoExecutionPorts, signal: AbortSignal) => {
    await ports.assertLease();
    const final = { receipt: { accepted_chunks: 2, final_output: true }, outputs: {}, executionSeconds: 90,
      sampling: [{ physicalGroup: 2, seconds: 72 }] } as Parameters<LongVideoExecutionPorts["publish"]>[4];
    const intermediate = { receipt: { physical_group: { index: 1 } }, outputs: { preview: {} }, executionSeconds: 110,
      sampling: [{ physicalGroup: 1, seconds: 83 }] } as Parameters<LongVideoExecutionPorts["publish"]>[4];
    const identity = { assetId: snapshot.taskId, versionId: snapshot.executionId };
    await ports.publish(snapshot, f.media, identity, signal, final, [intermediate]);
    await ports.publish(snapshot, f.media, identity, signal, final, [intermediate]); // persisted success with lost caller acknowledgement
    return { phase: "published" };
  });
  const movieFiles = await f.deps.requireExistingVideoOutput();
  f.deps.requireExistingVideoOutput.mockResolvedValueOnce(movieFiles).mockResolvedValueOnce([
    { filename: "preview.mp4", absolutePath: path.join(f.directory, "preview.mp4"), subfolder: "", type: "output", sizeBytes: 12 }
  ]);
  await executeQueuedLongVideo(f.task, f.deps.store.get().settings, f.deps, f.signal,
    () => ({ durationSeconds: 25, gpuSampleCount: 5 }) as TaskPerformanceStats);
  const restored = await new JsonStore(f.filename).load();
  expect(restored.queue).toEqual([]); expect(restored.history).toHaveLength(1);
  const asset = restored.history[0]!; expect(asset.id).toBe(f.task.id); expect(asset.taskId).toBe(f.task.id);
  expect(asset.versions).toHaveLength(1); expect(asset.versions[0]!.id).toBe(f.task.id); expect(asset.versions[0]!.duration).toBe(10);
  expect(asset.versions[0]!.longVideoExecution).toEqual(f.task.longVideoExecution);
  expect(asset.versions[0]!.longVideoReceipt?.final_output).toBe(true);
  expect(asset.versions[0]!.performanceStats).toMatchObject({ durationSeconds: 200, sampleDurationSeconds: 25, gpuSampleCount: 5 });
  expect(asset.versions[0]!.longVideoSampling).toEqual([{ physicalGroup: 1, seconds: 83 }, { physicalGroup: 2, seconds: 72 }]);
  expect(asset.versions[0]!.longVideoProcessFiles).toMatchObject([{ physicalGroup: 1, file: { filename: "preview.mp4" } }]);
  expect(asset.versions[0]!.h3ContinuationData).toBeUndefined();
  expect(asset.fps).toBe(24 * multiplier); expect(asset.versions[0]!.fps).toBe(24 * multiplier);
});
it("refuses publication if a validated movie was replaced, leaving the task recoverable", async () => {
  const f = await fixture(); await fs.writeFile(f.media.files[0]!.path, "replaced fixture bytes");
  execution.run.mockImplementation(async (_root: string, snapshot: LongVideoExecutionSnapshot, ports: LongVideoExecutionPorts, signal: AbortSignal) => {
    await ports.publish(snapshot, f.media, { assetId: snapshot.taskId, versionId: snapshot.executionId }, signal, { receipt: {}, outputs: {} } as Parameters<LongVideoExecutionPorts["publish"]>[4], []);
  });
  await expect(executeQueuedLongVideo(f.task, f.deps.store.get().settings, f.deps, f.signal)).rejects.toThrow(/changed/);
  expect(f.deps.store.get().history).toEqual([]); expect(f.deps.store.get().queue).toHaveLength(1);
});
it("publishes a Full Run's measured statistics as an estimate sample after restart", async () => {
  const f = await fixture();
  f.task.longVideoExecution!.profile.executionMode = "full_run";
  const stats = { durationSeconds: 180, gpuSampleCount: 30, vramPeakBytes: 7_000_000_000 } as TaskPerformanceStats;
  execution.run.mockImplementation(async (_root: string, snapshot: LongVideoExecutionSnapshot, ports: LongVideoExecutionPorts, signal: AbortSignal) => {
    await ports.publish(snapshot, f.media, { assetId: snapshot.taskId, versionId: snapshot.executionId }, signal,
      { receipt: { execution_mode: "full_run", final_output: true }, outputs: {} } as Parameters<LongVideoExecutionPorts["publish"]>[4], []);
    return { phase: "published" };
  });
  await executeQueuedLongVideo(f.task, f.deps.store.get().settings, f.deps, f.signal, () => stats);
  const restored = await new JsonStore(f.filename).load();
  expect(restored.history[0]?.versions[0]?.performanceStats).toEqual(stats);
  expect(estimateQueueTaskSeconds(f.task, { video: restored.history })).toBe(180);
});
it("stops before executing another group after the existing Queue pause flag", async () => {
  const f = await fixture(); await f.deps.store.update(s => { s.queueRunning = false; });
  await expect(executeQueuedLongVideo(f.task, f.deps.store.get().settings, f.deps, f.signal)).rejects.toBeInstanceOf(LongVideoPausedError);
  expect(execution.run).not.toHaveBeenCalled(); expect(f.deps.store.get().history).toEqual([]);
});
it("keeps actual local group progress separate from accepted-piece parent progress", async () => {
  const f = await fixture();
  execution.run.mockImplementation(async (_root: string, _snapshot: LongVideoExecutionSnapshot, ports: LongVideoExecutionPorts) => {
    await ports.onProgress?.(1, 2, 40, "sampling");
    await ports.onProgress?.(2, 2, 100, "group-accepted");
    return { phase: "published" };
  });
  await executeQueuedLongVideo(f.task, f.deps.store.get().settings, f.deps, f.signal);
  expect(f.deps.updateTaskProgress).toHaveBeenNthCalledWith(1, f.task.id, expect.objectContaining({ progress: 67, longVideoGroupProgress: 40, workProgress: expect.objectContaining({ value: 1, max: 2 }) }));
  expect(f.deps.updateTaskProgress).toHaveBeenNthCalledWith(2, f.task.id, expect.objectContaining({ progress: 95, longVideoGroupProgress: 100 }));
});
