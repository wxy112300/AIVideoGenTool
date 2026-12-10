import { describe, expect, it, vi } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { JsonStore, replaceStateFile } from "../electron/store.js";
import { createDefaultState } from "../src/core/defaults.js";
import { queueTaskFromDraft } from "../src/core/queue-task-factory.js";
import { H3_REF2V_TURBO_LORA_ID } from "../src/core/video-loras.js";
import type { HistoryAsset, ImageGenerationQueueTask } from "../src/types.js";

function fileError(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(code), { code });
}

describe("narrow history snapshot", () => {
  it("does not copy unrelated state and cannot mutate stored history through its return value", () => {
    const store = new JsonStore(path.join(os.tmpdir(), "unused-narrow-history-state.json"));
    const asset = { id: "cached-video", title: "Original", tags: ["nature"], versions: [] } as unknown as HistoryAsset;
    store.mutateTransient((state) => { state.history = [asset]; });
    const wide = vi.spyOn(store, "get");
    const narrow = store.getHistoryAsset(asset.id)!; narrow.title = "Changed"; narrow.tags.push("other");
    expect(store.getHistoryAsset(asset.id)).toMatchObject({ title: "Original", tags: ["nature"] });
    expect(store.getHistoryAsset("missing")).toBeUndefined(); expect(wide).not.toHaveBeenCalled();
  });
});

