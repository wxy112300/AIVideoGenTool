// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createJourney } from "./harness/create-journey";
import { h3PromptModeForDraft } from "../src/renderer/pages/create/helpers";
import { strataPreparationProfiles } from "../src/core/strata-preparation";
import { normalizeMultimodalPromptOutput } from "../electron/services/multimodal-prompt";
import { buildStrataPromptRequest } from "../electron/services/strata-prompt";
import { promptVersionsForDraft } from "../src/core/draft-prompts";
import { h3PromptPackFor } from "../src/core/prompts/h3/index";

let journey: Awaited<ReturnType<typeof createJourney>> | undefined;
afterEach(async () => {
  journey?.dispose(); journey = undefined;
  // Let the coordinator's owned debounce settle before another journey mounts.
  await new Promise(resolve => setTimeout(resolve, 370));
  vi.restoreAllMocks();
});
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

describe("user journeys: actual Create DOM + coordinator + snapshot (synthetic ports)", () => {
  it("recovers an empty timed keyframe, keeps Picture IDs after sorting, and freezes guides on enqueue", async () => {
    const h = journey = await createJourney({ duration: 5 }, "en-US");
    const toggle = h.element<HTMLInputElement>("#toggle-h3-guides");
    expect(toggle.closest(".ios-switch-field")).toBeTruthy();
    expect(toggle.getAttribute("role")).toBe("switch");
    const help = h.element("#h3-guide-help");
    expect(help.parentElement?.querySelector("label")?.control).toBe(toggle);
    expect(help.closest("label")).toBeNull();
    expect(help.dataset.uiTooltip).toContain("times are measured on the assembled video");
    help.click();
    expect(toggle.checked).toBe(false);
    toggle.click();
    await settle();
    h.input("#prompt-input", "Start in the plaza and approach <Picture 2>.");
    expect(h.element("#enqueue").disabled).toBe(true);
    expect(h.element("#enqueue").dataset.enqueueBlockReason).toContain("Picture 2");
    h.element('[data-guide-slot="1"] [data-guide-pick]').click();
    await settle();
    h.element("#add-h3-guide").click();
    await settle();
    h.hostCapabilities.pickImage.mockResolvedValueOnce("different.png");
    h.element('[data-guide-slot="2"] [data-guide-pick]').click();
    await settle();
    expect(h.element("#enqueue").disabled).toBe(true);
    expect(h.element('[data-guide-slot="1"] [data-guide-pick]').classList.contains("create-frame-surface")).toBe(true);
    h.input('[data-guide-slot="2"] [data-guide-time]', "1", "change");
    await settle();
    h.input('[data-guide-slot="1"] [data-guide-time]', "2");
    h.render();
    expect(h.element<HTMLInputElement>("#h3-guide-time-1").value).toBe("2");
    expect(h.state().draft.h3GuideEditor?.slots[0]?.seconds).toBe(0);
    h.input('[data-guide-slot="1"] [data-guide-time]', "2", "change");
    await settle();
    expect([...h.root.querySelectorAll<HTMLElement>("[data-guide-slot]")].map(card => card.dataset.guideSlot)).toEqual(["1", "2"]);
    expect(h.element<HTMLTextAreaElement>("#prompt-input").value).toContain("<Picture 1>");
    h.element("#enhance-prompt").click();
    await vi.waitFor(() => expect(h.enhancePrompt).toHaveBeenCalledWith(expect.objectContaining({
      h3TimedGuideContext: true, imagePaths: ["different.png", "fixture.png"],
      referenceContext: expect.stringContaining("Attachment 1 is Studio <Picture 1> at 1.000s.")
    })));
    h.input("#prompt-input", "Start in the plaza and approach <Picture 1>.");
    expect(h.element("#enqueue").disabled).toBe(false);
    h.element("#enqueue").click();
    await vi.waitFor(() => expect(h.state().queue[0]).toMatchObject({
      id: expect.any(String),
      h3TimedGuides: [{ picture: 1, mediaPath: "different.png", seconds: 1 }, { picture: 2, mediaPath: "fixture.png", seconds: 2 }]
    }));
    h.element("#h3-guide-time-1").focus();
    h.input("#h3-guide-time-1", "1.25");
    const clear = h.element('[data-guide-slot="1"] .create-media-actions [data-guide-clear]');
    expect(clear.dispatchEvent(new MouseEvent("pointerdown", { cancelable: true }))).toBe(false);
    clear.click();
    await settle();
    expect(h.state().draft.h3GuideEditor?.slots[0]).toMatchObject({ picture: 1, mediaPath: "", seconds: 1.25 });
    expect(h.element("#enqueue").disabled).toBe(true);
    h.element('[data-guide-slot="1"] [data-guide-pick]').click();
    await settle();
    h.hostCapabilities.pickImage.mockResolvedValueOnce("replacement.png");
    h.element('[data-guide-slot="1"] .create-media-actions [data-guide-replace]').click();
    await settle();
    expect(h.state().draft.h3GuideEditor?.slots[0]).toMatchObject({ picture: 1, mediaPath: "replacement.png", seconds: 1.25 });
    expect(h.element("#enqueue").disabled).toBe(false);
    h.input("#prompt-input", "Keep <Picture 2> beside <Picture 1>.");
    h.element('[data-guide-slot="1"] [data-guide-remove]').click();
    await settle();
    expect(h.element<HTMLTextAreaElement>("#prompt-input").value).toBe("Keep <Picture 1> beside the removed image reference.");
    expect(h.state().draft.h3GuideEditor?.slots).toEqual([{ picture: 1, mediaPath: "fixture.png", seconds: 2 }]);
    expect(h.state().queue[0]).toMatchObject({ h3TimedGuides: expect.arrayContaining([{ picture: 1, mediaPath: "different.png", seconds: 1 }]) });
  });

  it("shares FL2VA boundary slots through both modes and keeps additional keyframes", async () => {
    const h = journey = await createJourney({ startImagePath: "start.png", endImagePath: "end.png", duration: 5 }, "en-US");
    h.element("#toggle-h3-guides").click();
    await settle();
    h.element("#add-h3-guide").click();
    await settle();
    h.hostCapabilities.pickImage.mockResolvedValueOnce("middle.png");
    h.element('[data-guide-slot="2"] [data-guide-pick]').click();
    await settle();
    h.input("#h3-guide-time-2", "2", "change");
    await settle();
    h.hostCapabilities.pickImage.mockResolvedValueOnce("keyframe-start.png");
    h.element('[data-guide-slot="1"] [data-guide-replace]').click();
    await settle();
    h.element("#toggle-h3-guides").click();
    await settle();
    expect(h.state().draft).toMatchObject({ startImagePath: "keyframe-start.png", endImagePath: "end.png" });
    h.element('[data-clear-frame="end"]').click();
    await settle();
    h.hostCapabilities.pickImage.mockResolvedValueOnce("normal-end.png");
    h.element("#toggle-end").click();
    await settle();
    h.element("#toggle-h3-guides").click();
    await settle();
    expect(h.state().draft.h3GuideEditor?.slots).toEqual([
      { picture: 1, mediaPath: "keyframe-start.png", seconds: 0 },
      { picture: 2, mediaPath: "middle.png", seconds: 2 },
      { picture: 3, mediaPath: "normal-end.png", seconds: "end" }
    ]);
  });

  it("keeps duration fill aligned after number edits and native/unlocked/Continuum switches", async () => {
    const h = journey = await createJourney({ startImagePath: "fixture.png" });
    const slider = h.element("#duration") as HTMLInputElement;
    const fill = () => Number(slider.style.getPropertyValue("--ui-range-ratio"));
    h.input("#duration-number", "7.8");
    expect(slider.value).toBe("7.8");
    expect(fill()).toBeCloseTo(6.8 / 14.1);
    h.input("#generation-mode", "unlocked", "change");
    expect(slider.max).toBe("30");
    expect(fill()).toBeCloseTo(6.8 / 29);
    h.input("#generation-mode", "native", "change");
    expect(slider.max).toBe("15.1");
    expect(fill()).toBeCloseTo(6.8 / 14.1);
    h.input("#generation-mode", "preview", "change");
    h.input("#generation-mode", "unlocked", "change");
    expect(h.element("#duration")).toBe(slider);
    expect(fill()).toBeCloseTo(6.8 / 29);
    h.input("#duration-number", "28", "change");
    expect(fill()).toBeCloseTo(27 / 29);
    h.input("#generation-mode", "native", "change");
    expect(slider.value).toBe("15.1");
    expect(fill()).toBe(1);
  });

  it.each(["en-US", "zh-TW"] as const)("localizes H3 hover details before and after typing (%s)", async locale => {
    const h = journey = await createJourney({ startImagePath: "fixture.png" }, locale);
    const assertTooltip = () => {
      const detail = h.element("#h3-prompt-check").dataset.uiTooltip!;
      expect(detail).toContain(locale === "en-US" ? "check found" : "檢查發現");
      expect(detail).toContain(locale === "en-US" ? "Missing official fields" : "缺少官方欄位");
      expect(detail).not.toContain("缺少官方字段");
      expect(detail).toContain("integrated_multimodal_description:");
    };
    h.input("#prompt-input", "User text: 你好 <Subject 1>");
    await settle();
    assertTooltip();
    h.render();
    assertTooltip();
    h.input("#prompt-input", "User text: 保留原文 <Picture 1>");
    await settle();
    assertTooltip();
    expect(h.element<HTMLTextAreaElement>("#prompt-input").value).toBe("User text: 保留原文 <Picture 1>");
    h.input("#prompt-input", "For the target video, at 0.00 seconds, use Picture 1 as the opening frame.\nintegrated_multimodal_description: [Shot 1] A person walks.\noverall_soundscape: Footsteps.\nnon_diegetic_music: N/A");
    await settle();
    expect(h.element("#h3-prompt-check").dataset.uiTooltip).toContain(locale === "en-US" ? "structure complete" : "結構完整");
  });
  it("does not show an error or add a version when Prompt returns a translated cancellation", async () => {
    const h = journey = await createJourney({}, "zh-TW");
    h.input("#prompt-input", "A red balloon rises.");
    const before = structuredClone(h.state().draft.promptVersions);
    h.enhancePrompt.mockRejectedValueOnce(new Error("提示詞工作已取消。"));
    h.element("#enhance-prompt").click();
    await vi.waitFor(() => expect(h.enhancePrompt).toHaveBeenCalledOnce());
    await settle();
    expect(h.state().draft.promptVersions).toEqual(before);
    expect(h.context.notify).not.toHaveBeenCalledWith("提示詞工作已取消。", expect.anything());
  });
  it("localizes legacy default labels and bundled workflow display without changing saved values", async () => {
    journey = await createJourney({}, "en-US");
    const h = journey;
    const before = structuredClone(h.state().draft);
    expect(h.root.querySelector(".composer-heading-main")?.textContent).toContain("Original");
    expect(h.state().draft.promptVersions[0]?.label).toBe("原始");
    h.dependencies.bundledWorkflows["test"] = {
      modelId: before.modelId, label: "内置中文说明", path: before.workflowPath,
      supportsEndImage: true, supportsVideoExtension: true
    };
    h.render();
    expect(h.root.textContent).toContain("Built-in · MiniMax H3");
    expect(h.root.textContent).not.toContain("内置中文说明");
    expect(h.state().draft).toEqual(before);
    h.state().draft.promptVersions[0]!.label = "My custom 原始 title";
    h.render();
    expect(h.root.querySelector(".composer-heading-main")?.textContent).toContain("My custom 原始 title");
  });
  it("sends an opening language directive through the real Enhance control without translating exact dialogue", async () => {
    const h = journey = await createJourney({ startImagePath: "fixture.png" });
    h.state().settings.promptLanguage = "zh";
    const prompt = '用英文\n女子转向镜头，用中文说："你好。"';
    h.input("#prompt-input", prompt);
    let compiled = "";
    h.enhancePrompt.mockImplementationOnce(async request => {
      compiled = JSON.stringify((await buildStrataPromptRequest(request, h.state().settings,
        new AbortController().signal, async () => ({ type: "image_url", image_url: { url: "data:image/png;base64,fixture" } }))).messages);
      return normalizeMultimodalPromptOutput("integrated_multimodal_description: [Shot 1] The woman turns and says <d>[Chinese] 你好。</d>.\noverall_soundscape: Room tone.\nnon_diegetic_music: N/A", request);
    });
    const before = promptVersionsForDraft(h.state().draft).length;
    h.element("#enhance-prompt").click();
    await vi.waitFor(() => expect(h.enhancePrompt).toHaveBeenCalledOnce());
    await vi.waitFor(() => expect(promptVersionsForDraft(h.state().draft)).toHaveLength(before + 1));
    expect(h.enhancePrompt.mock.calls[0]?.[0].prompt).toBe(prompt);
    expect(compiled).toContain("Use English explanatory prose.");
    expect(promptVersionsForDraft(h.state().draft).at(-1)?.text).toContain("<d>[Chinese] 你好。</d>");
    expect(h.state().settings.promptLanguage).toBe("zh");
  });

  it("inserts the realism seed through the picker and sends it with the authored action on Enhance", async () => {
    const h = journey = await createJourney({ startImagePath: "fixture.png" });
    expect(h.element("#prompt-input").closest(".create-prompt-toolbar")).toBeNull();
    expect(h.element("#model").closest(".create-prompt-card")).toBeNull();
    h.input("#prompt-input", "Only the left hand moves. Keep the camera fixed.");
    h.element("#insert-prompt-snippet").click();
    const search = document.querySelector<HTMLInputElement>('#create-prompt-insert-menu input')!;
    search.value = "写实";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    h.render();
    expect(document.querySelector<HTMLInputElement>('#create-prompt-insert-menu input')!.value).toBe("写实");
    expect(document.activeElement).toBe(document.querySelector('#create-prompt-insert-menu input'));
    document.querySelector<HTMLButtonElement>('[data-prompt-snippet="visual-photorealistic-quality"]')!.click();
    await settle();
    const seed = h3PromptPackFor().snippets.find(snippet => snippet.id === "visual-photorealistic-quality")!.text;
    expect(h.element<HTMLTextAreaElement>("#prompt-input").value).toContain(seed);
    expect(document.activeElement).toBe(h.element("#prompt-input-rich"));
    expect(document.querySelector<HTMLElement>('#create-prompt-insert-menu')!.hidden).toBe(false);
    const before = promptVersionsForDraft(h.state().draft).length;
    h.element("#enhance-prompt").click();
    await vi.waitFor(() => expect(h.enhancePrompt).toHaveBeenCalledOnce());
    expect(h.enhancePrompt.mock.calls[0]?.[0]).toMatchObject({
      prompt: `Only the left hand moves. Keep the camera fixed.\n${seed}`, h3PromptMode: "I2VA"
    });
    await settle();
    expect(promptVersionsForDraft(h.state().draft)).toHaveLength(before + 1);
    expect(promptVersionsForDraft(h.state().draft).at(-1)?.id).toBeTruthy();
    expect(h.state().queue).toHaveLength(0);
  });

  it.each(["image", "video"] as const)("Strata R2V %s input: missing-file recovery and real Enhance click reach layered thinking without a queue", async inputMode => {
    const h = journey = await createJourney({ modelId: "minimax_h3_ref2va", duration: 15 });
    if (inputMode === "video") {
      h.element('[data-input-mode="video"]').click(); await settle();
      await h.coordinator.selectDraftVideo("fixture.mp4", { assetId: "asset", versionId: "version", duration: 8,
        width: 864, height: 480, resetPrompt: true });
      h.render();
    } else {
      if (!h.root.querySelector("[data-pick-h3-slot]")) h.element("#add-h3-reference-slot-empty").click();
      await settle(); h.element("[data-pick-h3-slot]").click(); await settle();
      h.element("#toggle-h3-guides").click(); await settle();
      h.input("[data-h3-slot-guide-time]", "1.5", "change");
    }
    const promptModelId = "strata/qwen3.8-flash-next-iq3_xxs";
    h.state().settings.promptModelId = promptModelId;
    const profile = strataPreparationProfiles().find(profile => profile.id === promptModelId)!;
    h.scan.modelProfiles.push(profile);
    h.scan.strataPreparation = { managedInstalled: true } as typeof h.scan.strataPreparation;
    h.render();
    h.input("#prompt-enhance-mode", "detailed-cinematic", "change");
    h.input("#prompt-input", "Continue the subject's turn and keep the camera tracking smoothly.");
    expect(h.element("#enhance-prompt").disabled).toBe(true);
    h.element("#enhance-prompt").click(); expect(h.enhancePrompt).not.toHaveBeenCalled();
    profile.available = true; profile.components.forEach(component => component.found = true); h.render();
    expect(h.element("#enhance-prompt").disabled).toBe(false);
    let compiled: Awaited<ReturnType<typeof buildStrataPromptRequest>> | undefined;
    h.enhancePrompt.mockImplementationOnce(async request => {
      // File extraction/IPC are separate service tests; the real UI request reaches the production builder here.
      compiled = await buildStrataPromptRequest({ ...request, imagePaths: ["boundary-or-reference.png"] },
        h.state().settings, new AbortController().signal,
        async () => ({ type: "image_url", image_url: { url: "data:image/png;base64,fixture" } }));
      return normalizeMultimodalPromptOutput("subject_definitions: One subject.\nsummary: Continue the turn.\nretention_analysis: fully_preserved\ndetailed_description: [Shot 1] The subject continues turning while the camera tracks smoothly.\noverall_soundscape: Footsteps.\nnon_diegetic_music: N/A", request);
    });
    const before = promptVersionsForDraft(h.state().draft).length;
    h.element("#enhance-prompt").click();
    await vi.waitFor(() => expect(h.enhancePrompt).toHaveBeenCalledOnce());
    await settle();
    expect(promptVersionsForDraft(h.state().draft).length).toBe(before + 1);
    expect(compiled).toMatchObject({ reasoning: { effort: "medium", budgetTokens: 0 }, temperature: 1,
      messages: [{ role: "system" }, { role: "user" }] });
    expect(h.enhancePrompt.mock.calls[0][0]).toMatchObject({ h3PromptMode: "R2V", h3PromptPreset: "detailed-cinematic",
      ...(inputMode === "video" ? { extensionSource: { filePath: "fixture.mp4", trimEndSeconds: 8 } } : {
        imagePaths: ["fixture.png"],
        referenceContext: expect.stringContaining("<Picture 1> also guides the visible composition at 1.5s")
      }) });
    expect(promptVersionsForDraft(h.state().draft).at(-1)?.id).toBeTruthy();
    expect(h.state().queue).toHaveLength(0);
  });
  it("edits tenths of a second with live H3 frame alignment and freezes the decimal duration on enqueue", async () => {
    const h = journey = await createJourney({ prompt: "", duration: 5 });
    h.element("#clear-prompt").click();
    await settle();
    expect(h.element("#enqueue").disabled).toBe(true);
    h.input("#resolution", "640", "change");
    expect(h.state().draft.resolution).toBe(640);
    expect(h.element<HTMLInputElement>("#duration").step).toBe("0.1");
    expect(h.element<HTMLInputElement>("#duration-number").step).toBe("0.1");
    h.input("#duration", "5.1");
    expect(h.state().draft.duration).toBe(5.1);
    expect(h.element<HTMLInputElement>("#duration-number").value).toBe("5.1");
    expect(h.element("#duration-frames").textContent).toBe("124 模型帧");
    h.input("#duration", "5.2");
    expect(h.element("#duration-frames").textContent).toBe("141 模型帧");
    const number = h.element<HTMLInputElement>("#duration-number");
    number.focus();
    h.input("#duration-number", "");
    expect(number.value).toBe("");
    expect(h.state().draft.duration).toBe(5.2);
    h.input("#duration-number", "5.10");
    expect(document.activeElement).toBe(number);
    expect(number.value).toBe("5.10");
    expect(h.element("#duration-frames").textContent).toBe("124 模型帧");
    h.input("#duration-number", "5.2", "change");
    await settle();
    h.input("#prompt-input", "A balloon slowly rises above a field.");
    expect(h.element("#enqueue").disabled).toBe(false);
    h.element("#enqueue").click();
    await vi.waitFor(() => expect(h.state().queue).toHaveLength(1));
    expect(h.state().queue[0]).toMatchObject({ duration: 5.2, resolution: 640 });
    expect(h.state().queue[0]?.id).toBeTruthy();
    h.input("#generation-mode", "unlocked", "change");
    h.input("#duration-number", "99", "change");
    await settle();
    expect(h.state().draft.duration).toBe(30);
    expect(h.element("#duration-frames").textContent).toBe("736 模型帧");
    expect(h.state().queue[0]?.duration).toBe(5.2);
    h.input("#resolution", "540", "change");
    expect(h.state().queue[0]?.resolution).toBe(640);
    h.element("#enqueue").click();
    await vi.waitFor(() => expect(h.state().queue).toHaveLength(2));
    expect(h.state().queue[1]).toMatchObject({ duration: 30 });
  });

  it("warns strictly above 15.1 requested seconds without blocking enqueue or replacing focused input", async () => {
    const h = journey = await createJourney({ duration: 15.1 });
    h.element("#clear-prompt").click();
    await settle();
    expect(h.element("[data-h3-duration-warning]").hidden).toBe(true);
    expect(h.element("#enqueue").disabled).toBe(true);
    const number = h.element<HTMLInputElement>("#duration-number");
    h.input("#generation-mode", "unlocked", "change");
    number.focus();
    h.input("#duration-number", "15.2");
    expect(h.element("[data-h3-duration-warning]").hidden).toBe(false);
    expect(document.activeElement).toBe(number);
    expect(h.element("#duration-number")).toBe(number);
    const warning = h.element("[data-h3-duration-warning]");
    warning.focus();
    warning.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(warning.getAttribute("aria-expanded")).toBe("true");
    expect(warning.querySelector('[role="tooltip"]')?.textContent).toContain("可继续生成");
    h.input("#prompt-input", "A balloon slowly rises above a field.");
    expect(h.element("#enqueue").disabled).toBe(false);
    h.element("#enqueue").click();
    await vi.waitFor(() => expect(h.state().queue).toHaveLength(1));
    expect(h.state().queue[0]).toMatchObject({ duration: 15.2, id: expect.any(String) });
    h.input("#duration-number", "15.1");
    expect(h.element("[data-h3-duration-warning]").hidden).toBe(true);
    expect(h.element("[data-h3-duration-warning]").getAttribute("aria-expanded")).toBe("false");
    expect(h.state().queue[0]).toMatchObject({ duration: 15.2 });
  });

  it("warns from the added duration rather than the source or combined length in Extend", async () => {
    const scenario = journey = await createJourney({ inputMode: "video", modelId: "minimax_h3_ref2va",
      sourceVideoPath: "fixture.mp4", sourceVideoDuration: 40, trimEndSeconds: 40,
      sourceWidth: 864, sourceHeight: 480, duration: 5 });
    expect(scenario.element("[data-h3-duration-warning]").hidden).toBe(true);
    scenario.input("#duration-number", "15.1");
    expect(scenario.state().draft.duration).toBe(13.6);
    expect(scenario.element("[data-h3-duration-warning]").hidden).toBe(true);
    scenario.input("#generation-mode", "unlocked", "change");
    scenario.input("#duration-number", "14");
    expect(scenario.element("[data-h3-duration-warning]").hidden).toBe(false);
    expect(scenario.element("#enqueue").disabled).toBe(false);
    scenario.render();
    expect(scenario.element("[data-h3-duration-warning]").hidden).toBe(false);
  });

  it("applies the Strata I2VA timeline guidance to the completion notice and counter", async () => {
    const h = journey = await createJourney({ modelId: "minimax_h3_fl2va", duration: 5, startImagePath: "frame.png" });
    const promptModelId = "strata/qwen3.8-flash-next-iq3_xxs";
    h.state().settings.promptModelId = promptModelId;
    const profile = strataPreparationProfiles().find(item => item.id === promptModelId)!;
    profile.available = true;
    profile.components.forEach(component => component.found = true);
    h.scan.modelProfiles.push(profile);
    h.scan.strataPreparation = { managedInstalled: true } as typeof h.scan.strataPreparation;
    h.render();
    h.input("#prompt-enhance-mode", "detailed-cinematic", "change");
    h.input("#prompt-input", "She walks.");
    const timeline = Array.from({ length: 165 }, (_, i) => "detail" + i).join(" ");
    h.enhancePrompt.mockResolvedValueOnce("For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.\n" +
      "integrated_multimodal_description: [Shot 1] " + timeline + "\noverall_soundscape: Wind.\nnon_diegetic_music: N/A");
    h.element("#enhance-prompt").click();
    await vi.waitFor(() => expect(h.context.notify).toHaveBeenLastCalledWith(expect.any(String), { kind: "task-complete" }));
    await settle();
    expect(h.element("#prompt-word-counter").textContent).toContain("165");
    expect(h.element("#h3-prompt-check").classList.contains("valid")).toBe(true);
  });

  it("saves an under-length detailed result with a warning through the actual Enhance button", async () => {
    const h = journey = await createJourney();
    h.input("#prompt-enhance-mode", "detailed-cinematic", "change");
    const source = "Please design an explicit cinematic expansion according to the reference: a woman waves her hand.";
    const paraphrase = "The female performer lifts her palm and gently greets the viewer.";
    h.input("#prompt-input", source);
    const before = structuredClone(h.state().draft.promptVersions);
    const output = (count: number) => `integrated_multimodal_description: [Shot 1] ${paraphrase} ${Array.from({ length: count }, (_, index) => `detail${index}`).join(" ")}\noverall_soundscape: N/A\nnon_diegetic_music: N/A`;
    h.enhancePrompt.mockImplementationOnce(async (request) => normalizeMultimodalPromptOutput(output(20), request));
    h.element("#enhance-prompt").click();
    await vi.waitFor(() => expect(h.enhancePrompt).toHaveBeenCalledOnce());
    await settle();
    expect(h.state().draft.promptVersions).toHaveLength(before.length + 1);
    expect(h.state().draft.promptVersions.slice(0, before.length)).toEqual(before);
    expect(h.state().draft.promptVersions.at(-1)?.text).toContain(paraphrase);
    expect(h.element<HTMLTextAreaElement>("#prompt-input").value).toContain(paraphrase);
    expect(h.context.notify).toHaveBeenLastCalledWith(expect.stringContaining("低于建议"), { kind: "warning" });
    expect(h.state().draft.promptVersions.at(-1)?.text).not.toContain("低于建议");
    expect(h.state().queue).toHaveLength(0);
    h.enhancePrompt.mockImplementationOnce(async (request) => normalizeMultimodalPromptOutput(output(600), request));
    h.element("#enhance-prompt").click();
    await vi.waitFor(() => expect(h.state().draft.promptVersions.length).toBe(before.length + 2));
    expect(h.state().draft.promptVersions.at(-1)?.id).toBeTruthy();
    expect(h.state().draft.promptVersions.at(-1)?.text).toContain(paraphrase);
    expect(h.context.notify).toHaveBeenLastCalledWith(expect.any(String), { kind: "task-complete" });
    expect(h.state().queue).toHaveLength(0);
  });
  it.each(["strata/qwen3.8-flash-next-iq3_xxs", "strata/qwen3.8-flash-next-ud-q4_k_xl"])("%s missing files block Enhance; recovery enables the actual button and saves only a complete result", async modelId => {
    const h = journey = await createJourney();
    h.state().settings.promptModelId = modelId;
    const profile = strataPreparationProfiles().find(profile => profile.id === modelId)!;
    h.scan.modelProfiles.push(profile);
    h.scan.strataPreparation = { managedInstalled: true } as typeof h.scan.strataPreparation;
    h.render(); h.input("#prompt-input", "A red balloon rises.");
    expect(h.element("#enhance-prompt").disabled).toBe(true);
    h.element("#enhance-prompt").click(); expect(h.enhancePrompt).not.toHaveBeenCalled();
    profile.available = true; profile.components.forEach((component) => component.found = true);
    h.render();
    expect(h.element("#enhance-prompt").disabled).toBe(false);
    const before = structuredClone(h.state().draft.promptVersions);
    h.enhancePrompt.mockRejectedValueOnce(new Error("Strata output truncated"));
    h.element("#enhance-prompt").click(); await vi.waitFor(() => expect(h.enhancePrompt).toHaveBeenCalledOnce());
    await settle();
    expect(h.state().draft.promptVersions).toEqual(before);
    h.element("#enhance-prompt").click();
    await vi.waitFor(() => expect(h.state().draft.promptVersions.length).toBe(before.length + 1));
    expect(h.state().draft.promptVersions.at(-1)?.text).toBe("The subject slowly turns toward the camera, with natural motion and steady framing.");
    expect(h.state().draft.promptVersions.at(-1)?.id).toBeTruthy();
  });
  it("empty prompt blocks the actual button; typing restores enqueue and later draft edits do not mutate the task", async () => {
    const h = journey = await createJourney();
    h.element("#clear-prompt").click(); await settle();
    expect(h.element("#enqueue").disabled).toBe(true);
    expect(h.element("#enqueue").dataset.enqueueBlockReason).toBeTruthy();
    h.element("#enqueue").click();
    expect(h.application.enqueue).not.toHaveBeenCalled();
    h.input("#prompt-input", "A red balloon rises above a quiet field.");
    expect(h.element("#enqueue").disabled).toBe(false);
    h.element("#enqueue").click();
    await vi.waitFor(() => expect(h.state().queue).toHaveLength(1));
    const snapshot = structuredClone(h.state().queue[0]);
    h.input("#prompt-input", "A completely different scene.");
    expect(h.state().queue[0]).toEqual(snapshot);
    expect(h.state().queue[0]?.prompt).toBe("A red balloon rises above a quiet field.");
  });

  it("picking and removing first/last frames changes H3 modes and preserves reachable T2V submission", async () => {
    const h = journey = await createJourney();
    expect(h3PromptModeForDraft(h.state().draft)).toBe("T2VA");
    h.element("#pick-start").click(); await settle();
    expect(h3PromptModeForDraft(h.state().draft)).toBe("I2VA");
    h.hostCapabilities.pickImage.mockResolvedValueOnce("replacement.png");
    h.element('[data-replace-frame="start"]').click(); await settle();
    expect(h.state().draft.startImagePath).toBe("replacement.png");
    h.element("#toggle-end").click(); await settle();
    expect(h3PromptModeForDraft(h.state().draft)).toBe("FL2VA");
    h.element('[data-clear-frame="start"]').click(); await settle();
    expect(h3PromptModeForDraft(h.state().draft)).toBe("L2VA");
    h.element('[data-clear-frame="end"]').click(); await settle();
    expect(h3PromptModeForDraft(h.state().draft)).toBe("T2VA");
    expect(h.element("#enqueue").disabled).toBe(false);
    h.element("#enqueue").click();
    await vi.waitFor(() => expect(h.state().queue).toHaveLength(1));
    expect(h.state().queue[0]?.workflowPath).toContain("t2va");
  });

  it("allows unreferenced R2V slots and recovers a referenced empty slot through the picker", async () => {
    const h = journey = await createJourney();
    h.input("#model", "minimax_h3_ref2va", "change"); await settle();
    expect(h.root.querySelector("#pick-start")).toBeNull();
    expect(h.root.querySelector("[data-h3-slot-guide-time]")).toBeNull();
    expect(h.element("#h3-guide-help").dataset.uiTooltip).toContain("留空的图片照常作为参考");
    h.element("#toggle-h3-guides").click();
    await settle();
    // The selected model may create its initial empty slot; otherwise add it via UI.
    if (!h.root.querySelector("[data-pick-h3-slot]")) h.element("#add-h3-reference-slot-empty").click();
    await settle();
    h.input("#prompt-input", "A quiet street.");
    expect(h.element(".create-slot-heading").textContent).not.toContain("空槽");
    expect(h.element("#enqueue").disabled).toBe(false);
    h.input("#prompt-input", "Move toward <Picture 1>.");
    expect(h.element("#enqueue").disabled).toBe(true);
    expect(h.element("#enqueue").dataset.enqueueBlockReason).toContain("Picture 1");
    h.element("[data-pick-h3-slot]").click(); await settle();
    expect(h.state().draft.h3ReferenceSlots[0]?.mediaPath).toBe("fixture.png");
    h.input("[data-h3-slot-role]", "style", "change");
    h.input("[data-h3-slot-note]", "Keep the light direction");
    const slotId = h.state().draft.h3ReferenceSlots[0]!.id;
    expect(h.element("[data-h3-slot-guide-time]").closest(".create-slot-heading")).toBeTruthy();
    h.input("[data-h3-slot-guide-time]", "99", "change");
    await settle();
    expect(h.element("#enqueue").disabled).toBe(true);
    h.input("[data-h3-slot-guide-time]", "1.5", "change");
    await settle();
    h.element("#toggle-h3-guides").click();
    await settle();
    expect(h.root.querySelector("[data-h3-slot-guide-time]")).toBeNull();
    h.element("#toggle-h3-guides").click();
    await settle();
    expect(h.element<HTMLInputElement>("[data-h3-slot-guide-time]").value).toBe("1.5");
    expect(h.element("#enqueue").disabled).toBe(false);
    h.element("#enqueue").click();
    await vi.waitFor(() => expect(h.state().queue).toHaveLength(1));
    expect(h.state().queue[0]).toMatchObject({
      id: expect.any(String),
      h3TimedGuides: [{ picture: 1, mediaPath: "fixture.png", seconds: 1.5 }]
    });
    h.element("[data-clear-h3-slot]").click(); await settle();
    expect(h.state().draft.h3ReferenceSlots[0]).toMatchObject({ id: slotId, role: "style", note: "Keep the light direction", mediaPath: "" });
    h.input("#prompt-input", "Move toward <Picture 1>.");
    expect(h.element("#enqueue").disabled).toBe(true);
    expect(h.state().queue[0]?.h3ReferenceSlots[0]?.mediaPath).toBe("fixture.png");
    h.element("[data-remove-h3-slot]").click(); await settle();
    expect(h.state().draft.h3ReferenceSlots).toHaveLength(0);
    expect(h.state().queue[0]?.h3ReferenceSlots[0]?.id).toBe(slotId);
  });

  it("reorders R2V reference slots via sortable handle so Picture 2 becomes Picture 1", async () => {
    const h = journey = await createJourney();
    h.input("#model", "minimax_h3_ref2va", "change"); await settle();
    if (!h.root.querySelector("[data-h3-slot]")) {
      h.element("#add-h3-reference-slot-empty").click();
      await settle();
    }
    expect(h.root.querySelectorAll("[data-h3-slot-grip]")).toHaveLength(0);
    h.element("#add-h3-reference-slot").click();
    await settle();
    const initialSlots = h.state().draft.h3ReferenceSlots;
    expect(initialSlots).toHaveLength(2);
    const [firstId, secondId] = initialSlots.map((slot) => slot.id);
    expect(h.root.querySelectorAll("[data-h3-slot-grip]")).toHaveLength(2);

    const secondGrip = h.element<HTMLButtonElement>(`[data-h3-slot-grip="${secondId}"]`);
    secondGrip.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true }));
    await settle();

    expect(h.state().draft.h3ReferenceSlots.map((slot) => slot.id)).toEqual([secondId, firstId]);
    const headings = Array.from(h.root.querySelectorAll<HTMLElement>(".create-reference-card")).map((card) => ({
      id: card.dataset.h3Slot,
      title: card.querySelector(".create-slot-heading > strong")?.textContent
    }));
    expect(headings).toEqual([
      { id: secondId, title: "<Picture 1>" },
      { id: firstId, title: "<Picture 2>" }
    ]);

    // Pointer drag shows the insertion indicator line on the target slot and clears it on drop.
    const cards = Array.from(h.root.querySelectorAll<HTMLElement>(".create-reference-card"));
    const list = h.element<HTMLElement>(".create-reference-list");
    list.getBoundingClientRect = () => ({ top: 0, bottom: 400, left: 0, right: 300, width: 300, height: 400, x: 0, y: 0, toJSON: () => ({}) });
    cards[0]!.getBoundingClientRect = () => ({ top: 0, bottom: 180, left: 0, right: 300, width: 300, height: 180, x: 0, y: 0, toJSON: () => ({}) });
    Object.defineProperty(cards[0]!, "offsetHeight", { value: 180, configurable: true });
    cards[1]!.getBoundingClientRect = () => ({ top: 192, bottom: 372, left: 0, right: 300, width: 300, height: 180, x: 0, y: 192, toJSON: () => ({}) });
    Object.defineProperty(cards[1]!, "offsetHeight", { value: 180, configurable: true });
    const pointerEvent = (type: string, clientY: number) =>
      Object.assign(new MouseEvent(type, { button: 0, clientY, bubbles: true, cancelable: true }), { pointerId: 1 });
    const bottomGrip = h.element<HTMLButtonElement>(`[data-h3-slot-grip="${firstId}"]`);
    bottomGrip.dispatchEvent(pointerEvent("pointerdown", 220));
    list.dispatchEvent(pointerEvent("pointermove", 40));
    expect(cards[0]!.dataset.sortDrop).toBe("before");
    list.dispatchEvent(pointerEvent("pointerup", 40));
    await settle();
    expect(h.root.querySelector("[data-sort-drop]")).toBeNull();
    expect(h.state().draft.h3ReferenceSlots.map((slot) => slot.id)).toEqual([firstId, secondId]);
  });

  it("reorders Image mode picture slots via sortable handle and updates base/picture numbers", async () => {
    const h = journey = await createJourney();
    h.element('[data-input-mode="image-edit"]').click();
    await settle();
    h.element("#add-image-slot").click();
    await settle();
    h.element("#add-image-slot").click();
    await settle();
    const initial = h.state().imageDraft.pictures;
    expect(initial).toHaveLength(2);
    const [firstId, secondId] = initial.map((picture) => picture.id);
    expect(h.root.querySelectorAll("[data-image-picture-grip]")).toHaveLength(2);

    const cards = Array.from(h.root.querySelectorAll<HTMLElement>(".image-picture-card"));
    const list = h.element<HTMLElement>(".image-picture-list");
    list.getBoundingClientRect = () => ({ top: 0, bottom: 400, left: 0, right: 300, width: 300, height: 400, x: 0, y: 0, toJSON: () => ({}) });
    cards[0]!.getBoundingClientRect = () => ({ top: 0, bottom: 160, left: 0, right: 300, width: 300, height: 160, x: 0, y: 0, toJSON: () => ({}) });
    Object.defineProperty(cards[0]!, "offsetHeight", { value: 160, configurable: true });
    cards[1]!.getBoundingClientRect = () => ({ top: 172, bottom: 332, left: 0, right: 300, width: 300, height: 160, x: 0, y: 172, toJSON: () => ({}) });
    Object.defineProperty(cards[1]!, "offsetHeight", { value: 160, configurable: true });

    const pointerEvent = (type: string, clientY: number) =>
      Object.assign(new MouseEvent(type, { button: 0, clientY, bubbles: true, cancelable: true }), { pointerId: 1 });
    const secondGrip = h.element<HTMLButtonElement>(`[data-image-picture-grip="${secondId}"]`);
    secondGrip.dispatchEvent(pointerEvent("pointerdown", 200));
    list.dispatchEvent(pointerEvent("pointermove", 30));
    expect(cards[0]!.dataset.sortDrop).toBe("before");
    list.dispatchEvent(pointerEvent("pointerup", 30));
    await settle();

    expect(h.root.querySelector("[data-sort-drop]")).toBeNull();
    expect(h.state().imageDraft.pictures.map((picture) => ({
      id: picture.id,
      pictureNumber: picture.pictureNumber,
      role: picture.role
    }))).toEqual([
      { id: secondId, pictureNumber: 1, role: "base" },
      { id: firstId, pictureNumber: 2, role: "auto" }
    ]);
  });

  it("appends dropped video and pasted image through the trailing R2V tile without replacing earlier Slots", async () => {
    const h = journey = await createJourney({ modelId: "minimax_h3_ref2va" });
    const before = structuredClone(h.state().draft.h3ReferenceSlots);
    Object.assign(h.context.hostCapabilities, {
      getDroppedFilePath: vi.fn(() => "reference.mp4"),
      saveClipboardImage: vi.fn(async () => "clipboard.png")
    });
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(drop, "dataTransfer", { value: { files: { item: () => new File(["video"], "reference.mp4", { type: "video/mp4" }) } } });
    h.element("[data-add-h3-slot]").dispatchEvent(drop); await settle();
    expect(h.state().draft.h3ReferenceSlots.at(-1)).toMatchObject({ mediaPath: "reference.mp4", mediaType: "video" });
    const file = new File(["image"], "image.png", { type: "image/png" });
    Object.defineProperty(file, "arrayBuffer", { value: async () => new ArrayBuffer(1) });
    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(paste, "clipboardData", { value: { items: [{ kind: "file", type: "image/png", getAsFile: () => file }] } });
    h.element("[data-add-h3-slot]").focus(); window.dispatchEvent(paste);
    await vi.waitFor(() => expect(h.state().draft.h3ReferenceSlots).toHaveLength(before.length + 2));
    expect(h.state().draft.h3ReferenceSlots.at(-1)).toMatchObject({ mediaPath: "clipboard.png", mediaType: "image" });
    expect(h.state().draft.h3ReferenceSlots.slice(0, before.length)).toEqual(before);
  });

  it("image without instructions requests reference-auto; user text is passed unchanged on the next enhancement", async () => {
    const h = journey = await createJourney({ startImagePath: "fixture.png" });
    h.element("#clear-prompt").click(); await settle();
    h.element("#enhance-prompt").click();
    await vi.waitFor(() => expect(h.enhancePrompt).toHaveBeenCalledTimes(1));
    expect(h.enhancePrompt.mock.calls[0]?.[0]).toMatchObject({ prompt: "", promptStrategy: "reference-auto", h3PromptMode: "I2VA", imagePaths: ["fixture.png"] });
    await settle();
    h.input("#prompt-input", "Keep the camera fixed. Only the left hand moves.");
    h.element("#enhance-prompt").click();
    await vi.waitFor(() => expect(h.enhancePrompt).toHaveBeenCalledTimes(2));
    expect(h.enhancePrompt.mock.calls[1]?.[0]).toMatchObject({ prompt: "Keep the camera fixed. Only the left hand moves.", promptStrategy: undefined });
  });

  it("pastes an additional image in Motion Context without changing the locked source video", async () => {
    const h = journey = await createJourney({ modelId: "minimax_h3_ref2va", inputMode: "video", sourceVideoPath: "source.mp4", sourceVideoDuration: 8, trimEndSeconds: 8,
      h3ReferenceSlots: [{ id: "source", mediaType: "video", mediaPath: "source.mp4", role: "motion", note: "Source video" }] });
    const before = structuredClone(h.state().draft.h3ReferenceSlots);
    Object.assign(h.context.hostCapabilities, { saveClipboardImage: vi.fn(async () => "clipboard.png") });
    const file = new File(["image"], "image.png", { type: "image/png" });
    Object.defineProperty(file, "arrayBuffer", { value: async () => new ArrayBuffer(1) });
    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(paste, "clipboardData", { value: { items: [{ kind: "file", type: "image/png", getAsFile: () => file }] } });
    h.element("[data-add-h3-slot]").focus(); window.dispatchEvent(paste);
    await vi.waitFor(() => expect(h.state().draft.h3ReferenceSlots).toHaveLength(before.length + 1));
    expect(h.state().draft.h3ReferenceSlots[0]).toEqual(before[0]);
    expect(h.state().draft.sourceVideoPath).toBe("source.mp4");
    expect(h.state().draft.h3ReferenceSlots.at(-1)?.mediaPath).toBe("clipboard.png");
  });

  it("no media and no prompt cannot invoke enhancement; an extension source uses R2V context instead of T2V", async () => {
    const h = journey = await createJourney();
    h.element("#clear-prompt").click(); await settle();
    h.element("#enhance-prompt").click(); await settle();
    expect(h.enhancePrompt).not.toHaveBeenCalled();
    h.element('[data-input-mode="video"]').click(); await settle();
    await h.coordinator.selectDraftVideo("fixture.mp4", { assetId: "asset", versionId: "version", duration: 5, width: 864, height: 480, resetPrompt: true });
    h.render();
    expect(h3PromptModeForDraft(h.state().draft)).toBe("R2V");
    expect(h.element("#spectrum-mode").disabled).toBe(true);
    expect(h.root.querySelector("[data-remove-h3-slot] ")).toBeNull();
    h.element("#enhance-prompt").click();
    await vi.waitFor(() => expect(h.enhancePrompt).toHaveBeenCalledTimes(1));
    expect(h.enhancePrompt.mock.calls[0]?.[0]).toMatchObject({ origin: "video-extension", promptStrategy: "reference-auto", h3PromptMode: "R2V", extensionSource: { filePath: "fixture.mp4", trimEndSeconds: 5 } });
  });

  it("keeps a managed source without an accepted Run prefix blocked and lets the user recover through Motion Context", async () => {
    const reason = "该视频没有已接受的 Continuum Run 前缀";
    const h = journey = await createJourney({ inputMode: "video", modelId: "minimax_h3_ref2va", h3ContinuumMode: "managed", sourceVideoPath: "fixture.mp4", sourceVideoDuration: 5, trimEndSeconds: 5, sourceWidth: 864, sourceHeight: 480 });
    h.setInspection({ route: "managed", status: "missing", reason });
    h.input("#model", "minimax_h3_continuum", "change");
    await vi.waitFor(() => expect(h.element("#enqueue").dataset.enqueueBlockReason).toContain(reason));
    expect(h.element("#enqueue").disabled).toBe(true);
    h.element("#enqueue").click();
    expect(h.application.enqueue).not.toHaveBeenCalled();
    expect(h.state().queue).toHaveLength(0);
    h.input("#model", "minimax_h3_ref2va", "change");
    await vi.waitFor(() => expect(h.element("#enqueue").disabled).toBe(false));
    h.element("#enqueue").click();
    await vi.waitFor(() => expect(h.state().queue).toHaveLength(1));
    expect(h.state().queue[0]).toMatchObject({ taskType: "extension", modelId: "minimax_h3_ref2va", sourceVideoPath: "fixture.mp4" });
    expect(h.state().queue[0]?.h3ContinuumSequence).toBeUndefined();
  });

  it("Continuum replaces Motion Context controls and keeps a missing AV source blocked until inspection recovers", async () => {
    const h = journey = await createJourney({ inputMode: "video", modelId: "minimax_h3_ref2va", sourceVideoPath: "fixture.mp4", sourceVideoDuration: 5, trimEndSeconds: 5, sourceWidth: 864, sourceHeight: 480 });
    expect(h.root.querySelector("[data-drop-h3-motion-context-latent]")).not.toBeNull();
    expect(h.element("#enqueue").disabled).toBe(false); // video context does not require a saved latent
    h.input("#generation-mode", "unlocked", "change");
    h.input("#duration-number", "30", "change");
    expect(h.element("#duration-frames").textContent).toBe("736 模型帧");
    expect(h.element("[data-h3-duration-warning]").hidden).toBe(false);
    h.input("#model", "minimax_h3_continuum", "change"); await settle();
    expect(h3PromptModeForDraft(h.state().draft)).toBe("T2VA");
    h.input("#generation-mode", "unlocked", "change");
    h.input("#duration-number", "30", "change");
    expect(h.element("#duration-frames").textContent).toBe("719 模型帧");
    expect(h.element("[data-h3-duration-warning]").hidden).toBe(false);
    expect(h.root.querySelector("[data-drop-h3-motion-context-latent]")).toBeNull();
    expect(h.element("#enqueue").disabled).toBe(true);
    h.element("#enqueue").click(); expect(h.application.enqueue).not.toHaveBeenCalled();
    h.setInspection({ route: "bootstrap", status: "available", reason: "Fixture: paired AV validated" });
    h.element("[data-drop-h3-continuum-av]").click(); await settle();
    await vi.waitFor(() => expect(h.element("#enqueue").disabled).toBe(false));
    h.element("#enqueue").click();
    await vi.waitFor(() => expect(h.state().queue).toHaveLength(1));
    expect(h.state().queue[0]).toMatchObject({ taskType: "extension", modelId: "minimax_h3_continuum", duration: 29, maxGeneratedFrames: 736, h3ContinuumArtifactPath: "fixture.safetensors" });
  });
});
