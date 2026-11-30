import { describe, expect, it } from "vitest";
import type { AssetVersion, HistoryAsset, QueueTask, TaskPerformanceStats } from "../src/types";
import { createLongVideoLayout } from "../src/core/long-video/layout";
import {
  estimateQueueRemainingSeconds,
  estimateQueueTaskRemainingSeconds,
  estimateQueueTaskSeconds
} from "../src/core/queue-estimator";

const performance = (durationSeconds: number) => ({ durationSeconds } as TaskPerformanceStats);

function videoHistory(
  durationSeconds: number,
  options: Partial<AssetVersion> & { resolution?: number; inputMode?: "image" | "video" } = {}
): HistoryAsset {
  const {
    resolution = 480,
    inputMode = "image",
    ...versionOptions
  } = options;
  const version = {
    id: `version-${durationSeconds}-${resolution}`,
    kind: "original",
    createdAt: "2026-08-15T00:02:00.000Z",
    startedAt: "2026-08-15T00:00:00.000Z",
    outputFilename: "output.mp4",
    modelId: "minimax_h3_fl2va",
    width: 848,
    height: resolution === 720 ? 1280 : 848,
    duration: 5,
    fps: 24,
    files: [],
    ...versionOptions,
    performanceStats: performance(durationSeconds)
  } as AssetVersion;
  return {
    mediaKind: "video",
    id: `asset-${durationSeconds}-${resolution}`,
    taskId: `task-${durationSeconds}`,
    title: "test",
    outputFilename: "output.mp4",
    createdAt: version.createdAt,
    updatedAt: version.createdAt,
    modelId: "minimax_h3_fl2va",
    duration: 5,
    resolution,
    prompt: "test",
    seed: 1,
    inputMode,
    comfyPromptId: "prompt",
    comfyOutputs: {},
    files: [],
    versions: [version]
  } as HistoryAsset;
}

function task(overrides: Partial<QueueTask> = {}): QueueTask {
  return {
    id: "task",
    taskType: "generation",
    status: "waiting",
    createdAt: "2026-08-15T00:00:00.000Z",
    updatedAt: "2026-08-15T00:00:00.000Z",
    outputFilename: "output.mp4",
    modelId: "minimax_h3_fl2va",
    workflowPath: "workflow",
    prompt: "test",
    promptVersion: 1,
    startImagePath: "start.png",
    sourceWidth: 848,
    sourceHeight: 480,
    endImagePath: "",
    ratio: "16:9",
    resolution: 480,
    duration: 5,
    fps: 24,
    frameInterpolation: "off",
    motion: "natural",
    seed: 1,
    keepSeedOnCopy: false,
    ...overrides
  } as QueueTask;
}

