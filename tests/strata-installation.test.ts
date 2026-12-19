import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDefaultSettings } from "../src/core/defaults";
import { STRATA_ENGINE_URL, STRATA_VERSION, STRATA_REVISION, STRATA_ENGINE_VERSION, STRATA_ENGINE_BYTES, STRATA_ENGINE_FILES, STRATA_RELEASES, STRATA_LLAMA_REVISION } from "../src/core/catalog/dependencies/strata";
import { installStrataRuntime, strataManagedReceipt, verifyStrataEngineArchive, managedStrataDirectory, resolvedStrataDirectory, strataInstalledRelease, canUninstallStrata } from "../electron/services/strata-installation";
import { InstallationCancellation, installationSignal } from "../electron/services/installation-cancellation";
import * as vectorTools from "../electron/services/strata-uncensored";
import { STRATA_COMMUNITY_VECTOR, strataVectorForMode } from "../src/core/strata-uncensored";
import { strataEngineManifestFixture } from "./helpers/strata-engine-fixture";
import { STRATA_DEEPSEEK_MODEL_ID } from "../src/core/catalog/models/strata-deepseek";
import { STRATA_DSV41_URL, STRATA_DSV41_BYTES, STRATA_DSV41_SOURCE_DIRECTORY, STRATA_DSV41_SOURCE_REVISION } from "../src/core/catalog/dependencies/strata-deepseek";
import { hasDeepSeekEngine, deepSeekEngineIssue } from "../electron/services/strata-deepseek-engine";
import * as deepSeekEngineTools from "../electron/services/strata-deepseek-engine";
import { STRATA_QWEN4_ENGINE } from "../src/core/catalog/dependencies/strata-qwen4";
import { hasQwen4Engine } from "../electron/services/strata-qwen4-engine";
import { STRATA_QWEN4_COMMUNITY_VECTOR } from "../src/core/strata-uncensored";

const qwen4ManifestFixture = vi.hoisted(() => (version = "0.1.84") => JSON.stringify({
  id: "strata-q4-lite", shape: "q4_lite", version, variant: "cuda13", platform: "windows-x86_64", backend: "cuda",
  files: ["strata.exe", "strata-vision.exe"].map(path => ({ path, bytes: 7 }))
}));
vi.mock("../src/core/catalog/dependencies/strata-qwen4", async importOriginal => {
  const catalog = await importOriginal<typeof import("../src/core/catalog/dependencies/strata-qwen4")>();
  const { createHash } = await import("node:crypto");
  return { ...catalog, STRATA_QWEN4_ENGINE: { ...catalog.STRATA_QWEN4_ENGINE, bytes: 7, sha256: createHash("sha256").update("fixture").digest("hex") },
    STRATA_QWEN4_ENGINE_MANIFEST_SHA256: createHash("sha256").update(qwen4ManifestFixture()).digest("hex"),
    STRATA_QWEN4_PREVIOUS_MANIFESTS: { "0.1.83": createHash("sha256").update(qwen4ManifestFixture("0.1.83")).digest("hex") } };
});

// Installation commands and extraction are already mocked. Use a synthetic manifest
// digest here so recommending a release never requires downloading the full engine.
vi.mock("../src/core/catalog/dependencies/strata", async importOriginal => {
  const catalog = await importOriginal<typeof import("../src/core/catalog/dependencies/strata")>();
  const { createHash } = await import("node:crypto");
  const { strataEngineManifestFixture } = await import("./helpers/strata-engine-fixture");
  return { ...catalog, STRATA_ENGINE_MANIFEST_SHA256: createHash("sha256").update(strataEngineManifestFixture()).digest("hex") };
});

vi.mock("../src/core/catalog/dependencies/strata-deepseek", async importOriginal => {
  const catalog = await importOriginal<typeof import("../src/core/catalog/dependencies/strata-deepseek")>();
  const { createHash } = await import("node:crypto");
  return { ...catalog, STRATA_DSV41_BYTES: 7, STRATA_DSV41_SHA256: createHash("sha256").update("fixture").digest("hex"),
    STRATA_DSV41_MANIFEST_SHA256: createHash("sha256").update("current verified component fixture").digest("hex"),
    STRATA_DSV41_PREVIOUS_MANIFEST_SHA256: [createHash("sha256").update("previous verified component fixture").digest("hex")] };
});

