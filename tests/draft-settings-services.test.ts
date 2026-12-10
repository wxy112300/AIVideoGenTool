import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createDefaultState } from "../src/core/defaults";
import type {
  AppState,
  Draft,
  HistoryAsset,
  HistoryMigrationProgress,
  ImageEditDraft,
  QueueTask,
  Settings
} from "../src/types";
import type { StateRepository } from "../electron/ports/state-repository";
import { DraftService } from "../electron/services/draft-service";
import {
  SettingsService,
  type SettingsHistoryMigrationPort
} from "../electron/services/settings-service";
import type { AppLogger } from "../src/infrastructure/app-logger";
import type {
  PreparedVideoHistoryMigration,
  VideoHistoryMigrationPlan
} from "../src/infrastructure/video-history-migration";
import { createHistoryPerformanceFixture } from "./fixtures/history-performance";

interface TestRepository extends StateRepository {
  snapshot(): AppState;
}

function createRepository(initial: AppState): TestRepository {
  let current = structuredClone(initial);
  return {
    load: vi.fn(async () => structuredClone(current)),
    get: () => current,
    getSettings: () => current.settings,
    update: vi.fn(async (mutator) => {
      const next = structuredClone(current);
      mutator(next);
      current = next;
      return current;
    }),
    updateWithoutSnapshot: vi.fn(async (mutator) => {
      const next = structuredClone(current);
      mutator(next);
      current = next;
    }),
    snapshot: () => current
  };
}

function createLogger(): AppLogger {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    fatal: vi.fn()
  } as unknown as AppLogger;
}

function createSettingsService(
  repository: TestRepository,
  overrides: Partial<ConstructorParameters<typeof SettingsService>[0]> = {}
): SettingsService {
  return new SettingsService({
    store: repository,
    logger: createLogger(),
    videoHistoryMigrationJournal: path.join(process.cwd(), "migration-journal.json"),
    resolveComfyOutputDirectory: vi.fn(async () => path.join(process.cwd(), "comfy-output")),
    sendState: vi.fn(),
    sendHistoryMigrationProgress: vi.fn(),
    clearRendererDirty: vi.fn(),
    ...overrides
  });
}

describe("immediate appearance persistence", () => {
  it("persists ordered model libraries without a storage migration and rejects relative roots", async () => {
    const initial = createDefaultState(), repository = createRepository(initial);
    const service = createSettingsService(repository);
    const roots = [path.resolve("second/models"), path.resolve("first/models")];
    const saved = await service.save({ ...initial.settings, modelDirectories: roots, modelDownloadDirectory: roots[1] }, "apply");
    expect(saved.settings.modelDirectories).toEqual(roots);
    expect(saved.settings.modelDirectory).toBe(roots[0]);
    expect(saved.settings.modelDownloadDirectory).toBeUndefined();
    const withEmpty = await service.save({ ...saved.settings, modelDirectories: [roots[0]!, "", roots[1]!] }, "apply");
    expect(withEmpty.settings.modelDirectories).toEqual([roots[0], "", roots[1]]);
    expect(saved.queue).toEqual(initial.queue);
    expect(saved.history).toEqual(initial.history);
    await expect(service.save({ ...saved.settings, modelDirectories: ["relative/models"] }, "apply")).rejects.toThrow("models");
    expect(repository.snapshot().settings.modelDirectories).toEqual([roots[0], "", roots[1]]);
  });
  it("saves only appearance and preserves unsaved settings, queue and native dirty guard", async () => {
    const initial = createDefaultState();
    const repository = createRepository(initial);
    const clearRendererDirty = vi.fn();
    const resolveComfyOutputDirectory = vi.fn();
    const sendState = vi.fn();
    const service = createSettingsService(repository, { clearRendererDirty, resolveComfyOutputDirectory, sendState });
    const appearance = { accent: "green", palette: "slate", depth: "0", motion: "reduced", historyMasonryColumns: 6, historyAlbumColumns: 10, showPerformanceMonitor: false } as const;
    const saved = await service.save({ ...initial.settings, outputDirectory: "UNSAVED", defaultVideoModel: "UNSAVED", appearance }, "appearance");
    expect(saved).toEqual({ ...initial, settings: { ...initial.settings, appearance } });
    expect(clearRendererDirty).not.toHaveBeenCalled();
    expect(resolveComfyOutputDirectory).not.toHaveBeenCalled();
    expect(sendState).toHaveBeenCalledWith(saved);
  });
});

