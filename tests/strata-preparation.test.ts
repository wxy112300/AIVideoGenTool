import path from "node:path";
import { STRATA_SOURCE_FILES, STRATA_ENGINE_FILES, STRATA_VERSION } from "../src/core/catalog/dependencies/strata";
import { describe, expect, it, vi } from "vitest";
import { createDefaultSettings } from "../src/core/defaults";
import { normalizeStrataSettings, strataModelRoot, strataModelSoftwareReady, strataProfileModelRoot, strataPreparationMatchesSettings, strataPreparationProfiles, validStrataPort } from "../src/core/strata-preparation";
import { STRATA_Q4_MODEL_ID, STRATA_Q4_MODEL } from "../src/core/catalog/models/strata";
import { scanStrataPreparation } from "../electron/services/strata-preparation";
import { evaluateModelProfiles } from "../electron/services/environment";
import { renderStrataPreparationPanel } from "../src/renderer/pages/settings/strata-preparation";
import { renderSettingsInstallGuideDialog } from "../src/renderer/pages/settings/fragments";
import { settingsText } from "../src/renderer/pages/settings/copy";
import { STRATA_MODEL_REVISION } from "../src/core/catalog/dependencies/strata";
import { STRATA_QWEN4_MODEL_ID } from "../src/core/catalog/models/strata-qwen4";
import { normalizeStrataQwen4ReasoningEffort, strataReasoningEffortForModel } from "../src/core/strata-reasoning";
import { strataUncensoredMode, strataVectorForMode } from "../src/core/strata-uncensored";
import { buildStrataRuntimeConfig } from "../electron/services/strata-model-preparation";