describe("queue duration estimator", () => {
  it("matches Full Runs by layout using measured time and keeps short-video history separate", () => {
    const layout = createLongVideoLayout(60, 6);
    const matching = videoHistory(900, {
      duration: 59.9, fps: 48,
      longVideoExecution: { profile: { executionMode: "full_run", steps: 20 }, script: { layout } } as AssetVersion["longVideoExecution"]
    });
    const otherLayout = videoHistory(2100, {
      duration: 60, fps: 48,
      longVideoExecution: {
        profile: { executionMode: "full_run", steps: 20 }, script: { layout: createLongVideoLayout(60, 5) }
      } as AssetVersion["longVideoExecution"]
    });
    const legacy = structuredClone(matching);
    legacy.versions[0]!.performanceStats = undefined;
    const native = videoHistory(40);
    const fullRun = task({ duration: 60, steps: 20, fps: 24, longVideoPlan: { layout, pages: [], revision: 0, sharedPreamble: false } });
    expect(estimateQueueTaskSeconds(fullRun, { video: [legacy, native] })).toBeNull();
    expect(estimateQueueTaskSeconds(fullRun, { video: [legacy, native, otherLayout, matching] })).toBe(900);
    expect(estimateQueueTaskSeconds(task(), { video: [legacy, otherLayout, matching, native] })).toBe(40);
  });
  it("matches the closest model and generation parameters instead of averaging all history", () => {
    const history = {
      video: [
        videoHistory(40, { resolution: 480 }),
        videoHistory(120, { resolution: 720 })
      ]
    };
    expect(estimateQueueTaskSeconds(task({ resolution: 720 }), history)).toBe(120);
  });

  it("uses a robust median for repeated matching runs", () => {
    const history = {
      video: [
        videoHistory(90),
        videoHistory(110),
        videoHistory(1000)
      ]
    };
    expect(estimateQueueTaskSeconds(task(), history)).toBe(110);
  });

  it("matches JointAV-enabled and video-only history separately", () => {
    const history = {
      video: [
        videoHistory(200, { h3SaveJointAv: true }),
        videoHistory(100, { h3SaveJointAv: false })
      ]
    };
    expect(estimateQueueTaskSeconds(task({ h3SaveJointAv: true }), history)).toBe(200);
    expect(estimateQueueTaskSeconds(task({ h3SaveJointAv: false }), history)).toBe(100);
  });

  it("matches the unified latent output modes separately", () => {
    const history = {
      video: [
        videoHistory(220, { h3LatentSaveMode: "all" }),
        videoHistory(110, { h3LatentSaveMode: "joint-av" })
      ]
    };
    expect(estimateQueueTaskSeconds(task({ h3LatentSaveMode: "all" }), history)).toBe(220);
    expect(estimateQueueTaskSeconds(task({ h3LatentSaveMode: "joint-av" }), history)).toBe(110);
  });

  it("uses the complete recorded duration for a matching composite H3 1080 task", () => {
    const history = {
      video: [videoHistory(420, { resolution: 1080, h3SaveJointAv: true })]
    };
    expect(estimateQueueTaskSeconds(task({
      resolution: 720,
      h3DeliveryResolution: 1080,
      h3SaveJointAv: true
    }), history)).toBe(420);
  });

  it("scales a matching history sample by the newly generated duration", () => {
    const sample = videoHistory(100, {
      inputMode: "video",
      duration: 15
    });
    sample.trimStartSeconds = 0;
    sample.trimEndSeconds = 10;
    sample.sourceVideoDuration = 10;
    const history = {
      video: [sample]
    };
    const extension = task({
      taskType: "extension",
      duration: 5,
      sourceVideoPath: "source.mp4",
      sourceVideoDuration: 10,
      trimStartSeconds: 0,
      trimEndSeconds: 10,
      sourceWidth: 848,
      sourceHeight: 480,
      modelProfile: "q3_k_m",
      maxGeneratedFrames: 49,
      overlapFrames: 16,
      unloadBetweenStages: true
    }) as QueueTask;
    expect(estimateQueueTaskSeconds(extension, history)).toBe(100);
  });

  it("uses workload scaling when history has a shorter run", () => {
    const history = { video: [videoHistory(100)] };
    const longer = task({ duration: 15 });
    const estimate = estimateQueueTaskSeconds(longer, history);
    expect(estimate).toBeGreaterThan(250);
    expect(estimate).toBeLessThan(275);
  });

  it("borrows a same-family precision variant without mixing unrelated models", () => {
    const history = { video: [videoHistory(100)] };
    expect(estimateQueueTaskSeconds(task({ modelId: "minimax_h3_fl2va_int4" }), history)).toBe(100);
    expect(estimateQueueTaskSeconds(task({ modelId: "unrelated-model" }), history)).toBeNull();
  });

  it("blends history with observed progress without trusting a non-linear early step", () => {
    const history = { video: [videoHistory(100)] };
    const running = task({
      status: "running",
      progress: 50,
      startedAt: "2026-08-15T00:01:00.000Z"
    });
    const remaining = estimateQueueTaskRemainingSeconds(
      running,
      history,
      Date.parse("2026-08-15T00:02:00.000Z")
    );
    expect(remaining).toBeGreaterThan(30);
    expect(remaining).toBeLessThan(70);
  });

  it("sums waiting work and includes image batches from image history", () => {
    const imageHistory = [{
      mediaKind: "image",
      id: "project",
      title: "test",
      createdAt: "2026-08-15T00:02:00.000Z",
      updatedAt: "2026-08-15T00:02:00.000Z",
      coverMode: "auto",
      nextVersionNumber: 2,
      versions: [{
        id: "image-version",
        versionNumber: 1,
        kind: "edit",
        createdAt: "2026-08-15T00:02:00.000Z",
        startedAt: "2026-08-15T00:00:00.000Z",
        modelId: "qwen-image-edit-2511",
        workflowPath: "image-workflow",
        prompt: "edit",
        promptVersion: 1,
        references: [{ id: "picture", pictureNumber: 1, absolutePath: "input.png", width: 1024, height: 768 }],
        qualityProfile: "balanced",
        targetResolution: "source",
        outputCount: 1,
        width: 1024,
        height: 768,
        format: "png",
        file: { filename: "image.png", subfolder: "", type: "output" },
        performanceStats: performance(12)
      }]
    }] as const;
    const imageTask = {
      ...task(),
      id: "image-task",
      taskType: "image-generation",
      modelId: "qwen-image-edit-2511",
      pictures: [{ id: "picture", pictureNumber: 1, absolutePath: "input.png", width: 1024, height: 768 }],
      projectId: "project",
      prompt: "edit",
      promptVersion: 1,
      qualityProfile: "balanced",
      targetResolution: "source",
      outputCount: 2,
      outputFormat: "png",
      runs: [
        { id: "run-1", index: 0, seed: 1, status: "waiting" },
        { id: "run-2", index: 1, seed: 2, status: "waiting" }
      ]
    } as QueueTask;
    expect(estimateQueueTaskSeconds(imageTask, { video: [], image: imageHistory })).toBe(24);
    expect(estimateQueueRemainingSeconds([imageTask], { video: [], image: imageHistory })).toBe(24);

    const runningImageTask = {
      ...imageTask,
      status: "running",
      progress: 50,
      startedAt: "2026-08-15T00:01:00.000Z"
    } as QueueTask;
    expect(estimateQueueTaskRemainingSeconds(
      runningImageTask,
      { video: [], image: imageHistory },
      Date.parse("2026-08-15T00:02:00.000Z")
    )).toBeGreaterThan(5);
  });

  it("keeps a partial queue total visible while a new task is still learning", () => {
    const history = { video: [videoHistory(100)] };
    const known = task({ id: "known" });
    const unknown = task({ id: "unknown", modelId: "new-model-without-history" });
    expect(estimateQueueRemainingSeconds([known, unknown], history)).toBe(100);
  });
});