function createMigrationPort(plan: VideoHistoryMigrationPlan): {
  migration: SettingsHistoryMigrationPort;
  spies: {
    plan: ReturnType<typeof vi.fn>;
    prepare: ReturnType<typeof vi.fn>;
    markCommitted: ReturnType<typeof vi.fn>;
    cleanup: ReturnType<typeof vi.fn>;
    rollback: ReturnType<typeof vi.fn>;
  };
} {
  const preparation: PreparedVideoHistoryMigration = {
    plan,
    journalFilename: path.join(process.cwd(), "migration-journal.json")
  };
  const planSpy = vi.fn(async (
    _history: HistoryAsset[],
    _oldDirectory: string,
    _newDirectory: string,
    _queue: QueueTask[]
  ) => plan);
  const prepareSpy = vi.fn(async (
    _plan: VideoHistoryMigrationPlan,
    _journalFilename: string,
    _onProgress: (progress: HistoryMigrationProgress) => void
  ) => preparation);
  const markCommittedSpy = vi.fn(async (_value: PreparedVideoHistoryMigration) => undefined);
  const cleanupSpy = vi.fn(async (
    _value: PreparedVideoHistoryMigration,
    _onProgress: (progress: HistoryMigrationProgress) => void
  ) => [] as string[]);
  const rollbackSpy = vi.fn(async (_value: PreparedVideoHistoryMigration) => undefined);
  return {
    migration: {
      plan: planSpy,
      prepare: prepareSpy,
      markCommitted: markCommittedSpy,
      cleanup: cleanupSpy,
      rollback: rollbackSpy
    },
    spies: {
      plan: planSpy,
      prepare: prepareSpy,
      markCommitted: markCommittedSpy,
      cleanup: cleanupSpy,
      rollback: rollbackSpy
    }
  };
}

describe("DraftService", () => {
  it("routes both draft kinds through a workspace-only save when available", async () => {
    const repository = createRepository(createDefaultState());
    repository.updateWorkspaceWithoutSnapshot = vi.fn(async mutator => {
      const { history, imageHistory, ...workspace } = repository.snapshot();
      const next = structuredClone(workspace); mutator(next);
      Object.assign(repository.snapshot(), next);
    });
    const service = new DraftService({ store: repository });
    await service.saveDraft({ ...repository.snapshot().draft, seed: 456 });
    await service.saveImageDraft({ ...repository.snapshot().imageDraft, seed: 789 });
    expect(repository.updateWorkspaceWithoutSnapshot).toHaveBeenCalledTimes(2);
    expect(repository.updateWithoutSnapshot).not.toHaveBeenCalled();
    expect(repository.update).not.toHaveBeenCalled();
    expect(repository.snapshot().draft.seed).toBe(456);
    expect(repository.snapshot().imageDraft.seed).toBe(789);
  });

  it("saves a draft without producing a full snapshot for a 920-record history", async () => {
    const initial = createDefaultState();
    const fixture = createHistoryPerformanceFixture(460);
    initial.history = fixture.videos;
    initial.imageHistory = fixture.images;
    const repository = createRepository(initial);
    const service = new DraftService({ store: repository });

    await service.saveDraft({ ...initial.draft, seed: 920 });

    expect(repository.updateWithoutSnapshot).toHaveBeenCalledTimes(1);
    expect(repository.update).not.toHaveBeenCalled();
    expect(repository.snapshot().draft.seed).toBe(920);
    expect(repository.snapshot().history).toHaveLength(460);
    expect(repository.snapshot().imageHistory).toHaveLength(460);
  });

  it("persists the active projection and independent mode snapshots as one update", async () => {
    const repository = createRepository(createDefaultState());
    const service = new DraftService({ store: repository });
    const current = repository.snapshot();
    const imageDraft: Draft = {
      ...current.draft,
      inputMode: "image",
      startImagePath: "still.png",
      modelId: "minimax_h3_fl2va"
    };
    const extensionDraft: Draft = {
      ...current.draft,
      inputMode: "video",
      sourceVideoPath: "extension.mp4",
      modelId: "minimax_h3_ref2va"
    };

    await service.saveDraft(extensionDraft, {
      imageToVideoDraft: imageDraft,
      videoExtensionDraft: extensionDraft
    });

    const persisted = repository.snapshot();
    expect(persisted.draft).toMatchObject({
      inputMode: "video",
      sourceVideoPath: "extension.mp4"
    });
    expect(persisted.imageToVideoDraft).toMatchObject({
      inputMode: "image",
      startImagePath: "still.png"
    });
    expect(persisted.videoExtensionDraft).toMatchObject({
      inputMode: "video",
      sourceVideoPath: "extension.mp4"
    });
    expect(repository.updateWithoutSnapshot).toHaveBeenCalledTimes(1);
  });

  it("normalizes image drafts before persistence while retaining the image workspace contract", async () => {
    const repository = createRepository(createDefaultState());
    const service = new DraftService({ store: repository });
    const incoming = {
      mode: "image-edit",
      pictures: [],
      nextPictureNumber: 0,
      promptVersions: [{
        id: "corrupt",
        label: "旧内容",
        text: "image-edit-prompt-input",
        createdAt: "invalid"
      }],
      activePromptVersion: 99,
      modelId: "",
      qualityProfile: "",
      targetResolution: "source",
      outputCount: 0,
      outputFormat: "jpeg",
      seed: 42
    } as ImageEditDraft;

    await service.saveImageDraft(incoming);

    expect(repository.snapshot().imageDraft).toMatchObject({
      mode: "image-edit",
      modelId: "qwen-image-edit-2511",
      qualityProfile: "balanced-20",
      outputCount: 1,
      outputFormat: "png",
      seed: 42
    });
    expect(repository.snapshot().imageDraft.promptVersions[0]?.text).toBe("");
  });
});

