import { promises as fs } from "node:fs";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STRATA_ENGINE_SHA256, STRATA_REVISION, STRATA_RELEASES, STRATA_VERSION } from "../src/core/catalog/dependencies/strata.js";
import { assertStrataResidentLog, prepareStrataLaunch, StrataService, type StrataLaunchPlan } from "../electron/services/strata-service.js";
import { isLocalPortInUse } from "../electron/services/local-service-process.js";
import { writeStrataPreparedFixture } from "./helpers/strata-pack-fixture.js";
import { planStrataResources } from "../src/core/strata-resource-policy.js";
import { AgentResourcePressure } from "../src/core/strata-agent-resources.js";
import { AGENT_RESOURCE_RETRY } from "../electron/services/strata-agent-sampler.js";
import { buildStrataPromptRequest } from "../electron/services/strata-prompt.js";
import { createDefaultState } from "../src/core/defaults.js";
import { STRATA_QWEN4_MODEL_ID } from "../src/core/catalog/models/strata-qwen4.js";

const roots: string[] = [];
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true }))); });

it.each([
  ["strata/qwen3.8-flash-next-iq3_xxs", [["off", undefined], ["low", "low"], ["medium", "medium"], ["high", "high"]], true],
  ["strata/deepseek-v4.1-flash-1017-uncensored-iq2_xxs", [["off", "none"], ["low", "low"], ["medium", "high"], ["high", "max"]], false],
  [STRATA_QWEN4_MODEL_ID, [["off", "off"], ["low", "low"], ["high", "high"], ["xhigh", "xhigh"]], true]
] as const)("changes saved thinking effort on the final HTTP wire while retaining %s", async (modelId, effortPairs, budgets) => {
  const f = fixture(); await f.service.start(plan()); f.load();
  try {
    for (const [effort, nativeEffort] of effortPairs) {
      const preference = modelId === STRATA_QWEN4_MODEL_ID && effort !== "medium"
        ? { strataQwen4ReasoningEffort: effort, strataReasoningEffort: "off" as const }
        : { strataReasoningEffort: effort === "xhigh" ? "high" as const : effort };
      const chat = await buildStrataPromptRequest({ mode: "h3-vision", modelId: "minimax_h3_fl2va", prompt: "A red balloon rises." },
        { ...createDefaultState().settings, promptModelId: modelId, ...preference }, new AbortController().signal);
      f.fetchMock.mockImplementationOnce(async (_url, options) => {
        const b = JSON.parse(options!.body as string);
        expect(b.thinking.type).toBe(effort === "off" ? "disabled" : "enabled");
        expect(b.output_config?.effort).toBe(effort === "off" ? undefined : nativeEffort);
        return new Response('{"input_tokens":1000}');
      });
      f.fetchMock.mockImplementationOnce(async (_url, options) => {
        const b = JSON.parse(options!.body as string);
        expect(b.chat_template_kwargs.enable_thinking).toBe(effort !== "off");
        expect(b.reasoning_effort).toBe(nativeEffort);
        expect(b.reasoning_budget_tokens).toBe(effort !== "off" && budgets ? 0 : undefined);
        return new Response('data: {"choices":[{"index":0,"delta":{"content":"complete"},"finish_reason":null}]}\n\ndata: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n', { headers: { "Content-Type": "text/event-stream" } });
      });
      expect(await f.service.chat(chat)).toBe("complete");
      expect(f.service.snapshot().pid).toBe(12345); expect(f.child.stop).not.toHaveBeenCalled();
    }
    expect(f.launch).toHaveBeenCalledOnce();
  } finally { await f.service.stop(); }
});

it.each([
  { route: "T2VA", mode: "T2VA", images: 0 }, { route: "I2VA", mode: "I2VA", images: 1 },
  { route: "FL2VA", mode: "FL2VA", images: 2 }, { route: "L2VA", mode: "L2VA", images: 1 },
  { route: "R2V", mode: "R2V", images: 2 }, { route: "boundary", mode: "I2VA", images: 1 },
  { route: "motion-context", mode: "R2V", images: 1 }, { route: "continuum", mode: "I2VA", images: 1 }
] as const)("reuses one compiler and automatic thinking/output policy on the final HTTP wire for $route", async ({ route, mode, images }) => {
  const f = fixture(); await f.service.start(plan()); f.load();
  const extension = ["boundary", "motion-context", "continuum"].includes(route), onThinking = vi.fn();
  const expectedOutput = 32768 - 1000 - images * 2052 - 256;
  f.fetchMock.mockResolvedValueOnce(new Response('{"input_tokens":1000}'));
  f.fetchMock.mockImplementationOnce(async (_url, options) => {
    const capture = (options!.body as string).slice(0, 262144);
    if (images) expect((options!.body as string).length).toBeGreaterThan(262144);
    expect(capture).toContain('"reasoning_effort":"medium"');
    expect(capture).toContain('"reasoning_budget_tokens":0');
    expect(capture).toContain('"enable_thinking":true');
    expect(capture).toContain(`"max_tokens":${expectedOutput}`);
    expect(JSON.parse(options!.body as string)).toMatchObject({ max_tokens: expectedOutput, reasoning_effort: "medium",
      reasoning_budget_tokens: 0, chat_template_kwargs: { enable_thinking: true }, temperature: 1 });
    expect(JSON.parse(options!.body as string).messages.map(message => message.role)).toEqual(["system", "user"]);
    return new Response('data: {"choices":[{"index":0,"delta":{"reasoning_content":"private"},"finish_reason":null}]}\n\ndata: {"choices":[{"index":0,"delta":{"content":"final H3"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
      { headers: { "Content-Type": "text/event-stream" } });
  });
  try {
    const chat = await buildStrataPromptRequest({ mode: "h3-vision", prompt: "Continue the camera move.",
      modelId: route === "continuum" ? "minimax_h3_continuum" : route === "motion-context" ? "minimax_h3_ref2va" : "minimax_h3_fl2va",
      h3PromptMode: mode, h3PromptPreset: "detailed-cinematic", imagePaths: Array.from({ length: images }, (_, i) => `frame-${i}.png`),
      ...(extension ? { extensionSource: { filePath: "source.mp4", trimStartSeconds: 0, trimEndSeconds: 5 } } : {}) },
    { ...createDefaultState().settings, promptModelId: "strata/qwen3.8-flash-next-iq3_xxs" }, new AbortController().signal,
    async () => ({ type: "image_url", image_url: { url: `data:image/png;base64,${"YQ".repeat(150000)}` } }));
    expect(await f.service.chat(chat, undefined, undefined, undefined, onThinking)).toBe("final H3");
    expect(onThinking).toHaveBeenCalledWith(7);
  } finally { await f.service.stop(); }
});
const plan = (): StrataLaunchPlan => ({ executable: "python.exe", cwd: "fixture", args: ["--lazy", "--api-monitor"], port: 43127, apiKey: "fixture-secret" });
it.each([false, true])("uses DeepSeek sampling and thinking without Qwen MTP/vector fields (thinking=%s)", async thinking => {
  const f = fixture();
  const modelId = "strata/deepseek-v4.1-flash-1017-uncensored-iq2_xxs";
  await f.service.start({ ...plan(), modelId }); f.load();
  f.fetchMock.mockImplementationOnce(async (_url, options) => {
    const body = JSON.parse(options!.body as string);
    expect(body).toMatchObject({ model: modelId, temperature: 1, top_p: 1,
      reasoning_effort: thinking ? "high" : "none", chat_template_kwargs: { enable_thinking: thinking } });
    for (const key of ["experimental_speed_projection", "top_k", "min_p", "presence_penalty", "reasoning_budget_tokens"]) expect(body).not.toHaveProperty(key);
    return new Response('data: {"choices":[{"index":0,"delta":{"content":"DeepSeek answer"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n', { headers: { "Content-Type": "text/event-stream" } });
  });
  try {
    expect(await f.service.chat({ modelId, messages: [{ role: "user", content: "hello" }], maxTokens: 4096, temperature: 0.7,
      ...(thinking ? { reasoning: { effort: "medium", budgetTokens: 0 } as const } : {}) })).toBe("DeepSeek answer");
  } finally { await f.service.stop(); }
});
function fixture() {
  let alive = true;
  let loaded = false;
  const child = { pid: 12345, running: () => alive, stop: vi.fn(async () => { alive = false; }) };
  const launch = vi.fn(async (_plan: StrataLaunchPlan, output: (chunk: string) => void) => { output("fixture-secret startup\n"); return child; });
  const portInUse = vi.fn(async () => false);
  const fetchMock = vi.fn(async (url: string | URL | Request, _options?: RequestInit) => new Response(JSON.stringify(
    String(url).endsWith("/health") ? { service: "strata", status: "ok", loaded, api_key: true } : { object: "list", data: [] }
  ), { status: 200 }));
  const service = new StrataService({ launch, portInUse, fetch: fetchMock as typeof fetch, startupTimeoutMs: 20, pollMs: 1 });
  return { service, child, launch, portInUse, fetchMock, load: () => { loaded = true; }, exit: () => { alive = false; } };
}

