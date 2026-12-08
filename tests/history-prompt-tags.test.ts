// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { historyPromptTagSuggestions } from "../src/core/history-tag-suggestions";
import { mountHistoryTagsController } from "../src/renderer/pages/history/tags-controller";
import { createDefaultState } from "../src/core/defaults";
import type { RendererContext } from "../src/renderer/contracts";
import type { ImageHistoryProject } from "../src/types";

afterEach(() => document.body.replaceChildren());

it("puts prompt-related existing labels before frequent labels and reuses bilingual spellings", () => {
  const result = historyPromptTagSuggestions(["常用", "汽車", "夜景", "rare label"], "A car drives down a night street.");
  expect(result.slice(0, 2)).toEqual(["汽車", "夜景"]);
  expect(result).toEqual(["汽車", "夜景", "常用", "rare label"]);
  expect(result).not.toContain("汽车");
  expect(result).not.toContain("Cars");
});

it("uses the entire long prompt, avoids word fragments and negated topics, and keeps search candidates", () => {
  const choices = [...Array.from({ length: 100 }, (_, i) => `Tag${i}`), "Rain", "Cars", "Macro", "Snow"];
  const result = historyPromptTagSuggestions(choices, `${"A quiet setting. ".repeat(100)} A macro view of a flower, without rain or snow. A carpet fills the background.`);
  expect(result[0]).toBe("Macro");
  expect(result.slice(1)).toEqual(choices.filter(tag => tag !== "Macro"));
  expect(result).toContain("Tag99");
  expect(historyPromptTagSuggestions([], "不要下雨。城市日落")).toEqual([]);
  expect(historyPromptTagSuggestions(["  "], "A car in a night street")).toEqual([]);
  expect(historyPromptTagSuggestions(["First", "Second"], "")).toEqual(["First", "Second"]);
});

it("never adds a topic when the existing labels do not match the prompt", () => {
  expect(historyPromptTagSuggestions(["客户A", "待审核"], "A car drives through a city street at sunset."))
    .toEqual(["客户A", "待审核"]);
});

it.each([true, false])("only offers existing tags before saving by an actual click (existing: %s)", async (hasExistingTags) => {
  let state = createDefaultState();
  state.imageHistory = [{ id: "image", tags: [], versions: [
    { id: "old", prompt: "A forest covered in snow" },
    { id: "current", prompt: "A car at night" }
  ] }, ...(hasExistingTags ? [{ id: "other", tags: ["汽车"], versions: [] }] : [])] as ImageHistoryProject[];
  const root = document.createElement("main"); root.dataset.historyKind = "image";
  root.innerHTML = '<section data-history-tags-root data-history-tag-asset="image" data-history-tag-version="current" data-history-tags-inline><div data-history-tag-list></div><input data-history-tag-input><div data-history-tag-suggestions></div></section>';
  document.body.append(root);
  const save = vi.fn(async (_id, patch) => ({ ...state, imageHistory: [{ ...state.imageHistory[0]!, ...patch }, ...state.imageHistory.slice(1)] }));
  const dispose = mountHistoryTagsController({ root, getState: () => state, t: (key: string) => key, notify: vi.fn() } as unknown as RendererContext, {
    setState: next => { state = next; }, escapeHtml: value => value, icon: () => "", updateHistoryMetadata: save
  });
  try {
    expect(save).not.toHaveBeenCalled();
    expect(root.querySelector('[data-history-tag-suggestion="雪景"]')).toBeNull();
    if (!hasExistingTags) {
      expect(root.querySelectorAll("[data-history-tag-suggestion]")).toHaveLength(0);
      expect(state.imageHistory[0]!.tags).toEqual([]);
      return;
    }
    const field = root.querySelector("input")!; field.focus();
    root.querySelector<HTMLButtonElement>('[data-history-tag-suggestion="汽车"]')!.click();
    await vi.waitFor(() => expect(save).toHaveBeenCalledWith("image", { tags: ["汽车"] }));
    expect(state.imageHistory[0]!.tags).toEqual(["汽车"]);
    expect(root.querySelector('[data-history-tag-suggestion="汽车"]')).toBeNull();
    expect(document.activeElement).toBe(field);
  } finally { dispose(); }
});