describe("Strata file preparation", () => {
  it("requires both Qwen4 shards in one library and the Qwen4 projector", async () => {
    const libraries = ["qwen4-library-one", "qwen4-library-two"].map(dir => path.resolve(dir));
    const settings = { ...createDefaultSettings(), modelDirectory: libraries[0], modelDirectories: libraries, strataInstallDirectory: path.resolve("qwen4-fixture-uninstalled") };
    const roots = libraries.map(dir => path.join(dir, "LLM", "Qwen4-35B-A3B-GGUF"));
    const profile = strataPreparationProfiles().find(profile => profile.id === STRATA_QWEN4_MODEL_ID)!;
    const [trunk, ple, vision, dflash2, mtp] = profile.components;
    const files = new Map([trunk, ple, vision].map((component, i) => [path.join(roots[i === 1 ? 1 : 0], component.expected), component.installGuide.bytes!]));
    let dflashHeader = "GGUF";
    const scan = async () => scanStrataPreparation(settings, async filename => files.has(filename)
      ? { size: files.get(filename)!, header: filename.endsWith(".pack") ? dflashHeader : "GGUF" } : null);
    const qwen4 = async () => (await scan()).profiles.find(profile => profile.id === STRATA_QWEN4_MODEL_ID)!;
    expect((await qwen4()).available).toBe(false);
    files.set(path.join(roots[0], ple.expected), ple.installGuide.bytes!);
    expect(await qwen4()).toMatchObject({ available: true, runtimeReady: false, runtimeVerified: false });
    expect((await qwen4()).components.slice(3)).toMatchObject([{ optional: true, found: false }, { optional: true, found: false }]);
    files.set(path.join(roots[1], dflash2.expected), dflash2.installGuide.bytes!);
    files.set(path.join(roots[1], mtp.expected), mtp.installGuide.bytes!);
    expect((await qwen4()).components.slice(3).map(component => component.found)).toEqual([false, true]);
    dflashHeader = "DF2P";
    expect((await qwen4()).components.slice(3).map(component => component.found)).toEqual([true, true]);
    files.delete(path.join(roots[0], ple.expected));
    for (const shard of [trunk, ple]) files.set(path.join(roots[0], path.basename(shard.expected)), shard.installGuide.bytes!);
    expect((await qwen4()).components[0].matches).toEqual([path.join(roots[0], path.basename(trunk.expected))]);
    files.delete(path.join(roots[0], vision.expected));
    expect((await qwen4()).available).toBe(false);
    const { status } = await scan();
    expect(status.qwen4EnginePresent).toBe(false);
    const installed = { ...status, managedInstalled: true, sourcePresent: true, qwen4EnginePresent: true };
    expect(strataModelSoftwareReady(STRATA_QWEN4_MODEL_ID, installed)).toBe(true);
    expect(strataModelSoftwareReady(STRATA_QWEN4_MODEL_ID, installed, true)).toBe(false);
  });

  it("uses the upstream Qwen4 GGUF route, native effort levels and its own vector", () => {
    const modelId = STRATA_QWEN4_MODEL_ID;
    const pack = path.resolve("qwen4-pack"), install = path.resolve("strata-install");
    const config = buildStrataRuntimeConfig({ installDirectory: install, packDirectory: pack, shards: ["main.gguf", "ple.gguf"], pleShard: "ple.gguf",
      projector: "mmproj-BF16.gguf", modelId, port: 43127, policy: { maxContext: 32768, kv: "k8v4", visionTokens: 1024, visionGpu: true, vramReserveMiB: 1024 } });
    expect(config).toMatchObject({ exe: path.join(install, "engine-qwen4", "strata.exe"), arch: "qwen4exp_q4_lite", drafting: "off",
      vision: { gpu: false, model: path.join(pack, "trunk40.gguf") } });
    expect(config.args.slice(0, 8)).toEqual(["--pack", pack, "--native", path.join(pack, "trunk40.gguf"), "--native-dense-gguf", path.join(pack, "trunk40.gguf"), "--ple-gguf", "ple.gguf"]);
    expect((["low", "high", "xhigh"] as const).map(effort => strataReasoningEffortForModel(modelId, effort))).toEqual(["low", "high", "xhigh"]);
    const settings = { strataUncensoredMode: "community", promptModelId: modelId };
    expect(strataUncensoredMode(settings)).toBe("off");
    expect(strataUncensoredMode({ ...settings, strataQwen4Community: true })).toBe("community");
    expect(strataVectorForMode("community", modelId).sha256).not.toBe(strataVectorForMode("community").sha256);
  });
  it("requires all four pinned Q4 shards and reuses shared accessories without recursive scans", async () => {
    const settings = { ...createDefaultSettings(), modelDirectory: path.resolve("q4-shared-models") };
    const base = strataModelRoot(settings), q4Root = strataProfileModelRoot(base, STRATA_Q4_MODEL_ID);
    expect(q4Root).toBe(path.join(settings.modelDirectory, "LLM", "Qwen3.8-Flash-Next-GGUF"));
    const q4 = strataPreparationProfiles().find(profile => profile.id === STRATA_Q4_MODEL_ID)!;
    const files = new Map(q4.components.map((component, index) => [path.join(index < 4 ? q4Root : base, component.expected), component.installGuide.bytes!]));
    const inspect = vi.fn(async (filename: string) => files.has(filename) ? { header: "GGUF", size: files.get(filename)! } : null);
    const scan = await scanStrataPreparation(settings, inspect);
    expect(scan.profiles.find(profile => profile.id === STRATA_Q4_MODEL_ID)).toMatchObject({ available: true, runtimeVerified: false });
    const standalone = await scanStrataPreparation({ ...settings, modelDirectory: "", strataModelDirectory: q4Root }, inspect);
    expect(standalone.profiles.find(profile => profile.id === STRATA_Q4_MODEL_ID)?.available).toBe(true);
    expect(q4.components.slice(0, 4).reduce((sum, component) => sum + component.installGuide.bytes!, 0)).toBe(111334654784);
    expect(q4.components.slice(0, 4).every(component => component.installGuide.revision === STRATA_Q4_MODEL.revision)).toBe(true);
    files.delete(path.join(q4Root, q4.components[3].expected));
    expect((await scanStrataPreparation(settings, inspect)).profiles.find(profile => profile.id === STRATA_Q4_MODEL_ID)?.available).toBe(false);
    expect(inspect.mock.calls.every(([filename]) => !filename.includes("strata-agent"))).toBe(true);
  });
  it("uses the node version row, keeps actual/recommended/latest separate and updates an older install", () => {
    const settings = createDefaultSettings();
    const status = { configuredInstallDirectory: "", configuredModelDirectory: "", configuredComfyInstallDirectory: "",
      installDirectory: "managed-old", modelDirectory: "models", files: [], sourcePresent: true, enginePresent: true,
      managedInstalled: true, managedUninstallable: true, installedVersion: "0.1.41", latestVersion: "0.1.45", scannedAt: "fixture" };
    const markup = renderStrataPreparationPanel(settings, status, value => value);
    expect(markup).toContain('class="node-version-line"');
    expect(markup).toContain('本机</span><strong class="node-version-value behind">v0.1.41');
    expect(markup).toContain(`推荐</span><strong class="node-version-value">v${STRATA_VERSION}`);
    expect(markup).toContain('最新</span><strong class="node-version-value newer">v0.1.45');
    expect(markup).toContain('id="install-strata" data-node-operation="update" aria-busy="false" >更新</button>');
    expect(markup).not.toContain('class="model-badge"');
    const offline = renderStrataPreparationPanel(settings, { ...status, latestVersion: "" }, value => value);
    expect(offline).toContain('最新</span><strong class="node-version-value">');
    expect(offline).not.toContain('最新</span><strong class="node-version-value">v');
    const missingEngine = renderStrataPreparationPanel(settings, { ...status, installedVersion: STRATA_VERSION, deepSeekEnginePresent: false }, value => value);
    expect(settings.promptModelId).not.toContain("strata");
    expect(missingEngine).toContain('data-node-operation="update"');
    const missingQwen4Vector = renderStrataPreparationPanel(settings, { ...status, installedVersion: STRATA_VERSION, qwen4EnginePresent: true, qwen4CommunityVectorPresent: false }, value => value);
    expect(missingQwen4Vector).toContain('data-node-operation="update"');
  });
  it("retains the installed software version across model/Comfy changes while invalidating model evidence", () => {
    const settings = createDefaultSettings();
    const status = { configuredInstallDirectory: "", configuredModelDirectory: "", configuredComfyInstallDirectory: "",
      installDirectory: "managed-strata", modelDirectory: "models", files: [], sourcePresent: true, enginePresent: true,
      managedInstalled: true, managedUninstallable: true, installedVersion: STRATA_VERSION, scannedAt: "fixture" };
    for (const changed of [{ ...settings, modelDirectory: "D:\\other-models" }, { ...settings, comfyInstallDirectory: "D:\\other-comfy" }]) {
      expect(strataPreparationMatchesSettings(changed, status)).toBe(false);
      const markup = renderStrataPreparationPanel(changed, status, value => value);
      expect(markup).toContain(`本机</span><strong class="node-version-value">v${STRATA_VERSION}`);
      expect(markup).not.toContain("尚未扫描此目录");
      expect(markup).toContain('data-node-operation="reinstall"');
      expect(markup).toContain('data-uninstall-strata');
    }
    const otherInstall = renderStrataPreparationPanel({ ...settings, strataInstallDirectory: "D:\\other-strata" }, status, value => value);
    expect(otherInstall).toContain("尚未扫描此目录");
    expect(otherInstall).toContain('data-node-operation="install"');
    expect(otherInstall).not.toContain('data-uninstall-strata');
  });
  it("keeps missing MTP optional, shares one pinned manual download across quants and gives its model folder", async () => {
    const settings = { ...createDefaultSettings(), modelDirectory: path.resolve("shared-models") };
    const profiles = strataPreparationProfiles();
    const base = new Map(profiles.flatMap((profile) => profile.components.filter((component) => !component.optional)
      .map((component) => [path.join(strataModelRoot(settings), component.expected), component.installGuide.bytes!] as const)));
    const scan = await scanStrataPreparation(settings, async (filename) => base.has(filename) ? { size: base.get(filename)!, header: "GGUF" } : null);
    expect(scan.profiles.filter(profile => profile.id.startsWith("strata/qwen3.8-")).every((profile) => profile.available && profile.components.filter(component => component.optional).every(component => !component.found))).toBe(true);
    const guide = scan.profiles[0].components[3].installGuide;
    expect(guide).toEqual(scan.profiles[1].components[3].installGuide);
    expect(guide).toMatchObject({ bytes: 889017216, targetSubdirectory: "mtp", recommendedFilename: "mtp-q2_0.gguf" });
    expect(guide.downloadUrl).toContain("/eec4e10a2c29b440a2ae85591fa11569ce752963/mtp-q2_0.gguf");
    expect(guide.downloadUrl).not.toContain("/strata/mtp-q2_0.gguf");
    expect(settingsText("zh-CN", "model.component.optional")).not.toContain("Lightning");
  });
  it("shares the ComfyUI model root without letting a legacy Strata setting override it", () => {
    const settings = { strataModelDirectory: "D:\\existing", modelDirectory: "D:\\ComfyUI\\models\\" };
    expect(strataModelRoot(settings)).toBe("D:\\ComfyUI\\models\\LLM\\Qwen3.8-Flash-Next-GSQ-RCO-GGUF");
    expect(strataModelRoot(settings, "E:\\selected-models")).toBe("E:\\selected-models\\LLM\\Qwen3.8-Flash-Next-GSQ-RCO-GGUF");
    expect(strataModelRoot({ ...settings, modelDirectory: "" })).toBe("D:\\existing");
    expect(strataModelRoot({ strataModelDirectory: "", modelDirectory: "/fixture/models/" })).toBe("/fixture/models/LLM/Qwen3.8-Flash-Next-GSQ-RCO-GGUF");
  });
  it("checks software but does not guess a model root without configured or discovered paths", async () => {
    const inspect = vi.fn(async () => null);
    const settings = { ...createDefaultSettings(), strataInstallDirectory: path.resolve("fixture-uninstalled-strata") };
    const scan = await scanStrataPreparation(settings, inspect);
    expect(inspect).toHaveBeenCalledTimes(STRATA_SOURCE_FILES.length + STRATA_ENGINE_FILES.length);
    expect(scan.status.installDirectory).toContain("strata");
    expect(scan.status.modelDirectory).toBe("");
    expect(strataPreparationMatchesSettings(settings, scan.status)).toBe(true);
    expect(strataPreparationMatchesSettings({ ...createDefaultSettings(), strataInstallDirectory: "D:\\different" }, scan.status)).toBe(false);
    expect(scan.status).toMatchObject({ sourcePresent: false, enginePresent: false });
    expect(scan.profiles.every((profile) => !profile.available && profile.integrated)).toBe(true);
  });

  it.each([false, true])("recognizes automatic or legacy downloads independently of ComfyUI without claiming inference (legacy=%s)", async (legacy) => {
    const settings = { ...createDefaultSettings(), modelDirectory: legacy ? "" : path.resolve("fixture-comfy-models"), strataInstallDirectory: path.resolve("fixture-strata"), strataModelDirectory: legacy ? path.resolve("fixture-models") : "" };
    const modelRoot = strataModelRoot(settings);
    const assets = new Map(strataPreparationProfiles().flatMap((profile) => profile.components.map((component) =>
      [path.join(profile.id === STRATA_QWEN4_MODEL_ID ? strataProfileModelRoot(modelRoot, profile.id) : modelRoot, component.expected), component.installGuide.bytes!] as const)));
    const inspect = vi.fn(async (filename: string) => ({ size: assets.get(filename) ?? 10, header: "GGUF" }));
    const scan = await scanStrataPreparation(settings, inspect);
    expect(scan.status).toMatchObject({ sourcePresent: true, enginePresent: true });
    expect(scan.profiles.filter(profile => !profile.id.includes("deepseek")).every((profile) => profile.available && profile.integrated && !profile.runtimeReady && !profile.runtimeVerified)).toBe(true);
    expect(new Set(inspect.mock.calls.map(([filename]) => filename)).size).toBe(inspect.mock.calls.length); // Shared paths are never inspected twice.
    expect(scan.profiles[0].components[0].matches[0]).toContain(modelRoot);
  });

  it("uses the selected ComfyUI's discovered models rather than its Strata install or legacy download root", async () => {
    const settings = { ...createDefaultSettings(), comfyInstallDirectory: path.resolve("selected-comfy"), strataInstallDirectory: path.resolve("separate-strata"), strataModelDirectory: path.resolve("legacy-downloads") };
    const inspect = vi.fn(async () => null);
    const modelDirectory = path.resolve("selected-comfy", "models");
    const scan = await scanStrataPreparation(settings, inspect, modelDirectory);
    expect(scan.status.modelDirectory).toBe(path.join(modelDirectory, "LLM", "Qwen3.8-Flash-Next-GSQ-RCO-GGUF"));
    expect(inspect.mock.calls.flat().some((filename) => filename.includes("legacy-downloads"))).toBe(false);
    expect(strataPreparationMatchesSettings(settings, scan.status)).toBe(true);
    expect(strataPreparationMatchesSettings({ ...settings, modelDirectory: path.resolve("new-models") }, scan.status)).toBe(false);
    expect(strataPreparationMatchesSettings({ ...settings, comfyInstallDirectory: path.resolve("another-comfy") }, scan.status)).toBe(false);
    expect(inspect).toHaveBeenCalledTimes(STRATA_SOURCE_FILES.length + STRATA_ENGINE_FILES.length + 41); // Bounded model paths, never recursion.
  });

  it.each(["old-only", "both", "invalid-new"])("reads old shared files in place but keeps the download root model-named (%s)", async (layout) => {
    const settings = { ...createDefaultSettings(), modelDirectory: path.resolve("shared-models"), strataModelDirectory: path.resolve("unselected-legacy-root") };
    const canonical = strataModelRoot(settings), legacy = path.join(settings.modelDirectory, "LLM", "strata");
    const assets = new Map(strataPreparationProfiles().flatMap((profile) => profile.components.map((component) => [component.expected, component.installGuide.bytes!] as const)));
    const inspect = vi.fn(async (filename: string) => {
      for (const [relative, bytes] of assets) {
        if (filename === path.join(legacy, relative)) return { size: bytes, header: "GGUF" };
        if (filename === path.join(canonical, relative) && layout !== "old-only") return { size: layout === "both" ? bytes : 12, header: "GGUF" };
      }
      return null;
    });
    const scan = await scanStrataPreparation(settings, inspect);
    expect(scan.status.modelDirectory).toBe(canonical);
    expect(scan.profiles.filter(profile => profile.id.startsWith("strata/qwen3.8-")).every((profile) => profile.available && !profile.runtimeReady)).toBe(true);
    const expectedRoot = layout === "both" ? canonical : legacy;
    for (const component of scan.profiles.filter(profile => profile.id.startsWith("strata/qwen3.8-")).flatMap((profile) => profile.components)) {
      expect(component.matches).toEqual([path.join(expectedRoot, component.expected)]);
    }
    expect(inspect.mock.calls.filter(([filename]) => filename === path.join(expectedRoot, "mmproj-Qwen3.8-Flash-Next-BF16.gguf"))).toHaveLength(1);
    expect(inspect.mock.calls.some(([filename]) => filename.includes("unselected-legacy-root"))).toBe(false);
  });

  it("does not reuse old files from another shared model root", async () => {
    const settings = { ...createDefaultSettings(), modelDirectory: path.resolve("old-shared") };
    const oldRoot = path.join(settings.modelDirectory, "LLM", "strata");
    const assets = new Map(strataPreparationProfiles().flatMap((profile) => profile.components.map((component) => [path.join(oldRoot, component.expected), component.installGuide.bytes!] as const)));
    const inspect = vi.fn(async (filename: string) => assets.has(filename) ? { size: assets.get(filename)!, header: "GGUF" } : null);
    const scan = await scanStrataPreparation(settings, inspect, path.resolve("selected-new-shared"));
    expect(scan.profiles.every((profile) => !profile.available)).toBe(true);
    expect(inspect.mock.calls.some(([filename]) => filename.startsWith(oldRoot))).toBe(false);
  });

  it.each([{ size: 12, header: "GGUF" }, { size: 47039860096, header: "<htm" }])("rejects truncated or HTML downloads: %j", async (evidence) => {
    const settings = { ...createDefaultSettings(), strataModelDirectory: path.resolve("fixture-models") };
    const scan = await scanStrataPreparation(settings, async () => evidence);
    expect(scan.profiles[0].available).toBe(false);
    expect(scan.profiles[0].components[0].found).toBe(false);
  });

  it("does not treat shared Strata files as a ComfyUI-executed profile", () => {
    const profiles = evaluateModelProfiles(strataPreparationProfiles().flatMap((profile) => profile.components.map((component) => component.expected)));
    expect(profiles.some((profile) => profile.managedBy === "strata")).toBe(false);
  });

  it("pins each model download, preserves original filenames and shares the projector", () => {
    const profiles = strataPreparationProfiles();
    for (const component of profiles.flatMap((profile) => profile.components)) {
      expect(component.installGuide.downloadUrl).toContain(`/resolve/${component.installGuide.revision}/`);
      expect(component.installGuide.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(component.installGuide.bytes).toBeGreaterThan(0);
    }
    expect(profiles[0].components[2].installGuide).toEqual(profiles[1].components[2].installGuide);
    expect(profiles[0].components[0].expected).toMatch(/^IQ3_XXS\//);
  });

  it("defaults to 43127 while preserving an explicitly selected 8080 without choosing a prompt model", () => {
    expect(normalizeStrataSettings({} as ReturnType<typeof createDefaultSettings>)).toEqual({ strataInstallDirectory: "", strataModelDirectory: "", strataPort: 43127, strataUncensored: false, strataUncensoredMode: "off", strataQwen4Community: false, strataQwen4Drafting: "dflash2", strataReasoningEffort: "medium", strataQwen4ReasoningEffort: "high" });
    for (const port of [80, 65536, 43127.5, NaN, "43127"]) expect(validStrataPort(port)).toBe(false);
    expect(validStrataPort(8080)).toBe(true);
    expect(normalizeStrataSettings({ ...createDefaultSettings(), strataPort: 8080 }).strataPort).toBe(8080);
    expect(validStrataPort(43127)).toBe(true);
    expect(createDefaultSettings().promptModelId).not.toContain("strata");
  });

  it("migrates Qwen4 to its previous effective effort and preserves an independent preference", () => {
    expect(["off", "low", "medium", "high"].map(effort => normalizeStrataQwen4ReasoningEffort(undefined, effort)))
      .toEqual(["off", "low", "high", "xhigh"]);
    expect(normalizeStrataSettings({ ...createDefaultSettings(), strataReasoningEffort: "off", strataQwen4ReasoningEffort: "xhigh" }))
      .toMatchObject({ strataReasoningEffort: "off", strataQwen4ReasoningEffort: "xhigh" });
  });

  it("shows the shared model-named subdirectory and keeps an unknown target disabled", () => {
    const component = strataPreparationProfiles()[0].components[0];
    const options = { icon: () => "", escapeHtml: (value: string) => value, t: (key: string) => key, locale: "zh-CN" as const };
    const render = (targetRoot: string) => renderSettingsInstallGuideDialog({ selectedInstallGuide: { profileName: "Strata", component, targetRoot }, configuredModelDirectory: "ComfyUI\\models" }, options);
    expect(render("D:\\ComfyUI\\models\\LLM\\Qwen3.8-Flash-Next-GSQ-RCO-GGUF")).toContain("D:\\ComfyUI\\models\\LLM\\Qwen3.8-Flash-Next-GSQ-RCO-GGUF\\IQ3_XXS");
    expect(render("")).toMatch(/data-install-directory=""[^>]* disabled/u);
    expect(render("")).toContain("模型路径暂不可用");
  });

  it("localizes preparation copy and hides stale runtime evidence after changing the path", () => {
    expect(settingsText("en-US", "strata.note")).not.toMatch(/[一-龥]/u);
    expect(settingsText("zh-TW", "strata.note")).toContain("獨立執行環境");
    const settings = createDefaultSettings();
    const markup = renderStrataPreparationPanel(settings, { installDirectory: "old", modelDirectory: "old", files: [{ relativePath: "setup.py", present: true }], sourcePresent: true, enginePresent: true, scannedAt: "old" }, (value) => value);
    expect(markup).toContain('id="install-strata"');
    expect(markup).toContain("高级设置");
    expect(markup).not.toContain("SHA-256: <code>");
    expect(markup).not.toContain("下载源码 ZIP");
    expect(markup).toContain('value="43127"');
    expect(markup).not.toContain('data-install-node="strata"');
    expect(markup).not.toContain("<code>old</code>");
  });

  it.each(["zh-CN", "en-US", "zh-TW"] as const)("describes the model rather than installation instructions (%s)", (locale) => {
    for (const profile of strataPreparationProfiles(locale)) {
      expect(profile.description).toMatch(/图片理解|圖片理解|image understanding/);
      expect(profile.description.length).toBeLessThan(100);
      expect(profile.description).not.toMatch(/任选|擇一|不必|不要|仅核对|扫描|掃描|Choose|scan|not integrated/);
    }
  });
});