describe("Windows state file replacement", () => {
  it("retries transient EPERM rename failures", async () => {
    const rename = vi
      .fn()
      .mockRejectedValueOnce(fileError("EPERM"))
      .mockRejectedValueOnce(fileError("EBUSY"))
      .mockResolvedValueOnce(undefined);
    const copyFile = vi.fn();
    const waits: number[] = [];

    await replaceStateFile("state.tmp", "state.json", {
      attempts: 4,
      retryDelayMs: 10,
      rename,
      copyFile,
      wait: async (milliseconds) => {
        waits.push(milliseconds);
      }
    });

    expect(rename).toHaveBeenCalledTimes(3);
    expect(copyFile).not.toHaveBeenCalled();
    expect(waits).toEqual([10, 20]);
  });

  it("preserves the primary and candidate when rename stays locked", async () => {
    const rename = vi.fn().mockRejectedValue(fileError("EPERM"));
    const copyFile = vi.fn().mockResolvedValue(undefined);
    const remove = vi.fn().mockResolvedValue(undefined);

    await expect(replaceStateFile("state.tmp", "state.json", {
      attempts: 2,
      retryDelayMs: 0,
      rename,
      copyFile,
      remove,
      wait: async () => undefined
    })).rejects.toMatchObject({ code: "EPERM" });

    expect(rename).toHaveBeenCalledTimes(2);
    expect(copyFile).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("does not hide non-locking filesystem failures", async () => {
    const rename = vi.fn().mockRejectedValue(fileError("ENOENT"));
    const copyFile = vi.fn();

    await expect(
      replaceStateFile("state.tmp", "state.json", { rename, copyFile })
    ).rejects.toMatchObject({ code: "ENOENT" });
    expect(copyFile).not.toHaveBeenCalled();
  });
});

describe("queue lock recovery", () => {
  it("loads old appearance defaults and retains saved preferences across restart", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "appearance-store-"));
    try {
      const filename = path.join(directory, "state.json"), state = createDefaultState();
      delete state.settings.appearance;
      await fs.writeFile(filename, JSON.stringify(state));
      const store = new JsonStore(filename);
      const loaded = await store.load();
      expect(loaded.settings.appearance).toEqual({ accent: "azure", palette: "graphite", depth: "1", motion: "system", historyMasonryColumns: 3, historyAlbumColumns: 5, showPerformanceMonitor: true });
      const appearance = { accent: "orange", palette: "apple", depth: "2", motion: "standard", historyMasonryColumns: 6, historyAlbumColumns: 10, showPerformanceMonitor: false } as const;
      await store.update((current) => { current.settings.appearance = appearance; });
      const restarted = await new JsonStore(filename).load();
      expect(restarted.settings.appearance).toEqual(appearance);
      expect(restarted.draft).toEqual(state.draft);
      expect(restarted.history).toEqual(state.history);
    } finally { await fs.rm(directory, { recursive: true, force: true }); }
  });
  it.each([undefined, "bad", "off", "low", "medium", "high", "xhigh"])("normalizes and persists Strata reasoning (%s)", async value => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "strata-reasoning-store-"));
    try {
      const filename = path.join(directory, "state.json"), state = createDefaultState();
      state.settings.strataReasoningEffort = value as never;
      delete state.settings.strataQwen4ReasoningEffort;
      await fs.writeFile(filename, JSON.stringify(state));
      const loaded = await new JsonStore(filename).load();
      const expected = value === "xhigh" ? "high" : ["off", "low", "medium", "high"].includes(value!) ? value : "medium";
      expect(loaded.settings.strataReasoningEffort).toBe(expected);
      const migratedQwen4 = expected === "high" ? "xhigh" : expected === "medium" ? "high" : expected;
      expect(loaded.settings.strataQwen4ReasoningEffort).toBe(migratedQwen4);
      expect((await new JsonStore(filename).load()).settings).toMatchObject({
        strataReasoningEffort: expected, strataQwen4ReasoningEffort: migratedQwen4
      });
      expect(loaded.draft).toEqual(state.draft);
    } finally { await fs.rm(directory, { recursive: true, force: true }); }
  });
  it.each([undefined, "true", true, false])("normalizes uncensored safely and retains it across restart (%s)", async (saved) => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-uncensored-store-"));
    try {
      const filename = path.join(directory, "studio-state.json"), state = createDefaultState();
      state.settings.strataUncensored = saved as never;
      delete (state.settings as Partial<typeof state.settings>).strataUncensoredMode;
      await fs.writeFile(filename, JSON.stringify(state));
      const loaded = await new JsonStore(filename).load();
      expect(loaded.settings.strataUncensored).toBe(saved === true);
      expect(loaded.settings.strataUncensoredMode).toBe(saved === true ? "builtin" : "off");
      expect((await new JsonStore(filename).load()).settings.strataUncensored).toBe(saved === true);
      expect(loaded.draft).toEqual(state.draft);
    } finally { await fs.rm(directory, { recursive: true, force: true }); }
  });
  it.each(["off", "builtin", "community"] as const)("persists the explicit %s mode across restart without losing unrelated state", async mode => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "strata-mode-state-"));
    try {
      const filename = path.join(directory, "state.json"), state = createDefaultState();
      state.settings.strataUncensoredMode = mode; state.settings.strataUncensored = false;
      await fs.writeFile(filename, JSON.stringify(state));
      const loaded = await new JsonStore(filename).load();
      expect(loaded.settings.strataUncensoredMode).toBe(mode);
      expect(loaded.settings.strataUncensored).toBe(mode !== "off");
      expect((await new JsonStore(filename).load()).settings.strataUncensoredMode).toBe(mode);
      expect(loaded.draft).toEqual(state.draft);
    } finally { await fs.rm(directory, { recursive: true, force: true }); }
  });
  it("preserves opted-in Strata model identity on restart without a new provider setting", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-strata-store-"));
    try {
      const filename = path.join(directory, "studio-state.json"), state = createDefaultState();
      state.settings.promptModelId = "strata/qwen3.8-flash-next-iq2_xs";
      await fs.writeFile(filename, JSON.stringify(state));
      const loaded = await new JsonStore(filename).load();
      expect(loaded.settings.promptModelId).toBe(state.settings.promptModelId);
      expect(loaded.settings.promptRuntime).toBe("comfyui");
      expect(loaded.draft.prompt).toBe(state.draft.prompt);
    } finally { await fs.rm(directory, { recursive: true, force: true }); }
  });
  it("aligns waiting H3 tasks with saved acceleration settings during load", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    const task = queueTaskFromDraft(state.draft, state);
    task.status = "waiting";
    task.attentionMode = "sage";
    task.h3SparseAttentionMode = "auto";
    task.h3RuntimeMode = "compatibility";
    task.h3ComfyCompilerMode = "auto";
    task.h3ExecutionPolicy = {
      attentionMode: "sage",
      attentionOwner: "sage",
      sparseAttentionMode: "off",
      runtimeMode: "compatibility",
      comfyCompilerMode: "auto",
      spectrumEnabled: false,
      previewEnabled: false,
      allowed: true,
      reasons: []
    };
    state.settings.h3AttentionMode = "comfy-kitchen";
    state.settings.h3SparseAttentionMode = "sol-attn";
    state.settings.h3RuntimeMode = "native";
    state.settings.h3ComfyCompilerMode = "disabled";
    state.queue = [task];
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.queue[0]).toMatchObject({
        attentionMode: "comfy-kitchen",
        h3SparseAttentionMode: "sol-attn",
        h3RuntimeMode: "native",
        h3ComfyCompilerMode: "disabled",
        h3ExecutionPolicy: {
          attentionMode: "comfy-kitchen",
          attentionOwner: "comfy-kitchen",
          sparseAttentionMode: "sol-attn",
          runtimeMode: "native",
          comfyCompilerMode: "disabled"
        }
      });
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("persists and normalizes the H3 video VAE setting", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    state.settings.h3VideoVaeMode = "int8-convrot";
    await fs.writeFile(filename, JSON.stringify({ ...state, schemaVersion: 13 }), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.settings.h3VideoVaeMode).toBe("int8-convrot");

      loaded.settings.h3VideoVaeMode = "invalid" as never;
      await fs.writeFile(filename, JSON.stringify(loaded), "utf8");
      const normalized = await new JsonStore(filename).load();
      expect(normalized.settings.h3VideoVaeMode).toBe("fp16");

      normalized.settings.h3VideoVaeMode = "auto";
      await fs.writeFile(filename, JSON.stringify(normalized), "utf8");
      const automatic = await new JsonStore(filename).load();
      expect(automatic.settings.h3VideoVaeMode).toBe("auto");
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("migrates the legacy H3 save switch into the unified latent mode", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    const legacyDraft = { ...state.draft, h3SaveJointAv: false } as Record<string, unknown>;
    delete legacyDraft.h3LatentSaveMode;
    const legacyExtensionDraft = {
      ...state.draft,
      inputMode: "video" as const,
      modelId: "minimax_h3_ref2va",
      h3SaveJointAv: false
    } as Record<string, unknown>;
    delete legacyExtensionDraft.h3LatentSaveMode;
    await fs.writeFile(filename, JSON.stringify({
      ...state,
      schemaVersion: 13,
      draft: legacyDraft,
      videoExtensionDraft: legacyExtensionDraft
    }), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.draft.h3LatentSaveMode).toBe("none");
      expect(loaded.draft.h3SaveJointAv).toBe(false);
      expect(loaded.videoExtensionDraft?.h3LatentSaveMode).toBe("motion-context");
      expect(loaded.videoExtensionDraft?.h3SaveJointAv).toBe(false);
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("blocks unknown output policies instead of silently loading them as legacy tasks", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    const task = queueTaskFromDraft(state.draft, state) as Record<string, unknown>;
    task.h3AvOutputPolicy = "bogus";
    task.status = "running";
    state.queue = [task as never];
    state.history = [{
      mediaKind: "video",
      id: "unknown-policy-history",
      taskId: "history-task",
      title: "Unknown policy",
      outputFilename: "unknown-policy.mp4",
      createdAt: "2026-09-19T04:00:00.000Z",
      updatedAt: "2026-09-19T04:00:00.000Z",
      modelId: "minimax_h3_fl2va",
      favorite: false,
      rating: null,
      tags: [],
      duration: 1,
      resolution: 480,
      prompt: "fixture",
      seed: 1,
      files: [],
      versions: [{
        id: "unknown-policy-version",
        kind: "original",
        createdAt: "2026-09-19T04:00:00.000Z",
        outputFilename: "unknown-policy.mp4",
        modelId: "minimax_h3_fl2va",
        width: 864,
        height: 480,
        duration: 1,
        fps: 24,
        seed: 1,
        workflowPath: "workflow.json",
        comfyPromptId: "prompt",
        comfyOutputs: {},
        files: [],
        h3AvOutputPolicy: "bogus"
      }]
    } as never];
    await fs.writeFile(filename, JSON.stringify({ ...state, schemaVersion: 13 }), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      const loadedTask = loaded.queue[0] as Record<string, unknown>;
      expect(loadedTask).toMatchObject({
        id: task.id,
        status: "failed",
        h3AvOutputPolicyError: expect.stringContaining("bogus")
      });
      expect(loadedTask.h3AvOutputPolicy).toBeUndefined();
      expect(loaded.history[0]?.versions[0]).toMatchObject({
        id: "unknown-policy-version",
        h3AvOutputPolicyError: expect.stringContaining("bogus")
      });
      expect(loaded.history[0]?.versions[0]?.h3AvOutputPolicy).toBeUndefined();

      const reloaded = await new JsonStore(filename).load();
      expect(reloaded.queue[0]).toMatchObject({
        id: task.id,
        status: "failed",
        h3AvOutputPolicyError: expect.stringContaining("bogus")
      });
      expect(reloaded.history[0]?.versions[0]).toMatchObject({
        id: "unknown-policy-version",
        h3AvOutputPolicyError: expect.stringContaining("bogus")
      });
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("migrates retired SageAttention 2++ values without inventing missing history metadata", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    const task = queueTaskFromDraft(state.draft, state);
    state.settings.h3AttentionMode = "sage-2-plus-plus" as never;
    task.attentionMode = "sage-2-plus-plus" as never;
    state.queue = [task];
    state.history = [{
      id: "attention-migration-asset",
      taskId: task.id,
      title: "Migration test",
      outputFilename: task.outputFilename,
      createdAt: task.createdAt,
      updatedAt: task.createdAt,
      modelId: task.modelId,
      favorite: false,
      rating: null,
      tags: [],
      duration: task.duration,
      resolution: 768,
      seed: task.seed,
      prompt: task.prompt,
      attentionMode: "sage-2-plus-plus" as never,
      files: [],
      mediaKind: "video",
      versions: [{
        id: "version-with-retired-mode",
        kind: "original",
        createdAt: task.createdAt,
        outputFilename: task.outputFilename,
        modelId: task.modelId,
        width: task.width,
        height: task.height,
        duration: task.duration,
        fps: task.fps,
        seed: task.seed,
        workflowPath: task.workflowPath,
        files: [],
        attentionMode: "sage-2-plus-plus" as never
      }, {
        id: "version-without-mode",
        kind: "original",
        createdAt: task.createdAt,
        outputFilename: task.outputFilename,
        modelId: task.modelId,
        width: task.width,
        height: task.height,
        duration: task.duration,
        fps: task.fps,
        seed: task.seed,
        workflowPath: task.workflowPath,
        files: []
      }]
    }];
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.settings.h3AttentionMode).toBe("sage");
      expect(loaded.queue[0]?.attentionMode).toBe("sage");
      expect(loaded.history[0]?.attentionMode).toBe("sage");
      expect(loaded.history[0]?.versions[0]?.attentionMode).toBe("sage");
      expect(loaded.history[0]?.versions[1]?.attentionMode).toBeUndefined();
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("defaults legacy state without a queue isolation mode to LoRA boundaries", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    delete (state.settings as Partial<typeof state.settings>).queueIsolationMode;
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.settings.queueIsolationMode).toBe("lora");
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("restores the persisted video extension draft snapshot", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    state.videoExtensionDraft = {
      ...state.draft,
      inputMode: "video",
      sourceVideoPath: "C:\\ComfyUI\\input\\continuation.mp4",
      sourceAssetId: "history-asset-1",
      sourceVersionId: "history-version-2",
      h3ContextLatentPath: "C:\\ComfyUI\\output\\h3-motion-context\\segment-2.safetensors",
      h3ContinuumArtifactPath: "C:\\ComfyUI\\output\\h3-native-av\\segment-2.safetensors",
      h3ContinuumMode: "bootstrap",
      h3ReferenceSlots: [{
        id: "source-slot",
        mediaType: "video",
        mediaPath: "C:\\ComfyUI\\input\\continuation.mp4",
        role: "motion",
        note: ""
      }]
    };
    state.draft = {
      ...state.draft,
      inputMode: "image",
      sourceVideoPath: "",
      h3ReferenceSlots: []
    };
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.videoExtensionDraft?.inputMode).toBe("video");
      expect(loaded.videoExtensionDraft?.sourceVideoPath).toBe(
        "C:\\ComfyUI\\input\\continuation.mp4"
      );
      expect(loaded.videoExtensionDraft?.h3ReferenceSlots[0]?.mediaPath).toBe(
        "C:\\ComfyUI\\input\\continuation.mp4"
      );
      expect(loaded.videoExtensionDraft).toMatchObject({
        sourceAssetId: "history-asset-1",
        sourceVersionId: "history-version-2",
        h3ContextLatentPath: "C:\\ComfyUI\\output\\h3-motion-context\\segment-2.safetensors",
        h3ContinuumArtifactPath: "C:\\ComfyUI\\output\\h3-native-av\\segment-2.safetensors",
        h3ContinuumMode: "bootstrap"
      });
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("normalizes and persists mutable video drafts without rewriting queued snapshots", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    const staleH3Draft = {
      ...state.draft,
      fps: 12 as const,
      frameInterpolation: "rife2x" as const
    };
    state.draft = staleH3Draft;
    state.imageToVideoDraft = structuredClone(staleH3Draft);
    state.videoExtensionDraft = {
      ...structuredClone(staleH3Draft),
      inputMode: "video"
    };
    const queued = queueTaskFromDraft(createDefaultState().draft, state);
    queued.fps = 12;
    queued.frameInterpolation = "rife2x";
    queued.h3FirstPassCheckpoint = {} as NonNullable<typeof queued.h3FirstPassCheckpoint>;
    state.queue = [queued];
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.draft).toMatchObject({ fps: 24, frameInterpolation: "off" });
      expect(loaded.imageToVideoDraft).toMatchObject({ fps: 24, frameInterpolation: "off" });
      expect(loaded.videoExtensionDraft).toMatchObject({ fps: 24, frameInterpolation: "off" });
      expect(loaded.queue[0]).toMatchObject({
        fps: 12,
        frameInterpolation: "rife2x",
        h3FirstPassCheckpoint: {}
      });

      const persisted = JSON.parse(await fs.readFile(filename, "utf8")) as typeof state;
      expect(persisted.draft).toMatchObject({ fps: 24, frameInterpolation: "off" });
      expect(persisted.imageToVideoDraft).toMatchObject({ fps: 24, frameInterpolation: "off" });
      expect(persisted.videoExtensionDraft).toMatchObject({ fps: 24, frameInterpolation: "off" });
      expect(persisted.queue[0]).toMatchObject({
        fps: 12,
        frameInterpolation: "rife2x",
        h3FirstPassCheckpoint: {}
      });
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("migrates legacy H3 Memory fields to the safe off/4096 snapshot", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    const task = queueTaskFromDraft({
      ...state.draft,
      workflowPath: "workflow.json"
    }, state, {
      now: () => new Date("2026-08-20T12:00:00.000Z"),
      id: () => "memory-task-1",
      random: () => 0.5
    });
    const legacyDraft = { ...state.draft } as Record<string, unknown>;
    delete legacyDraft.h3MemoryOptimizationMode;
    delete legacyDraft.h3MemoryOptimizationUserSet;
    delete legacyDraft.h3MemoryChunkRows;
    const legacyTask = { ...task } as Record<string, unknown>;
    delete legacyTask.h3MemoryOptimizationMode;
    delete legacyTask.h3MemoryOptimizationUserSet;
    delete legacyTask.h3MemoryChunkRows;
    const legacyHistory = {
      mediaKind: "video",
      id: "memory-asset-1",
      taskId: "memory-task-1",
      title: "legacy",
      outputFilename: "legacy.mp4",
      createdAt: "2026-08-20T12:00:00.000Z",
      updatedAt: "2026-08-20T12:00:00.000Z",
      modelId: "minimax_h3_fl2va",
      favorite: false,
      rating: null,
      tags: [],
      duration: 1,
      resolution: 480,
      prompt: "legacy",
      seed: 1,
      comfyPromptId: "memory-prompt-1",
      comfyOutputs: {},
      files: [],
      versions: [{
        id: "memory-version-1",
        kind: "original",
        createdAt: "2026-08-20T12:00:00.000Z",
        outputFilename: "legacy.mp4",
        modelId: "minimax_h3_fl2va",
        width: 16,
        height: 16,
        duration: 1,
        fps: 24,
        workflowPath: "workflow.json",
        comfyPromptId: "memory-prompt-1",
        comfyOutputs: {},
        files: []
      }]
    } as unknown as HistoryAsset;
    await fs.writeFile(filename, JSON.stringify({
      ...state,
      schemaVersion: 13,
      draft: legacyDraft,
      queue: [legacyTask],
      history: [legacyHistory]
    }), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.schemaVersion).toBe(16);
      expect(loaded.draft).toMatchObject({
        h3MemoryOptimizationMode: "off",
        h3MemoryOptimizationUserSet: false,
        h3MemoryChunkRows: 4096
      });
      expect(loaded.queue[0]).toMatchObject({
        h3MemoryOptimizationMode: "off",
        h3MemoryOptimizationUserSet: false,
        h3MemoryChunkRows: 4096
      });
      expect(loaded.history[0]).toMatchObject({
        h3MemoryOptimizationMode: "off",
        h3MemoryOptimizationUserSet: false,
        h3MemoryChunkRows: 4096,
        versions: [{
          h3MemoryOptimizationMode: "off",
          h3MemoryChunkRows: 4096
        }]
      });
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("migrates separate creation parameter snapshots", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    state.draft = {
      ...state.draft,
      inputMode: "video",
      modelId: "sulphur2",
      duration: 6,
      sourceVideoPath: "C:\\input\\source.mp4"
    };
    state.imageToVideoDraft = undefined;
    state.videoExtensionDraft = undefined;
    await fs.writeFile(filename, JSON.stringify({ ...state, schemaVersion: 12 }), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.schemaVersion).toBe(16);
      expect(loaded.draft.modelId).toBe("sulphur2");
      expect(loaded.videoExtensionDraft?.modelId).toBe("sulphur2");
      expect(loaded.imageToVideoDraft).toMatchObject({
        inputMode: "image",
        modelId: "minimax_h3_fl2va",
        duration: 5
      });
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("persists queueRunning=false when reopening after an interrupted run", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = { ...createDefaultState(), queueRunning: true };
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const store = new JsonStore(filename);
      const loaded = await store.load();
      expect(loaded.queueRunning).toBe(false);
      const persisted = JSON.parse(await fs.readFile(filename, "utf8")) as {
        queueRunning: boolean;
      };
      expect(persisted.queueRunning).toBe(false);
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("recovers an interrupted image batch without repeating completed runs", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    const task: ImageGenerationQueueTask = {
      id: "image-task-1",
      taskType: "image-generation",
      status: "running",
      createdAt: "2026-08-10T00:00:00.000Z",
      updatedAt: "2026-08-10T00:00:05.000Z",
      outputFilename: "QwenEdit-1",
      modelId: "qwen-image-edit-2511",
      workflowPath: "builtin:image/qwen-image-edit-2511",
      projectId: "image-project-1",
      pictures: [],
      prompt: "修复图片",
      promptVersion: 1,
      qualityProfile: "native",
      outputFormat: "png",
      outputCount: 3,
      runs: [
        {
          id: "run-1",
          index: 0,
          seed: 11,
          status: "completed",
          comfyPromptId: "completed-prompt",
          outputVersionId: "version-1",
          progress: 100,
          performanceStats: { durationSeconds: 1 } as never
        },
        {
          id: "run-2",
          index: 1,
          seed: 22,
          status: "running",
          comfyPromptId: "stale-prompt",
          progress: 43,
          stage: "采样",
          startedAt: "2026-08-10T00:00:03.000Z"
        },
        {
          id: "run-3",
          index: 2,
          seed: 33,
          status: "waiting"
        }
      ]
    };
    state.queue = [task];
    state.queueRunning = true;
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      const recovered = loaded.queue[0];
      expect(loaded.queueRunning).toBe(false);
      expect(recovered?.status).toBe("waiting");
      expect(recovered?.error).toContain("恢复为等待状态");
      expect(recovered && recovered.taskType === "image-generation" ? recovered.runs.map((run) => run.status) : []).toEqual([
        "completed",
        "waiting",
        "waiting"
      ]);
      if (recovered?.taskType !== "image-generation") throw new Error("图片任务未恢复");
      expect(recovered.runs[0]).toMatchObject({
        comfyPromptId: "completed-prompt",
        outputVersionId: "version-1",
        progress: 100
      });
      expect(recovered.runs[1]).toMatchObject({
        comfyPromptId: undefined,
        progress: 0,
        startedAt: undefined,
        stage: undefined
      });
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("normalizes H3 options but preserves an invalid recipe for execution-time rejection", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    const task = {
      id: "h3-image-legacy",
      taskType: "image-generation",
      status: "waiting",
      createdAt: "2026-09-15T00:00:00.000Z",
      updatedAt: "2026-09-15T00:00:00.000Z",
      outputFilename: "h3-image",
      modelId: "minimax-h3-reference-edit",
      workflowPath: "builtin:image/minimax-h3-reference-edit",
      projectId: "h3-project",
      pictures: [],
      prompt: "edit",
      promptVersion: 1,
      qualityProfile: "base-quality-20",
      outputFormat: "png",
      outputCount: 1,
      runs: [],
      h3ImageOptions: {
        frameProfile: "legacy",
        frameSelection: "legacy",
        sourceFit: "unknown",
        referenceDetail: "unknown",
        sourceFidelity: 4
      },
      h3ImageRecipe: {
        adapter: "fl2va-turbo-8",
        samplingProfile: "Turbo v1.0 | 8 steps"
      }
    } as unknown as ImageGenerationQueueTask;
    state.queue = [task];
    state.settings.defaultImageModel = task.modelId;
    state.settings.defaultImageQualityProfile = task.qualityProfile;
    state.imageDraft.modelId = task.modelId;
    state.imageDraft.qualityProfile = task.qualityProfile;
    state.imageDraft.promptVersions[0]!.text = "保留草稿提示词";
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.settings.defaultImageModel).toBe("qwen-image-2-1");
      expect(loaded.settings.defaultImageQualityProfile).toBe("preview-25");
      expect(loaded.imageDraft.modelId).toBe("qwen-image-2-1");
      expect(loaded.imageDraft.promptVersions[0]!.text).toBe("保留草稿提示词");
      const restarted = await new JsonStore(filename).load();
      expect(restarted.settings.defaultImageQualityProfile).toBe("preview-25");
      const restored = restarted.queue[0];
      if (!restored || restored.taskType !== "image-generation") throw new Error("H3 图片任务未恢复");
      expect(restored.modelId).toBe(task.modelId);
      expect(restored.workflowPath).toBe(task.workflowPath);
      expect(restored.h3ImageOptions).toEqual({
        frameProfile: "recommended-5",
        frameSelection: "decode-recommended",
        sourceFit: "crop-center",
        referenceDetail: "match-generation-area",
        sourceFidelity: 1
      });
      expect(restored.h3ImageRecipe).toMatchObject({
        adapter: "fl2va-turbo-8",
        samplingProfile: "Turbo v1.0 | 8 steps"
      });
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("migrates legacy image reference slots to typed media slots", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    state.draft.h3ReferenceSlots = [
      { id: "legacy-slot", imagePath: "subject.png", role: "subject", note: "" }
    ] as never;
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const store = new JsonStore(filename);
      const loaded = await store.load();
      expect(loaded.draft.h3ReferenceSlots).toEqual([
        {
          id: "legacy-slot",
          mediaType: "image",
          mediaPath: "subject.png",
          role: "subject",
          note: ""
        }
      ]);
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("migrates retired prompt model selections to the 4090 default", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    state.settings.promptModelId = "qwen/qwen3.5-9b";
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const store = new JsonStore(filename);
      const loaded = await store.load();
      expect(loaded.settings.promptModelId).toBe("qwen/qwen3.5-4b");
      const persisted = JSON.parse(await fs.readFile(filename, "utf8")) as {
        settings: { promptModelId: string };
      };
      expect(persisted.settings.promptModelId).toBe("qwen/qwen3.5-4b");
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("maps removed prompt model selections to retained profiles", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const fallbacks = [
      ["lightx2v/minimax-h3-prompt-rewriter-27b", "qwen/qwen3.6-27b-uncensored-q4"],
      ["google/gemma-4-e4b-q3", "community/gemma-4-e4b-unconcerned-q5"],
      ["google/gemma-4-12b-q4", "google/gemma-4-12b-q5"],
      ["google/gemma-4-26b-a4b-q4", "community/gemma-4-26b-a4b-uncensored-q4"]
    ] as const;

    try {
      for (const [removedModelId, fallbackModelId] of fallbacks) {
        const state = createDefaultState();
        state.settings.promptModelId = removedModelId;
        await fs.writeFile(filename, JSON.stringify(state), "utf8");

        const loaded = await new JsonStore(filename).load();
        expect(loaded.settings.promptModelId).toBe(fallbackModelId);
      }
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("preserves an existing Q4 Writer selection while adding new settings", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    state.schemaVersion = 10;
    state.settings.promptModelId = "community/gemma-4-12b-uncensored-q4";
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.settings.promptModelId).toBe("community/gemma-4-12b-uncensored-q4");
      expect(loaded.schemaVersion).toBe(16);
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("preserves the supported low-memory prompt model selection", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    state.settings.promptModelId = "qwen/qwen3.5-2b";
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const store = new JsonStore(filename);
      const loaded = await store.load();
      expect(loaded.settings.promptModelId).toBe("qwen/qwen3.5-2b");
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("persists a customized image output directory without changing video output", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    state.settings.outputDirectory = "C:\\ComfyUI\\output\\Videos";
    state.settings.imageOutputDirectory = " C:\\ComfyUI\\output\\Images ";
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.settings.outputDirectory).toBe("C:\\ComfyUI\\output\\Videos");
      expect(loaded.settings.imageOutputDirectory).toBe("C:\\ComfyUI\\output\\Images");
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("persists edited H3 prompt presets and fills missing preset defaults", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    state.settings.h3PromptPresets = {
      "official-storyboard": "Use a compact three-shot structure.",
      "reference-faithful": "",
      "continuous-motion": "",
      "dialogue-sound": "",
      "beat-storyboard": "",
      "product-brand": "",
      "music-video": "",
      "narrative-animation": "",
      "detailed-cinematic": "",
      "annotation-revision": "",
      "multi-reference": ""
    };
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const store = new JsonStore(filename);
      const loaded = await store.load();
      expect(loaded.settings.h3PromptPresets["official-storyboard"]).toBe(
        "Use a compact three-shot structure."
      );
      expect(loaded.settings.h3PromptPresets["reference-faithful"]).not.toBe("");
      expect(loaded.settings.h3PromptPresets["continuous-motion"]).not.toBe("");
      expect(loaded.settings.h3PromptPresets["dialogue-sound"]).not.toBe("");
      expect(loaded.settings.h3PromptPresets["beat-storyboard"]).not.toBe("");
      expect(loaded.settings.h3PromptPresets["product-brand"]).not.toBe("");
      expect(loaded.settings.h3PromptPresets["music-video"]).not.toBe("");
      expect(loaded.settings.h3PromptPresets["narrative-animation"]).not.toBe("");
      expect(loaded.settings.h3PromptPresets["detailed-cinematic"]).not.toBe("");
      expect(loaded.settings.h3PromptPresets["annotation-revision"]).not.toBe("");
      expect(loaded.settings.h3PromptPresets["multi-reference"]).not.toBe("");
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("persists edited image Prompt presets and fills missing defaults", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    state.settings.imagePromptPresets = {
      faithful: "只保留用户原意。",
      "detail-enhance": ""
    };
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const store = new JsonStore(filename);
      const loaded = await store.load();
      expect(loaded.settings.imagePromptPresets.faithful).toBe("只保留用户原意。");
      expect(loaded.settings.imagePromptPresets["detail-enhance"]).not.toBe("");
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("migrates a schema v2 video state to v10 with independent prompt drafts", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const { imageDraft: _imageDraft, ...stateWithoutImageDraft } = createDefaultState();
    const legacyState = {
      ...stateWithoutImageDraft,
      schemaVersion: 2
    };
    await fs.writeFile(filename, JSON.stringify(legacyState), "utf8");

    try {
      const store = new JsonStore(filename);
      const loaded = await store.load();
      expect(loaded.schemaVersion).toBe(16);
      expect(loaded.imageDraft.mode).toBe("image-edit");
      expect(loaded.imageDraft.modelId).toBe("qwen-image-edit-2511");
      expect(loaded.draft.extensionPromptVersions).toHaveLength(1);
      expect(loaded.draft.extensionPromptVersions).not.toBe(loaded.draft.promptVersions);
      expect(loaded.settings.imageOutputDirectory).toBe("");
      expect(loaded.settings.imageInputLibraryDirectory).toBe("");
      expect(loaded.imageHistory).toEqual([]);
      const persisted = JSON.parse(await fs.readFile(filename, "utf8")) as {
        schemaVersion: number;
        imageDraft: { mode: string };
        settings: { imageOutputDirectory: string };
        imageHistory: unknown[];
      };
      expect(persisted.schemaVersion).toBe(16);
      expect(persisted.imageDraft.mode).toBe("image-edit");
      expect(persisted.settings.imageOutputDirectory).toBe("");
      expect(persisted.imageHistory).toEqual([]);

      const reloaded = await new JsonStore(filename).load();
      expect(reloaded.schemaVersion).toBe(16);
      expect(reloaded.imageDraft.mode).toBe("image-edit");
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("migrates the removed Gemma 31B selection without breaking persisted settings", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    state.settings.promptModelId = "google/gemma-4-31b-q4";
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.settings.promptModelId).toBe("qwen/qwen3.5-4b");
      const persisted = JSON.parse(await fs.readFile(filename, "utf8")) as {
        settings: { promptModelId: string };
      };
      expect(persisted.settings.promptModelId).toBe("qwen/qwen3.5-4b");
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("fills the default extension model for states saved before the setting existed", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    const { defaultExtensionModel: _defaultExtensionModel, ...legacySettings } = state.settings;
    await fs.writeFile(filename, JSON.stringify({
      ...state,
      schemaVersion: 11,
      settings: legacySettings
    }), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.settings.defaultExtensionModel).toBe("minimax_h3_ref2va");
      const persisted = JSON.parse(await fs.readFile(filename, "utf8")) as {
        settings: { defaultExtensionModel?: string };
      };
      expect(persisted.settings.defaultExtensionModel).toBe("minimax_h3_ref2va");
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("migrates the old Qwen native default to the official 20-step balanced profile", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    state.schemaVersion = 4;
    state.settings.defaultImageQualityProfile = "native";
    state.imageDraft.qualityProfile = "native";
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.schemaVersion).toBe(16);
      expect(loaded.settings.defaultImageQualityProfile).toBe("balanced-20");
      expect(loaded.imageDraft.qualityProfile).toBe("balanced-20");
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("moves a legacy extension prompt into the extension-only slot", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    state.schemaVersion = 9;
    state.draft.inputMode = "video";
    state.draft.promptVersions = [{
      id: "legacy-extension-prompt",
      label: "手动编辑",
      text: "legacy extension prompt",
      createdAt: new Date().toISOString()
    }];
    state.draft.activePromptVersion = 0;
    const { extensionPromptVersions: _extensionPromptVersions, extensionActivePromptVersion: _extensionActivePromptVersion, ...legacyDraft } = state.draft;
    await fs.writeFile(filename, JSON.stringify({ ...state, draft: legacyDraft }), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.draft.extensionPromptVersions?.[0]?.text).toBe("legacy extension prompt");
      expect(loaded.draft.promptVersions[0]?.text).not.toBe("legacy extension prompt");
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("migrates the legacy Turbo pseudo-model to H3 plus a LoRA selection", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    state.schemaVersion = 8;
    state.draft.modelId = "minimax_h3_fl2va_turbo";
    state.draft.videoLoras = [];
    state.draft.steps = 8;
    state.settings.defaultVideoModel = "minimax_h3_fl2va_turbo";
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.schemaVersion).toBe(16);
      expect(loaded.draft.modelId).toBe("minimax_h3_fl2va");
      expect(loaded.draft.videoLoras).toEqual([
        expect.objectContaining({
          id: "minimax-h3-lightx2v-turbo-4step-768p-v1.2",
          strength: 1,
          modelFamily: "minimax-h3"
        })
      ]);
      expect(loaded.settings.defaultVideoModel).toBe("minimax_h3_fl2va");
      expect(loaded.draft.steps).toBe(4);
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("keeps removed LoRAs as name-only history snapshots", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    state.history = [{
      mediaKind: "video",
      id: "history-removed-lora",
      title: "旧项目",
      createdAt: "2026-09-01T00:00:00.000Z",
      updatedAt: "2026-09-01T00:00:00.000Z",
      modelId: "minimax_h3_fl2va",
      outputFilename: "old.mp4",
      duration: 2,
      fps: 24,
      sourceWidth: 1920,
      sourceHeight: 1080,
      videoLoras: [{
        id: "minimax-h3-pink-fluffy-bunny-nsfw",
        name: "PinkFluffyBunny NSFW",
        filename: "PinkFluffyBunny-pruned-v1-rank128.safetensors",
        strength: 0.5,
        modelFamily: "minimax-h3",
        compatibleModelIds: ["minimax_h3_fl2va"],
        compatibleInputModes: ["image"],
        purpose: "content"
      }],
      files: []
    } as unknown as HistoryAsset];
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      const lora = loaded.history[0]?.videoLoras[0];
      const versionLora = loaded.history[0]?.versions[0]?.videoLoras[0];
      expect(lora).toMatchObject({
        id: "minimax-h3-pink-fluffy-bunny-nsfw",
        name: "PinkFluffyBunny NSFW",
        filename: "",
        strength: 0,
        historyOnly: true
      });
      expect(versionLora).toMatchObject({
        id: "minimax-h3-pink-fluffy-bunny-nsfw",
        filename: "",
        historyOnly: true
      });
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("migrates and persists the legacy Ref2V Turbo draft as the canonical LoRA profile", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    state.draft.modelId = "minimax_h3_ref2va_turbo";
    state.draft.videoLoras = [];
    state.draft.steps = 20;
    state.draft.fps = 12;
    state.draft.frameInterpolation = "rife2x";
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.draft).toMatchObject({
        modelId: "minimax_h3_ref2va",
        steps: 4,
        fps: 24,
        frameInterpolation: "off"
      });
      expect(loaded.draft.videoLoras.map((lora) => lora.id)).toEqual([
        H3_REF2V_TURBO_LORA_ID
      ]);

      const persisted = JSON.parse(await fs.readFile(filename, "utf8")) as typeof state;
      expect(persisted.draft.modelId).toBe("minimax_h3_ref2va");
      expect(persisted.draft.videoLoras.map((lora) => lora.id)).toEqual([
        H3_REF2V_TURBO_LORA_ID
      ]);
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("fills and persists a missing UI locale in an older state", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    const { uiLocale: _uiLocale, ...legacySettings } = state.settings;
    const legacyState = {
      ...state,
      schemaVersion: 7,
      settings: legacySettings
    };
    await fs.writeFile(filename, JSON.stringify(legacyState), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.settings.uiLocale).toBe("zh-CN");
      const persisted = JSON.parse(await fs.readFile(filename, "utf8")) as {
        settings: { uiLocale?: string };
      };
      expect(persisted.settings.uiLocale).toBe("zh-CN");
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("migrates an absent or invalid VRAM stall watchdog setting to the safe off value", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    const { vramStallWatchdogMinutes: _watchdog, ...legacySettings } = state.settings;
    await fs.writeFile(filename, JSON.stringify({
      ...state,
      schemaVersion: 16,
      settings: { ...legacySettings, vramStallWatchdogMinutes: 7 }
    }), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.settings.vramStallWatchdogMinutes).toBe(0);
      const persisted = JSON.parse(await fs.readFile(filename, "utf8")) as {
        settings: { vramStallWatchdogMinutes?: number };
      };
      expect(persisted.settings.vramStallWatchdogMinutes).toBe(0);
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("normalizes and persists legacy image project versions on load", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    await fs.writeFile(filename, JSON.stringify({
      ...state,
      imageHistory: [{
        mediaKind: "image",
        id: "project-legacy",
        title: "旧图片项目",
        createdAt: "2026-08-10T00:00:00.000Z",
        updatedAt: "2026-08-10T00:00:02.000Z",
        coverMode: "auto",
        nextVersionNumber: 1,
        versions: [{
          id: "generated-source",
          versionNumber: 0,
          kind: "source",
          taskId: "task-1",
          createdAt: "2026-08-10T00:00:01.000Z",
          modelId: "qwen-image-edit-2511",
          workflowPath: "builtin:image/qwen-image-edit-2511",
          prompt: "修复",
          promptVersion: 1,
          references: [],
          width: 1024,
          height: 1024,
          format: "png",
          file: { filename: "edit.png", subfolder: "", type: "output" }
        }]
      }]
    }), "utf8");

    try {
      const loaded = await new JsonStore(filename).load();
      expect(loaded.imageHistory[0]?.versions[0]).toMatchObject({
        versionNumber: 1,
        kind: "edit"
      });
      expect(loaded.imageHistory[0]?.tags).toEqual([]);
      const persisted = JSON.parse(await fs.readFile(filename, "utf8")) as {
        imageHistory: Array<{ versions: Array<{ kind: string; versionNumber: number }> }>;
      };
      expect(persisted.imageHistory[0]?.versions[0]).toMatchObject({
        versionNumber: 1,
        kind: "edit"
      });
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it("migrates retired prompt runtimes and models to ComfyUI Qwen", async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "aivideo-store-"));
    const filename = path.join(directory, "studio-state.json");
    const state = createDefaultState();
    state.settings.promptModelId = "qwen/qwen3.5-4b-unconcerned";
    state.settings.promptRuntime = "llama-server";
    state.settings.promptUseLmStudio = false;
    await fs.writeFile(filename, JSON.stringify(state), "utf8");

    try {
      const store = new JsonStore(filename);
      const loaded = await store.load();
      expect(loaded.settings.promptModelId).toBe("qwen/qwen3.5-4b");
      expect(loaded.settings.promptRuntime).toBe("comfyui");
      expect(loaded.settings.promptUseLmStudio).toBe(false);
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });
});