const fixtures: string[] = [];
afterEach(async () => { vi.restoreAllMocks(); vi.unstubAllEnvs(); for (const folder of fixtures.splice(0)) await fs.rm(folder, { recursive: true, force: true }); });
async function fixture() {
  vi.spyOn(vectorTools, "verifyStrataControlVector").mockImplementation(async (dir, mode = "builtin", _t, modelId) => ({ ...strataVectorForMode(mode, modelId), filename: path.join(dir, strataVectorForMode(mode, modelId).relativePath) }));
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "lvs-strata-install-test-")); fixtures.push(folder);
  const root = path.join(folder, "runtime");
  const runtime = {
    managedDirectory: root, environment: () => ({}), findPython: vi.fn(async () => "python.exe"),
    download: vi.fn(async (_url: string, destination: string) => { await fs.writeFile(destination, "fixture"); }),
    verifyArchive: vi.fn(async () => undefined),
    run: vi.fn(async (_exe: string, args: string[], options: { cwd?: string }) => {
      if (args.includes("rev-parse")) return options.cwd?.endsWith("llama.cpp") ? STRATA_LLAMA_REVISION
        : options.cwd?.endsWith(STRATA_DSV41_SOURCE_DIRECTORY) ? STRATA_DSV41_SOURCE_REVISION : STRATA_REVISION;
      if (args.includes("checkout") && options.cwd?.endsWith(STRATA_DSV41_SOURCE_DIRECTORY)) {
        for (const name of ["serve/server.py", "serve/ds_pictures.py", "serve/frontend.py", "tools/dsv41/pack_gguf.py", "data/dsv41/profile-2.00.bin"]) {
          const file = path.join(options.cwd, name);
          await fs.mkdir(path.dirname(file), { recursive: true });
          await fs.writeFile(file, "compatibility source fixture");
        }
      }
      if (args.includes("checkout") && options.cwd?.endsWith("llama.cpp")) {
        await fs.mkdir(path.join(options.cwd,"gguf-py/gguf"),{recursive:true});
        await fs.writeFile(path.join(options.cwd,"gguf-py/gguf/__init__.py"),"fixture");
      }
      if (args.includes("-xzf")) {
        expect(_exe).toBe("tar.exe");
        if (args.at(-1) === path.join(options.cwd!, "engine-qwen4")) {
          const engine = args.at(-1)!;
          await fs.writeFile(path.join(engine, "engine-component.json"), qwen4ManifestFixture());
          for (const name of ["strata.exe", "strata-vision.exe"]) await fs.writeFile(path.join(engine, name), "fixture");
          return "";
        }
        if (args.at(-1) === path.join(options.cwd!, "engine-dsv41")) {
          for (const name of ["strata-dsv41.exe", "BUILD.json", "cublas64_13.dll", "cublasLt64_13.dll", "engine-component.json"])
            await fs.writeFile(path.join(options.cwd!, "engine-dsv41", name), name === "engine-component.json" ? "current verified component fixture" : "fixture");
          return "";
        }
        expect(args.at(-1)).toBe(path.join(options.cwd!, "engine"));
        await fs.mkdir(path.join(options.cwd!, "engine"), { recursive: true });
        for (const name of STRATA_ENGINE_FILES) await fs.writeFile(path.join(options.cwd!, name),
          name.endsWith("engine-component.json") ? strataEngineManifestFixture() : "fixture");
      }
      return "";
    })
  };
  return { folder, root, runtime };
}
describe("Strata software installer", () => {
  it.each([false, true])("reuses an unchanged FlashNext engine or downloads after detecting corrupted bytes (%s)", async corrupt => {
    const { root, runtime } = await fixture();
    await fs.mkdir(path.join(root, "engine"), { recursive: true });
    await fs.writeFile(path.join(root, "lvs-strata-install.json"), JSON.stringify({ owner: "local-video-studio", ...STRATA_RELEASES[0], installedAt: "fixture" }));
    for (const name of STRATA_ENGINE_FILES) {
      await fs.writeFile(path.join(root, name), name.endsWith("engine-component.json") ? strataEngineManifestFixture() : "fixture");
    }
    const engine = path.join(root, "engine", "strata.exe");
    if (corrupt) await fs.writeFile(engine, "corrupt"); // Same length, different digest.
    const result = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(result.ok, result.log).toBe(true);
    const downloads = runtime.download.mock.calls.filter(([url]) => url === STRATA_ENGINE_URL);
    expect(downloads).toHaveLength(corrupt ? 1 : 0);
    expect(result.log).toContain(corrupt ? "local verification failed" : `FlashNext engine ${STRATA_ENGINE_VERSION} · reused verified local component`);
    expect(await fs.readFile(engine, "utf8")).toBe("fixture");
  });

  it("adds Qwen4 software when updating an installed runtime and reuses a verified component", async () => {
    const { root, runtime } = await fixture();
    await fs.mkdir(root, { recursive: true });
    await fs.writeFile(path.join(root, "lvs-strata-install.json"), JSON.stringify({ owner: "local-video-studio", ...STRATA_RELEASES[0], installedAt: "fixture" }));
    const oldEngine = path.join(root, "engine-qwen4");
    await fs.mkdir(oldEngine);
    await fs.writeFile(path.join(oldEngine, "engine-component.json"), qwen4ManifestFixture("0.1.83"));
    for (const name of ["strata.exe", "strata-vision.exe"]) await fs.writeFile(path.join(oldEngine, name), "fixture");
    expect(await hasQwen4Engine(root)).toBe(true);
    const first = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(first.ok, first.log).toBe(true);
    expect(await hasQwen4Engine(root)).toBe(true);
    const urls = () => runtime.download.mock.calls.map(([url]) => url);
    expect(urls()).toContain(STRATA_QWEN4_COMMUNITY_VECTOR.source);
    expect(urls().filter(url => url === STRATA_QWEN4_ENGINE.url)).toHaveLength(1);
    const second = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(second.ok, second.log).toBe(true);
    expect(urls().filter(url => url === STRATA_QWEN4_ENGINE.url)).toHaveLength(1);
    const settingsFile = path.join(root, "engine-qwen4", "settings.json");
    await fs.writeFile(settingsFile, "user settings");
    const run = runtime.run.getMockImplementation()!;
    let verifyCount = 0;
    runtime.run.mockImplementation(async (exe, args, options) => {
      if (args.at(-1)?.endsWith("engine-qwen4") && args.includes("-c") && ++verifyCount === 1) throw new Error("Qwen4 component digest mismatch");
      return run(exe, args, options);
    });
    const repaired = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(repaired.ok, repaired.log).toBe(true);
    expect(urls().filter(url => url === STRATA_QWEN4_ENGINE.url)).toHaveLength(2);
    expect(await fs.readFile(settingsFile, "utf8")).toBe("user settings");
  });

  it("restores the previous runtime if the Qwen4 archive fails verification", async () => {
    const { root, runtime } = await fixture();
    await fs.mkdir(root, { recursive: true });
    const receipt = JSON.stringify({ owner: "local-video-studio", ...STRATA_RELEASES[0], installedAt: "previous" });
    const receiptFile = path.join(root, "lvs-strata-install.json");
    await fs.writeFile(receiptFile, receipt);
    runtime.download.mockImplementation(async (url, destination) => { await fs.writeFile(destination, url === STRATA_QWEN4_ENGINE.url ? "corrupt" : "fixture"); });
    const result = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(result.message).toContain("Qwen4 engine: SHA-256");
    expect(await fs.readFile(receiptFile, "utf8")).toBe(receipt);
  });
  it("reports the actual engine directory and distinguishes missing files from a stale manifest", async () => {
    const { root } = await fixture();
    expect(await deepSeekEngineIssue(root)).toContain(path.join(root, "engine-dsv41", "engine-component.json"));
    expect(await deepSeekEngineIssue(root)).toContain("ENOENT");
    await fs.mkdir(path.join(root, "engine-dsv41"), { recursive: true });
    const manifest = path.join(root, "engine-dsv41", "engine-component.json");
    await fs.writeFile(manifest, "previous verified component fixture");
    expect(await deepSeekEngineIssue(root, false)).toContain("manifest SHA-256:");
    expect(await deepSeekEngineIssue(root, true)).toContain("strata-dsv41.exe");
  });
  it.each([false, true])("keeps DeepSeek support when migrating an older managed runtime while another model is selected (success: %s)", async succeeds => {
    const { folder, runtime } = await fixture();
    vi.stubEnv("LOCALAPPDATA", folder);
    const old = managedStrataDirectory(STRATA_RELEASES[1]);
    await fs.mkdir(path.join(old, ".venv", "Scripts"), { recursive: true });
    await fs.writeFile(path.join(old, ".venv", "Scripts", "python.exe"), "fixture");
    await fs.writeFile(path.join(old, "lvs-strata-install.json"), JSON.stringify({ owner: "local-video-studio", ...STRATA_RELEASES[1], installedAt: "fixture" }));
    const engine = path.join(old, "engine-dsv41");
    await fs.mkdir(engine);
    for (const filename of ["strata-dsv41.exe", "BUILD.json", "cublas64_13.dll", "cublasLt64_13.dll"]) await fs.writeFile(path.join(engine, filename), "old component");
    await fs.writeFile(path.join(engine, "engine-component.json"), "previous verified component fixture");
    expect(await hasDeepSeekEngine(old, true)).toBe(true);
    const { managedDirectory: _override, ...productionTarget } = runtime;
    const install = succeeds ? vi.spyOn(deepSeekEngineTools, "installDeepSeekEngine").mockImplementation(async target => {
      const directory = path.join(target, "engine-dsv41");
      await fs.mkdir(directory, { recursive: true });
      for (const filename of ["strata-dsv41.exe", "BUILD.json", "cublas64_13.dll", "cublasLt64_13.dll"]) await fs.writeFile(path.join(directory, filename), "new component");
      await fs.writeFile(path.join(directory, "engine-component.json"), "current verified component fixture");
    }) : null;
    // The synthetic download fails verification. Upgrade must try the DeepSeek
    // package and retain the old runtime, rather than succeed with Qwen alone.
    if (!succeeds) runtime.download.mockImplementation(async (url, destination) => { await fs.writeFile(destination, url === STRATA_DSV41_URL ? "corrupt" : "fixture"); });
    const result = await installStrataRuntime(createDefaultSettings(), productionTarget);
    if (succeeds) {
      expect(install).toHaveBeenCalled();
      expect(result.ok, result.log).toBe(true);
      expect(await hasDeepSeekEngine(managedStrataDirectory())).toBe(true);
      expect(resolvedStrataDirectory(createDefaultSettings())).toBe(managedStrataDirectory());
      await expect(fs.stat(old)).rejects.toMatchObject({ code: "ENOENT" });
      return;
    }
    expect(runtime.download.mock.calls.some(([url]) => url === STRATA_DSV41_URL)).toBe(true);
    expect(result.ok).toBe(false);
    expect(await hasDeepSeekEngine(old, true)).toBe(true);
    expect(resolvedStrataDirectory(createDefaultSettings())).toBe(old);
  });
  it("updates an existing previous DeepSeek engine even when Qwen is selected, and restores it on failure", async () => {
    const { root, runtime } = await fixture(), settings = createDefaultSettings();
    expect((await installStrataRuntime(settings, runtime)).ok).toBe(true);
    const directory = path.join(root, "engine-dsv41");
    await fs.mkdir(directory, { recursive: true });
    for (const file of ["strata-dsv41.exe", "BUILD.json", "cublas64_13.dll", "cublasLt64_13.dll"])
      await fs.writeFile(path.join(directory, file), "old component");
    const manifest = path.join(directory, "engine-component.json");
    await fs.writeFile(manifest, "previous verified component fixture");
    expect(await hasDeepSeekEngine(root)).toBe(true);
    expect(await hasDeepSeekEngine(root, false)).toBe(false);
    expect(await hasDeepSeekEngine(root, true)).toBe(true);
    runtime.download.mockClear();
    runtime.download.mockImplementation(async (url, destination) => { await fs.writeFile(destination, url === STRATA_DSV41_URL ? "corrupt" : "fixture"); });
    const result = await installStrataRuntime(settings, runtime);
    expect(result.ok).toBe(false);
    expect(runtime.download.mock.calls.some(([url]) => url === STRATA_DSV41_URL)).toBe(true);
    expect(await fs.readFile(manifest, "utf8")).toBe("previous verified component fixture");
    await fs.appendFile(manifest, "tampered");
    expect(await hasDeepSeekEngine(root, true)).toBe(false);
  });
  it("restores the previous Qwen installation if the new DeepSeek package fails integrity checks", async () => {
    const { root, runtime } = await fixture();
    const settings = createDefaultSettings();
    expect((await installStrataRuntime(settings, runtime)).ok).toBe(true);
    const previous = await fs.readFile(path.join(root, "lvs-strata-install.json"), "utf8");
    await fs.writeFile(path.join(root, "keep.txt"), "user data");
    // Simulate an installation missing the current DeepSeek component so the fresh download path runs.
    await fs.rm(path.join(root, "engine-dsv41"), { recursive: true, force: true });
    runtime.download.mockImplementation(async (url, destination) => { await fs.writeFile(destination, url === STRATA_DSV41_URL ? "corrupt" : "fixture"); });
    const failed = await installStrataRuntime({ ...settings, promptModelId: STRATA_DEEPSEEK_MODEL_ID }, runtime);
    expect(failed.ok).toBe(false);
    expect(failed.message).toContain("DeepSeek");
    expect(runtime.download.mock.calls.some(([url]) => url === STRATA_DSV41_URL)).toBe(true);
    expect(await fs.readFile(path.join(root, "lvs-strata-install.json"), "utf8")).toBe(previous);
    expect(await fs.readFile(path.join(root, "keep.txt"), "utf8")).toBe("user data");
    expect(await strataManagedReceipt(root)).toBe(true);
  });
  it("falls back to downloading DeepSeek into persistent cache when local verification fails, and preserves partial bytes on rollback", async () => {
    const { folder, root, runtime } = await fixture(), settings = createDefaultSettings();
    expect((await installStrataRuntime(settings, runtime)).ok).toBe(true);
    const originalRun = runtime.run.getMockImplementation()!;
    let firstVerify = true;
    runtime.run.mockImplementation(async (exe, args, options) => {
      if (firstVerify && args.some(arg => arg.includes("ec.verify_signature"))) {
        firstVerify = false;
        throw new Error("corrupt local engine-dsv41");
      }
      return originalRun(exe, args, options);
    });
    const originalDownload = runtime.download.getMockImplementation()!;
    let cachedDeepSeekPath = "";
    runtime.download.mockImplementation(async (url, destination, req, onProgress, onLog, totalBytes) => {
      if (url === STRATA_DSV41_URL) {
        cachedDeepSeekPath = destination;
        await fs.writeFile(destination, "partial-dsv41");
        throw new Error("network reset");
      }
      return originalDownload(url, destination, req, onProgress, onLog, totalBytes);
    });
    const failed = await installStrataRuntime(settings, runtime);
    expect(failed.ok).toBe(false);
    expect(failed.log).toContain("local copy verification failed");
    expect(cachedDeepSeekPath).toContain(path.join(folder, "downloads"));
    expect(await fs.readFile(cachedDeepSeekPath, "utf8")).toBe("partial-dsv41");
  });
  it("rejects a modified component manifest before replacing the current installation", async () => {
    const { root, runtime } = await fixture();
    expect((await installStrataRuntime(createDefaultSettings(), runtime)).ok).toBe(true);
    await fs.writeFile(path.join(root, "keep.txt"), "old runtime");
    await fs.unlink(path.join(root, "engine", "strata.exe"));
    const original = runtime.run.getMockImplementation()!;
    runtime.run.mockImplementation(async (exe, args, options) => {
      const result = await original(exe, args, options);
      if (args.includes("-xzf")) await fs.appendFile(path.join(options.cwd!, "engine", "engine-component.json"), " ");
      return result;
    });
    const failed = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(failed.ok).toBe(false);
    expect(failed.message).toContain("组件清单校验失败");
    expect(await fs.readFile(path.join(root, "keep.txt"), "utf8")).toBe("old runtime");
    expect(await strataManagedReceipt(root)).toBe(true);
  });
  it.each(["source", "parser", "deepseek"])("recovers from a truncated source fetch before publishing (%s)", async component => {
    const { root, runtime } = await fixture();
    const original = runtime.run.getMockImplementation()!;
    let attempts = 0;
    runtime.run.mockImplementation(async (exe, args, options) => {
      const target = options.cwd?.endsWith("llama.cpp") ? "parser" : options.cwd?.endsWith(STRATA_DSV41_SOURCE_DIRECTORY) ? "deepseek" : "source";
      if (args.includes("fetch") && target === component) {
        attempts++;
        expect(args.slice(0, 3)).toEqual(["-c", "http.version=HTTP/1.1", "fetch"]);
        if (attempts === 1) throw Object.assign(new Error("命令退出，代码 128"), { stdout: "error: RPC failed; curl 92 HTTP/2 stream 5 CANCEL\nfatal: early EOF", code: 128 });
      }
      return original(exe, args, options);
    });
    const result = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(result.ok, result.log).toBe(true);
    expect(attempts).toBe(2);
    expect(result.log).toContain("2/3，HTTP/1.1");
    expect(await strataManagedReceipt(root)).toBe(true);
  });
  it.each(["0.2.13", "0.2.15", "0.2.17", "0.2.20", "0.2.22", "0.2.23", "0.2.28", "0.2.29", "0.2.31", "0.2.32", "0.2.33"])("upgrades a %s runtime through the same transaction and removes its old software", async previousVersion => {
    const { folder, root, runtime } = await fixture();
    expect((await installStrataRuntime(createDefaultSettings(), runtime)).ok).toBe(true);
    const previous = STRATA_RELEASES.find(item => item.version === previousVersion)!;
    await fs.writeFile(path.join(root, "lvs-strata-install.json"), JSON.stringify({ owner: "local-video-studio", ...previous, installedAt: "fixture" }));
    await fs.writeFile(path.join(root, "settings.json"), '{"keep":"user settings"}');
    runtime.download.mockClear();
    const result = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(result.ok, result.log).toBe(true);
    expect(strataInstalledRelease(root)?.version).toBe(STRATA_VERSION);
    expect(await fs.readFile(path.join(root, "settings.json"), "utf8")).toContain("user settings");
    expect(await hasDeepSeekEngine(root, false)).toBe(true);
    expect(runtime.download.mock.calls.some(([url]) => url === STRATA_ENGINE_URL)).toBe(true);
    expect(runtime.download.mock.calls.some(([url]) => url === STRATA_DSV41_URL)).toBe(false);
    expect(result.log).toContain("reused verified local component");
    expect((await fs.readdir(folder)).some(name => /backup-|failed-|^\.install-/u.test(name))).toBe(false);
  });
  it.each(["revision", "missing-file"])("retains the installed runtime when DeepSeek compatibility source is invalid (%s)", async failure => {
    const { root, runtime } = await fixture();
    expect((await installStrataRuntime(createDefaultSettings(), runtime)).ok).toBe(true);
    const receipt = await fs.readFile(path.join(root, "lvs-strata-install.json"), "utf8");
    const original = runtime.run.getMockImplementation()!;
    runtime.run.mockImplementation(async (exe, args, options) => {
      const result = await original(exe, args, options);
      if (options.cwd?.endsWith(STRATA_DSV41_SOURCE_DIRECTORY)) {
        if (failure === "revision" && args.includes("rev-parse")) return "0".repeat(40);
        if (failure === "missing-file" && args.includes("checkout")) await fs.unlink(path.join(options.cwd, "serve/ds_pictures.py"));
      }
      return result;
    });
    const result = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(result.ok).toBe(false);
    expect(result.message).toContain("DeepSeek compatibility source");
    expect(await fs.readFile(path.join(root, "lvs-strata-install.json"), "utf8")).toBe(receipt);
  });
  it.each(["en-US", "zh-TW"] as const)("rejects a corrupt archive with a localized error before extraction (%s)", async uiLocale => {
    const { root, runtime } = await fixture();
    const { verifyArchive: _verifyArchive, ...realVerification } = runtime;
    const result = await installStrataRuntime({ ...createDefaultSettings(), uiLocale }, realVerification);
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining(uiLocale === "en-US" ? "SHA-256 verification failed" : "SHA-256 驗證失敗") });
    expect(result.log).toContain(uiLocale === "en-US" ? "archive that failed verification was removed" : "已清理驗證失敗的引擎套件");
    expect(runtime.run.mock.calls.some(([, args]) => args.includes("-xzf") || args.includes("pip"))).toBe(false);
    expect(await strataManagedReceipt(root)).toBe(false);
    await expect(fs.stat(runtime.download.mock.calls[0]![1])).rejects.toMatchObject({ code: "ENOENT" });
  });
  it("localizes installation stages without changing commands or rewriting retained user files", async () => {
    const executions: string[][] = [];
    for (const uiLocale of ["zh-CN", "en-US", "zh-TW"] as const) {
      const { root, runtime } = await fixture();
      const settings = { ...createDefaultSettings(), uiLocale };
      const result = await installStrataRuntime(settings, runtime);
      expect(result.ok, result.log).toBe(true);
      expect(result.message).toContain(uiLocale === "en-US" ? "runtime components are installed" : uiLocale === "zh-TW" ? "執行元件已安裝" : "运行组件已安装");
      expect(result.log).toContain(uiLocale === "en-US" ? "MTP GGUF parser source" : uiLocale === "zh-TW" ? "MTP GGUF 解析原始碼" : "MTP GGUF 解析源码");
      expect(result.log).toContain(uiLocale === "en-US" ? "NVIDIA engine" : uiLocale === "zh-TW" ? "NVIDIA 引擎" : "NVIDIA 引擎");
      executions.push(runtime.run.mock.calls.map(([exe, args]) => JSON.stringify([exe, args]).replaceAll(root.replaceAll("\\", "\\\\"), "<runtime>").replace(/\.install-[a-zA-Z0-9]+/gu, ".install-stage")));
      await fs.writeFile(path.join(root, "使用者模型.gguf"), "user model");
      await fs.unlink(path.join(root, "engine", "strata.exe"));
      const original = runtime.run.getMockImplementation()!;
      runtime.run.mockImplementation(async (exe, args, options) => {
        if (args.includes("pip")) throw new Error("EACCES: 外部诊断");
        return original(exe, args, options);
      });
      const failed = await installStrataRuntime(settings, runtime);
      expect(failed).toMatchObject({ ok: false, message: "EACCES: 外部诊断" });
      expect(await fs.readFile(path.join(root, "使用者模型.gguf"), "utf8")).toBe("user model");
      expect(await strataManagedReceipt(root)).toBe(true);
      expect(failed.log).toContain(uiLocale === "en-US" ? "Engine download cache kept at" : uiLocale === "zh-TW" ? "引擎下載快取保留在" : "引擎下载缓存保留在");
    }
    // Strip each isolated fixture prefix; executable arguments and self-test source must match.
    const normalize = (commands: string[]) => commands.map(command => command.replace(/[A-Z]:[^"]*lvs-strata-install-test-[^\\/"]+/giu, "<fixture>"));
    expect(normalize(executions[1]!)).toEqual(normalize(executions[0]!));
    expect(normalize(executions[2]!)).toEqual(normalize(executions[0]!));
  });
  it("retains old software if a mismatched component is extracted despite a successful transfer", async () => {
    const { root, runtime } = await fixture();
    expect((await installStrataRuntime(createDefaultSettings(), runtime)).ok).toBe(true);
    await fs.writeFile(path.join(root, "keep.txt"), "old runtime");
    await fs.unlink(path.join(root, "engine", "strata.exe"));
    const original = runtime.run.getMockImplementation()!;
    runtime.run.mockImplementation(async (exe, args, options) => {
      const result = await original(exe, args, options);
      if (args.includes("-xzf")) await fs.writeFile(path.join(options.cwd!, "engine", "engine-component.json"), '{}');
      return result;
    });
    const result = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining("组件清单") });
    expect(await fs.readFile(path.join(root, "keep.txt"), "utf8")).toBe("old runtime");
    expect(await strataManagedReceipt(root)).toBe(true);
  });
  it("updates to one shared runtime and removes receipt-owned legacy versions, backups and successful downloads", async () => {
    const { folder, runtime } = await fixture(); vi.stubEnv("LOCALAPPDATA", folder);
    const root = managedStrataDirectory(), parent = path.dirname(root), old = managedStrataDirectory(STRATA_RELEASES[1]);
    await fs.mkdir(old, { recursive: true });
    await fs.writeFile(path.join(old, "lvs-strata-install.json"), JSON.stringify({ owner: "local-video-studio", ...STRATA_RELEASES[1], installedAt: "fixture" }));
    await fs.writeFile(path.join(old, "obsolete.dll"), "downloadable binary");
    const backup = `${old}.backup-123`; await fs.cp(old, backup, { recursive: true });
    const data = path.join(parent, "data"); await fs.mkdir(data); await fs.writeFile(path.join(data, "user.gguf"), "model");
    const unknown = path.join(parent, "v0.0.1-12345678"); await fs.mkdir(unknown); await fs.writeFile(path.join(unknown, "keep.txt"), "unknown");
    for (let pass = 0; pass < 2; pass++) {
      const result = await installStrataRuntime({ ...createDefaultSettings(), strataInstallDirectory: old }, { ...runtime, managedDirectory: root });
      expect(result.ok, result.log).toBe(true);
      expect(resolvedStrataDirectory({ strataInstallDirectory: old })).toBe(root);
      expect((await fs.readdir(parent)).filter(name => /backup-|failed-|^\.install-|^v0\.1\./u.test(name))).toEqual([]);
      expect(await fs.readdir(path.join(parent, "downloads"))).toEqual([]);
    }
    expect(await fs.readFile(path.join(data, "user.gguf"), "utf8")).toBe("model");
    expect(await fs.readFile(path.join(unknown, "keep.txt"), "utf8")).toBe("unknown");
  });
  it("does not replace an existing install when the small community asset fails verification", async () => {
    const { root, runtime } = await fixture();
    expect((await installStrataRuntime(createDefaultSettings(), runtime)).ok).toBe(true);
    await fs.writeFile(path.join(root, "keep.txt"), "old runtime");
    vi.mocked(vectorTools.verifyStrataControlVector).mockRejectedValueOnce(new Error("community SHA-256 mismatch"));
    const failed = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(failed.ok).toBe(false); expect(failed.message).toContain("SHA-256");
    expect(await fs.readFile(path.join(root, "keep.txt"), "utf8")).toBe("old runtime");
    expect(await strataManagedReceipt(root)).toBe(true);
  });
  it("keeps a failed transfer in an asset-keyed cache for the next install and retains the previous software", async () => {
    const { root, runtime } = await fixture();
    expect((await installStrataRuntime(createDefaultSettings(), runtime)).ok).toBe(true);
    await fs.writeFile(path.join(root, "keep.txt"), "old software");
    await fs.unlink(path.join(root, "engine", "strata.exe"));
    const archive = runtime.download.mock.calls[0][1];
    runtime.download.mockImplementation(async (_url, destination) => { expect(destination).toBe(archive); await fs.writeFile(destination, "partial transfer"); throw new Error("curl 56: receiving failed"); });
    const failed = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(failed).toMatchObject({ ok: false, message: expect.stringContaining("curl 56") });
    expect(await fs.readFile(path.join(root, "keep.txt"), "utf8")).toBe("old software");
    expect(await fs.readFile(archive, "utf8")).toBe("partial transfer");
    runtime.download.mockImplementation(async (url, destination) => { if (url === STRATA_ENGINE_URL) { expect(destination).toBe(archive); expect(await fs.readFile(destination, "utf8")).toBe("partial transfer"); } else await fs.writeFile(destination, url === STRATA_DSV41_URL || url === STRATA_QWEN4_ENGINE.url ? "fixture" : "vector fixture"); });
    expect((await installStrataRuntime(createDefaultSettings(), runtime)).ok).toBe(true);
  });
  it("keeps a recognized older managed install usable until the recommended update completes", async () => {
    const { folder } = await fixture(); vi.stubEnv("LOCALAPPDATA", folder);
    const old = STRATA_RELEASES[1], current = STRATA_RELEASES[0];
    const oldRoot = managedStrataDirectory(old), newRoot = managedStrataDirectory();
    const write = async (root: string, release: typeof STRATA_RELEASES[number], complete: boolean) => {
      await fs.mkdir(path.join(root, ".venv/Scripts"), { recursive: true });
      await fs.writeFile(path.join(root, ".venv/Scripts/python.exe"), "fixture");
      await fs.writeFile(path.join(root, "lvs-strata-install.json"), JSON.stringify({ owner: "local-video-studio", ...release, ...(complete ? { installedAt: "fixture" } : {}) }));
    };
    await write(oldRoot, old, true);
    expect(resolvedStrataDirectory(createDefaultSettings())).toBe(oldRoot);
    expect(strataInstalledRelease(oldRoot)?.version).toBe(old.version);
    expect(await canUninstallStrata(createDefaultSettings())).toBe(true);
    await write(newRoot, current, false);
    expect(resolvedStrataDirectory(createDefaultSettings())).toBe(oldRoot);
    await write(newRoot, current, true);
    expect(resolvedStrataDirectory(createDefaultSettings())).toBe(newRoot);
    expect(await strataManagedReceipt(oldRoot)).toBe(true);
    expect(resolvedStrataDirectory({ strataInstallDirectory: oldRoot })).toBe(newRoot);
  });
  it("retries a transient Windows backup lock without losing the managed installation", async () => {
    const { root, runtime } = await fixture();
    const installed = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(installed.ok, installed.log).toBe(true);
    await fs.writeFile(path.join(root, "keep.txt"), "old runtime");
    const rename = fs.rename.bind(fs);
    let blocked = false;
    const spy = vi.spyOn(fs, "rename").mockImplementation(async (source, target) => {
      if (source === root && String(target).includes(".backup-") && !blocked) {
        blocked = true;
        throw Object.assign(new Error("transient Windows lock"), { code: "EPERM" });
      }
      return rename(source, target);
    });
    const result = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(result.ok, result.log).toBe(true);
    const backup = spy.mock.calls.find(([source, target]) => source === root && String(target).includes(".backup-"))![1];
    await expect(fs.stat(String(backup))).rejects.toMatchObject({ code: "ENOENT" });
    expect(await strataManagedReceipt(root)).toBe(true);
  });
  it("does not invent a backup or attempt restoration when backing up never succeeded", async () => {
    const { root, runtime } = await fixture();
    const installed = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(installed.ok, installed.log).toBe(true);
    await fs.writeFile(path.join(root, "keep.txt"), "old runtime");
    const rename = fs.rename.bind(fs);
    const spy = vi.spyOn(fs, "rename").mockImplementation(async (source, target) => {
      if (source === root && String(target).includes(".backup-")) {
        throw Object.assign(new Error("backup failed"), { code: "EIO" });
      }
      return rename(source, target);
    });
    const result = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(result).toMatchObject({ ok: false, message: "backup failed" });
    expect(result.log).not.toContain("恢复失败");
    expect(spy.mock.calls.some(([source]) => String(source).includes(".backup-"))).toBe(false);
    expect(await fs.readFile(path.join(root, "keep.txt"), "utf8")).toBe("old runtime");
    expect(await strataManagedReceipt(root)).toBe(true);
  });
  it("cancels pip and restores the previous installation before freeing the installation slot", async () => {
    const { root, runtime } = await fixture();
    const installed = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(installed.ok, installed.log).toBe(true);
    await fs.writeFile(path.join(root, "keep.txt"), "old runtime");
    const original = runtime.run.getMockImplementation()!;
    let started!: () => void;
    const ready = new Promise<void>((done) => { started = done; });
    runtime.run.mockImplementation(async (exe, args, options) => {
      if (args.includes("pip")) {
        const signal = installationSignal()!; started();
        await new Promise<void>((_done, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
      }
      return original(exe, args, options);
    });
    const registry = new InstallationCancellation();
    const pending = registry.run("python-runtime:strata", () => installStrataRuntime(createDefaultSettings(), runtime));
    await ready;
    expect((await registry.cancel("python-runtime:strata")).cancelled).toBe(true);
    expect(await pending).toMatchObject({ ok: false, cancelled: true });
    expect(await fs.readFile(path.join(root, "keep.txt"), "utf8")).toBe("old runtime");
    expect(await strataManagedReceipt(root)).toBe(true);
  });
  it("releases the install lock after an invalid proxy/environment and permits retry", async () => {
    const { runtime } = await fixture();
    const invalid = await installStrataRuntime(createDefaultSettings(), { ...runtime, environment: () => { throw new Error("invalid proxy"); } });
    expect(invalid).toMatchObject({ ok: false, message: "invalid proxy" });
    expect((await installStrataRuntime(createDefaultSettings(), runtime)).ok).toBe(true);
  });
  it("installs pinned software only, into its own venv, and retains old installation on reinstall", async () => {
    const { root, runtime } = await fixture();
    const first = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(first.ok, first.log).toBe(true);
    expect(await hasDeepSeekEngine(root)).toBe(true);
    expect(runtime.download.mock.calls.some(([url]) => url === STRATA_DSV41_URL)).toBe(true);
    expect(await strataManagedReceipt(root)).toBe(true);
    expect(runtime.download).toHaveBeenCalledWith(STRATA_ENGINE_URL, expect.any(String), expect.any(Object), expect.any(Function), expect.any(Function));
    expect(runtime.download).toHaveBeenCalledWith(STRATA_COMMUNITY_VECTOR.source, expect.stringContaining("sergqwer-8-33.gguf"), expect.any(Object), undefined, expect.any(Function), STRATA_COMMUNITY_VECTOR.bytes);
    expect(await fs.readFile(path.join(root, "data/lvs-control-vectors/NOTICE.txt"), "utf8")).toContain(STRATA_COMMUNITY_VECTOR.revision);
    const commands = runtime.run.mock.calls.map(([exe, args]) => `${exe} ${args.join(" ")}`).join("\n");
    expect(commands).toContain(`fetch --depth=1 origin ${STRATA_REVISION}`);
    expect(commands).toContain(`fetch --depth=1 --filter=blob:none origin ${STRATA_DSV41_SOURCE_REVISION}`);
    expect(await fs.readFile(path.join(root, STRATA_DSV41_SOURCE_DIRECTORY, "serve/ds_pictures.py"), "utf8")).toContain("compatibility source fixture");
    expect(commands).toContain(".venv");
    expect(commands).not.toContain("nvidia-cublas");
    expect(commands).not.toContain("nvidia-cuda-runtime");
    expect(commands).toContain("verify(read_manifest(Path(sys.argv[1])),full=True)");
    expect(runtime.download.mock.calls[0][1]).toMatch(/engine\.tar\.gz$/u);
    expect(commands).toContain(`fetch --depth=1 --filter=blob:none origin ${STRATA_LLAMA_REVISION}`);
    expect(commands).toContain("sparse-checkout set gguf-py");
    expect(commands).not.toMatch(/setup\.py|--serve|START-HERE|huggingface|8080/);
    const second = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(second.ok, second.log).toBe(true);
    expect(second.log).toContain("已清理旧软件");
  });
  it("uses the new source's vendored GGUF parser without fetching another llama.cpp checkout", async () => {
    const { runtime } = await fixture();
    const original = runtime.run.getMockImplementation()!;
    runtime.run.mockImplementation(async (exe, args, options) => {
      const result = await original(exe, args, options);
      if (args.includes("checkout") && path.basename(options.cwd!).startsWith(".install-")) {
        const parser = path.join(options.cwd!, "engine/third_party/strata-gguf-py/gguf/__init__.py");
        await fs.mkdir(path.dirname(parser), { recursive: true }); await fs.writeFile(parser, "vendored parser");
      }
      return result;
    });
    const result = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(result.ok, result.log).toBe(true);
    expect(runtime.run.mock.calls.some(([, args]) => args.includes(STRATA_LLAMA_REVISION))).toBe(false);
  });
  it("reports ordered installation stages and real download counters separately from logs", async () => {
    const { runtime } = await fixture();
    const events: import("../src/types").StrataInstallProgress[] = [];
    const originalDownload = runtime.download.getMockImplementation()!;
    const download = async (url: string, destination: string, _settings: import("../src/types").Settings, report?: (bytes: number) => void) => {
      const bytes = url === STRATA_DSV41_URL ? STRATA_DSV41_BYTES : url === STRATA_QWEN4_ENGINE.url ? STRATA_QWEN4_ENGINE.bytes : STRATA_ENGINE_BYTES;
      report?.(Math.floor(bytes / 2));
      await originalDownload(url, destination);
      report?.(bytes);
    };
    const result = await installStrataRuntime(createDefaultSettings(), { ...runtime, download }, (_message, progress) => { if (progress) events.push(progress); });
    expect(result.ok).toBe(true);
    expect(events.map(event => event.stage)).toEqual(["prepare", "source", "download", "download", "download", "verify", "extract", "assets", "python", "packages", "check", "download", "download", "download", "download", "download", "download", "complete"]);
    expect(events.filter(event => event.stage === "download").map(event => event.percent)).toEqual([0, Math.floor(Math.floor(STRATA_ENGINE_BYTES / 2) * 100 / STRATA_ENGINE_BYTES), 100, 0, Math.floor(Math.floor(STRATA_DSV41_BYTES / 2) * 100 / STRATA_DSV41_BYTES), 100, 0, 42, 100]);
    expect(events.find(event => event.stage === "packages")?.percent).toBeUndefined();
  });
  it("rejects custom directories and unowned targets without touching files", async () => {
    const { root, runtime } = await fixture();
    expect((await installStrataRuntime({ ...createDefaultSettings(), strataInstallDirectory: "C:\\user-source" }, runtime)).ok).toBe(false);
    await fs.mkdir(root); await fs.writeFile(path.join(root, "user.txt"), "keep");
    expect((await installStrataRuntime(createDefaultSettings(), runtime)).ok).toBe(false);
    expect(await fs.readFile(path.join(root, "user.txt"), "utf8")).toBe("keep");
    expect(runtime.run).not.toHaveBeenCalled();
  });
  it("rejects a corrupt archive before running any downloaded code", async () => {
    const { root, runtime } = await fixture();
    runtime.verifyArchive = vi.fn(verifyStrataEngineArchive);
    const result = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(result.ok).toBe(false); expect(result.message).toContain("SHA-256");
    expect(result.log).toContain("已清理");
    expect(await strataManagedReceipt(root)).toBe(false);
    expect(runtime.run.mock.calls.some(([, args]) => args.includes("pip"))).toBe(false);
    const cache = path.dirname(runtime.download.mock.calls[0][1]);
    expect((await fs.readdir(cache)).some(name => name.startsWith("engine.zip.invalid-"))).toBe(false);
    await expect(fs.stat(runtime.download.mock.calls[0][1])).rejects.toMatchObject({ code: "ENOENT" });
  });
  it("restores a prior managed installation after isolated pip fails, retaining diagnostic logs", async () => {
    const { root, runtime } = await fixture();
    expect((await installStrataRuntime(createDefaultSettings(), runtime)).ok).toBe(true);
    await fs.writeFile(path.join(root, "keep.txt"), "old runtime");
    const original = runtime.run.getMockImplementation()!;
    runtime.run.mockImplementation(async (exe, args, options) => { if (args.includes("pip")) throw new Error("network unavailable"); return original(exe, args, options); });
    const result = await installStrataRuntime(createDefaultSettings(), runtime);
    expect(result.ok).toBe(false); expect(result.log).toContain("network unavailable");
    expect(await fs.readFile(path.join(root, "keep.txt"), "utf8")).toBe("old runtime");
    expect(await strataManagedReceipt(root)).toBe(true);
  });
});
