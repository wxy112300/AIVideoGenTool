import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultState } from "../src/core/defaults.js";
import { promptModelBackend, promptRuntimeForSettings, promptModelSupportsImageEdit } from "../src/core/prompt-models.js";
import { promptModelStatus } from "../src/renderer/shared/status.js";
import { strataPreparationProfiles } from "../src/core/strata-preparation.js";
import { createLongVideoLayout } from "../src/core/long-video/layout.js";
import { createLongVideoScript } from "../src/core/long-video/script.js";
import { longVideoPromptRequest } from "../src/core/long-video/enhancement.js";
import { buildStrataPromptRequest, clearStrataZoomCropCache, enhancePromptWithStrata, strataImageContent, strataPromptPolicy } from "../electron/services/strata-prompt.js";
import { withPromptExtensionMedia } from "../electron/services/prompt-extension-media.js";
import { PromptApplicationService } from "../electron/services/prompt-application-service.js";
import { PromptRuntimeManager } from "../electron/services/prompt-runtime-manager.js";
import { scanEnvironment } from "../electron/services/environment.js";
import type { AppLogger } from "../src/infrastructure/app-logger.js";
import type { StateRepository } from "../electron/ports/state-repository.js";
import type { EnvironmentScanResult, EnhanceRequest, PromptProgress } from "../src/types.js";
import type { StrataServiceSnapshot } from "../electron/services/strata-service.js";

vi.mock("../electron/services/environment.js", async (original) => ({
  ...await original<typeof import("../electron/services/environment.js")>(), scanEnvironment: vi.fn()
}));
const roots: string[] = [];
afterEach(async () => { clearStrataZoomCropCache(); vi.restoreAllMocks(); await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true }))); });
beforeEach(() => vi.mocked(scanEnvironment).mockReset());
const modelId = "strata/qwen3.8-flash-next-iq3_xxs";
const request: EnhanceRequest = { prompt: "Change the red car to blue.", modelId: "qwen-image-edit", mode: "image-edit", origin: "image-edit" };

describe("saved Strata reasoning per request", () => {
  it.each(["off", "low", "medium", "high"] as const)("applies %s to image, H3 and targeted requests without changing loaded context", async effort => {
    const settings = { ...createDefaultState().settings, promptModelId: modelId, strataReasoningEffort: effort };
    for (const input of [request, { ...request, mode: "h3-vision" as const, modelId: "minimax_h3_fl2va", h3PromptMode: "T2VA" as const },
      { ...request, promptStrategy: "targeted-revision" as const }]) {
      const chat = await buildStrataPromptRequest(input, settings, new AbortController().signal);
      expect(chat.reasoning).toEqual(effort === "off" ? undefined : { effort, budgetTokens: 0 });
      expect(chat.temperature).toBe(effort === "off" ? .7 : 1);
      expect(chat.contextSize).toBe(32768); expect(chat.automaticOutputBudget).toBe(true);
      settings.strataReasoningEffort = "medium";
      expect(chat.reasoning?.effort).toBe(effort === "off" ? undefined : effort);
      settings.strataReasoningEffort = effort;
    }
  });
});

describe("Strata uncensored request snapshot", () => {
  it.each([true, false])("binds the saved preference to initial and repair requests (%s)", async (enabled) => {
    const settings = { ...createDefaultState().settings, promptModelId: modelId, strataUncensored: enabled, strataUncensoredMode: enabled ? "community" as const : "off" as const };
    const chat = await buildStrataPromptRequest(request, settings, new AbortController().signal);
    settings.strataUncensored = !enabled;
    settings.strataUncensoredMode = enabled ? "off" : "community";
    expect(chat.uncensored).toBe(enabled);
    expect(chat.uncensoredMode).toBe(enabled ? "community" : "off");
    expect({ ...chat, messages: [...chat.messages] }.uncensored).toBe(enabled);
    expect((await buildStrataPromptRequest(request, { ...settings, promptModelId: "strata/future", strataUncensored: true }, new AbortController().signal)).uncensored).toBe(false);
  });
});
async function imageFixture(marker = 0) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "lvs-strata-image-")); roots.push(root);
  const filename = path.join(root, "reference.png");
  await fs.writeFile(filename, Buffer.from([137,80,78,71,13,10,26,10,0,marker]));
  return filename;
}
function fixture() {
  const state = createDefaultState(); state.settings.promptModelId = modelId;
  const profiles = strataPreparationProfiles();
  profiles.forEach((profile) => { profile.available = true; profile.components.forEach((component) => component.found = true); });
  const scan = { modelDirectory: "selected/shared/models", modelProfiles: profiles, gpus: [],
    strataPreparation: { managedInstalled: true } } as unknown as EnvironmentScanResult;
  vi.mocked(scanEnvironment).mockResolvedValue(scan);
  const manager = new PromptRuntimeManager({ phase: "stopped", ownership: "none", endpoint: "http://127.0.0.1:8188", message: "", updatedAt: "", operationId: 0 });
  let snapshot: StrataServiceSnapshot = { phase: "stopped", port: null, pid: null, modelLoaded: null, message: "", log: "" };
  const owner = {
    snapshot: () => snapshot, isBusy: () => false, runningWorker: null,
    ensurePromptReady: vi.fn(async (_settings, _policy, options) => {
      options.signal.throwIfAborted(); options.onLog?.("SHA-256 · shard · 25%");
      snapshot = { ...snapshot, phase: "ready", pid: 123, port: 43127, modelLoaded: true }; return snapshot;
    }),
    chat: vi.fn(async (_request, signal, onText) => { signal.throwIfAborted(); onText?.("The blue car."); return "The blue car."; }),
    cancelRequest: vi.fn(async () => snapshot),
    stop: vi.fn(async () => { snapshot = { ...snapshot, phase: "stopped", pid: null, port: null, modelLoaded: null }; return snapshot; })
  };
  const progress: PromptProgress[] = [];
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const service = new PromptApplicationService({
    store: { get: () => state } as StateRepository,
    logger: logger as unknown as AppLogger,
    promptRuntimeManager: manager, externalRuntime: owner, strata: owner,
    isQueueBusy: () => state.queueRunning, sendProgress: (value) => progress.push(value), errorMeta: () => ({})
  });
  return { service, state, owner, scan, manager, progress, logger };
}

