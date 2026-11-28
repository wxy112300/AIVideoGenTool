import { describe, expect, it } from "vitest";
import type { HistoryAsset } from "../src/types.js";
import {
  filterHistoryAssets,
  filterImageHistoryProjects,
  historyFilterForKind,
  historyFilterSignature,
  normalizeHistoryFilter
} from "../src/core/history-filter.ts";
import {
  LEGACY_ORIGINAL_PROMPT_MAX_WORDS,
  resolveHistoryPromptSource,
  stripLoraPromptPrefixes
} from "../src/core/history-prompt.ts";
import { promptSourceOf } from "../src/core/queue-task-factory.ts";
import { createDefaultState } from "../src/core/defaults.ts";

const video = (id: string, overrides: Partial<HistoryAsset> = {}): HistoryAsset => ({
  mediaKind: "video",
  id,
  taskId: id,
  title: id,
  outputFilename: `${id}.mp4`,
  createdAt: "2026-08-11T00:00:00.000Z",
  updatedAt: "2026-08-11T00:00:00.000Z",
  modelId: "minimax_h3_fl2va",
  favorite: false,
  rating: null,
  tags: [],
  duration: 5,
  resolution: 480,
  prompt: "",
  seed: 1,
  comfyPromptId: id,
  comfyOutputs: {},
  files: [],
  versions: [],
  ...overrides
});