describe("Strata lifecycle foundation (not prompt inference)", () => {
  it.each(["strata/deepseek-v4.1-flash-1017-uncensored-iq2_xxs", "strata/qwen3.8-flash-next-iq3_xxs"].flatMap(modelId => ["loading", "generating"].map(stage => ({modelId, stage}))))("keeps native $modelId $stage alive past ten minutes, then accepts completion", async ({modelId, stage}) => {
    vi.useFakeTimers();
    const deadline = vi.spyOn(AbortSignal, "timeout").mockImplementation(milliseconds => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException("deadline", "TimeoutError")), milliseconds);
      return controller.signal;
    });
    const f = fixture();
    let finish!: () => void, wire: AbortSignal | undefined;
    try {
      await f.service.start({ ...plan(), modelId });
      if (stage === "generating") f.load();
      f.fetchMock.mockImplementationOnce(async (_url, options) => {
        wire = options!.signal!;
        if (stage === "loading") return new Promise<Response>((resolve, reject) => {
          wire!.addEventListener("abort", () => reject(wire!.reason), { once: true });
          finish = () => { f.load(); resolve(new Response('{"status":"loaded"}')); };
        });
        return new Response(new ReadableStream({ start(controller) {
          wire!.addEventListener("abort", () => controller.error(wire!.reason), { once: true });
          finish = () => { controller.enqueue(new TextEncoder().encode('data: {"choices":[{"index":0,"delta":{"content":"complete"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')); controller.close(); };
        } }), { headers: { "Content-Type": "text/event-stream" } });
      });
      const pending = (stage === "loading" ? f.service.load() : f.service.chat({ modelId, messages: [{ role: "user", content: "enhance" }], maxTokens: 1024, temperature: 1 })).catch(error => error);
      await vi.advanceTimersByTimeAsync(11 * 60_000);
      expect(wire?.aborted).toBe(false);
      expect(f.child.stop).not.toHaveBeenCalled();
      finish();
      const result = await pending;
      if (stage === "loading") expect(result).toMatchObject({ modelLoaded: true });
      else expect(result).toBe("complete");
    } finally { await f.service.stop(); deadline.mockRestore(); vi.useRealTimers(); }
  });
  it("keeps the upstream inference error and engine-log path while redacting inputs, credentials and partial output", async () => {
    const f = fixture(); await f.service.start({ ...plan(), engineLog: "D:/prepared/engine.log" }); f.load();
    const prompt = "private user instructions", image = "data:image/png;base64," + "a".repeat(400);
    f.fetchMock.mockResolvedValueOnce(new Response(
      'data: {"choices":[{"index":0,"delta":{"content":"uncommitted model text"},"finish_reason":null}]}\n\n' +
      `data: ${JSON.stringify({ error: { type: "server_error", message: `CUDA out of memory; fixture-secret; ${prompt}; ${image}`, raw_body: "private model trace" } })}\n\n`,
      { headers: { "Content-Type": "text/event-stream" } }));
    const error = await f.service.chat({ modelId: "fixture", messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: image } }] }], maxTokens: 1024, temperature: 1 }).catch(error => error);
    expect(error.message).toContain("推理返回错误"); expect(error.message).toContain("CUDA out of memory");
    expect(error.message).toContain("[server_error]"); expect(error.message).toContain("D:/prepared/engine.log");
    for (const privateValue of [prompt, image, "fixture-secret", "uncommitted model text", "private model trace"]) expect(error.message).not.toContain(privateValue);
    expect(f.child.stop).toHaveBeenCalledOnce(); expect(f.service.snapshot().phase).toBe("stopped");
  });
  it("uses the supplied Agent thirty-second policy during load so partial telemetry can recover after twelve seconds", async () => {
    vi.useFakeTimers();
    const f = fixture(), GiB = 1024 ** 3;
    const safe = { memoryAvailableBytes: 100 * GiB, commitAvailableBytes: 100 * GiB, vramAvailableBytes: 22 * GiB, vramTotalBytes: 24 * GiB };
    const partial = { ...safe, memoryAvailableBytes: 2.5 * GiB, vramAvailableBytes: null };
    const pressure = new AgentResourcePressure(); pressure.setLoading(true);
    const started = Date.now();
    const read = vi.fn(async () => Date.now() - started < 14_000 ? partial : safe);
    const originalFetch = f.fetchMock.getMockImplementation()!;
    f.fetchMock.mockImplementation(async (url, options) => {
      if (String(url).endsWith('/v1/load')) { f.load(); return new Response('{"status":"loaded"}'); }
      return originalFetch(url, options);
    });
    const service = new StrataService({ launch: f.launch, portInUse: f.portInUse, fetch: f.fetchMock, readResources: read,
      resourceRetry: AGENT_RESOURCE_RETRY, resourcePressure: sample => pressure.check(sample), knownResourcePressure: sample => pressure.knownPressure(sample) });
    try {
      await service.start({ ...plan(), resourcePlan: planStrataResources(safe, 5120) });
      const loaded = service.load();
      await vi.advanceTimersByTimeAsync(12_000);
      expect(f.child.stop).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2000);
      expect((await loaded).modelLoaded).toBe(true);
      expect(read.mock.calls.length).toBeGreaterThan(3);
      expect(f.child.running()).toBe(true);
    } finally { await service.stop(); vi.useRealTimers(); }
  });
  it("delivers redacted private diagnostics and detects an owned process exit on the next snapshot", async () => {
    const f = fixture(), output = vi.fn();
    const service = new StrataService({ launch: f.launch, portInUse: f.portInUse, fetch: f.fetchMock, onOutput: output });
    await service.start(plan());
    expect(output).toHaveBeenCalledWith("[redacted] startup\n");
    f.exit();
    expect(service.snapshot()).toMatchObject({ phase: "error", modelLoaded: null, message: expect.stringContaining("已退出") });
    await service.stop();
  });
  it.each([40, 33.7, 27.5])("loads with %sGiB, uses the confirmed file tier on repeat chat and honors custom pressure", async ram => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "strata-file-tier-")); roots.push(root);
    const log = path.join(root,"engine.log"); await fs.writeFile(log,"");
    const f=fixture(); const GiB=1024**3;
    const safe={memoryAvailableBytes:ram*GiB,commitAvailableBytes:23*GiB,vramAvailableBytes:21.5*GiB,vramTotalBytes:24*GiB};
    let low=false,chatCount=0;
    const read=async()=>low?{...safe,memoryAvailableBytes:.1*GiB,commitAvailableBytes:2*GiB,vramAvailableBytes:4*GiB}:safe;
    f.fetchMock.mockImplementation(async url=>{
      if(String(url).endsWith('/v1/load')){await fs.appendFile(log,'WARNING: the whole resident RAM mode does not fit\n');low=true;f.load();return new Response('{"status":"loaded"}');}
      if(String(url).endsWith('/v1/chat/completions')){chatCount++;return new Response('data: {"choices":[{"index":0,"delta":{"content":"complete"},"finish_reason":null}]}\n\ndata: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',{headers:{'Content-Type':'text/event-stream'}});}
      return new Response(JSON.stringify(String(url).endsWith('/health')?{service:'strata',status:'ok',loaded:true,api_key:true}:{object:'list',data:[]}));
    });
    const service=new StrataService({launch:f.launch,portInUse:f.portInUse,fetch:f.fetchMock,readResources:read});
    const launch={...plan(),resourcePlan:planStrataResources(safe,5120,{allowFileReadFallback:true}),allowResidentFallback:true,residentEngineLog:log};
    await service.start(launch);await service.load();expect(service.snapshot().hostMemoryMode).toBe('file-read');
    const request={modelId:'fixture',messages:[{role:'user' as const,content:'enhance'}],maxTokens:8192,temperature:.7};
    expect(await service.chat(request)).toBe('complete');expect(await service.chat(request)).toBe('complete');expect(chatCount).toBe(2);
    await service.stop();expect(service.snapshot().hostMemoryMode).toBeNull();
    const override=vi.fn(()=>"explicit custom pressure");
    const fresh=fixture();
    const other=new StrataService({launch:fresh.launch,portInUse:fresh.portInUse,fetch:fresh.fetchMock,readResources:read,resourcePressure:override});
    await other.start({...plan(),resourcePlan:launch.resourcePlan});
    await expect(other.chat(request)).rejects.toThrow('explicit custom pressure');expect(override).toHaveBeenCalledOnce();expect(chatCount).toBe(2);
  });
  it.each([2, .4])("monitors a long stream at %sGiB commit without a single-sample host kill", async commit => {
    vi.useFakeTimers();
    const f = fixture(), GiB = 1024 ** 3;
    const safe = { memoryAvailableBytes: 40 * GiB, commitAvailableBytes: 23 * GiB, vramAvailableBytes: 21.5 * GiB, vramTotalBytes: 24 * GiB };
    const service = new StrataService({ launch: f.launch, portInUse: f.portInUse, fetch: f.fetchMock,
      readResources: async () => ({ ...safe, memoryAvailableBytes: .1 * GiB, commitAvailableBytes: commit * GiB, vramAvailableBytes: 4 * GiB }) });
    try {
      await service.start({ ...plan(), resourcePlan: planStrataResources(safe, 5120, { allowFileReadFallback: true }) }); f.load();
      f.fetchMock.mockImplementationOnce(async (_url, options) => new Response(new ReadableStream({ start(controller) {
        const timer = setTimeout(() => {
          options?.signal?.removeEventListener("abort", abort);
          controller.enqueue(new TextEncoder().encode('data: {"choices":[{"index":0,"delta":{"content":"complete"},"finish_reason":null}]}\n\ndata: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'));
          controller.close();
        }, 16000);
        const abort = () => { clearTimeout(timer); controller.error(options?.signal?.reason); };
        options?.signal?.addEventListener("abort", abort, { once: true });
      } }), { headers: { "Content-Type": "text/event-stream" } }));
      const pending = service.chat({ modelId: "fixture", messages: [{ role: "user", content: "enhance" }], maxTokens: 8192, temperature: 1 });
      const assertion = commit === 2 ? expect(pending).resolves.toBe("complete") : expect(pending).rejects.toThrow("持续 10秒低于512MiB");
      await vi.advanceTimersByTimeAsync(9000); expect(f.child.stop).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(7000); await assertion;
      expect(f.child.stop).toHaveBeenCalledTimes(commit === 2 ? 0 : 1);
      if (commit === 2) expect(service.snapshot().log).toContain("预警（不中断）");
    } finally { await service.stop(); vi.useRealTimers(); }
  });
  it("sends the tokenizer-sized automatic output allowance and bounded thinking, reports usage without text", async () => {
    const f = fixture(), diagnostics = vi.fn(), onBudget = vi.fn();
    const service = new StrataService({ launch: f.launch, portInUse: f.portInUse, fetch: f.fetchMock, onDiagnostics: diagnostics });
    await service.start(plan()); f.load();
    f.fetchMock.mockResolvedValueOnce(new Response('{"input_tokens":1000}'));
    f.fetchMock.mockImplementationOnce(async (_url, options) => {
      expect(JSON.parse(options!.body as string)).toMatchObject({ max_tokens: 30484, reasoning_budget_tokens: 2048 });
      return new Response('data: {"choices":[{"index":0,"delta":{"reasoning_content":"private","content":"final"},"finish_reason":null}]}\n\ndata: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"completion_tokens":12}}\n\ndata: [DONE]\n\n',
        { headers: { "Content-Type": "text/event-stream" } });
    });
    const request = Object.freeze({ modelId: "fixture", messages: [{ role: "user" as const, content: [
      { type: "text" as const, text: "full input" }, { type: "image_url" as const, image_url: { url: "data:image/png;base64,YQ==" } }] }],
      maxTokens: 8192, contextSize: 32768, visionTokensPerImage: 1024, automaticOutputBudget: true, temperature: 1,
      reasoning: { effort: "medium" as const, budgetTokens: 2048 } });
    try {
      expect(await service.chat(request, undefined, undefined, onBudget)).toBe("final");
      expect(request.maxTokens).toBe(8192); expect(onBudget).toHaveBeenCalledWith(30484);
      expect(diagnostics).toHaveBeenCalledWith({ modelId: "fixture", inputTokens: 1000, maxTokens: 30484, contextSize: 32768,
        requestedMaxTokens: 8192, automaticOutputBudget: true, reasoningRequested: true, reasoningEffort: "medium", reasoningBudgetTokens: 2048,
        finishReason: "stop", completionTokens: 12, reasoningCharacters: 7, contentCharacters: 5,
        uncensored: { mode: "off", requested: false, supported: false, vectorId: null, vectorSha256: null, vectorLoaded: false, applied: false } });
      expect(JSON.stringify(diagnostics.mock.calls)).not.toMatch(/private|final|fixture-secret/u);
      expect(f.child.stop).not.toHaveBeenCalled();
    } finally { await service.stop(); }
  });
  it("rejects automatic output mode without an explicit context before any inference", async () => {
    const f = fixture(); await f.service.start(plan());
    await expect(f.service.chat({ modelId: "fixture", messages: [{ role: "user", content: "input" }], maxTokens: 8192,
      automaticOutputBudget: true, temperature: .7 })).rejects.toThrow("显式上下文");
    expect(f.fetchMock.mock.calls.some(([url]) => String(url).endsWith("/v1/chat/completions"))).toBe(false);
    await f.service.stop();
  });
  it("keeps monitor credentials main-only and revokes them on stop", async () => {
    const f = fixture();
    expect(f.service.monitorConnection()).toBeNull();
    await f.service.start(plan());
    expect(f.service.monitorConnection()).toEqual({ origin: "http://127.0.0.1:43127", apiKey: "fixture-secret" });
    expect(JSON.stringify(f.service.snapshot())).not.toContain("fixture-secret");
    await f.service.stop(); expect(f.service.monitorConnection()).toBeNull();
    const legacy = fixture(); await legacy.service.start({ ...plan(), args: ["--lazy"] });
    expect(legacy.service.monitorConnection()).toBeNull(); await legacy.service.stop();
  });
  it("attempts native loading below the former GPU estimate and preserves an actual unconfirmed-load failure", async () => {
    const f = fixture();
    const safe = {memoryAvailableBytes:100*1024**3,commitAvailableBytes:100*1024**3,vramAvailableBytes:21.5*1024**3,vramTotalBytes:24*1024**3};
    const service = new StrataService({launch:f.launch,portInUse:f.portInUse,fetch:f.fetchMock as typeof fetch,
      readResources:async()=>({...safe,vramAvailableBytes:18*1024**3})});
    await service.start({...plan(),resourcePlan:planStrataResources(safe,2048)});
    await expect(service.load()).rejects.toThrow("模型加载未确认");
    expect(f.fetchMock.mock.calls.some(([url])=>String(url).endsWith("/v1/load"))).toBe(true);
    expect(f.child.stop).toHaveBeenCalledOnce(); expect(service.snapshot().pid).toBeNull();
  });
  it("ignores old warnings but refuses a fresh partial-residency fallback before chat", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "strata-resident-log-")); roots.push(root);
    const filename = path.join(root, "engine.log");
    await fs.writeFile(filename, "WARNING: the whole resident RAM mode does not fit (old run)\n");
    const offset = (await fs.stat(filename)).size;
    await fs.appendFile(filename, "resident RAM mode: complete complement ready\n");
    await expect(assertStrataResidentLog(filename, offset)).resolves.toBeUndefined();
    const next = (await fs.stat(filename)).size;
    await fs.appendFile(filename, "WARNING: the whole resident RAM mode does not fit (available commit)\n");
    await expect(assertStrataResidentLog(filename, next)).rejects.toThrow("提交容量");
    await expect(assertStrataResidentLog(filename, next, true)).resolves.toBe(true);
    await expect(assertStrataResidentLog(filename, (await fs.stat(filename)).size)).rejects.toThrow("本次");
  });
  it("preflights a long request with the matching thinking template without loading GPU", async () => {
    const f = fixture(); await f.service.start(plan());
    f.fetchMock.mockImplementationOnce(async (url, options) => {
      expect(String(url)).toContain("count_tokens");
      expect(JSON.parse(options!.body as string)).toMatchObject({ thinking: { type: "enabled" }, output_config: { effort: "medium" } });
      return new Response('{"input_tokens":21198}');
    });
    await f.service.preflight({ modelId: "fixture", messages: [{ role: "user", content: "long dossier" }],
      maxTokens: 8192, temperature: 1, contextSize: 32768, visionTokensPerImage: 1024,
      reasoning: { effort: "medium", budgetTokens: 2048 } });
    expect(f.service.snapshot().modelLoaded).toBe(false);
    expect(f.fetchMock.mock.calls.some(([url]) => /\/v1\/(load|chat)/u.test(String(url)))).toBe(false);
    await f.service.stop();
  });
  it("uses the official thinking profile, bounded reasoning and does not expose reasoning as prompt text", async () => {
    const f = fixture(); await f.service.start(plan()); f.load();
    f.fetchMock.mockImplementationOnce(async (_url, options) => {
      expect(JSON.parse(options!.body as string)).toMatchObject({ temperature: 1, top_p: .95, presence_penalty: 0,
        reasoning_effort: "medium", reasoning_budget_tokens: 2048, chat_template_kwargs: { enable_thinking: true }, max_tokens: 8192 });
      const events = [ { delta: { reasoning_content: "private planning" }, finish_reason: null },
        { delta: { content: "final H3" }, finish_reason: "stop" } ];
      return new Response(events.map(event => `data: ${JSON.stringify({ choices: [{ index: 0, ...event }] })}\n\n`).join("") + "data: [DONE]\n\n",
        { headers: { "Content-Type": "text/event-stream" } });
    });
    expect(await f.service.chat({ modelId: "fixture", messages: [{ role: "user", content: "brief" }], maxTokens: 8192,
      temperature: 1, reasoning: { effort: "medium", budgetTokens: 2048 } })).toBe("final H3");
    await f.service.stop();
  });
  it("preserves a bounded upstream loading error, redacts the secret and stops the owned service", async () => {
    const f=fixture(); await f.service.start(plan());
    f.fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({error:{message:"native IQ needs --spec >= 2 fixture-secret"}}),{status:400}));
    const error = await f.service.load().catch(error => error);
    expect(error.message).toContain("HTTP 400");
    expect(error.message).toContain("native IQ needs");
    expect(error.message).toContain("engine.log");
    expect(error.message).not.toContain("fixture-secret");
    expect(f.child.stop).toHaveBeenCalledOnce();
    expect(f.service.snapshot().phase).toBe("stopped");
  });
  it("authenticates explicit loading and confirms the actual resident state", async () => {
    const f = fixture(); await f.service.start(plan());
    f.fetchMock.mockImplementationOnce(async (url, options) => {
      expect(String(url)).toContain("/v1/load");
      expect(options).toMatchObject({ method: "POST", headers: { Authorization: "Bearer fixture-secret", Origin: "http://127.0.0.1:43127" } });
      f.load(); return new Response('{"status":"loaded"}');
    });
    expect(await f.service.load()).toMatchObject({ phase: "ready", modelLoaded: true });
    await f.service.stop();
  });
  it("counts text with the official tokenizer, reserves vision/output, and never submits over-context input", async () => {
    const f = fixture(); await f.service.start(plan());
    f.fetchMock.mockImplementationOnce(async (url, options) => {
      expect(String(url)).toContain("/v1/messages/count_tokens");
      expect(JSON.parse(options!.body as string)).toMatchObject({ thinking: { type: "disabled" }, messages: [{ role: "user", content: "enhance" }] });
      return new Response('{"input_tokens":24000}');
    });
    await expect(f.service.chat({ modelId: "fixture", messages: [{ role: "user", content: [{ type: "text", text: "enhance" },
      { type: "image_url", image_url: { url: "data:image/png;base64,YQ==" } }] }], maxTokens: 8192,
      contextSize: 32768, visionTokensPerImage: 1024, temperature: 0.7 })).rejects.toThrow("上下文");
    expect(f.fetchMock.mock.calls.some(([url]) => String(url).includes("/v1/chat/completions"))).toBe(false);
    expect(f.service.snapshot().pid).toBeNull();
  });
  it("refuses remote/file image URLs before sending HTTP", async () => {
    const f = fixture(); await f.service.start(plan());
    await expect(f.service.chat({ modelId: "fixture", messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "http://localhost/private" } }] }],
      maxTokens: 1, temperature: 0 })).rejects.toThrow("参数");
    expect(f.fetchMock.mock.calls.some(([url]) => String(url).includes("/v1/chat/completions"))).toBe(false);
    await f.service.stop();
  });
  it("streams authenticated text over fragmented UTF-8 and accepts only a complete result", async () => {
    const f = fixture(); await f.service.start(plan()); f.load();
    const chunk = (content: unknown, finish_reason: string | null = null) => `data: ${JSON.stringify({ choices: [{ index: 0, delta: content, finish_reason }] })}\n\n`;
    const bytes = new TextEncoder().encode(chunk({ reasoning_content: "not a prompt" }) + chunk({ content: "镜头前移" }) + chunk({}, "stop") + "data: [DONE]\n\n");
    f.fetchMock.mockImplementationOnce(async (_url, options) => {
      expect(options).toMatchObject({ method: "POST", redirect: "error", headers: { Authorization: "Bearer fixture-secret" } });
      expect(JSON.parse(options!.body as string)).toMatchObject({ max_tokens: 8192, stream: true,
        temperature: 0.7, top_p: 0.8, top_k: 20, min_p: 0, presence_penalty: 1.5, repetition_penalty: 1,
        chat_template_kwargs: { enable_thinking: false } });
      return new Response(new ReadableStream({ start(controller) { for (const byte of bytes) controller.enqueue(Uint8Array.of(byte)); controller.close(); } }), { headers: { "Content-Type": "text/event-stream" } });
    });
    const deltas: string[] = [];
    const result = await f.service.chat({ modelId: "fixture", messages: [{ role: "user", content: "enhance" }], maxTokens: 8192, temperature: 0.7 }, undefined, (text) => deltas.push(text));
    expect(result).toBe("镜头前移"); expect(deltas.join("")).toBe(result);
    expect(f.child.stop).not.toHaveBeenCalled(); await f.service.stop();
  });

  it.each(["truncated", "length", "timeout"])("stops owned processes instead of accepting partial output on %s", async (failure) => {
    const f = fixture(); await f.service.start(plan());
    const controller = new AbortController();
    const content = 'data: {"choices":[{"index":0,"delta":{"content":"partial"},"finish_reason":null}]}\n\n';
    f.fetchMock.mockImplementationOnce(async (_url, options) => new Response(new ReadableStream({
      start(stream) {
        stream.enqueue(new TextEncoder().encode(content));
        if (failure === "length") stream.enqueue(new TextEncoder().encode('data: {"choices":[{"index":0,"delta":{},"finish_reason":"length"}]}\n\n'));
        if (["truncated", "length"].includes(failure)) stream.close();
        else options!.signal!.addEventListener("abort", () => stream.error(options!.signal!.reason), { once: true });
        if (failure === "timeout") queueMicrotask(() => stream.error(new DOMException("timed out", "TimeoutError")));
      }
    }), { headers: { "Content-Type": "text/event-stream" } }));
    await expect(f.service.chat({ modelId: "fixture", messages: [{ role: "user", content: "enhance" }], maxTokens: 4, temperature: 0 }, controller.signal,
      () => {})).rejects.toThrow();
    expect(f.child.stop).toHaveBeenCalledOnce();
    expect(f.service.snapshot()).toMatchObject({ phase: "stopped", pid: null, modelLoaded: null });
  });

  it.each(["prefill", "decode"])("cancels %s, waits through busy/missing status, then reuses the same loaded model", async stage => {
    const f = fixture(); await f.service.start(plan()); f.load(); await f.service.inspect();
    const controller = new AbortController(), original = f.fetchMock.getMockImplementation()!;
    let began!: () => void; const started = new Promise<void>(resolve => { began = resolve; });
    let statusPolls = 0, chats = 0;
    f.fetchMock.mockImplementation(async (url, options) => {
      if (String(url).endsWith('/v1/status')) {
        expect(f.child.stop).not.toHaveBeenCalled();
        if (++statusPolls === 1) throw new Error('transient status loss');
        return new Response(JSON.stringify({ service: 'strata', loaded: true, activity: { in_flight: statusPolls === 2 ? 1 : 0 } }));
      }
      if (String(url).endsWith('/v1/chat/completions')) {
        if (++chats > 1) return new Response('data: {"choices":[{"index":0,"delta":{"content":"next prompt"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
        return new Response(new ReadableStream({ start(stream) {
          if (stage === 'decode') stream.enqueue(new TextEncoder().encode('data: {"choices":[{"index":0,"delta":{"content":"partial"},"finish_reason":null}]}\n\n'));
          options!.signal!.addEventListener('abort', () => stream.error(options!.signal!.reason), { once: true });
          began();
        } }), { headers: { 'Content-Type': 'text/event-stream' } });
      }
      return original(url, options);
    });
    const request = { modelId: 'fixture', messages: [{ role: 'user' as const, content: 'enhance' }], maxTokens: 4, temperature: 0 };
    try {
      const pending = f.service.chat(request, controller.signal); const rejected = expect(pending).rejects.toThrow('cancelled');
      await started; controller.abort(new Error('cancelled')); await rejected;
      expect(statusPolls).toBe(3);
      expect(f.service.snapshot()).toMatchObject({ phase: 'ready', modelLoaded: true, pid: 12345 });
      expect(await f.service.chat(request)).toBe('next prompt');
      expect(f.launch).toHaveBeenCalledOnce(); expect(f.child.stop).not.toHaveBeenCalled();
    } finally { await f.service.stop(); }
  });

  it("allows an explicit stop while an aborted request is still draining upstream", async () => {
    const f = fixture(); await f.service.start(plan()); f.load(); await f.service.inspect();
    const controller = new AbortController(), original = f.fetchMock.getMockImplementation()!;
    let began!: () => void, draining!: () => void;
    const started = new Promise<void>(resolve => { began = resolve; }), entered = new Promise<void>(resolve => { draining = resolve; });
    f.fetchMock.mockImplementation(async (url, options) => {
      if (String(url).endsWith('/v1/status')) { draining(); return new Response(JSON.stringify({ service: 'strata', loaded: true, activity: { in_flight: 1 } })); }
      if (String(url).endsWith('/v1/chat/completions')) return new Response(new ReadableStream({ start(stream) {
        options!.signal!.addEventListener('abort', () => stream.error(options!.signal!.reason), { once: true }); began();
      } }), { headers: { 'Content-Type': 'text/event-stream' } });
      return original(url, options);
    });
    const pending = f.service.chat({ modelId: 'fixture', messages: [{ role: 'user', content: 'enhance' }], maxTokens: 4, temperature: 0 }, controller.signal);
    const rejected = expect(pending).rejects.toThrow('cancelled');
    await started; controller.abort(new Error('cancelled')); await entered;
    const stopped = f.service.stop(); await rejected;
    expect(await stopped).toMatchObject({ phase: 'stopped', pid: null }); expect(f.child.stop).toHaveBeenCalledOnce();
  });

  it("does not report a retained model when cancellation status confirms the backend unloaded it", async () => {
    const f = fixture(); await f.service.start(plan()); f.load(); await f.service.inspect();
    const controller = new AbortController(), original = f.fetchMock.getMockImplementation()!;
    let began!: () => void; const started = new Promise<void>(resolve => { began = resolve; });
    f.fetchMock.mockImplementation(async (url, options) => {
      if (String(url).endsWith('/v1/status')) return new Response(JSON.stringify({ service: 'strata', loaded: false, activity: { in_flight: 0 } }));
      if (String(url).endsWith('/v1/chat/completions')) return new Response(new ReadableStream({ start(stream) {
        options!.signal!.addEventListener('abort', () => stream.error(options!.signal!.reason), { once: true }); began();
      } }), { headers: { 'Content-Type': 'text/event-stream' } });
      return original(url, options);
    });
    try {
      const pending = f.service.chat({ modelId: 'fixture', messages: [{ role: 'user', content: 'enhance' }], maxTokens: 4, temperature: 0 }, controller.signal);
      const rejected = expect(pending).rejects.toThrow(); await started; controller.abort(new Error('cancelled')); await rejected;
      expect(f.service.snapshot()).toMatchObject({ phase: 'error', modelLoaded: false });
    } finally { await f.service.stop(); }
  });

  it("keeps a long-context stream and its next enhancement resident after transient telemetry loss", async () => {
    vi.useFakeTimers();
    const f = fixture();
    const safe = { memoryAvailableBytes: 100 * 1024 ** 3, commitAvailableBytes: 100 * 1024 ** 3,
      vramAvailableBytes: 21.5 * 1024 ** 3, vramTotalBytes: 24 * 1024 ** 3 };
    const read = vi.fn().mockResolvedValueOnce({ ...safe, commitAvailableBytes: null }).mockResolvedValueOnce(safe)
      .mockResolvedValueOnce({ ...safe, vramAvailableBytes: null }).mockResolvedValue(safe);
    const service = new StrataService({ launch: f.launch, portInUse: f.portInUse, fetch: f.fetchMock as typeof fetch, readResources: read });
    let stream!: ReadableStreamDefaultController<Uint8Array>;
    let chatCount = 0;
    const originalFetch = f.fetchMock.getMockImplementation()!;
    f.fetchMock.mockImplementation(async (url, options) => {
      if (String(url).includes("count_tokens")) return new Response('{"input_tokens":16000}');
      if (!String(url).endsWith("/v1/chat/completions")) return originalFetch(url, options);
      expect(JSON.parse(options!.body as string).max_tokens).toBe(16512);
      chatCount++;
      return new Response(new ReadableStream({ start(controller) {
        stream = controller;
        options!.signal!.addEventListener("abort", () => controller.error(options!.signal!.reason), { once: true });
      } }), { headers: { "content-type": "text/event-stream" } });
    });
    try {
      await service.start({ ...plan(), resourcePlan: planStrataResources(safe, 5120) }); f.load();
      const request = { modelId: "fixture", messages: [{ role: "user" as const, content: "long source ".repeat(8000) }],
        maxTokens: 8192, contextSize: 32768, visionTokensPerImage: 1024, automaticOutputBudget: true, temperature: .7 };
      const first = service.chat(request);
      await vi.advanceTimersByTimeAsync(4000);
      expect(chatCount).toBe(1); expect(f.child.stop).not.toHaveBeenCalled();
      stream.enqueue(new TextEncoder().encode('data: {"choices":[{"index":0,"delta":{"content":"complete first"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')); stream.close();
      await expect(first).resolves.toBe("complete first");
      read.mockResolvedValueOnce({ ...safe, commitAvailableBytes: null }).mockResolvedValueOnce(safe);
      const second = service.chat(request); await vi.advanceTimersByTimeAsync(500);
      expect(chatCount).toBe(2);
      stream.enqueue(new TextEncoder().encode('data: {"choices":[{"index":0,"delta":{"content":"complete second"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')); stream.close();
      await expect(second).resolves.toBe("complete second");
      expect(f.launch).toHaveBeenCalledOnce(); expect(f.child.stop).not.toHaveBeenCalled();
      expect(service.snapshot()).toMatchObject({ phase: "ready", modelLoaded: true });
    } finally { await service.stop(); vi.useRealTimers(); }
  });

  it("stops only its model after persistent telemetry loss, before sending another inference", async () => {
    vi.useFakeTimers(); const f = fixture();
    const safe = { memoryAvailableBytes: 100 * 1024 ** 3, commitAvailableBytes: 100 * 1024 ** 3,
      vramAvailableBytes: 21.5 * 1024 ** 3, vramTotalBytes: 24 * 1024 ** 3 };
    const read = vi.fn().mockResolvedValue({ ...safe, commitAvailableBytes: null });
    const service = new StrataService({ launch: f.launch, portInUse: f.portInUse, fetch: f.fetchMock as typeof fetch, readResources: read });
    try {
      await service.start({ ...plan(), resourcePlan: planStrataResources(safe, 5120) });
      const failure = expect(service.chat({ modelId: "fixture", messages: [{ role: "user", content: "source" }], maxTokens: 100, temperature: .7 })).rejects.toThrow("持续不可用");
      await vi.advanceTimersByTimeAsync(1500); await failure;
      expect(read).toHaveBeenCalledTimes(3); expect(f.child.stop).toHaveBeenCalledOnce();
      expect(f.fetchMock.mock.calls.some(([url]) => String(url).endsWith("/v1/chat/completions"))).toBe(false);
    } finally { await service.stop(); vi.useRealTimers(); }
  });

  it("can cancel service startup before its deadline and cleans up only its child", async () => {
    const f = fixture(), controller = new AbortController();
    f.fetchMock.mockImplementation(async () => { controller.abort(new Error("cancel startup")); throw new Error("not ready"); });
    await expect(f.service.start(plan(), controller.signal)).rejects.toThrow("cancel startup");
    expect(f.child.stop).toHaveBeenCalledOnce(); expect(f.service.snapshot().pid).toBeNull();
  });

  it.each(["0.2.17", "0.2.20", STRATA_VERSION])("builds a lazy %s loopback launch preserving the device-VRAM and small-cache fixes", async version => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "lvs-strata-service-")); roots.push(root);
    for (const relative of [".venv/Scripts/python.exe", "terminal/serve/server.py", "prepared config.json"]) {
      const filename = path.join(root, relative); await fs.mkdir(path.dirname(filename), { recursive: true }); await fs.writeFile(filename, "fixture");
    }
    const settings = { strataInstallDirectory: root, strataPort: 43127 };
    const config = path.join(root, "prepared config.json");
    await expect(prepareStrataLaunch(settings, config)).rejects.toThrow("管理安装未完成");
    const release = STRATA_RELEASES.find(item => item.version === version)!;
    await fs.writeFile(path.join(root, "lvs-strata-install.json"), JSON.stringify({ owner: "local-video-studio", ...release, installedAt: "fixture" }));
    await expect(prepareStrataLaunch(settings, config)).rejects.toThrow();
    await writeStrataPreparedFixture(root, config);
    const receiptFile = path.join(root, "lvs-strata-model.json");
    const receipt = JSON.parse(await fs.readFile(receiptFile, "utf8"));
    await fs.writeFile(receiptFile, JSON.stringify({ ...receipt, sourceRevision: release.revision }));
    const legacy = await prepareStrataLaunch(settings, config);
    expect(legacy.args).not.toContain("--api-monitor");
    await fs.writeFile(path.join(root, "terminal", "serve", "server.py"), 'ap.add_argument("--api-monitor")');
    await fs.mkdir(path.join(root, "terminal", "serve", "web"), { recursive: true });
    for (const name of ["monitor.html", "monitor.js", "tokens.css"]) await fs.writeFile(path.join(root, "terminal", "serve", "web", name), "fixture");
    const result = await prepareStrataLaunch(settings, config);
    expect(result.env?.STRATA_HC_Q8_TC).toBe(version === "0.2.20" ? "0" : undefined);
    expect(result.env?.STRATA_HC_Q8_BF16TC).toBe(version === "0.2.20" ? "0" : undefined);
    expect(result.executable).toBe(path.join(root, ".venv", "Scripts", "python.exe"));
    expect(result).toMatchObject({ installDirectory: root, cwd: path.join(root, "terminal") });
    expect(result.args).toEqual(["-B", "-u", "-m", "serve.server", "--engine", "strata", "--config", config, "--host", "127.0.0.1", "--port", "43127", "--lazy", "--api-monitor", "--api-key", result.apiKey]);
    expect(result.apiKey).toHaveLength(64);
    expect((await prepareStrataLaunch(settings, config)).apiKey).not.toBe(result.apiKey);
    const before = await fs.readFile(config, "utf8");
    for (const [available,mode] of [[100,"arena"],[40,"resident"]] as const) {
      const session = await prepareStrataLaunch(settings,config,{adaptive:true,readResources:async()=>({memoryAvailableBytes:available*1024**3,
        commitAvailableBytes:100*1024**3,vramAvailableBytes:21.5*1024**3,vramTotalBytes:24*1024**3})});
      const derived=JSON.parse(await fs.readFile(session.temporaryConfig!,"utf8"));
      expect(derived.args.includes("--resident-experts")).toBe(mode==="resident");
      expect(derived.args[derived.args.indexOf("--vram-reserve-mib")+1]).toBe("5120");
      expect(derived.vision.max_tokens).toBe(2048);
      expect(session.env?.STRATA_VRAM_FREE).toBe(process.platform === "win32" ? "device" : undefined);
      expect(session.env?.STRATA_HC_Q8_TC).toBe(version === "0.2.20" ? "0" : undefined);
      expect(session.env?.STRATA_HC_Q8_BF16TC).toBe(version === "0.2.20" ? "0" : undefined);
      expect(derived.args[derived.args.indexOf("--expert-cache")+1]).toBe("auto");
      expect(session.env).toMatchObject({STRATA_RESIDENT_HEADROOM_GIB:"6"});
      expect(session.allowResidentFallback).toBe(mode==="resident");
      expect(session.env!.STRATA_FILE_RELEASE).toBe(process.platform==="win32"&&mode==="resident"?"0":undefined);
      expect(await fs.readFile(config,"utf8")).toBe(before);
      const f=fixture();await f.service.start(session);await f.service.stop();
      await expect(fs.stat(session.temporaryConfig!)).rejects.toMatchObject({code:"ENOENT"});
    }
    const fallback = await prepareStrataLaunch(settings,config,{adaptive:true,readResources:async()=>({memoryAvailableBytes:40*1024**3,
      commitAvailableBytes:45*1024**3,vramAvailableBytes:21.5*1024**3,vramTotalBytes:24*1024**3})});
    expect(fallback.allowResidentFallback).toBe(true);expect(fallback.resourcePlan!.requiredCommitBytes).toBe(6*1024**3);
    await fs.unlink(fallback.temporaryConfig!);
    if (process.platform === "win32") {
      // Mid-band occupied VRAM (e.g. 6 GiB desktop use on 24 GiB GPU) where 5120 MiB double-reserve
      // would starve Strata's ~3.5 GiB lendable prompt slots in RAM: rebalance to 2048 MiB + 4 GiB headroom.
      const rebalanced = await prepareStrataLaunch(settings, config, { adaptive: true, readResources: async () => ({
        memoryAvailableBytes: 42.5 * 1024**3, commitAvailableBytes: 88 * 1024**3,
        vramAvailableBytes: 18 * 1024**3, vramTotalBytes: 24 * 1024**3
      }) });
      const rebalancedConfig = JSON.parse(await fs.readFile(rebalanced.temporaryConfig!, "utf8"));
      expect(rebalanced.nativeVramReserve).toBeUndefined();
      expect(rebalancedConfig.args[rebalancedConfig.args.indexOf("--vram-reserve-mib") + 1]).toBe("2048");
      expect(rebalanced.env).toMatchObject({ STRATA_VRAM_FREE: "device", STRATA_RESIDENT_HEADROOM_GIB: "4", STRATA_PREFILL_LEND_PCT: "0" });
      expect(rebalanced.resourcePlan).toMatchObject({ vramReserveMiB: 2048, headroomGiB: 4 });
      await fs.unlink(rebalanced.temporaryConfig!);
    }
    const tight = await prepareStrataLaunch(settings, config, { adaptive: true, readResources: async () => ({
      memoryAvailableBytes: (process.platform === "win32" ? 5.6 : 10) * 1024**3, commitAvailableBytes: 26 * 1024**3,
      vramAvailableBytes: 7.5 * 1024**3, vramTotalBytes: 24 * 1024**3
    }) });
    const tightConfig = JSON.parse(await fs.readFile(tight.temporaryConfig!, "utf8"));
    if (process.platform === "win32") {
      expect(tight).toMatchObject({ nativeVramReserve: true, env: { STRATA_VRAM_FREE: "device" } });
      expect(tight.resourcePlan).toMatchObject({ requiredMemoryBytes: 4 * 1024**3, requiredCommitBytes: 6 * 1024**3 });
      expect(tightConfig.args).not.toContain("--vram-reserve-mib");
      expect(tightConfig.vision.gpu).toBe(false);
      expect(tightConfig.vision.max_tokens).toBe(1024);
      expect(tightConfig.args[tightConfig.args.indexOf("--max-context") + 1]).toBe("32768");
    }
    expect(await fs.readFile(config, "utf8")).toBe(before);
    await fs.unlink(tight.temporaryConfig!);
    await fs.rm(config);
    await expect(prepareStrataLaunch(settings, config)).rejects.toThrow("启动文件缺失");
  });

  it("launches and probes the explicitly selected 8080 without falling back to the default", async () => {
    const f = fixture();
    try {
      expect(await f.service.start({ ...plan(), port: 8080 })).toMatchObject({ phase: "ready", port: 8080 });
      expect(f.portInUse).toHaveBeenCalledWith(8080);
      expect(f.launch).toHaveBeenCalledWith(expect.objectContaining({ port: 8080 }), expect.any(Function));
      expect(String(f.fetchMock.mock.calls[0]![0])).toBe("http://127.0.0.1:8080/health");
    } finally { await f.service.stop(); }
  });
  it.each([0, 65536, 43127.5])("rejects invalid port %s before spawn or probing", async (port) => {
    const f = fixture();
    await expect(f.service.start({ ...plan(), port })).rejects.toThrow("端口");
    expect(f.launch).not.toHaveBeenCalled(); expect(f.portInUse).not.toHaveBeenCalled();
  });

  it.each([43127, 8080])("refuses occupied port %s without adopting, probing or terminating its owner", async (port) => {
    const f = fixture(); f.portInUse.mockResolvedValue(true);
    await expect(f.service.start({ ...plan(), port })).rejects.toThrow("已占用");
    expect(f.launch).not.toHaveBeenCalled(); expect(f.fetchMock).not.toHaveBeenCalled(); expect(f.child.stop).not.toHaveBeenCalled();
  });

  it("distinguishes HTTP ready from loaded, authenticates status and redacts logs", async () => {
    const f = fixture(); const p = plan();
    expect(await f.service.start(p)).toMatchObject({ phase: "ready", modelLoaded: false, pid: 12345, port: 43127, log: "[redacted] startup\n" });
    expect(f.fetchMock.mock.calls.map(([url]) => url)).toEqual(["http://127.0.0.1:43127/health", "http://127.0.0.1:43127/v1/models"]);
    expect(f.fetchMock.mock.calls[1][1]).toMatchObject({ redirect: "error", headers: { Authorization: "Bearer fixture-secret" } });
    f.load(); expect(await f.service.inspect()).toMatchObject({ phase: "ready", modelLoaded: true });
    await f.service.start(p); expect(f.launch).toHaveBeenCalledTimes(1);
    await expect(f.service.start({ ...p, port: 43128 })).rejects.toThrow("先停止");
    expect(await f.service.stop()).toMatchObject({ phase: "stopped", pid: null, port: null, modelLoaded: null });
    await f.service.stop(); expect(f.child.stop).toHaveBeenCalledTimes(1);
  });

  it("serializes concurrent start and stop, leaving no ready or owned child after stop", async () => {
    const f = fixture(); const p = plan();
    const results = await Promise.all([f.service.start(p), f.service.start(p), f.service.stop()]);
    expect(results.map((result) => result.phase)).toEqual(["ready", "ready", "stopped"]);
    expect(f.launch).toHaveBeenCalledTimes(1); expect(f.service.snapshot().pid).toBeNull();
  });

  it.each(["wrong-service", "auth-rejected", "bad-model-protocol"])("cleans up its own process on %s startup failure", async (failure) => {
    const f = fixture();
    f.fetchMock.mockImplementation(async (url) => {
      if (failure === "auth-rejected" && String(url).endsWith("/v1/models")) return new Response("{}", { status: 401 });
      return new Response(JSON.stringify(String(url).endsWith("/health")
        ? { service: failure === "wrong-service" ? "other" : "strata", status: "ok", loaded: false, api_key: true }
        : { object: "bad", data: [] }));
    });
    await expect(f.service.start(plan())).rejects.toThrow("启动超时");
    expect(f.child.stop).toHaveBeenCalledTimes(1);
    expect(f.service.snapshot()).toMatchObject({ phase: "error", pid: null, modelLoaded: null });
  });

  it("preserves ownership after failed cleanup and allows a subsequent stop retry", async () => {
    const f = fixture(); await f.service.start(plan());
    f.child.stop.mockRejectedValueOnce(new Error("fixture stop failed"));
    await expect(f.service.stop()).rejects.toThrow("fixture stop failed");
    expect(f.service.snapshot()).toMatchObject({ phase: "error", pid: 12345 });
    await expect(f.service.start(plan())).rejects.toThrow("先停止");
    expect(await f.service.stop()).toMatchObject({ phase: "stopped", pid: null });
  });

  it("detects process exit and does not retain a stale model-loaded fact", async () => {
    const f = fixture(); f.load(); await f.service.start(plan()); f.exit();
    expect(f.service.snapshot()).toMatchObject({ phase: "error", modelLoaded: null });
    await f.service.stop(); expect(f.service.snapshot().phase).toBe("stopped");
  });

  it("launches and stops a real isolated HTTP child through the production process adapter", async () => {
    const reservation = createServer();
    await new Promise<void>((resolve) => reservation.listen(0, "127.0.0.1", resolve));
    const port = (reservation.address() as { port: number }).port;
    await new Promise<void>((resolve) => reservation.close(() => resolve()));
    const secret = "isolated-process-secret";
    const script = `
      const http = require('http');
      const child = require('child_process').spawn(process.execPath, ['-e','setInterval(()=>{},1000)'], {windowsHide:true,stdio:'ignore'});
      console.log('descendant='+child.pid);
      let loaded = false;
      http.createServer((req,res) => {
        res.setHeader('Content-Type','application/json');
        if (req.url === '/health') return res.end(JSON.stringify({service:'strata',status:'ok',loaded,api_key:true}));
        if (req.headers.authorization !== 'Bearer ${secret}') { res.statusCode = 401; return res.end('{}'); }
        if (req.method === 'GET') return res.end(JSON.stringify({object:'list',data:[{id:'fixture'}]}));
        let input = '';
        req.setEncoding('utf8').on('data', chunk => { input += chunk; }).on('end', () => {
          if (Number(req.headers['content-length']) !== Buffer.byteLength(input) || JSON.parse(input).model !== 'fixture') {
            res.statusCode = 400;
            return res.end('{}');
          }
          if (req.url === '/v1/load') return setTimeout(() => {
            loaded = true;
            res.end('{"status":"loaded"}');
          }, 40);
          res.setHeader('Content-Type','text/event-stream');
          res.write('data: {"choices":[{"index":0,"delta":{"content":"ready"},"finish_reason":null}]}\\n\\n');
          setTimeout(() => res.end('data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\\n\\ndata: [DONE]\\n\\n'), 40);
        });
      }).listen(${port},'127.0.0.1');
    `;
    const service = new StrataService({ startupTimeoutMs: 5_000, pollMs: 10 });
    let descendant = 0;
    try {
      const status = await service.start({ executable: process.execPath, args: ["-e", script], cwd: process.cwd(), port, apiKey: secret, modelId: "fixture" });
      expect(status).toMatchObject({ phase: "ready", modelLoaded: false });
      descendant = Number(status.log.match(/descendant=(\d+)/u)?.[1]);
      expect(descendant).toBeGreaterThan(0);
      expect(await isLocalPortInUse(port)).toBe(true);
      expect(await service.load()).toMatchObject({ modelLoaded: true });
      expect(await service.chat({ modelId: "fixture", messages: [{ role: "user", content: "é" }], maxTokens: 32, temperature: 1 })).toBe("ready");
    } finally { await service.stop(); }
    expect(await isLocalPortInUse(port)).toBe(false);
    if (process.platform === "win32") expect(() => process.kill(descendant, 0)).toThrow();
    else { try { process.kill(descendant, "SIGTERM"); } catch {} }
  }, 15_000);
});