describe("Strata product prompt integration (synthetic ports, no GPU)", () => {
  it("sends every timed Continuum image and its visual cue through the local Strata operation", async () => {
    const f = fixture();
    let id = 0;
    const script = createLongVideoScript(createLongVideoLayout(10, 2), () => `guide-page-${++id}`, "A car arrives and stops.");
    const longVideo = longVideoPromptRequest(script, undefined, "allocate");
    const imagePaths = await Promise.all([1, 2, 3].map(imageFixture));
    const referenceContext = "Attachment 2 = Picture 8: film 5.167s, segment 2 around 0.000s.";
    const input: EnhanceRequest = {
      prompt: longVideo.brief.text, modelId: "minimax_h3_fl2va", origin: "image-to-video",
      mode: "h3-vision", h3PromptMode: "I2VA", longVideo, imagePaths,
      h3TimedGuideContext: true, referenceContext
    };
    f.owner.chat.mockResolvedValueOnce(JSON.stringify({
      segments: longVideo.segments.map((page, index) => ({ pageId: page.pageId, text: `Guide beat ${index + 1}` }))
    }));
    await expect(f.service.enhance(input)).resolves.toContain("Guide beat 2");
    const sent = f.owner.chat.mock.calls[0]![0];
    const parts = sent.messages.at(-1)!.content;
    expect(parts.filter(part => part.type === "image_url")).toEqual(await Promise.all(imagePaths.map(file =>
      strataImageContent(file, new AbortController().signal))));
    expect(parts.at(-1)?.text).toContain(referenceContext);

    const remote = fixture();
    remote.state.settings.promptModelId = "google/gemma-4-12b-q5";
    await expect(remote.service.enhance(input)).rejects.toThrow(/Strata/u);
    expect(remote.owner.chat).not.toHaveBeenCalled();
  });
  it("rejects a 30-second Gemma request before starting runtime preparation", async () => {
    const scenario = fixture();
    scenario.state.settings.promptModelId = "google/gemma-4-12b-q5";
    const before = structuredClone(scenario.state);
    const runtimeBefore = scenario.manager.snapshot();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Network must not be reached"));
    await expect(scenario.service.enhance({ prompt: "A balloon rises.", modelId: "minimax_h3_fl2va", h3DurationSeconds: 30 })).rejects.toThrow(/Gemma.*20/iu);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(scenario.manager.snapshot()).toEqual(runtimeBefore);
    expect(scenario.state).toEqual(before);
  });

  it("keeps 30-second detailed and ordinary requests on Strata's exact-tokenizer budget path", async () => {
    const settings = createDefaultState().settings;
    settings.promptModelId = modelId;
    for (const preset of ["official-storyboard", "detailed-cinematic"] as const) {
      const chat = await buildStrataPromptRequest({ prompt: "A balloon rises steadily.", modelId: "minimax_h3_fl2va", mode: "h3-vision", h3PromptMode: "T2VA", h3PromptPreset: preset, h3DurationSeconds: 30 }, settings, new AbortController().signal);
      expect(chat).toMatchObject({ contextSize: 32768, maxTokens: 8192, automaticOutputBudget: true });
      expect(chat.reasoning).toEqual({ effort: "medium", budgetTokens: 0 });
      expect(JSON.stringify(chat.messages)).toContain("30.67");
    }
  });

  it("rejects invalid text without stopping a healthy model, then reuses it for the next enhancement", async () => {
    const f=fixture(),before=structuredClone(f.state);
    f.owner.chat.mockResolvedValueOnce('overall_soundscape: N/A\nnon_diegetic_music: N/A');
    await expect(f.service.enhance({prompt:'A detailed airport scene.',modelId:'minimax_h3_fl2va',mode:'h3-vision',h3PromptMode:'I2VA',h3PromptPreset:'detailed-cinematic',h3DurationSeconds:15})).rejects.toThrow('未返回');
    expect(f.owner.stop).not.toHaveBeenCalled();expect(f.owner.snapshot()).toMatchObject({pid:123,modelLoaded:true});
    expect(f.manager.snapshot()).toMatchObject({service:{phase:'ready'},model:{phase:'resident'},operation:{terminalStatus:'failed'}});
    expect(f.logger.info).toHaveBeenCalledWith('prompt','strata-validation-retained',expect.any(String),expect.objectContaining({strataPid:123}));
    expect(f.state).toEqual(before);expect(await f.service.enhance(request)).toBe('The blue car.');
    expect(f.owner.snapshot().pid).toBe(123);await f.service.releaseForUser();expect(f.owner.stop).toHaveBeenCalledOnce();
  });
  it("keeps CPU preparation details and process identity in progress/logs, without logging generated prompt text", async () => {
    const f = fixture();
    f.owner.ensurePromptReady.mockImplementationOnce(async (_settings, _policy, options) => {
      options.onStage?.("preparing");
      options.onLog?.("SHA-256 · shard · 25%");
      options.onLog?.("SHA-256 · shard · 26%");
      options.onStage?.("loading-model");
      options.onLog?.("正在加载 GPU 模型");
      return { phase: "ready", port: 43127, pid: 123, modelLoaded: true, message: "", log: "" };
    });
    expect(await f.service.enhance(request)).toBe("The blue car.");
    expect(f.progress).toEqual(expect.arrayContaining([
      expect.objectContaining({ stage: "preparing", detail: "SHA-256 · shard · 25%", progress: null }),
      expect.objectContaining({ stage: "preparing", detail: "SHA-256 · shard · 26%", progress: null }),
      expect.objectContaining({ stage: "loading-model", detail: "正在加载 GPU 模型" })
    ]));
    expect(f.logger.info).toHaveBeenCalledWith("prompt", "progress", "Prompt enhancement progress", expect.objectContaining({
      detail: "SHA-256 · shard · 26%", strataPid: null, strataPhase: "stopped", modelLoaded: null
    }));
    expect(f.logger.info.mock.calls.filter((call) => call[1] === "progress").some((call) => JSON.stringify(call).includes("The blue car."))).toBe(false);
    await f.service.releaseForUser();
  });
  it("propagates adaptive admission failure without chat, and allows recovery through the same enhancement entry", async () => {
    const f = fixture();
    const service = new PromptApplicationService({
      store: { get: () => f.state } as StateRepository,
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as AppLogger,
      promptRuntimeManager: f.manager, externalRuntime: f.owner, strata: f.owner,
      isQueueBusy: () => false, sendProgress: () => {}, errorMeta: () => ({})
    });
    f.owner.ensurePromptReady.mockRejectedValueOnce(new Error("Strata Windows 提交余量不足；未加载模型"));
    await expect(service.enhance(request)).rejects.toThrow("提交余量");
    expect(f.owner.chat).not.toHaveBeenCalled();
    expect(await service.enhance(request)).toBe("The blue car.");
    expect(await service.enhance(request)).toBe("The blue car.");
  });
  it("routes only catalog IDs and keeps legacy provider settings from hijacking Strata", () => {
    expect(promptModelBackend(modelId)).toBe("strata");
    expect(promptModelBackend("strata/unknown")).toBeNull();
    expect(promptRuntimeForSettings({ promptModelId: modelId, promptRuntime: "lmstudio", promptUseLmStudio: true })).toBe("strata");
    expect(promptModelSupportsImageEdit(modelId)).toBe(true);
    expect(promptRuntimeForSettings({ promptModelId: "qwen/qwen3.5-4b" })).toBe("comfyui");
  });
  it("requires software and files while keeping runtime evidence unverified", () => {
    const f = fixture();
    expect(promptModelStatus(f.state.settings, f.scan).ready).toBe(true);
    expect(f.scan.modelProfiles[0].runtimeVerified).toBe(false);
    f.scan.strataPreparation!.managedInstalled = false;
    expect(promptModelStatus(f.state.settings, f.scan)).toMatchObject({ ready: false, detail: expect.stringContaining("Strata") });
    f.scan.modelProfiles[0].available = false;
    expect(promptModelStatus(f.state.settings, f.scan).ready).toBe(false);
  });
  it("uses the existing enhance operation, shared model root, progress and release handoff", async () => {
    const f = fixture(), before = structuredClone(f.state);
    expect(await f.service.enhance(request)).toBe("The blue car.");
    expect(f.owner.ensurePromptReady).toHaveBeenCalledWith(f.state.settings, strataPromptPolicy(f.state.settings),
      expect.objectContaining({ resolvedModelDirectory: "selected/shared/models", signal: expect.any(AbortSignal) }));
    expect(f.owner.chat.mock.calls[0][0]).toMatchObject({ modelId, maxTokens: 4096, automaticOutputBudget: true, messages: [{ role: "user" }] });
    expect(f.manager.snapshot()).toMatchObject({ service: { backend: "strata", phase: "ready" }, model: { phase: "resident", modelId },
      operation: { phase: "terminal", origin: "image-edit", terminalStatus: "completed" } });
    expect(f.progress.some((event) => event.stage === "checking" && event.detail?.includes("25%"))).toBe(true);
    expect(f.progress.at(-1)?.status).toBe("completed");
    expect(f.state).toEqual(before); // Renderer alone creates versions; the backend never mutates draft/queue/history.
    await f.service.releaseRuntime(f.state.settings);
    expect(f.owner.stop).toHaveBeenCalledOnce();
    expect(f.manager.snapshot().model.phase).toBe("unloaded");
  });
  it("starts through real model loading, with operation/progress and no chat request", async () => {
    const f = fixture();
    expect(await f.service.start()).toMatchObject({ ok: true, message: expect.stringContaining("Strata") });
    expect(f.owner.ensurePromptReady).toHaveBeenCalledOnce(); expect(f.owner.chat).not.toHaveBeenCalled();
    expect(f.progress.at(-1)?.status).toBe("completed");
    await f.service.releaseForUser();
  });
  it.each(["start", "enhance"] as const)("keeps the backend load failure after cleanup during %s", async action => {
    const f = fixture();
    const reason = "Strata load failed (503): no VRAM for the expert cache";
    f.owner.ensurePromptReady.mockRejectedValueOnce(new Error(reason));
    if (action === "start") expect(await f.service.start()).toMatchObject({ ok: false, message: reason });
    else await expect(f.service.enhance(request)).rejects.toThrow(reason);
    expect(f.manager.snapshot()).toMatchObject({ model: { phase: "unloaded" },
      operation: { terminalStatus: "failed", terminalReason: reason } });
  });
  it("can cancel first-use preparation through the existing cancel API", async () => {
    const f = fixture();
    f.owner.ensurePromptReady.mockImplementationOnce(async (_settings, _policy, options) => {
      await new Promise<void>((resolve) => options.signal.addEventListener("abort", () => resolve(), { once: true }));
      options.signal.throwIfAborted(); throw new Error("unreachable");
    });
    const start = f.service.start();
    await vi.waitFor(() => expect(f.owner.ensurePromptReady).toHaveBeenCalled());
    expect(await f.service.cancel()).toMatchObject({ ok: true });
    expect(await start).toMatchObject({ ok: false });
    expect(f.manager.snapshot()).toMatchObject({ model: { phase: "unloaded" }, operation: { terminalStatus: "cancelled" } });
    expect(f.service.isPromptBusy()).toBe(false);
  });
  it("discards partial output on cancellation, retains the model and accepts the next enhancement", async () => {
    const f = fixture(), before = structuredClone(f.state);
    f.owner.chat.mockImplementationOnce(async (_request, signal, onText) => {
      onText?.("partial");
      await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
      signal.throwIfAborted(); return "unreachable";
    });
    const enhance = f.service.enhance(request); const rejected = expect(enhance).rejects.toThrow("取消");
    await vi.waitFor(() => expect(f.owner.chat).toHaveBeenCalled());
    expect(await f.service.cancel()).toMatchObject({ ok: true, message: expect.stringContaining("模型保持运行") });
    await rejected;
    expect(f.progress.at(-1)?.status).toBe("cancelled"); expect(f.state).toEqual(before);
    expect(f.manager.snapshot().model.phase).toBe("resident");
    expect(f.owner.stop).not.toHaveBeenCalled();
    expect(f.owner.cancelRequest).toHaveBeenCalledOnce();
    expect(await f.service.enhance(request)).toBe("The blue car.");
    expect(f.owner.snapshot()).toMatchObject({ pid: 123, modelLoaded: true });
    await f.service.releaseForUser();
  });
  it("keeps failed cleanup occupancy and exposes retry release", async () => {
    const f = fixture(); await f.service.start();
    f.owner.stop.mockRejectedValueOnce(new Error("still running"));
    expect(await f.service.releaseForUser()).toMatchObject({ ok: false });
    expect(f.manager.snapshot()).toMatchObject({ service: { phase: "degraded" }, model: { phase: "unknown", modelId } });
    expect(await f.service.releaseForUser()).toMatchObject({ ok: true });
    expect(f.manager.snapshot().model.phase).toBe("unloaded");
  });
  it("does not accept stream or validation failure as a new result", async () => {
    const f = fixture(), before = structuredClone(f.state);
    f.owner.chat.mockRejectedValueOnce(new Error("token limit"));
    await expect(f.service.enhance(request)).rejects.toThrow("token limit");
    expect(f.state).toEqual(before); expect(f.progress.at(-1)?.status).toBe("failed");
    expect(f.manager.snapshot().model.phase).toBe("unloaded");
  });
  it("preserves the queue gate and rejects unsupported GPU/driver before preparing", async () => {
    const f = fixture(); f.state.queueRunning = true;
    expect(await f.service.start()).toMatchObject({ ok: false });
    await expect(f.service.enhance(request)).rejects.toThrow("任务");
    expect(f.owner.ensurePromptReady).not.toHaveBeenCalled();
    f.state.queueRunning = false; f.scan.gpus = [{ index: 0, name: "GPU", driverVersion: "579", vramTotalBytes: 24 * 1024 ** 3 }];
    expect(await f.service.start()).toMatchObject({ ok: false, message: expect.stringContaining("580") });
    expect(f.owner.ensurePromptReady).not.toHaveBeenCalled();
  });
  it("ignores ComfyUI failure only during Strata ownership and restores ComfyUI facts on switching", () => {
    const f = fixture(); f.manager.selectBackend("strata");
    const lease = f.manager.beginOperation("video-extension", true);
    f.manager.observeService({ phase: "error", ownership: "none", endpoint: "comfy", message: "", updatedAt: "", operationId: 90 });
    expect(lease.signal.aborted).toBe(false); expect(f.manager.snapshot().operation.phase).not.toBe("terminal");
    f.manager.finishOperation(lease.operationId, "completed"); f.manager.selectBackend("comfyui");
    expect(f.manager.snapshot().service.phase).toBe("error");
  });
});