describe("SettingsService", () => {
  it("uses workspace saves for appearance and ordinary settings while keeping draft policy separate", async () => {
    const repository = createRepository(createDefaultState());
    repository.updateWorkspace = vi.fn(async mutator => {
      const { history, imageHistory, ...workspace } = repository.snapshot();
      const next = structuredClone(workspace); mutator(next);
      Object.assign(repository.snapshot(), next);
      return repository.snapshot();
    });
    const service = createSettingsService(repository), draft = structuredClone(repository.snapshot().draft);
    await service.save({ ...repository.snapshot().settings, appearance: { ...repository.snapshot().settings.appearance, historyMasonryColumns: 6 } }, "appearance");
    await service.save({ ...repository.snapshot().settings, modelDownloadSource: "huggingface" });
    expect(repository.updateWorkspace).toHaveBeenCalledTimes(2);
    expect(repository.update).not.toHaveBeenCalled();
    expect(repository.snapshot().draft).toEqual(draft);
    expect(repository.snapshot().settings.appearance.historyMasonryColumns).toBe(6);
  });

  it("migrates legacy model download preferences and persists explicit sources without changing drafts", async () => {
    const initial = createDefaultState();
    const repository = createRepository(initial), service = createSettingsService(repository);
    await service.save({ ...initial.settings, hfMirrorEnabled: true });
    expect(repository.snapshot().settings.modelDownloadSource).toBe("hf-mirror");
    await service.save({ ...repository.snapshot().settings, modelDownloadSource: "huggingface" });
    expect(repository.snapshot().settings.hfMirrorEnabled).toBe(false);
    await service.save({ ...repository.snapshot().settings, modelDownloadSource: "custom", modelDownloadCustomUrl: "https://mirror.example/" });
    expect(repository.snapshot().settings.modelDownloadCustomUrl).toBe("https://mirror.example");
    await expect(service.save({ ...repository.snapshot().settings, modelDownloadCustomUrl: "https://mirror.example/path" })).rejects.toThrow("MODEL_DOWNLOAD_INVALID");
    expect(repository.snapshot().draft).toEqual(initial.draft);
  });
  it("saves the opt-in Strata backend without changing drafts or the legacy runtime fields", async () => {
    const initial = createDefaultState();
    const repository = createRepository(initial);
    await createSettingsService(repository).save({ ...initial.settings, promptModelId: "strata/qwen3.8-flash-next-iq3_xxs" });
    expect(repository.snapshot().settings.promptModelId).toBe("strata/qwen3.8-flash-next-iq3_xxs");
    expect(repository.snapshot().draft).toEqual(initial.draft);
    expect(repository.snapshot().settings.promptRuntime).toBe(initial.settings.promptRuntime);
  });
  it("saves independent Strata preparation without changing prompt selection or drafts", async () => {
    const initial = createDefaultState();
    const repository = createRepository(initial);
    await createSettingsService(repository).save({ ...initial.settings, strataInstallDirectory: " D:\\Strata ", strataModelDirectory: "D:\\Strata-models", strataPort: 43129 });
    expect(repository.snapshot().settings).toMatchObject({ strataInstallDirectory: "D:\\Strata", strataModelDirectory: "D:\\Strata-models", strataPort: 43129, promptModelId: initial.settings.promptModelId, promptRuntime: initial.settings.promptRuntime });
    expect(repository.snapshot().draft).toEqual(initial.draft);
    expect(repository.snapshot().queue).toEqual(initial.queue);
  });

  it("persists an explicitly chosen Strata port 8080", async () => {
    const initial = createDefaultState();
    const repository = createRepository(initial);
    await createSettingsService(repository).save({ ...initial.settings, strataPort: 8080 });
    expect(repository.snapshot().settings.strataPort).toBe(8080);
  });
  it.each([80, NaN, 65536, 43127.5])("rejects invalid Strata port %s before persistence", async (strataPort) => {
    const initial = createDefaultState();
    const repository = createRepository(initial);
    await expect(createSettingsService(repository).save({ ...initial.settings, strataPort })).rejects.toThrow("Strata");
    expect(repository.snapshot()).toEqual(initial);
  });
  it("preserves edited video drafts when default models change", async () => {
    const initial = createDefaultState();
    initial.settings.imageInputLibraryDirectory = path.join(process.cwd(), "input-library");
    initial.draft.prompt = "active draft stays edited";
    initial.imageToVideoDraft = {
      ...initial.draft,
      inputMode: "image",
      prompt: "image-to-video stays edited",
      startImagePath: "edited-source.png",
      modelId: "edited-i2v-model"
    };
    initial.videoExtensionDraft = {
      ...initial.draft,
      inputMode: "video",
      prompt: "video extension stays edited",
      sourceVideoPath: "edited-extension.mp4",
      modelId: "edited-extension-model"
    };
    const repository = createRepository(initial);
    const service = createSettingsService(repository);

    await service.save({
      ...initial.settings,
      defaultVideoModel: "new-video-default",
      promptModelId: "new-prompt-default"
    });

    const saved = repository.snapshot();
    expect(saved.draft.prompt).toBe("active draft stays edited");
    expect(saved.imageToVideoDraft).toMatchObject({
      prompt: "image-to-video stays edited",
      startImagePath: "edited-source.png",
      modelId: "edited-i2v-model"
    });
    expect(saved.videoExtensionDraft).toMatchObject({
      prompt: "video extension stays edited",
      sourceVideoPath: "edited-extension.mp4",
      modelId: "edited-extension-model"
    });
    expect(saved.settings).toMatchObject({
      defaultVideoModel: "new-video-default",
      promptModelId: "new-prompt-default"
    });
  });

  it("applies saved H3 acceleration settings to waiting tasks without changing running or terminal tasks", async () => {
    const initial = createDefaultState();
    initial.settings.imageInputLibraryDirectory = path.join(process.cwd(), "input-library");
    const oldPolicy = {
      attentionMode: "sage" as const,
      attentionOwner: "sage" as const,
      sparseAttentionMode: "off" as const,
      runtimeMode: "compatibility" as const,
      comfyCompilerMode: "auto" as const,
      spectrumEnabled: true,
      previewEnabled: false,
      allowed: true,
      reasons: []
    };
    initial.queue = [
      {
        id: "waiting-h3",
        taskType: "generation",
        status: "waiting",
        modelId: "minimax_h3_fl2va",
        attentionMode: "sage",
        h3SparseAttentionMode: "auto",
        h3RuntimeMode: "compatibility",
        h3ComfyCompilerMode: "auto",
        h3ExecutionPolicy: oldPolicy,
        spectrumMode: "balanced",
        videoLoras: [],
        updatedAt: "2026-01-01T00:00:00.000Z"
      } as QueueTask,
      {
        id: "legacy-waiting-h3",
        taskType: "generation",
        status: "waiting",
        modelId: "minimax_h3_fl2va",
        attentionMode: "sage",
        updatedAt: "2026-01-01T00:00:00.000Z"
      } as QueueTask,
      {
        id: "waiting-upscale",
        taskType: "upscale",
        status: "waiting",
        modelId: "minimax_h3_fl2va",
        attentionMode: "sage",
        h3SparseAttentionMode: "auto",
        h3RuntimeMode: "compatibility",
        h3ComfyCompilerMode: "auto",
        h3ExecutionPolicy: oldPolicy,
        videoLoras: [],
        h3NativeInput: {
          attentionMode: "sage",
          h3SparseAttentionMode: "auto",
          h3RuntimeMode: "compatibility",
          h3ComfyCompilerMode: "auto"
        }
      } as unknown as QueueTask,
      {
        id: "running-h3",
        taskType: "generation",
        status: "running",
        modelId: "minimax_h3_fl2va",
        attentionMode: "sage",
        h3SparseAttentionMode: "auto",
        h3RuntimeMode: "compatibility",
        h3ComfyCompilerMode: "auto",
        h3ExecutionPolicy: oldPolicy,
        updatedAt: "2026-01-01T00:00:00.000Z"
      } as QueueTask,
      {
        id: "failed-h3",
        taskType: "generation",
        status: "failed",
        modelId: "minimax_h3_fl2va",
        attentionMode: "sage",
        h3SparseAttentionMode: "auto",
        h3RuntimeMode: "compatibility",
        h3ComfyCompilerMode: "auto",
        h3ExecutionPolicy: oldPolicy,
        updatedAt: "2026-01-01T00:00:00.000Z"
      } as QueueTask
    ];
    const repository = createRepository(initial);
    const sendState = vi.fn();
    const clearRendererDirty = vi.fn();
    const service = createSettingsService(repository, {
      sendState,
      clearRendererDirty
    });
    const nextSettings: Settings = {
      ...initial.settings,
      h3AttentionMode: "comfy-kitchen",
      h3SparseAttentionMode: "sol-attn",
      h3RuntimeMode: "native",
      h3ComfyCompilerMode: "disabled",
      uiLocale: "en-US"
    };

    await service.save(nextSettings);

    const persisted = repository.snapshot();
    expect(persisted.settings.uiLocale).toBe("en-US");
    expect(persisted.queue.find((task) => task.id === "waiting-h3")).toMatchObject({
      attentionMode: "comfy-kitchen",
      h3SparseAttentionMode: "sol-attn",
      h3RuntimeMode: "native",
      h3ComfyCompilerMode: "disabled",
      h3ExecutionPolicy: {
        attentionMode: "comfy-kitchen",
        attentionOwner: "comfy-kitchen",
        sparseAttentionMode: "sol-attn",
        runtimeMode: "native",
        comfyCompilerMode: "disabled",
        spectrumEnabled: true,
        previewEnabled: false,
        allowed: true,
        reasons: []
      }
    });
    expect(persisted.queue.find((task) => task.id === "legacy-waiting-h3")).toMatchObject({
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
    expect(persisted.queue.find((task) => task.id === "waiting-upscale")).toMatchObject({
      attentionMode: "comfy-kitchen",
      h3SparseAttentionMode: "sol-attn",
      h3RuntimeMode: "native",
      h3ComfyCompilerMode: "disabled",
      h3NativeInput: {
        attentionMode: "comfy-kitchen",
        h3SparseAttentionMode: "sol-attn",
        h3RuntimeMode: "native",
        h3ComfyCompilerMode: "disabled"
      }
    });
    expect(persisted.queue.find((task) => task.id === "running-h3")).toMatchObject({
      attentionMode: "sage",
      h3SparseAttentionMode: "auto",
      h3RuntimeMode: "compatibility",
      h3ComfyCompilerMode: "auto",
      h3ExecutionPolicy: oldPolicy
    });
    expect(persisted.queue.find((task) => task.id === "failed-h3")).toMatchObject({
      attentionMode: "sage",
      h3SparseAttentionMode: "auto",
      h3RuntimeMode: "compatibility",
      h3ComfyCompilerMode: "auto",
      h3ExecutionPolicy: oldPolicy
    });
    expect(sendState).toHaveBeenCalledTimes(1);
    expect(clearRendererDirty).toHaveBeenCalledTimes(1);
  });

  it("runs output-directory migration through the copy-first gate before committing settings", async () => {
    const outputRoot = path.join(process.cwd(), "comfy-output");
    const oldDirectory = path.join(outputRoot, "old");
    const newDirectory = path.join(outputRoot, "new");
    const initial = createDefaultState();
    initial.settings.outputDirectory = oldDirectory;
    initial.settings.imageInputLibraryDirectory = path.join(process.cwd(), "input-library");
    const repository = createRepository(initial);
    const plan: VideoHistoryMigrationPlan = {
      oldDirectory,
      newDirectory,
      entries: [],
      missing: [],
      conflicts: [],
      totalBytes: 0
    };
    const { migration, spies } = createMigrationPort(plan);
    const progress: HistoryMigrationProgress[] = [];
    const service = createSettingsService(repository, {
      migration,
      resolveComfyOutputDirectory: vi.fn(async () => outputRoot),
      sendHistoryMigrationProgress: (value) => progress.push(value)
    });

    const next = await service.save({
      ...initial.settings,
      outputDirectory: newDirectory
    }, "migrate-video-history");

    expect(next.settings.outputDirectory).toBe(newDirectory);
    expect(spies.plan).toHaveBeenCalledWith([], oldDirectory, newDirectory, [], expect.any(Function));
    expect(spies.prepare).toHaveBeenCalledTimes(1);
    expect(spies.markCommitted).toHaveBeenCalledTimes(1);
    expect(spies.cleanup).toHaveBeenCalledTimes(1);
    expect(spies.rollback).not.toHaveBeenCalled();
    expect(progress.map((item) => item.phase)).toEqual([
      "scanning",
      "scanning",
      "committing",
      "completed"
    ]);
    expect(service.isHistoryMigrationRunning()).toBe(false);
  });

  it("commits migrated JointAV manifest and payload paths to history", async () => {
    const outputRoot = path.join(process.cwd(), "comfy-output");
    const oldDirectory = path.join(outputRoot, "old");
    const newDirectory = path.join(outputRoot, "new");
    const initial = createDefaultState();
    initial.settings.outputDirectory = oldDirectory;
    initial.settings.imageInputLibraryDirectory = path.join(process.cwd(), "input-library");
    initial.history = [{
      id: "asset-1",
      files: [],
      versions: [{
        id: "version-1",
        files: [],
        h3ContinuationData: {
          status: "available",
          artifact: {
            manifest: {
              filename: "h3av_artifact-001.json",
              subfolder: "h3-native-av",
              type: "output",
              absolutePath: path.join(oldDirectory, "h3-native-av", "h3av_artifact-001.json")
            },
            payload: {
              filename: "h3av_artifact-001.safetensors",
              subfolder: "h3-native-av",
              type: "output",
              absolutePath: path.join(oldDirectory, "h3-native-av", "h3av_artifact-001.safetensors")
            }
          }
        }
      }]
    } as unknown as HistoryAsset];
    const queuedArtifact = structuredClone(
      initial.history[0]!.versions[0]!.h3ContinuationData!.artifact!
    );
    const owner = { ownerPath: structuredClone(queuedArtifact.payload), aliasPaths: [structuredClone(queuedArtifact.payload)] };
    const version = initial.history[0]!.versions[0]!;
    version.h3AvAsset = owner as unknown as NonNullable<typeof version.h3AvAsset>;
    version.h3ContinuationData!.asset = structuredClone(version.h3AvAsset);
    initial.videoExtensionDraft = structuredClone(initial.draft);
    initial.videoExtensionDraft.h3ContextLatentPath = queuedArtifact.payload.absolutePath;
    initial.videoExtensionDraft.h3ContinuumArtifactPath = queuedArtifact.manifest.absolutePath;
    initial.queue = [{
      id: "upscale-1",
      taskType: "upscale",
      upscaleMode: "h3-native",
      sourceAssetId: "asset-1",
      sourceVersionId: "version-1",
      h3NativeInput: { artifact: queuedArtifact }
    } as unknown as AppState["queue"][number]];
    const plan: VideoHistoryMigrationPlan = {
      oldDirectory,
      newDirectory,
      entries: [
        {
          sourcePath: path.join(oldDirectory, "h3-native-av", "h3av_artifact-001.json"),
          targetPath: path.join(newDirectory, "h3-native-av", "h3av_artifact-001.json"),
          size: 1,
          hash: "manifest-hash",
          references: [{
            kind: "history",
            assetId: "asset-1",
            versionId: "version-1",
            fileIndex: 0,
            artifactKind: "manifest"
          }],
          targetReady: true,
          createdTarget: true
        },
        {
          sourcePath: path.join(oldDirectory, "h3-native-av", "h3av_artifact-001.safetensors"),
          targetPath: path.join(newDirectory, "h3-native-av", "h3av_artifact-001.safetensors"),
          size: 1,
          hash: "payload-hash",
          references: [{
            kind: "history",
            assetId: "asset-1",
            versionId: "version-1",
            fileIndex: 1,
            artifactKind: "payload"
          }],
          targetReady: true,
          createdTarget: true
        }
      ],
      missing: [],
      conflicts: [],
      totalBytes: 2
    };
    const repository = createRepository(initial);
    const { migration } = createMigrationPort(plan);
    const service = createSettingsService(repository, {
      migration,
      resolveComfyOutputDirectory: vi.fn(async () => outputRoot)
    });

    await service.save({
      ...initial.settings,
      outputDirectory: newDirectory
    }, "migrate-video-history");

    const artifact = repository.snapshot().history[0]?.versions[0]?.h3ContinuationData?.artifact;
    expect(artifact?.manifest.absolutePath).toBe(plan.entries[0]?.targetPath);
    expect(artifact?.payload.absolutePath).toBe(plan.entries[1]?.targetPath);
    const queued = repository.snapshot().queue[0];
    expect(queued?.taskType === "upscale" ? queued.h3NativeInput?.artifact.manifest.absolutePath : "")
      .toBe(plan.entries[0]?.targetPath);
    expect(queued?.taskType === "upscale" ? queued.h3NativeInput?.artifact.payload.absolutePath : "")
      .toBe(plan.entries[1]?.targetPath);
    const saved = repository.snapshot();
    const savedVersion = saved.history[0]!.versions[0]!;
    expect(savedVersion.h3AvAsset?.ownerPath.absolutePath).toBe(plan.entries[1]?.targetPath);
    expect(savedVersion.h3AvAsset?.aliasPaths[0]?.absolutePath).toBe(plan.entries[1]?.targetPath);
    expect(savedVersion.h3ContinuationData?.asset?.ownerPath.absolutePath).toBe(plan.entries[1]?.targetPath);
    expect(saved.videoExtensionDraft.h3ContextLatentPath).toBe(plan.entries[1]?.targetPath);
    expect(saved.videoExtensionDraft.h3ContinuumArtifactPath).toBe(plan.entries[0]?.targetPath);
  });

  it("rejects an output directory outside the selected ComfyUI output root", async () => {
    const outputRoot = path.join(process.cwd(), "comfy-output");
    const initial = createDefaultState();
    initial.settings.outputDirectory = path.join(outputRoot, "old");
    initial.settings.imageInputLibraryDirectory = path.join(process.cwd(), "input-library");
    const repository = createRepository(initial);
    const plan: VideoHistoryMigrationPlan = {
      oldDirectory: initial.settings.outputDirectory,
      newDirectory: path.join(process.cwd(), "outside"),
      entries: [],
      missing: [],
      conflicts: [],
      totalBytes: 0
    };
    const { migration, spies } = createMigrationPort(plan);
    const service = createSettingsService(repository, {
      migration,
      resolveComfyOutputDirectory: vi.fn(async () => outputRoot)
    });

    await expect(service.save({
      ...initial.settings,
      outputDirectory: path.join(process.cwd(), "outside")
    }, "migrate-video-history")).rejects.toThrow("必须位于当前 ComfyUI output 目录内");
    expect(spies.plan).not.toHaveBeenCalled();
  });
});