describe("history prompt source classification and filtering", () => {
  it("strips leading LoRA trigger words before inspecting legacy prompts", () => {
    const stripped = stripLoraPromptPrefixes(
      "r34l1sm, Facial Realism: For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      [
        {
          id: "h3-realism",
          name: "Realism",
          filename: "realism.safetensors",
          strength: 0.7,
          compatibleModelIds: ["minimax_h3_fl2va"],
          compatibleInputModes: ["image"],
          promptPrefixes: ["r34l1sm"]
        },
        {
          id: "h3-facial",
          name: "Facial",
          filename: "facial.safetensors",
          strength: 0.7,
          compatibleModelIds: ["minimax_h3_fl2va"],
          compatibleInputModes: ["image"],
          promptPrefixes: ["Facial Realism"]
        }
      ]
    );
    expect(stripped.startsWith("For the target video, at 0.00 seconds")).toBe(true);
  });

  it("prefers explicit promptSource over legacy heuristics", () => {
    expect(resolveHistoryPromptSource(video("a", {
      promptSource: "original",
      prompt: "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced."
    }))).toBe("original");

    expect(resolveHistoryPromptSource(video("b", {
      promptSource: "enhanced",
      prompt: "short prompt"
    }))).toBe("enhanced");
  });

  it("classifies legacy records by template signatures and the 300-word threshold", () => {
    const atLimit = Array.from({ length: LEGACY_ORIGINAL_PROMPT_MAX_WORDS }, (_, i) => `word${i}`).join(" ");
    const overLimit = Array.from({ length: LEGACY_ORIGINAL_PROMPT_MAX_WORDS + 1 }, (_, i) => `word${i}`).join(" ");

    const records = [
      video("handwritten-zh", { prompt: "一个女孩在海边慢慢回头微笑，海风吹起她的长发" }),
      video("handwritten-300", { prompt: atLimit }),
      video("enhanced-over-300", { prompt: overLimit }),
      video("enhanced-i2va", {
        prompt: "r34l1sm, For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
        videoLoras: [{
          id: "h3-realism",
          name: "Realism",
          filename: "realism.safetensors",
          strength: 0.7,
          compatibleModelIds: ["minimax_h3_fl2va"],
          compatibleInputModes: ["image"],
          promptPrefixes: ["r34l1sm"]
        }]
      }),
      video("enhanced-fl2va", {
        prompt: "How the reference pictures align with the target video — Picture 1 (from Shot 1) aligns with the 0.00-second mark."
      }),
      video("enhanced-continuum", {
        prompt: "Continuation of Chunk 1. She steps forward."
      }),
      video("enhanced-storyboard", {
        prompt: "[Shot 1] 0.00-3.00s camera pushes in slowly. [Shot 2] close-up."
      })
    ];

    expect(filterHistoryAssets(records, { promptSource: "original" }).map((item) => item.id).sort())
      .toEqual(["handwritten-300", "handwritten-zh"]);
    expect(filterHistoryAssets(records, { promptSource: "enhanced" }).map((item) => item.id).sort())
      .toEqual([
        "enhanced-continuum",
        "enhanced-fl2va",
        "enhanced-i2va",
        "enhanced-over-300",
        "enhanced-storyboard"
      ]);
  });

  it("ignores promptSource filter for image history while preserving it for video", () => {
    const filter = normalizeHistoryFilter({ promptSource: "original" });
    expect(historyFilterForKind(filter, "image").promptSource).toBeUndefined();
    expect(historyFilterForKind(filter, "video").promptSource).toBe("original");
  });

  it("resolves draft promptSource from explicit source or legacy expanded label", () => {
    const state = createDefaultState();
    state.draft.promptVersions = [
      { id: "v1", label: "手动编辑", text: "cat running", createdAt: "2026-08-11T00:00:00.000Z" },
      { id: "v2", label: "扩写 1", text: "expanded", createdAt: "2026-08-11T00:00:01.000Z" }
    ];
    state.draft.activePromptVersion = 0;
    expect(promptSourceOf(state.draft)).toBe("original");
    state.draft.activePromptVersion = 1;
    expect(promptSourceOf(state.draft)).toBe("enhanced");
  });

  it("filters video and image history by space-separated prompt keywords", () => {
    const videos = [
      video("beach-smile", { prompt: "一个女孩在海边慢慢回头微笑，海风吹起长发" }),
      video("city-night", { prompt: "Neon rain in Tokyo street, slow camera push in" }),
      video("beach-run", { prompt: "一个男孩在海边奔跑" })
    ];
    expect(filterHistoryAssets(videos, { promptQuery: "海边 微笑" }).map((item) => item.id)).toEqual(["beach-smile"]);
    expect(filterHistoryAssets(videos, { promptQuery: "  NEON   camera " }).map((item) => item.id)).toEqual(["city-night"]);
    expect(historyFilterSignature({ promptQuery: "  Neon   Rain " })).toBe(historyFilterSignature({ promptQuery: "neon rain" }));
    expect(normalizeHistoryFilter({ promptQuery: "   " })).not.toHaveProperty("promptQuery");

    const images = [
      {
        mediaKind: "image" as const,
        id: "img-a",
        title: "A",
        createdAt: "2026-08-11T00:00:00.000Z",
        updatedAt: "2026-08-11T00:00:00.000Z",
        favorite: false,
        rating: null,
        tags: [],
        coverMode: "auto" as const,
        nextVersionNumber: 2,
        versions: [{
          id: "img-a-v1", versionNumber: 1, kind: "edit" as const, createdAt: "2026-08-11T00:00:00.000Z",
          modelId: "qwen", workflowPath: "", prompt: "换成红色连衣裙，背景改为海边日落", promptVersion: 1, references: [],
          width: 100, height: 100, format: "png" as const, file: { filename: "a.png", subfolder: "", type: "output" as const }
        }]
      },
      {
        mediaKind: "image" as const,
        id: "img-b",
        title: "B",
        createdAt: "2026-08-12T00:00:00.000Z",
        updatedAt: "2026-08-12T00:00:00.000Z",
        favorite: false,
        rating: null,
        tags: [],
        coverMode: "auto" as const,
        nextVersionNumber: 2,
        versions: [{
          id: "img-b-v1", versionNumber: 1, kind: "edit" as const, createdAt: "2026-08-12T00:00:00.000Z",
          modelId: "qwen", workflowPath: "", prompt: "换成西装", promptVersion: 1, references: [],
          width: 100, height: 100, format: "png" as const, file: { filename: "b.png", subfolder: "", type: "output" as const }
        }]
      }
    ];
    expect(filterImageHistoryProjects(images, { promptQuery: "海边 红" }).map((item) => item.id)).toEqual(["img-a"]);
  });
});