describe("Strata Pack, image and output contracts", () => {
  it("shows actual thinking progress as counts, with the automatic allowance, never private reasoning", async () => {
    const settings = { ...createDefaultState().settings, promptModelId: modelId }, progress = vi.fn();
    const owner = { chat: vi.fn(async (_chat, _signal, onText, onBudget, onThinking) => {
      onBudget(30000); onThinking(4200); onText("Edited image prompt."); return "Edited image prompt.";
    }) };
    expect(await enhancePromptWithStrata(request, settings, owner, new AbortController().signal, progress)).toBe("Edited image prompt.");
    expect(progress).toHaveBeenCalledWith("generating", null, expect.stringContaining("思考预算自动分配"));
    expect(progress).toHaveBeenCalledWith("generating", null, expect.stringMatching(/正在思考.*4200.*30000/u));
    expect(owner.chat.mock.calls[0][0].reasoning).toEqual({ effort: "medium", budgetTokens: 0 });
  });
  it.each([
    { model: "minimax_h3_fl2va", mode: "I2VA" as const, field: "integrated_multimodal_description", native: false },
    { model: "minimax_h3_ref2va", mode: "R2V" as const, field: "detailed_description", native: false },
    { model: "minimax_h3_continuum", mode: "I2VA" as const, field: "integrated_multimodal_description", native: true }
  ])("extends $model from the selected final frame with layered instructions and thinking", async ({ model, mode, field, native }) => {
    const settings = { ...createDefaultState().settings, promptModelId: modelId };
    const boundary = await imageFixture(), cleanup = vi.fn(async () => undefined);
    const prepareFrame = vi.fn(async () => ({ filePath: boundary, cleanup }));
    const req: EnhanceRequest = { prompt: "保持两人的身份和站位，让左侧人物继续扶住右侧人物，镜头沿原方向跟随。",
      modelId: model, mode: "h3-vision", origin: "video-extension", h3PromptMode: mode,
      h3PromptPreset: "detailed-cinematic", h3DurationSeconds: 15, continuumPreviousChunk: 2,
      extensionSource: { filePath: "source.mp4", trimStartSeconds: 2, trimEndSeconds: 8 }, referenceMediaPaths: ["source.mp4"] };
    const owner = { chat: vi.fn(async (_chat: unknown) => `${mode === "R2V" ? "subject_definitions: <Video 1> Two people.\nsummary: [video continuation] Continue.\nretention_analysis: fully_preserved\n" : ""}${field}: [Shot 1] The left person continues supporting the right person as the camera tracks.\noverall_soundscape: Footsteps.\nnon_diegetic_music: N/A`) };
    const progress = vi.fn();
    const result = await withPromptExtensionMedia(req, "extend-test", new AbortController().signal,
      prepared => enhancePromptWithStrata(prepared, settings, owner, new AbortController().signal, progress), { prepareFrame });
    expect(prepareFrame).toHaveBeenCalledWith(req.extensionSource, "extend-test", expect.any(AbortSignal));
    expect(owner.chat).toHaveBeenCalledOnce();
    const chat = owner.chat.mock.calls[0][0] as unknown as Awaited<ReturnType<typeof buildStrataPromptRequest>>;
    expect(chat).toMatchObject({ temperature: 1, reasoning: { effort: "medium", budgetTokens: 0 }, automaticOutputBudget: true, contextSize: 32768 });
    expect(chat.messages[0].role).toBe("system");
    const content = chat.messages[1].content as Array<{ type: string; text?: string }>;
    expect(content.map(part => part.type)).toEqual(["image_url", "text", "text"]);
    expect(content[1].text).toContain(req.prompt);
    expect(content[1].text).toContain("exact final");
    expect(content[1].text).not.toContain("sampled frame");
    expect(content[2].text).toContain(`15.00-second ${native ? "T2VA" : mode}`);
    expect(content[1].text).toContain("visible NEW segment from 0.00 to 15.00");
    expect(content[1].text).toContain(native ? "CONTINUUM CHUNK AUTHORING CONTRACT" : "EXTENSION CONTINUITY CONTRACT");
    expect(result).toContain(`${field}:`);
    if (native || mode === "R2V") expect(result).not.toContain("<Picture 1>");
    else expect(result).toMatch(/^For the target video, at 0.00 seconds/);
    expect(progress).toHaveBeenCalledWith("generating", null, expect.stringContaining("思考预算自动分配"));
    expect(cleanup).toHaveBeenCalledOnce();
    expect(req.imagePaths).toBeUndefined();
  });
  it.each([undefined, "reference-auto"] as const)("uses the layered R2V contract for authored/auto requests (%s), without treating sources as one subject", async promptStrategy => {
    const settings = { ...createDefaultState().settings, promptModelId: modelId };
    const req: EnhanceRequest = { prompt: promptStrategy ? "" : "Use the person from Picture 1 and the room from Picture 2.",
      modelId: "minimax_h3_ref2va", mode: "h3-vision", h3PromptMode: "R2V", h3PromptPreset: "detailed-cinematic",
      promptStrategy, imagePaths: ["person.png", "room.png"], referenceContext: "<Picture 1> = person; <Picture 2> = room", h3DurationSeconds: 15 };
    const chat = await buildStrataPromptRequest(req, settings, new AbortController().signal,
      async filename => ({ type: "image_url", image_url: { url: filename } }));
    expect(chat).toMatchObject({ reasoning: { effort: "medium", budgetTokens: 0 }, maxTokens: 8192 });
    expect(chat.messages[0].role).toBe("system");
    expect(chat.messages[0].content).toContain("ROLE (TWO LAYERS):");
    const content = chat.messages[1].content as Array<{ type: string; text?: string; image_url?: { url: string } }>;
    const tailText = content.filter(part => part.type === "text").map(part => part.text ?? "").join("\n");
    expect(tailText).toContain("subject_definitions");
    expect(tailText).toContain("detailed_description");
    expect(tailText).toContain("attribute_transfer");
    expect(tailText).toContain("R2V FULL-REFERENCE CONTRACT");
    expect(JSON.stringify(chat.messages)).toContain(req.referenceContext);
    expect(content.filter(part => part.type === "image_url").map(part => part.image_url?.url)).toEqual(req.imagePaths);
  });
  it.each([true, false])("makes at most one real-model correction for missing explicit times, success=%s", async success => {
    const settings = createDefaultState().settings; settings.promptModelId = modelId;
    const req: EnhanceRequest = { prompt: "The red light flashes at 4.0 seconds and at 10.0 seconds.", modelId: "minimax_h3_fl2va",
      mode: "h3-vision", h3PromptMode: "I2VA", h3PromptPreset: "detailed-cinematic", imagePaths: [await imageFixture()], h3DurationSeconds: 15 };
    const make = (times: string) => `integrated_multimodal_description: [Shot 1] The red light flashes at ${times} seconds. ${Array.from({ length: 600 }, (_, i) => `detail${i}`).join(" ")}\noverall_soundscape: N/A\nnon_diegetic_music: N/A`;
    const owner = { chat: vi.fn().mockResolvedValueOnce(make("10.0")).mockResolvedValueOnce(make(success ? "4.0 and 10.0" : "10.0")) };
    const result = enhancePromptWithStrata(req, settings, owner, new AbortController().signal, vi.fn());
    if (success) expect(await result).toContain("4.0 and 10.0"); else await expect(result).rejects.toThrow("一次纠正");
    expect(owner.chat).toHaveBeenCalledTimes(2);
    expect(owner.chat.mock.calls[1][0]).toMatchObject({ reasoning: { effort: "medium", budgetTokens: 0 }, temperature: 1 });
    expect(JSON.stringify(owner.chat.mock.calls[1][0].messages)).toContain(req.prompt);
  });
  it("enables bounded thinking for every prompt path while preserving each layout", async () => {
    const settings = createDefaultState().settings; settings.promptModelId = modelId;
    const req: EnhanceRequest = { prompt: "飞机滑行并停稳。", modelId: "minimax_h3_fl2va", mode: "h3-vision",
      h3PromptMode: "I2VA", h3PromptPreset: "detailed-cinematic", imagePaths: ["first.png"] };
    const encode = async () => ({ type: "image_url" as const, image_url: { url: "data:image/png;base64,YQ==" } });
    const selected = await buildStrataPromptRequest(req, settings, new AbortController().signal, encode);
    expect(selected).toMatchObject({ temperature: 1, reasoning: { effort: "medium", budgetTokens: 0 }, messages: [{ role: "system" }, { role: "user" }] });
    for (const change of [{ h3PromptMode: "FL2VA" as const }, { h3PromptPreset: "official-storyboard" as const },
      { promptStrategy: "reference-auto" as const }, { imagePaths: [] },
      { promptStrategy: "targeted-revision" as const, prompt: "飞机滑行并停稳。（批注：停稳后打开舱门）" }]) {
      const chat = await buildStrataPromptRequest({ ...req, ...change }, settings, new AbortController().signal, encode);
      expect(chat.reasoning).toEqual({ effort: "medium", budgetTokens: 0 }); expect(chat.temperature).toBe(1);
      expect(chat.messages.map(message => message.role)).toEqual(change.promptStrategy === "targeted-revision" ? ["user"] : ["system", "user"]);
    }
    const baseline = await buildStrataPromptRequest(req, settings, new AbortController().signal, encode, { layout: "flat" });
    expect(baseline.reasoning).toEqual({ effort: "medium", budgetTokens: 0 }); expect(baseline.messages).toHaveLength(1);
  });
  it.each([0.3, 0.6, 0.9])("uses the official model temperature instead of generic creativity %s", async (creativity) => {
    const settings = createDefaultState().settings;
    settings.promptModelId = modelId;
    settings.promptCreativity = creativity;
    for (const req of [request, { prompt: "An airliner taxis and stops.", modelId: "minimax_h3_fl2va",
      mode: "h3-vision" as const, h3PromptMode: "T2VA" as const }]) {
      const chat = await buildStrataPromptRequest(req, settings, new AbortController().signal);
      expect(chat.temperature).toBe(1);
      expect(chat.reasoning).toEqual({ effort: "medium", budgetTokens: 0 });
      expect(settings.promptCreativity).toBe(creativity);
      expect(chat.maxTokens).toBe(req.mode === "image-edit" ? 4096 : 8192);
    }
  });
  it("keeps ordered FL2VA images, user intent, custom preset and locked multilingual dialogue", async () => {
    const settings = createDefaultState().settings; settings.promptModelId = modelId;
    const req: EnhanceRequest = { prompt: 'A woman says in Japanese: "大丈夫？" Keep the camera fixed.',
      modelId: "minimax_h3_fl2va", mode: "h3-vision", h3PromptMode: "FL2VA", h3PromptPreset: "detailed-cinematic",
      imagePaths: ["first.png", "last.png"], referenceContext: "<Picture 1> = first frame; <Picture 2> = last frame" };
    const encode = vi.fn(async (filename: string) => ({ type: "image_url" as const, image_url: { url: filename } }));
    const chat = await buildStrataPromptRequest(req, settings, new AbortController().signal, encode);
    expect(encode.mock.calls.map(([filename]) => filename)).toEqual(["first.png", "last.png"]);
    expect(chat.messages[0].role).toBe("system");
    expect(chat.messages[0].content).toContain("ROLE (TWO LAYERS):");
    expect(JSON.stringify(chat.messages[1])).toContain("FL2VA keyframe bridge");
    expect(JSON.stringify(chat.messages)).toContain("FINAL TASK");
    expect(chat.maxTokens).toBe(8192);
    expect(JSON.stringify(chat.messages)).toContain("大丈夫？");
    expect(JSON.stringify(chat.messages)).toContain("Keep the camera fixed.");
    expect(JSON.stringify(chat.messages)).toContain("<Picture 2>");
    expect(JSON.stringify(chat.messages)).not.toContain("VisionLLM language-check compatibility");
  });
  it("retains long input for the official tokenizer instead of rejecting by character estimate", async () => {
    const f = fixture();
    const chat = await buildStrataPromptRequest({ ...request, prompt: "字".repeat(40000) }, f.state.settings, new AbortController().signal);
    expect(JSON.stringify(chat.messages)).toContain("字".repeat(40000));
    expect(chat.contextSize).toBe(32768);
    expect(strataPromptPolicy({ vramReserveGb: 20 })).toEqual(strataPromptPolicy({ vramReserveGb: 2 }));
  });
  it("keeps the complete experimental dossier distinct from style, with task after the ordered image", async () => {
    const settings = createDefaultState().settings; settings.promptModelId = modelId;
    const req: EnhanceRequest = { prompt: '她说“保持中线”。飞机向前滑行。', modelId: "minimax_h3_fl2va", mode: "h3-vision",
      h3PromptMode: "I2VA", h3PromptPreset: "detailed-cinematic", imagePaths: ["first.png"], h3DurationSeconds: 15 };
    const dossier = "完整事实资料。".repeat(5000);
    const chat = await buildStrataPromptRequest(req, settings, new AbortController().signal,
      async () => ({ type: "image_url", image_url: { url: "data:image/png;base64,YQ==" } }),
      { layout: "structured", dossier, reasoning: { effort: "medium", budgetTokens: 2048 } });
    expect(chat.messages[0].role).toBe("system");
    const content = chat.messages[1].content as Array<{ type: string; text?: string }>;
    expect(content.map(part => part.type)).toEqual(["image_url", "text", "text"]);
    expect(content[1].text).toContain(dossier);
    expect(content[1].text).toContain(req.prompt);
    expect(content[2].text).toContain("FINAL TASK");
    expect(chat).toMatchObject({ maxTokens: 8192, temperature: 1, reasoning: { effort: "medium", budgetTokens: 2048 } });
    expect(settings.promptModelId).toBe(modelId);
  });
  it("prepares the full request before acquiring the model and never chats after preflight failure", async () => {
    const f = fixture(); f.owner.ensurePromptReady.mockRejectedValueOnce(new Error("官方tokenizer上下文超限"));
    await expect(f.service.enhance(request)).rejects.toThrow("上下文");
    expect(f.owner.ensurePromptReady.mock.calls[0][2]).toMatchObject({ request: { contextSize: 32768, maxTokens: 4096 } });
    expect(f.owner.chat).not.toHaveBeenCalled();
  });
  it("encodes supported local images and rejects unsupported/cancelled reads", async () => {
    const filename = await imageFixture(), signal = new AbortController().signal;
    expect(await strataImageContent(filename, signal)).toMatchObject({ type: "image_url", image_url: { url: expect.stringMatching(/^data:image\/png;base64,/) } });
    await fs.writeFile(filename, "not an image");
    await expect(strataImageContent(filename, signal)).rejects.toThrow("格式");
    const controller = new AbortController(); controller.abort(new Error("cancelled"));
    await expect(strataImageContent(filename, controller.signal)).rejects.toThrow("cancelled");
  });
  it("normalizes unambiguous headings and audio order locally, then repairs a missing field once", async () => {
    const settings = { ...createDefaultState().settings, promptModelId: modelId };
    const req: EnhanceRequest = { prompt: "A woman waves.", modelId: "minimax_h3_fl2va", mode: "h3-vision",
      h3PromptMode: "T2VA", h3PromptPreset: "detailed-cinematic" };
    const timeline = "integrated_multimodal_description: [Shot 1] She waves.";
    const complete = timeline + "\noverall_soundscape: Wind.\nnon_diegetic_music: N/A";
    const chat = vi.fn().mockResolvedValueOnce(timeline.replace("description:", "DESCRIPTION：") +
      "\nnon_diegetic_music: N/A\n**Overall_soundscape：** Wind.");
    const run = () => enhancePromptWithStrata(req, settings, { chat }, new AbortController().signal, vi.fn());
    expect(await run()).toBe(complete);
    expect(chat).toHaveBeenCalledOnce();
    chat.mockClear().mockResolvedValueOnce(timeline).mockResolvedValueOnce(complete);
    expect(await run()).toBe(complete);
    expect(chat).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(chat.mock.calls[1][0].messages.at(-1))).toContain("overall_soundscape");
  });

  it("normalizes an H3 envelope and returns a short detailed-cinematic result", async () => {
    const settings = createDefaultState().settings; settings.promptModelId = modelId;
    const req: EnhanceRequest = { prompt: "A woman waves.", modelId: "minimax_h3_fl2va", mode: "h3-vision", h3PromptMode: "T2VA", h3PromptPreset: "detailed-cinematic" };
    const chat = vi.fn(async () => "integrated_multimodal_description: [Shot 1] The woman waves.\noverall_soundscape: N/A\nnon_diegetic_music: N/A");
    await expect(enhancePromptWithStrata(req, settings, { chat }, new AbortController().signal, vi.fn())).resolves.toContain("The woman waves.");
    expect(chat).toHaveBeenCalledOnce();
  });
  it("returns a short detailed result with content locks without mutating the draft or queue", async () => {
    const f = fixture(), before = structuredClone(f.state);
    const source = 'A tiny woman says in English: "Ready."';
    const body = `${source} ${Array.from({ length: 218 }, (_, index) => `detail${index}`).join(" ")}`;
    f.owner.chat.mockResolvedValueOnce(`integrated_multimodal_description: [Shot 1] ${body}\noverall_soundscape: N/A\nnon_diegetic_music: N/A`);
    const out = await f.service.enhance({ prompt: source, modelId: "minimax_h3_fl2va", mode: "h3-vision",
      h3PromptMode: "I2VA", h3PromptPreset: "detailed-cinematic", h3DurationSeconds: 5 });
    expect(out).toContain("<d>[English] Ready.</d>");
    expect(out).not.toContain("Scale relation:");
    expect(f.state).toEqual(before);
    expect(f.progress.at(-1)?.status).toBe("completed");
    expect(f.manager.snapshot().model.phase).toBe("resident");
    expect(f.owner.stop).not.toHaveBeenCalled();
  });
  it("does not inject robotic scale or camera fallback boilerplate into clean Strata H3 output", async () => {
    const settings = { ...createDefaultState().settings, promptModelId: modelId, strataReasoningEffort: "off" as const };
    const req: EnhanceRequest = {
      prompt: "镜头从外部平滑飞进她张开的嘴里，进入幽暗内部通道。同时等比例缩小的成年女子站在桌沿。",
      modelId: "minimax_h3_fl2va", mode: "h3-vision", h3PromptMode: "T2VA", h3PromptPreset: "detailed-cinematic", h3DurationSeconds: 8
    };
    const chat = await buildStrataPromptRequest(req, settings, new AbortController().signal);
    expect(chat.presencePenalty).toBe(0.2);
    expect(chat.messages[0].content).toContain("ROLE (TWO LAYERS):");
    const userPayload = JSON.stringify(chat.messages[1]);
    expect(userPayload).toContain("Scale Difference, World Physics & Giant Interaction");
    expect(userPayload).toContain("Camera Threshold Entry & Interior Transition");
    const modelReply = "integrated_multimodal_description: [Shot 1] A fully proportioned adult woman stands beside a towering ceramic cup while the lens glides smoothly forward past the parted rim into a dimly lit curved passage.\noverall_soundscape: Soft room tone.\nnon_diegetic_music: N/A";
    const result = await enhancePromptWithStrata(req, settings, { chat: vi.fn(async () => modelReply) }, new AbortController().signal, vi.fn());
    expect(result).toContain("dimly lit curved passage");
    expect(result).not.toContain("Scale relation:");
    expect(result).not.toContain("beginning inside the established space");
  });
  it("keeps native Continuum single-chunk Continuation anchor inside the timeline without duplicating it", async () => {
    const settings = { ...createDefaultState().settings, promptModelId: modelId };
    const req: EnhanceRequest = {
      prompt: "继续跟随她向前行走。", modelId: "minimax_h3_continuum", mode: "h3-vision", origin: "video-extension",
      h3PromptMode: "I2VA", h3PromptPreset: "continuous-motion", h3DurationSeconds: 5, continuumPreviousChunk: 3,
      extensionSource: { filePath: "source.mp4", trimStartSeconds: 0, trimEndSeconds: 5 }
    };
    const modelReply = "integrated_multimodal_description: [Shot 1] Continuation of Chunk 3. She steps smoothly across the sunlit floor as the camera tracks beside her.\noverall_soundscape: Soft footsteps.\nnon_diegetic_music: N/A";
    const result = await enhancePromptWithStrata(req, settings, { chat: vi.fn(async () => modelReply) }, new AbortController().signal, vi.fn());
    expect(result.match(/Continuation of Chunk 3\./g)?.length).toBe(1);
    expect(result).toMatch(/^integrated_multimodal_description:/);
  });

  it("supports append-only LOAD_SKILLS lazy skill loading while preserving prefix KV cache, with zero overhead on direct replies", async () => {
    const img = await imageFixture(7);
    const settings = { ...createDefaultState().settings, promptModelId: modelId, strataReasoningEffort: "off" as const };
    const req: EnhanceRequest = {
      prompt: "She walks forward across the surface while the camera follows closely.",
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "official-storyboard",
      h3DurationSeconds: 5,
      imagePaths: [img]
    };

    // Case 1: Model sees scale difference + anime style in the image and requests lazy skills.
    const seenMessages: unknown[][] = [];
    const lazyChat = vi.fn(async (body) => {
      seenMessages.push(structuredClone(body.messages));
      if (seenMessages.length === 1) {
        return "<think>Image shows a tiny adult woman in 2D anime style.</think>\nLOAD_SKILLS: scale-world-craft, stylized-animation-craft";
      }
      return "The image <Picture 1> appears at 0.00 seconds.\n\nintegrated_multimodal_description: [Shot 1] In one continuous unbroken shot in crisp 2D cel-shaded style, the scaled-down young adult woman steps forward.\noverall_soundscape: Soft crisp footsteps.\nnon_diegetic_music: N/A";
    });
    const lazyResult = await enhancePromptWithStrata(req, settings, { chat: lazyChat }, new AbortController().signal, vi.fn());
    expect(lazyChat).toHaveBeenCalledTimes(2);
    expect(seenMessages[0]).toHaveLength(2);
    expect(seenMessages[1]).toHaveLength(4);
    // Prefix [system, user+image] is byte-identical across Turn 1 and Turn 2 for KV cache reuse.
    expect(seenMessages[1]![0]).toEqual(seenMessages[0]![0]);
    expect(seenMessages[1]![1]).toEqual(seenMessages[0]![1]);
    expect(String((seenMessages[1]![3] as { content: string }).content)).toContain("Scale Difference, World Physics & Giant Interaction");
    expect(String((seenMessages[1]![3] as { content: string }).content)).toContain("Stylized Medium & Animation Consistency Lock");
    expect(lazyResult).toContain("scaled-down young adult woman");

    // Case 2: Direct Turn 1 H3 prompt incurs zero extra turns.
    const directChat = vi.fn(async () =>
      "The image <Picture 1> appears at 0.00 seconds.\n\nintegrated_multimodal_description: [Shot 1] In one continuous unbroken shot, she walks smoothly forward across the sunlit floor.\noverall_soundscape: Light footsteps.\nnon_diegetic_music: N/A"
    );
    const directResult = await enhancePromptWithStrata(req, settings, { chat: directChat }, new AbortController().signal, vi.fn());
    expect(directChat).toHaveBeenCalledOnce();
    expect(directResult).toContain("sunlit floor");
  });

  it("allows one corrected region in original coordinates for a missing I2VA scale subject", async () => {
    const img = await imageFixture(42);
    const settings = { ...createDefaultState().settings, promptModelId: modelId, strataReasoningEffort: "off" as const };
    const req: EnhanceRequest = {
      prompt: "微缩成年人站在桌子右侧，固定镜头。", modelId: "minimax_h3_fl2va",
      mode: "h3-vision", h3PromptMode: "I2VA", imagePaths: [img], h3DurationSeconds: 6
    };
    const crop = vi.fn(async (_path: string, _box: unknown) => ({
      type: "image_url" as const, image_url: { url: "data:image/png;base64,iVBORw0KGgo=" }
    }));
    const chat = vi.fn(async () => "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.\n\nintegrated_multimodal_description: [Shot 1] In one continuous unbroken shot, the scaled-down adult stands at the right edge of the table.\noverall_soundscape: Room tone.\nnon_diegetic_music: N/A")
      .mockResolvedValueOnce("ZOOM_CROP: [460, 720, 520, 810]")
      .mockResolvedValueOnce("ZOOM_CROP: [760, 720, 820, 810]");
    const result = await enhancePromptWithStrata(req, settings, { chat }, new AbortController().signal, vi.fn(), undefined, crop);
    expect(result).toContain("right edge");
    expect(crop.mock.calls.map(([path, box]) => [path, box])).toEqual([
      [img, { x1: 460, y1: 720, x2: 520, y2: 810 }],
      [img, { x1: 760, y1: 720, x2: 820, y2: 810 }]
    ]);
    expect(chat).toHaveBeenCalledTimes(3);
  });

  it("supports append-only ZOOM_CROP high-res visual inspection while preserving prefix KV cache and 2048 GPU vision budget", async () => {
    const img = await imageFixture(9);
    const settings = { ...createDefaultState().settings, promptModelId: modelId, strataReasoningEffort: "off" as const };
    const req: EnhanceRequest = {
      prompt: "Camera moves down to the tiny adult woman standing on the giant woman's bare sole.",
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: [img]
    };

    const built = await buildStrataPromptRequest(req, settings, new AbortController().signal);
    expect(built.visionTokensPerImage).toBe(2048);

    const seenMessages: unknown[][] = [];
    const zoomChat = vi.fn(async (body) => {
      seenMessages.push(structuredClone(body.messages));
      if (seenMessages.length === 1) {
        return "<think>The tiny adult woman on the sole is too small to verify her outfit.</think>\nZOOM_CROP: [460, 720, 520, 810]";
      }
      return "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.\n\nintegrated_multimodal_description: [Shot 1] In one continuous unbroken shot, the camera glides smoothly down to the tiny adult woman in a dark skirt stepping steadily across the giant woman's bare sole.\noverall_soundscape: Crisp light footsteps against warm skin.\nnon_diegetic_music: N/A";
    });
    const fakeCrop = vi.fn(async (imagePath, box) => {
      expect(imagePath).toBe(img);
      expect(box).toEqual({ x1: 460, y1: 720, x2: 520, y2: 810 });
      return { type: "image_url" as const, image_url: { url: "data:image/png;base64,iVBORw0KGgo=" } };
    });

    const result = await enhancePromptWithStrata(req, settings, { chat: zoomChat }, new AbortController().signal, vi.fn(), undefined, fakeCrop);
    expect(fakeCrop).toHaveBeenCalledOnce();
    expect(zoomChat).toHaveBeenCalledTimes(2);
    expect(seenMessages[0]).toHaveLength(2);
    expect(seenMessages[1]).toHaveLength(4);
    expect(seenMessages[1]![0]).toEqual(seenMessages[0]![0]);
    expect(seenMessages[1]![1]).toEqual(seenMessages[0]![1]);
    const followUpParts = (seenMessages[1]![3] as { content: Array<{ type: string; text?: string; image_url?: { url: string } }> }).content;
    expect(followUpParts[0]?.type).toBe("image_url");
    expect(followUpParts[0]?.image_url?.url).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(followUpParts[1]?.text).toContain("ZOOMED VISUAL INSPECTION CROP (enhancer-only, NOT a new <Picture N> reference)");
    expect(result).toContain("dark skirt");

    // Second iteration on the SAME unchanged image reuses the cached ZOOM_CROP on Turn 1
    // (skipping an entire roundtrip) while placing images BEFORE the mutable brief for KV cache reuse.
    const secondSeen: unknown[][] = [];
    const secondChat = vi.fn(async (body) => {
      secondSeen.push(structuredClone(body.messages));
      return "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.\n\nintegrated_multimodal_description: [Shot 1] In one continuous unbroken shot, the scaled-down adult woman in the dark skirt raises a hand and steps gently forward on the colossal bare sole.\noverall_soundscape: Light dry footsteps against warm skin.\nnon_diegetic_music: N/A";
    });
    const secondResult = await enhancePromptWithStrata(
      { ...req, prompt: "Camera stays low while the tiny adult woman waves and steps forward on the giant woman's bare sole." },
      settings,
      { chat: secondChat },
      new AbortController().signal,
      vi.fn(),
      undefined,
      fakeCrop
    );
    expect(secondChat).toHaveBeenCalledOnce();
    expect(fakeCrop).toHaveBeenCalledOnce();
    const secondUserParts = (secondSeen[0]![1] as { content: Array<{ type: string; text?: string; image_url?: { url: string } }> }).content;
    expect(secondUserParts.map((part) => part.type)).toEqual(["image_url", "image_url", "text", "text"]);
    expect(secondUserParts[1]?.image_url?.url).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(secondUserParts[2]?.text).toContain("CACHED HIGH-RES ZOOM CROP");
    expect(secondResult).toContain("raises a hand");
  });

  it("runs a single silent Layer-2 quality repair pass only when concrete H3 defects leak, and adds zero calls on clean output", async () => {
    const img = await imageFixture(11);
    const settings = { ...createDefaultState().settings, promptModelId: modelId, strataReasoningEffort: "off" as const };
    const req: EnhanceRequest = {
      prompt: "tiny girl(note: age 18, NOT a figure) walking on giant girl's bare sole while the giant face is in the far background",
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: [img]
    };

    const repairedSeen: unknown[][] = [];
    const repairChat = vi.fn(async (body) => {
      repairedSeen.push(structuredClone(body.messages));
      if (repairedSeen.length === 1) {
        return [
          "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
          "integrated_multimodal_description:",
          "[Shot 1] The camera Push In on the tiny girl (NOT a figure) with tiny legs and tiny feet walking across the giant 18-year-old woman's bare sole while fine vertical lip lines glint on the distant smiling giant face in the far background.",
          "overall_soundscape:",
          "Soft footsteps. No music.",
          "non_diegetic_music:",
          "N/A"
        ].join("\n");
      }
      return [
        "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
        "integrated_multimodal_description:",
        "[Shot 1] In one continuous unbroken shot, the camera pushes in smoothly toward the scaled-down adult woman—balanced 7.5-to-8-head tall adult proportions—as she steps firmly across the colossal bare sole while the giant woman's distant face looks calmly down from the far background.",
        "overall_soundscape:",
        "Crisp light footsteps against warm skin beneath quiet room ambience.",
        "non_diegetic_music:",
        "N/A"
      ].join("\n");
    });

    const fixed = await enhancePromptWithStrata(req, settings, { chat: repairChat }, new AbortController().signal, vi.fn());
    expect(repairChat).toHaveBeenCalledTimes(2);
    expect(repairedSeen[1]).toHaveLength(4);
    expect(repairedSeen[1]![0]).toEqual(repairedSeen[0]![0]);
    expect(repairedSeen[1]![1]).toEqual(repairedSeen[0]![1]);
    expect(String((repairedSeen[1]![3] as { content: string }).content)).toContain("SILENT QUALITY REPAIR");
    expect(fixed).toContain("7.5-to-8-head tall adult proportions");
    expect(fixed).not.toContain("NOT a figure");
    expect(fixed).not.toContain("fine vertical lip lines");
  });

  it("keeps [static system + image] KV prefix byte-identical across brief edits that swap active skills on the same reference image", async () => {
    const img = await imageFixture(19);
    const settings = { ...createDefaultState().settings, promptModelId: modelId, strataReasoningEffort: "medium" as const };
    const footChat = await buildStrataPromptRequest({
      prompt: "tiny adult woman stands between big toe and second toe of giantess bare foot, then turns around",
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: [img]
    }, settings, new AbortController().signal);
    const mouthBraChat = await buildStrataPromptRequest({
      prompt: "tiny adult woman stands on tongue as camera flies deep into giant mouth and throat, then slips inside bra",
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: [img]
    }, settings, new AbortController().signal);

    // System prompt is 100% static across different active skills (Strata --prompt-cache-root hits permanently)
    expect(footChat.messages[0]).toEqual(mouthBraChat.messages[0]);
    expect(String(footChat.messages[0]!.content).length).toBeLessThan(3500);
    // Image part immediately follows static system prompt and is byte-identical across edits
    const footParts = footChat.messages[1]!.content as Array<{ type: string; text?: string; image_url?: { url: string } }>;
    const mouthParts = mouthBraChat.messages[1]!.content as Array<{ type: string; text?: string; image_url?: { url: string } }>;
    expect(footParts[0]).toEqual(mouthParts[0]);
    expect(footParts[0]?.type).toBe("image_url");
    // Dynamic matched skills appear AFTER the image in the user turn (recency position)
    expect(footParts[1]?.text).toContain("<active_skills>");
    expect(footParts[1]?.text).toContain("Single-limb interdigital cleft");
    expect(mouthParts[1]?.text).toContain("<active_skills>");
    expect(mouthParts[1]?.text).toContain("Viewport-only rule (beats eyeballs sprouting inside cavities/clothes)");
    // Target length & chronological timestamp guidance live in the recency task block (not buried before skills)
    expect(footParts[2]?.text).toContain("TARGET LENGTH & TIMELINE PROGRESSION");
    expect(footParts[2]?.text).toContain("explicit increasing timestamps");
  });

  it("keeps the original timepoint if an anatomy repair drops it", async () => {
    const settings = { ...createDefaultState().settings, promptModelId: modelId, strataReasoningEffort: "off" as const };
    const req: EnhanceRequest = {
      prompt: "第2秒，她趴着回头。", modelId: "minimax_h3_fl2va", mode: "h3-vision",
      h3PromptMode: "I2VA", h3PromptPreset: "detailed-cinematic", h3DurationSeconds: 6,
      imagePaths: [await imageFixture(27)]
    };
    const output = (text: string) => "integrated_multimodal_description: [Shot 1] " + text +
      "\noverall_soundscape: Room tone.\nnon_diegetic_music: N/A";
    const chat = vi.fn().mockResolvedValueOnce(output("第2秒，她头部旋转180度。"))
      .mockResolvedValueOnce(output("她轻轻回头。"));
    const result = await enhancePromptWithStrata(req, settings, { chat }, new AbortController().signal, vi.fn());
    expect(chat).toHaveBeenCalledTimes(2);
    expect(result).toContain("第2秒");
  });

  it("sanitizes mechanical surface slips locally in 0ms without triggering an extra LLM repair turn", async () => {
    const img = await imageFixture(23);
    const settings = { ...createDefaultState().settings, promptModelId: modelId, strataReasoningEffort: "off" as const };
    const req: EnhanceRequest = {
      prompt: "tiny adult woman climbs inside giantess clothing waistband",
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: [img]
    };
    const singleTurnChat = vi.fn(async () => [
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "integrated_multimodal_description:",
      "[Shot 1] 6.08–8.10s: Viewport-only. She stands already planted as a smaller figure before the tiny viewpoint while the giant face remains visible as a high-level presence only.",
      "overall_soundscape:",
      "At 0s muffled sub-bass rumbles. From 2s soft footsteps rustle against fabric. No music.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n"));

    const cleaned = await enhancePromptWithStrata(req, settings, { chat: singleTurnChat }, new AbortController().signal, vi.fn());
    expect(singleTurnChat).toHaveBeenCalledOnce();
    expect(cleaned).not.toContain("Viewport-only");
    expect(cleaned).not.toContain("high-level presence");
    expect(cleaned).not.toContain("tiny viewpoint");
    expect(cleaned).not.toContain("already planted");
    expect(cleaned).not.toContain("smaller figure");
    expect(cleaned).toContain("scaled-down adult");
    expect(cleaned).not.toContain("At 0s");
    expect(cleaned).not.toContain("No music");
  });

  it("recovers in 1 turn from accidental greeting/acknowledgment replies and recovers missing integrated_multimodal_description heading in 0ms", async () => {
    const img = await imageFixture(31);
    const settings = { ...createDefaultState().settings, promptModelId: modelId, strataReasoningEffort: "off" as const };
    const req: EnhanceRequest = {
      prompt: "A woman turns slowly toward the sunlit window.",
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: [img]
    };

    // Case 1: Model accidentally outputs a generic assistant greeting -> single clean recovery turn succeeds
    const greetingSeen: unknown[][] = [];
    const greetingChat = vi.fn(async (body) => {
      greetingSeen.push(structuredClone(body.messages));
      if (greetingSeen.length === 1) {
        return "Understood. I'm ready to help you solve problems as an expert software engineer. What would you like assistance with?";
      }
      return [
        "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
        "integrated_multimodal_description:",
        "[Shot 1] In one continuous unbroken shot, she turns slowly toward the sunlit window as daylight grazes her cheek.",
        "overall_soundscape:",
        "Soft wooden floorboard creak and quiet daylight room tone.",
        "non_diegetic_music:",
        "N/A"
      ].join("\n");
    });
    const recovered = await enhancePromptWithStrata(req, settings, { chat: greetingChat }, new AbortController().signal, vi.fn());
    expect(greetingChat).toHaveBeenCalledTimes(2);
    const firstUserParts = (greetingSeen[0]![1] as { content: Array<{ type: string; text?: string }> }).content;
    expect(firstUserParts[1]?.text).toContain("TASK: Compile the AUTHOR'S BRIEF");
    expect(recovered).toContain("integrated_multimodal_description:");
    expect(recovered).toContain("turns slowly toward the sunlit window");

    // Case 2: Model omits literal 'integrated_multimodal_description:' before [Shot 1], uses At 00:04.500 inside single-shot [Shot 1],
    // and writes 5 short soundscape sentences -> recovered & sanitized in 0ms with ONE single LLM turn
    const singlePassChat = vi.fn(async () => [
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "[Shot 1] In one continuous unbroken shot, she shifts her weight. At 00:04.500, she turns slowly toward the sunlit window.",
      "- `overall_soundscape:` Soft room tone. Gentle breeze. Distant birds. Subtle cloth rustle. Faint wood creak.",
      "non_diegetic_music: N/A"
    ].join("\n"));
    const singlePass = await enhancePromptWithStrata(req, settings, { chat: singlePassChat }, new AbortController().signal, vi.fn());
    expect(singlePassChat).toHaveBeenCalledOnce();
    expect(singlePass).toContain("integrated_multimodal_description: [Shot 1]");
    expect(singlePass).toContain("At 4.50s");
    expect(singlePass).not.toContain("At 00:04.500");
  });
});
