// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { mountSettingsNodeDependencyController } from "../src/renderer/pages/settings/node-dependency-controller";
import type { RendererContext } from "../src/renderer/contracts";
import { createDefaultState } from "../src/core/defaults";
import { H3_ULTIMATE_UPSCALE_REVISION } from "../src/core/catalog/dependencies/nodes";
import { modelCatalog } from "../src/core/catalog";
import { createTranslator, loadUiLocale } from "../src/core/i18n";
import { imageModelCapabilityFor } from "../src/core/image-workflow";
import type { EnvironmentScanResult, ModelScanProfile } from "../src/types";
import { qwen4DrafterFile, STRATA_QWEN4_DRAFTERS, STRATA_QWEN4_MODEL_ID, type Qwen4DraftingMode } from "../src/core/catalog/models/strata-qwen4";
import { strataPreparationProfiles } from "../src/core/strata-preparation";
import {
  renderSettingsPage,
  type SettingsPageOptions,
  type SettingsPageViewModel
} from "../src/renderer/pages/settings/page";

const state = createDefaultState();
function markupRoot(markup: string): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = markup;
  return root;
}
const translate: SettingsPageOptions["t"] = (key) => key;
const renderOptions = {
  t: translate,
  defaultH3PromptPresets: {},
  h3AutoPromptSeeds: [],
  defaultImagePromptPresets: {},
  h3PromptPresetDescriptions: {},
  imagePromptPresetLabels: {},
  imagePromptPresetDescriptions: {},
  icon: (name: string, className = "") => `<i data-lucide="${name}" class="ui-icon ${className}"></i>`,
  escapeHtml: (value: string) => value,
  formatBytes: () => "0 B",
  formatScanTime: () => "time",
  orderVideoProfiles: (profiles: ModelScanProfile[]) => profiles,
  getImageQualityProfiles: () => [],
  isGemmaPromptModel: () => false,
  isComfyMultimodalPromptModel: () => false,
  isQwenVlPeftPromptModel: () => false,
  videoLoraInfoButton: () => "",
  isImageModelSelectable: () => true,
  imageWorkflowStatus: () => "",
  h3PromptPresetOptions: () => "",
  renderAppLogTerminal: () => ""
} as unknown as SettingsPageOptions;

function viewModel(overrides: Partial<SettingsPageViewModel> = {}): SettingsPageViewModel {
  return {
    settings: state.settings,
    settingsDirty: false,
    settingsSaving: false,
    environmentScan: null,
    comfyConnected: false,
    environmentScanning: false,
    environmentScanError: "",
    settingsTab: "comfyui",
    settingsH3PromptPreset: "official-storyboard",
    settingsImagePromptPreset: "faithful",
    promptStatus: { ready: false, detail: "" },
    promptRuntimeLoaded: false,
    promptRuntimeBusy: false,
    promptRuntimeControlIconName: "play",
    promptRuntimeControlTitle: "Prompt runtime",
    queueRunning: false,
    hasRunningQueueTask: false,
    serviceStarting: null,
    serviceRestarting: null,
    serviceForceStopping: false,
    serviceBusy: false,
    serviceStatusMessage: "",
    comfyUpdating: false,
    comfyUpdateLog: "",
    environmentRepairing: "",
    environmentRepairLogs: {},
    customNodeInstalling: "",
    customNodeInstallQueue: [],
    customNodeInstallBatch: [],
    customNodeInstallPhase: "idle",
    customNodeLogs: {},
    attentionAccelerationInstalling: false,
    attentionAccelerationLog: "",
    llamaCppPythonInstalling: false,
    llamaCppPythonLog: "",
    selectedInstallGuide: null,
    installGuideModelDirectory: "ComfyUI\\models",
    appLogs: null,
    appLogsLoading: false,
    appLogsError: "",
    appCache: null,
    appCacheLoading: false,
    appCacheClearing: false,
    appCacheError: "",
    ...overrides
  };
}

describe("Settings accessibility markup", () => {
  it("uses the current locale for scanned image/upscale defaults and built-in quality options", async () => {
    const ids = ["qwen-image-2-1", "seedvr2-native-int8"] as const;
    const profiles: ModelScanProfile[] = ids.map((id, i) => ({ id, name: "旧中文扫描名称", category: i ? "upscale" : "image", badge: "", description: "", vram: "", available: true, integrated: true, components: [] }));
    const scan = { items: [], modelProfiles: profiles, customNodes: [], issues: [] } as unknown as EnvironmentScanResult;
    for (const uiLocale of ["en-US", "zh-TW"] as const) {
      await loadUiLocale(uiLocale);
      const settings = { ...state.settings, uiLocale, defaultImageModel: ids[0], defaultUpscaleModel: ids[1] };
      const opts = { ...renderOptions, t: createTranslator(uiLocale).t, getImageQualityProfiles: (id: string) => imageModelCapabilityFor(id).qualityProfiles };
      const image = markupRoot(renderSettingsPage(viewModel({ settingsTab: "image", settings, environmentScan: scan }), opts));
      expect(image.querySelector('#default-image-model option')?.textContent).toBe(modelCatalog.localized(ids[0], uiLocale)?.name);
      expect(image.querySelector('#image-quality-profile')?.textContent).not.toContain("官方原生质量");
      expect(image.querySelector('#image-quality-profile')?.textContent).toContain(uiLocale === "en-US" ? "Official" : "官方");
      const upscale = markupRoot(renderSettingsPage(viewModel({ settingsTab: "upscale", settings, environmentScan: scan }), opts));
      expect(upscale.querySelector('#default-upscale-model option')?.textContent).toBe(modelCatalog.localized(ids[1], uiLocale)?.name);
    }
    expect(profiles.map(p => p.name)).toEqual(["旧中文扫描名称", "旧中文扫描名称"]);
  });
  it("refreshes video names from the current locale without rescanning or mutating scan data", () => {
    const id = "minimax_h3_ref2va";
    const profile: ModelScanProfile = { id, name: "旧中文扫描名称", category: "video", badge: "", description: "", vram: "", available: true, integrated: true, components: [] };
    const custom = { ...profile, id: "custom-video", name: "My 自定义 Model" };
    const scan = { items: [], modelProfiles: [profile, custom], customNodes: [], issues: [] } as unknown as EnvironmentScanResult;
    for (const uiLocale of ["en-US", "zh-TW", "zh-CN"] as const) {
      const root = markupRoot(renderSettingsPage(viewModel({ settingsTab: "video", settings: { ...state.settings, uiLocale }, environmentScan: scan }), renderOptions));
      for (const selector of ["#default-video-model", "#default-extension-model"]) {
        expect(root.querySelector(`${selector} option[value="${id}"]`)?.textContent).toBe(modelCatalog.localized(id, uiLocale)?.name);
      }
      expect(root.querySelector('#default-video-model option[value="custom-video"]')?.textContent).toBe(custom.name);
    }
    expect(profile.name).toBe("旧中文扫描名称");
  });
  it("shows detected GPU names and total VRAM, including multiple GPUs, without a model or budget fallback", () => {
    const scan = { items: [], modelProfiles: [], customNodes: [], issues: [], gpus: [
      { index: 0, name: "Detected GPU A", driverVersion: "test", vramTotalBytes: 12 * 1024 ** 3 },
      { index: 1, name: "Detected GPU B", driverVersion: "test", vramTotalBytes: 48 * 1024 ** 3 }
    ] } as unknown as EnvironmentScanResult;
    const options = { ...renderOptions, formatBytes: (bytes: number) => `${bytes / 1024 ** 3} GB` };
    const root = markupRoot(renderSettingsPage(viewModel({ environmentScan: scan, settings: { ...state.settings, vramReserveGb: 1 } }), options));
    const badge = root.querySelector("[data-settings-hardware]")!;
    expect(badge.textContent).toContain("Detected GPU A · 12 GB");
    expect(badge.textContent).toContain("Detected GPU B · 48 GB");
    expect(badge.getAttribute("title")).toBe(badge.textContent);
    expect(badge.textContent).not.toContain("11 GB");
    const waiting = markupRoot(renderSettingsPage(viewModel({ environmentScan: null }), options));
    expect(waiting.querySelector("[data-settings-hardware]")).toBeNull();
    const noGpu = markupRoot(renderSettingsPage(viewModel({ environmentScan: { ...scan, gpus: [] } }), options));
    expect(noGpu.querySelector("[data-settings-hardware]")).toBeNull();
  });
  it("keeps detected tools compact, with path actions and a real ComfyUI picker", () => {
    const environmentScan = {
      scannedAt: "2026-10-25T00:00:00Z", userHome: "C:\\Users\\Test",
      items: [
        { id: "ffmpeg", label: "FFmpeg", ok: true, optional: true, detail: "ffmpeg version 8.0-full_build Copyright lengthy build configuration", path: "D:\\tools\\ffmpeg.exe" },
        { id: "comfyui", label: "ComfyUI", ok: true, detail: "Desktop", path: "D:\\ComfyUI" }
      ], modelProfiles: [], customNodes: [], issues: []
    } as unknown as EnvironmentScanResult;
    const root = markupRoot(renderSettingsPage(viewModel({ settingsTab: "comfyui", environmentScan }), renderOptions));
    const overview = root.querySelector("#settings-environment-section")!;
    expect(overview.querySelector(".environment-summary")?.textContent).not.toContain("C:\\Users\\Test");
    expect(overview.querySelector(".environment-evidence-detail p")?.textContent).toBe("8.0-full_build");
    expect(overview.querySelectorAll("[data-open-node-location]")).toHaveLength(2);
    expect(overview.querySelector("[data-pick-environment-comfy]")).not.toBeNull();
  });
  it("keeps the llama runtime card compact while leaving repair failures visible", () => {
    for (const ready of [true, false]) {
      const environmentScan = { comfyRoot: "fixture", customNodes: [], items: [], modelProfiles: [], issues: [],
        llamaCppPython: { installed: true, ready, packageVersion: "0.4.11+cu130", pythonPath: "fixture/python.exe",
          pythonVersion: "3.12.11", torchVersion: "2.10.0+cu130", cudaVersion: "13.0", detail: ready ? "CUDA ready" : "CUDA backend failed; reinstall to repair",
          probeEvidence: { source: "cache", state: "valid", verifiedAt: "2026-10-25T12:00:00Z" } }
      } as unknown as EnvironmentScanResult;
      const root = markupRoot(renderSettingsPage(viewModel({ settingsTab: "nodes", environmentScan }), renderOptions));
      const card = root.querySelector('[data-settings-runtime="llama"]')!;
      expect(card.querySelector('.component-list,.component-row,.probe-evidence,[data-settings-disclosure]')).toBeNull();
      expect(card.querySelector('.model-availability')?.getAttribute('title')).toContain('fixture/python.exe');
      expect(card.textContent).not.toContain('已使用缓存验证');
      expect(card.querySelector('[role="alert"]')?.textContent ?? "").toBe(ready ? "" : "CUDA backend failed; reinstall to repair");
      expect(card.querySelector('#install-llama-cpp-python')).not.toBeNull();
      expect(card.querySelector('.node-version-item:nth-child(3)')?.textContent).toContain('0.4.11');
      expect(card.querySelector('.node-version-value.behind')).toBeNull();
    }
  });
  it("does not announce installation absence before the first scan completes", () => {
    const pending = markupRoot(renderSettingsPage(viewModel({ environmentScanning: true }), renderOptions));
    const section = pending.querySelector(".settings-installations-card")!;
    expect(section.textContent).not.toContain("settings.system.notFound");
    expect(section.textContent).not.toContain("settings.system.noInstallFoundDescription");
    const completed = markupRoot(renderSettingsPage(viewModel(), renderOptions));
    expect(completed.querySelector(".settings-installations-card")!.textContent).toContain("settings.system.notFound");
  });
  it("keeps every scanned node reachable and distinguishes active consoles, waiting cancellation and completed logs", () => {
    const customNodes = ["h3-motion-context", "comfyui-dlss5", "future-node"].map(id => ({
      id, name: id, purpose: "Purpose", installed: true, loaded: false, runtimeVerified: false,
      repositoryUrl: "https://example.invalid/node", directory: "C:\\nodes", required: false,
      version: "1.0.0", recommendedVersion: "1.1.0", latestVersion: "1.2.0", updateAvailable: true, loadError: ""
    }));
    const environmentScan = { items: [], modelProfiles: [], customNodes, issues: [] } as unknown as EnvironmentScanResult;
    const base = viewModel({ settingsTab: "nodes", environmentScan, customNodeInstalling: "h3-motion-context",
      customNodeInstallQueue: ["comfyui-dlss5"], customNodeInstallBatch: ["h3-motion-context", "comfyui-dlss5"],
      customNodeInstallPhase: "installing", customNodeLogs: { "future-node": "<finished>" } });
    const root = markupRoot(renderSettingsPage(base, renderOptions));
    expect(root.querySelectorAll("[data-settings-node]")).toHaveLength(3);
    expect(root.querySelector('[data-settings-node="h3-motion-context"] .settings-install-console pre')).not.toBeNull();
    expect(root.querySelector('[data-settings-node="comfyui-dlss5"] [data-install-queued]')?.getAttribute("aria-label")).toBe("移出队列");
    expect(root.querySelector('[data-settings-node="future-node"] details')?.hasAttribute("open")).toBe(false);
    expect(root.querySelector('[data-settings-node="future-node"] pre')?.textContent).toBe("<finished>");
    expect(root.querySelector("#cancel-waiting-node-installs")).not.toBeNull();
    expect(root.querySelector('[data-settings-node="future-node"] .behind')?.textContent).toBe("v1.0.0");
    const finished = markupRoot(renderSettingsPage({ ...base, customNodeInstalling: "", customNodeInstallPhase: "idle", customNodeInstallQueue: [] }, renderOptions));
    expect(finished.querySelector(".settings-install-queue")).toBeNull();
    expect(finished.querySelector(".settings-install-console")).toBeNull();
  });

  it("shows one three-way selector, keeps unsupported preference disabled and does not duplicate it on nodes", () => {
    const render = (modelId: string, tab: SettingsPageViewModel["settingsTab"] = "prompt") => renderSettingsPage(viewModel({ settingsTab: tab,
      settings: { ...state.settings, promptModelId: modelId, strataUncensored: true, strataUncensoredMode: "community" } }), renderOptions);
    const supported = render("strata/qwen3.8-flash-next-iq3_xxs");
    expect(supported.match(/id="strata-uncensored"/g)).toHaveLength(1);
    expect(supported).toMatch(/<option value="community" selected>/);
    expect(supported).toContain('<option value="builtin"');
    expect(supported).toContain('<option value="off"');
    expect(supported.match(/<select id="strata-uncensored"[^>]*>/)?.[0]).not.toContain("disabled");
    expect(render("strata/future").match(/<select id="strata-uncensored"[^>]*>/)?.[0]).toContain("disabled");
    expect(render("qwen/qwen3.5-4b")).not.toContain('id="strata-uncensored"');
    expect(render("strata/qwen3.8-flash-next-iq3_xxs", "nodes")).not.toContain('id="strata-uncensored"');
  });
  it("retains the stop/retry button when files become unavailable during Strata occupancy", () => {
    const markup = renderSettingsPage(viewModel({ settingsTab: "prompt", promptRuntimeControlIconName: "square",
      promptRuntimeBusy: true, promptStatus: { ready: false, detail: "missing" } }), renderOptions);
    expect(markup.match(/<button[^>]*id="release-prompt-model"[^>]*>/)?.[0]).not.toContain("disabled");
  });
  it("uses the existing prompt card and selectors for Qwen4 with a separate community mode", () => {
    const promptModelId = "strata/qwen4-35b-a3b-ud-q4_k_xl";
    const settings = { ...state.settings, promptModelId, strataUncensoredMode: "community" as const };
    const render = (strataQwen4Community: boolean) => markupRoot(renderSettingsPage(viewModel({
      settingsTab: "prompt", settings: { ...settings, strataQwen4Community }
    }), renderOptions));
    const missing = render(false);
    const card = missing.querySelector(`[data-settings-model="${promptModelId}"]`)!;
    expect(card.querySelectorAll("[data-install-component]")).toHaveLength(5);
    expect(card.textContent).toContain("DFlash2");
    expect(card.textContent).toContain("MTP");
    expect(missing.querySelector<HTMLOptionElement>(`#prompt-model-id [value="${promptModelId}"]`)?.disabled).toBe(true);
    expect(missing.querySelector<HTMLSelectElement>("#strata-uncensored")?.value).toBe("off");
    const on = render(true).querySelector<HTMLSelectElement>("#strata-uncensored")!;
    expect(Array.from(on.options).map(option => option.value)).toEqual(["off", "community"]);
    expect(on.selectedOptions[0]?.textContent).toContain("cxfcxf");
    const reasoning = Array.from(render(true).querySelectorAll<HTMLButtonElement>("[data-settings-reasoning]"));
    expect(reasoning.map(button => button.dataset.settingsReasoning)).toEqual(["off", "low", "high", "xhigh"]);
    expect(reasoning.find(button => button.getAttribute("aria-pressed") === "true")?.dataset.settingsReasoning).toBe("high");
  });
  it("places one four-level reasoning selector beside uncensored, defaulting to medium only for Strata", () => {
    const settings = { ...state.settings, promptModelId: "strata/qwen3.8-flash-next-iq3_xxs" };
    const render = (selected = settings) => renderSettingsPage(viewModel({ settings: selected, settingsTab: "prompt" }), renderOptions);
    const html = render();
    expect(html.match(/id="strata-reasoning-effort"/g)).toHaveLength(1);
    const options = html.match(/id="strata-reasoning-effort"[^>]*>(.*?)<\/select>/s)![1];
    expect(options.match(/<option /g)).toHaveLength(4);
    expect(options).toContain('value="medium" selected');
    expect(html).toMatch(/settings-grid two">\s*<label>uncensored.*?id="strata-uncensored".*?id="strata-reasoning-effort"/s);
    for (const markup of [html, render({ ...settings, promptModelId: "strata/future" })]) {
      for (const id of ["strata-uncensored", "strata-reasoning-effort"]) {
        expect(markupRoot(markup).querySelector(`#${id}`)?.closest(".settings-grid")).not.toBeNull();
      }
      const root = markupRoot(markup);
      expect(root.querySelectorAll("[data-settings-reasoning]")).toHaveLength(4);
      expect(root.querySelector<HTMLSelectElement>("#strata-reasoning-effort")?.hidden).toBe(true);
    }
    expect(render({ ...settings, promptModelId: "qwen/qwen3.5-4b" })).not.toContain('id="strata-reasoning-effort"');
  });
  it("offers Strata downloads and unavailable opt-in models before scanning, with no extra root field", () => {
    const nodes = renderSettingsPage(viewModel({ settingsTab: "nodes" }), renderOptions);
    expect(nodes).toContain('data-strata-preparation="runtime"');
    expect(nodes).toContain('id="strata-port"');
    expect(nodes).toContain('class="primary button-with-icon node-action-main" id="install-strata"');
    expect(markupRoot(nodes).querySelector('[data-strata-preparation="runtime"] .node-action-menu')).toBeNull();
    expect(nodes).not.toContain('data-open-node-location=');
    expect(nodes).not.toContain('data-install-custom-node="strata"');
    const prompt = renderSettingsPage(viewModel({ settingsTab: "prompt" }), renderOptions);
    expect(prompt).not.toContain('data-strata-preparation="models"');
    expect(prompt).not.toContain('id="strata-model-directory"');
    expect(prompt).toContain("图片理解");
    expect(prompt).not.toMatch(/量化任选一种|下载后扫描/);
    expect(prompt).toContain('data-install-profile="strata/qwen3.8-flash-next-iq3_xxs"');
    expect(prompt.indexOf('data-install-profile="strata/qwen3.8-flash-next-iq3_xxs"')).toBeLessThan(prompt.indexOf('data-install-profile="strata/qwen3.8-flash-next-iq2_xs"'));
    expect(prompt).toMatch(/<option[^>]*value="strata\/qwen3.8-flash-next-iq3_xxs"[^>]*disabled/);
    expect(prompt).toContain(`value="${state.settings.promptModelId}" selected`);
  });
  it("enables the existing Strata model selector only when scanned files match the selected roots", () => {
    const settings = { ...state.settings, promptModelId: "strata/qwen3.8-flash-next-iq3_xxs", modelDirectory: "shared" };
    const profile = { id: settings.promptModelId, name: "Strata", category: "prompt", managedBy: "strata", badge: "", description: "", vram: "",
      available: true, integrated: true, components: [] } as ModelScanProfile;
    const scan = { modelProfiles: [profile], customNodes: [], gpus: [], items: [], issues: [], comfyCompatibility: {},
      strataPreparation: { configuredInstallDirectory: settings.strataInstallDirectory, configuredModelDirectory: settings.modelDirectory,
        configuredComfyInstallDirectory: settings.comfyInstallDirectory, managedInstalled: true } } as unknown as EnvironmentScanResult;
    const markup = renderSettingsPage(viewModel({ settingsTab: "prompt", settings, environmentScan: scan }), renderOptions);
    expect(markup.match(/<option[^>]*value="strata\/qwen3.8-flash-next-iq3_xxs"[^>]*>/)?.[0]).not.toContain("disabled");
    const changed = renderSettingsPage(viewModel({ settingsTab: "prompt", settings: { ...settings, modelDirectory: "other" }, environmentScan: scan }), renderOptions);
    expect(changed.match(/<option[^>]*value="strata\/qwen3.8-flash-next-iq3_xxs"[^>]*>/)?.[0]).toContain("disabled");
  });
  it("offers Qwen4 acceleration by discovered file and respects manual choices", () => {
    const settings = { ...state.settings, promptModelId: STRATA_QWEN4_MODEL_ID, modelDirectory: "shared" };
    const profile = strataPreparationProfiles().find(item => item.id === settings.promptModelId)!;
    const render = (found: string[], mode?: Qwen4DraftingMode, modelId = settings.promptModelId as string) => {
      const scan = { modelProfiles: [{ ...profile, components: profile.components.map(component => ({
        ...component, found: found.includes(component.expected)
      })) }], customNodes: [], gpus: [], items: [], issues: [], comfyCompatibility: {},
        strataPreparation: { configuredInstallDirectory: settings.strataInstallDirectory, configuredModelDirectory: settings.modelDirectory,
          configuredComfyInstallDirectory: settings.comfyInstallDirectory, managedInstalled: true } } as unknown as EnvironmentScanResult;
      return markupRoot(renderSettingsPage(viewModel({ settingsTab: "prompt", settings: { ...settings, promptModelId: modelId,
        strataQwen4Drafting: mode }, environmentScan: scan }), renderOptions)).querySelector<HTMLSelectElement>("#strata-qwen4-drafting");
    };
    const dflash2 = qwen4DrafterFile(STRATA_QWEN4_DRAFTERS.dflash2), mtp = qwen4DrafterFile(STRATA_QWEN4_DRAFTERS.mtp);
    expect(render([])?.value).toBe("off");
    expect(Array.from(render([mtp])!.options).filter(option => !option.disabled).map(option => option.value)).toEqual(["off", "mtp"]);
    expect(render([mtp])?.value).toBe("mtp");
    expect(render([dflash2, mtp])?.value).toBe("dflash2");
    expect(render([dflash2, mtp], "mtp")?.value).toBe("mtp");
    expect(render([dflash2, mtp], "off")?.value).toBe("off");
    expect(render([dflash2], "mtp")).toMatchObject({ value: "dflash2", dataset: { preference: "mtp" } });
    expect(render([mtp], undefined, "strata/qwen3.8-flash-next-iq3_xxs")).toBeNull();
  });
  it("exposes a roving tablist and keeps the scan action reachable from the page header", () => {
    const markup = renderSettingsPage(viewModel(), renderOptions);
    const nodesMarkup = renderSettingsPage(viewModel({ settingsTab: "nodes" }), renderOptions);
    const pathsMarkup = renderSettingsPage(viewModel({ settingsTab: "system" }), renderOptions);

    expect(markup).toContain('id="settings-category-tabs"');
    expect(markup).toContain('class="settings-sidebar" role="tablist"');
    expect(markup.match(/role="tab"[^>]*tabindex="0"/g)).toHaveLength(1);
    expect(markup).toContain('id="settings-tab-comfyui"');
    expect(markup.indexOf('id="settings-tab-comfyui"')).toBeLessThan(markup.indexOf('id="settings-tab-nodes"'));
    expect(markup.indexOf('id="settings-tab-system"')).toBeLessThan(markup.indexOf('id="settings-tab-nodes"'));
    expect(markup.indexOf('id="settings-tab-nodes"')).toBeLessThan(markup.indexOf('id="settings-tab-acceleration"'));
    expect(markup.indexOf('id="settings-tab-appearance"')).toBeLessThan(markup.indexOf('id="settings-tab-logs"'));
    expect(nodesMarkup).toContain("节点与依赖");
    expect(nodesMarkup).not.toContain('data-settings-h3-native-dependencies');
    expect(nodesMarkup).not.toContain("H3 原生高分辨率环境");
    expect(markup).toContain('aria-controls="settings-panel-comfyui"');
    expect(markup).toContain('id="settings-panel-comfyui" class="settings-content" role="tabpanel"');
    expect(markup).toContain('aria-labelledby="settings-tab-comfyui"');
    expect(markup.match(/id="scan-environment"/g)).toHaveLength(1);
    expect(markup.indexOf('id="scan-environment"')).toBeLessThan(markup.indexOf('id="settings-environment-section"'));
    expect(markup).toContain('class="settings-save-bar settings-heading-actions is-clean"');
    expect(markup).toContain('class="settings-tool-actions"');
    expect(markup.indexOf('class="settings-save-bar')).toBeGreaterThan(markup.indexOf('id="scan-environment"'));
    expect(markup).toContain('aria-label="settings.unsaved" hidden');
    expect(markup).not.toContain('>settings.saved</span>');
    expect(markup).toContain('id="connection-result" class="connection-result muted" role="status" aria-live="polite"');
    expect(markup).toContain('id="force-stop-comfy"');
    expect(markup).toContain('class="secondary destructive button-with-icon" id="force-stop-comfy"');
    expect(pathsMarkup).toContain('id="settings-panel-system" class="settings-content" role="tabpanel"');
    expect(pathsMarkup).toContain('id="ui-locale" aria-label="settings.locale.title"');
    expect(pathsMarkup).toContain('id="queue-isolation-mode"');
    expect(pathsMarkup).toContain('<option value="lora" selected>');
    expect(pathsMarkup).toContain('id="app-cache-total"');
    expect(pathsMarkup).toContain('id="refresh-app-cache"');
    expect(pathsMarkup).toContain('id="clear-app-cache"');
    expect(pathsMarkup).not.toContain('id="app-cache-progress"');
  });

  it("keeps the ComfyUI environment page concise while preserving environment evidence", () => {
    const desktopDirectory = "C:\\ComfyUI Desktop";
    const environmentScan = {
      scannedAt: "2026-08-27T00:00:00.000Z",
      userHome: "C:\\Users\\Test",
      comfyRoot: "C:\\ComfyUI",
      comfyUrl: "http://127.0.0.1:8188",
      comfyInstallDirectory: desktopDirectory,
      comfySourceDirectory: "C:\\ComfyUI\\core",
      comfyInstallType: "desktop",
      comfyInstallations: [{
        type: "desktop",
        directory: desktopDirectory,
        sourceDirectory: "C:\\ComfyUI\\core",
        executable: `${desktopDirectory}\\ComfyUI.exe`,
        desktopVersion: "1.0.39",
        version: "0.33.0",
        revision: "e0fd752e",
        selected: true
      }, {
        type: "manual",
        directory: "C:\\ComfyUI Legacy",
        sourceDirectory: "C:\\ComfyUI Legacy",
        executable: "",
        desktopVersion: "",
        version: "0.32.0",
        revision: "legacy-revision",
        selected: false
      }],
      pythonRuntimes: [],
      gpus: [],
      modelDirectory: "",
      outputDirectory: "",
      attentionAcceleration: {
        torchVersion: "2.10.0+cu130",
        cudaVersion: "13.0"
      },
      items: [],
      modelProfiles: [],
      customNodes: [],
      issues: []
    } as unknown as EnvironmentScanResult;
    const markup = renderSettingsPage(viewModel({
      settingsTab: "comfyui",
      settings: { ...state.settings, comfyInstallDirectory: desktopDirectory },
      environmentScan
    }), renderOptions);

    expect(markup).not.toContain('id="ui-locale"');
    expect(markup).not.toContain("settings.system.gpuDetectionDescription");
    expect(markup).toContain("PyTorch 2.10.0+cu130");
    expect(markup).toContain("CUDA 13.0");
    expect(markup).toContain('class="muted comfy-installation-runtime" title="settings.system.revision · PyTorch 2.10.0+cu130 · CUDA 13.0"');
    expect(markup).toContain('<span class="model-badge">settings.system.installationCount</span>');
    expect(markup).not.toContain('<span class="model-availability warning">settings.system.installationCount</span>');
    expect(markup).not.toContain('id="use-scanned-comfy"');
    const otherInstall = renderSettingsPage(viewModel({ settingsTab: "comfyui", settings: { ...state.settings, comfyInstallDirectory: "C:\\Other" }, environmentScan }), renderOptions);
    expect(otherInstall).toContain('id="use-scanned-comfy"');
    expect(markup).not.toContain('class="detected-path"');

    const pathsMarkup = renderSettingsPage(viewModel({ settingsTab: "system", environmentScan }), renderOptions);
    expect(pathsMarkup).toContain('id="ui-locale" aria-label="settings.locale.title"');
    expect(pathsMarkup).not.toContain("settings.locale.label");
    expect(pathsMarkup).not.toContain("settings.locale.pending");
    expect(pathsMarkup).toContain("settings.system.queueIsolationDescription");
    expect(pathsMarkup).not.toContain('id="settings-environment-section"');
  });

  it("renders failed attention probes as incomplete without inventing missing packages", () => {
    const environmentScan = {
      comfyRoot: "C:\\ComfyUI",
      comfyInstallType: "manual",
      pythonRuntimes: [],
      attentionAcceleration: {
        probeState: "failed",
        probeError: "probe timed out",
        supported: false,
        ready: false,
        pythonPath: "C:\\ComfyUI\\.venv\\Scripts\\python.exe",
        pythonVersion: "3.12.8",
        torchVersion: "2.10.0+cu130",
        sageAttentionVersion: "2.2.0+cu130torch2.10",
        tritonVersion: "3.2.0",
        kjNodesInstalled: true,
        kjNodesCompatible: true,
        comfyKitchenBackends: ["cuda"]
      }
    } as unknown as EnvironmentScanResult;
    const markup = renderSettingsPage(viewModel({
      settingsTab: "nodes",
      environmentScan
    }), renderOptions);

    const card = markupRoot(markup).querySelector('[data-settings-runtime="attention"]')!.outerHTML;
    expect(card).toContain("检测未完成，请重新扫描");
    expect(card).toContain("3.12.8");
    expect(card).toContain("2.2.0+cu130torch2.10");
    expect(card).toContain("3.2.0");
    expect(card).toContain("KJNodes 模型级补丁可用");
    expect(card).not.toContain("环境不支持");
    expect(card).not.toContain("未安装");
    expect(card).toMatch(/id="install-attention-acceleration"[^>]*disabled/);
  });

  it("keeps the manual scan action available on non-system Settings tabs", () => {
    const markup = renderSettingsPage(viewModel({ settingsTab: "lora" }), renderOptions);

    expect(markup).toContain('id="settings-panel-lora" class="settings-content" role="tabpanel"');
    expect(markup).toContain('id="scan-environment"');
    expect(markup).not.toContain('id="settings-environment-section"');
  });

  it("keeps the Python binding on ComfyUI environment while Attention remains in acceleration", () => {
    const comfyMarkup = renderSettingsPage(viewModel({ settingsTab: "comfyui" }), renderOptions);
    const accelerationMarkup = renderSettingsPage(viewModel({ settingsTab: "acceleration" }), renderOptions);

    expect(comfyMarkup).toContain('id="comfy-python-path"');
    expect(comfyMarkup).toContain('id="comfy-python-candidate"');
    expect(comfyMarkup).not.toContain('id="h3-attention-mode"');
    expect(accelerationMarkup).toContain('id="h3-attention-mode"');
    expect(accelerationMarkup).not.toContain('id="comfy-python-path"');
    expect(accelerationMarkup).not.toContain('id="comfy-python-candidate"');
    expect(accelerationMarkup).toContain("H3 加速策略");
    expect(accelerationMarkup).not.toContain("临时入口");
    expect(accelerationMarkup).toContain('id="h3-attention-mode"');
    expect(accelerationMarkup).toContain('aria-describedby="h3-attention-description"');
    expect(accelerationMarkup).toContain('title="备选。CUDA FP16 SageAttention 是已验证基线，但当前 4090 同任务实测慢于 Triton + SOL；仍要求 CUDA、PyTorch 与 wheel 精确匹配。"');
    expect(accelerationMarkup).toContain('title="推荐。当前 4090 同任务中，搭配 SOL 速度最快；稠密模式的峰值显存也最低。需要 SageAttention 与 Triton 环境。"');
    expect(accelerationMarkup).toContain('title="仅作兼容回退。不依赖 SageAttention 或 Triton，兼容性最高，但通常最慢，不作为当前 4090 的性能推荐。"');
    expect(accelerationMarkup).toContain('id="h3-sparse-attention-mode"');
    expect(accelerationMarkup).toContain('aria-describedby="h3-sparse-attention-description"');
    expect(accelerationMarkup).toContain('title="稳定推荐。使用所选后端的完整稠密路径，是排查质量、显存和兼容性的基线；Comfy Kitchen 只建议使用此项。"');
    expect(accelerationMarkup).toContain("SOL-Attn 稀疏 · 速度优先（会影响质量）");
    expect(accelerationMarkup).toContain('title="实验性速度优先。实际 H3 对照已观察到明显的视频质量下降，并会改变同 seed 输出；影响程度因素材而异。当前 4090 搭配 Sage Triton 最快，但不降低峰值显存，且不要与 Comfy Kitchen 组合。"');
    expect(accelerationMarkup).toContain('id="h3-sparse-attention-description">稳定推荐。使用所选后端的完整稠密路径，是排查质量、显存和兼容性的基线；Comfy Kitchen 只建议使用此项。</span>');
    expect(accelerationMarkup).not.toContain('value="auto" data-description=');
    expect(accelerationMarkup).not.toContain('value="native-sla"');
    expect(accelerationMarkup).not.toContain('value="vsa"');
    expect(accelerationMarkup).not.toContain("原生 SLA · 10% 保留");
    expect(accelerationMarkup).toContain("固定驻留 · 强烈推荐");
    expect(accelerationMarkup).toContain("动态显存 + 异步卸载 · 不推荐");
    expect(accelerationMarkup).toContain('aria-describedby="h3-runtime-description"');
    expect(accelerationMarkup).toContain("RAM 峰值接近 63 GiB、Shared GPU 约 25 GiB");
  });

  it("removes model-page scan summaries and keeps image/upscale controls in their intended places", () => {
    const videoMarkup = renderSettingsPage(viewModel({ settingsTab: "video" }), renderOptions);
    const imageMarkup = renderSettingsPage(viewModel({ settingsTab: "image" }), renderOptions);
    const promptMarkup = renderSettingsPage(viewModel({ settingsTab: "prompt" }), renderOptions);
    const upscaleMarkup = renderSettingsPage(viewModel({ settingsTab: "upscale" }), renderOptions);
    const nodesMarkup = renderSettingsPage(viewModel({ settingsTab: "nodes" }), renderOptions);

    expect(videoMarkup).not.toContain("video.summary");
    expect(videoMarkup).not.toContain("video.waitingScan");
    expect(imageMarkup).not.toContain('id="image-output-count"');
    expect(imageMarkup).not.toContain('id="image-output-count-number"');
    expect(promptMarkup).not.toContain("prompt.summary");
    expect(promptMarkup).not.toContain("prompt.waitingScan");
    expect(promptMarkup).not.toContain("install-llama-cpp-python");
    expect(promptMarkup).not.toContain("prompt.note");
    expect(upscaleMarkup).not.toContain("upscale.summary");
    expect(upscaleMarkup).not.toContain("upscale.waitingScan");
    expect(upscaleMarkup).not.toContain('id="seedvr2-model"');
    expect(upscaleMarkup).not.toContain('id="realesrgan-model"');
    expect(upscaleMarkup).toContain('id="default-upscale-model"');
    expect(upscaleMarkup.indexOf('id="default-upscale-model"')).toBeGreaterThan(upscaleMarkup.indexOf('id="settings-panel-upscale"'));
    expect(nodesMarkup).toContain("llama-cpp-python");
    expect(nodesMarkup).toContain('id="install-llama-cpp-python"');
    expect(nodesMarkup).not.toContain("nodes.h3Title");
    expect(nodesMarkup).not.toContain("nodes.qwenTitle");
    expect(nodesMarkup).not.toContain('id="repair-h3-core"');
    expect(nodesMarkup).not.toContain("data-install-workflow");
    expect(nodesMarkup).not.toContain("nodes.placeholderTitle");
    expect(nodesMarkup).not.toContain("{{PROMPT}}");
    expect(nodesMarkup).not.toContain('data-uninstall-llama-cpp-python');
  });

  it("puts an outdated installed llama backend's reachable update action on Nodes, even without latest metadata", async () => {
    const environmentScan = {
      scannedAt: "2026-08-27T00:00:00.000Z",
      userHome: "C:\\Users\\Test",
      comfyRoot: "C:\\ComfyUI",
      llamaCppPython: {
        packageName: "llama-cpp-python",
        pythonPath: "C:\\ComfyUI\\.venv\\Scripts\\python.exe",
        packageDirectory: "D:\\Selected environment\\Lib\\site-packages\\llama_cpp",
        pythonVersion: "3.12.11",
        packageVersion: "0.3.46+cu128",
        torchVersion: "2.8.0+cu129",
        cudaVersion: "12.9",
        installed: true,
        importable: true,
        gpuOffload: true,
        ready: true,
        detail: "CUDA 后端已就绪",
        error: ""
      },
      items: [],
      modelProfiles: [],
      customNodes: [],
      issues: []
    } as unknown as EnvironmentScanResult;
    const markup = renderSettingsPage(viewModel({
      settingsTab: "nodes",
      environmentScan,
      llamaCppPythonLog: "安装日志"
    }), renderOptions);

    expect(markup).toContain("llama-cpp-python");
    expect(markup).toContain('id="install-llama-cpp-python"');
    expect(markupRoot(markup).querySelector("#install-llama-cpp-python")?.textContent).toContain("更新");
    expect(markup).toContain("data-uninstall-llama-cpp-python");
    expect(markup).toContain('data-open-node-location="D:\\Selected environment\\Lib\\site-packages\\llama_cpp"');
    expect(markup).not.toContain('data-open-node-location="C:\\ComfyUI\\.venv\\Scripts\\python.exe"');
    expect(markup).toContain('data-dependency-install-log="python-runtime:llama-cpp-python"');
    expect(markup).toContain("目标环境：");
    const root=markupRoot(markup),install=vi.fn(async()=>({ok:true,message:"updated",log:"updated"}));
    const cleanup=mountSettingsNodeDependencyController({root,getState:()=>state,getRoute:()=>({page:"settings"}),requestRender:vi.fn(),notify:vi.fn(),application:{installLlamaCppPython:install}} as unknown as RendererContext,{
      formSettings:()=>state.settings,getEnvironmentScan:()=>environmentScan,refreshEnvironment:vi.fn(async()=>environmentScan),
      setSettingsDraft:vi.fn(),enqueueCustomNodeInstall:vi.fn(),requestCustomNodeUninstall:vi.fn(),setLlamaCppPythonInstalling:vi.fn(),getLlamaCppPythonLog:()=>"",setLlamaCppPythonLog:vi.fn(),requestLlamaCppPythonUninstall:vi.fn()
    });
    try { const button=root.querySelector<HTMLButtonElement>("#install-llama-cpp-python")!;expect(button.disabled).toBe(false);button.click();await vi.waitFor(()=>expect(install).toHaveBeenCalledWith(state.settings)); } finally { cleanup(); }
    delete environmentScan.llamaCppPython.packageDirectory;
    const oldMarkup = renderSettingsPage(viewModel({ settingsTab: "nodes", environmentScan }), renderOptions);
    expect(oldMarkup).not.toContain("data-open-node-location");
    expect(oldMarkup).toContain("data-uninstall-llama-cpp-python");
  });

  it.each([
    ["0.3.46", "update"], ["0.3.46+cu130", "update"],
    ["0.4.2", "update"], ["0.4.2+cu130", "update"],
    ["0.4.5", "update"], ["0.4.5+cu130", "update"], ["0.4.6", "update"],
    ["0.4.7", "update"], ["0.4.7+cu130", "update"],
    ["0.4.8", "update"], ["0.4.8+cu130", "update"],
    ["0.4.9", "update"], ["0.4.9+cu130", "update"],
    ["0.4.10", "update"], ["0.4.10+cu130", "update"], ["0.4.11", "reinstall"], ["0.4.11+cu130", "reinstall"]
  ])("compares llama %s against the pinned recommendation independently of latest", (version, operation) => {
    const environmentScan={comfyRoot:"C:\\ComfyUI",items:[],modelProfiles:[],customNodes:[],issues:[],llamaCppPython:{installed:true,ready:true,packageVersion:version,latestVersion:"0.4.5"}} as unknown as EnvironmentScanResult;
    const root=markupRoot(renderSettingsPage(viewModel({settingsTab:"nodes",environmentScan}),renderOptions));
    const button=root.querySelector<HTMLButtonElement>("#install-llama-cpp-python")!;
    expect(button.dataset.nodeOperation).toBe(operation);
    expect(button.disabled).toBe(false);expect(root.querySelector('[data-settings-runtime="llama"] .node-version-line')?.textContent).toContain("v0.4.11");
    const busy=markupRoot(renderSettingsPage(viewModel({settingsTab:"nodes",environmentScan,hasRunningQueueTask:true}),renderOptions));
    expect(busy.querySelector<HTMLButtonElement>("#install-llama-cpp-python")!.disabled).toBe(true);
    expect(busy.querySelector<HTMLButtonElement>("#install-llama-cpp-python")!.title).toBe("settings.actions.runningTaskBlocked");
  });

  it("does not offer a triangle merely because an uninstalled Python dependency has an interpreter path", () => {
    const environmentScan = {
      comfyRoot: "C:\\ComfyUI", items: [], modelProfiles: [], customNodes: [], issues: [],
      llamaCppPython: { installed: false, pythonPath: "C:\\ComfyUI\\.venv\\Scripts\\python.exe" },
      attentionAcceleration: { ready: false, pythonPath: "C:\\ComfyUI\\.venv\\Scripts\\python.exe" }
    } as unknown as EnvironmentScanResult;
    const markup = renderSettingsPage(viewModel({ settingsTab: "nodes", environmentScan }), renderOptions);
    expect(markup).toContain('id="install-llama-cpp-python"');
    expect(markup).toContain('id="install-attention-acceleration"');
    expect(markupRoot(markup).querySelector('[data-settings-runtime="llama"] .node-action-menu')).toBeNull();
    expect(markupRoot(markup).querySelector('[data-settings-runtime="attention"] #verify-python-runtime')).not.toBeNull();
    expect(markup).not.toContain('data-open-node-location=');
  });

  it("exposes descriptions for no-prompt drafting directions", () => {
    const instruction = "Animate a grounded interaction with the visible subject.";
    const description = "围绕已有物体设计动作。";
    const markup = renderSettingsPage(viewModel({
      settingsTab: "prompt",
      settings: {
        ...state.settings,
        h3AutoPromptSeedId: "visible-affordance",
        h3AutoPromptSeedInstructions: {
          ...state.settings.h3AutoPromptSeedInstructions,
          "visible-affordance": instruction
        }
      }
    }), {
      ...renderOptions,
      h3AutoPromptSeeds: [{
        id: "visible-affordance",
        label: "Visible affordance",
        tags: ["object"],
        instruction
      }]
    });

    expect(markup).toContain('id="h3-auto-prompt-seed-setting"');
    expect(markup).toContain(`data-description="${description}"`);
    expect(markup).toContain(`title="${description}"`);
    expect(markup).toContain('class="settings-row-copy"');
    expect(markup).toContain(instruction);
  });

  it("marks the local save state without changing the save selector", () => {
    const markup = renderSettingsPage(viewModel({ settingsDirty: true, settingsSaving: true }), renderOptions);

    expect(markup).toContain('class="settings-save-bar settings-heading-actions is-dirty"');
    expect(markup).toContain('class="save-state" role="status" aria-live="polite" aria-atomic="true">settings.saving</strong>');
    expect(markup).toContain('id="save-settings" aria-busy="true"');
    expect(markup).toContain('id="settings-panel-comfyui" class="settings-content" role="tabpanel"');
    expect(markup).toContain('aria-busy="true"');
  });

  it("preserves existing creativity precision when mounting the new range", () => {
    const root = markupRoot(renderSettingsPage(viewModel({ settingsTab: "prompt", settings: { ...state.settings, promptCreativity: 0.75 } }), renderOptions));
    const range = root.querySelector<HTMLInputElement>("#prompt-creativity")!;
    expect(range.step).toBe("any");
    expect(range.value).toBe("0.75");
    expect(root.querySelector<HTMLInputElement>("#prompt-creativity-number")?.value).toBe("0.75");
  });

  it("keeps an icon attached to the yellow service restart status", () => {
    const environmentScan = {
      scannedAt: "2026-08-23T00:00:00.000Z",
      userHome: "C:\\Users\\Test",
      items: [],
      modelProfiles: [],
      customNodes: [],
      issues: []
    } as unknown as EnvironmentScanResult;
    const markup = renderSettingsPage(viewModel({
      environmentScan,
      serviceRestarting: "comfy",
      serviceStatusMessage: "正在重启并复检…"
    }), renderOptions);

    expect(markup).toContain('class="service-status working" role="status" aria-live="polite" aria-atomic="true"');
    expect(markup).toContain('<span class="service-status-icon" aria-hidden="true"><i data-lucide="refresh-cw" class="ui-icon status-icon"></i></span><span class="service-status-copy">正在重启并复检…</span>');
  });

  it("keeps the primary save action after the discard action in the commit group", () => {
    const markup = renderSettingsPage(viewModel({ settingsDirty: true }), renderOptions);

    const commitStart = markup.indexOf('class="settings-save-bar');
    const discardIndex = markup.indexOf('id="discard-settings"');
    const saveIndex = markup.indexOf('id="save-settings"');

    expect(commitStart).toBeGreaterThan(-1);
    expect(commitStart).toBeLessThan(discardIndex);
    expect(discardIndex).toBeLessThan(saveIndex);
  });

  it("keeps H3 upgrade feedback mounted and marks acceleration repairs in the sidebar", () => {
    const environmentScan = {
      comfyInstallType: "desktop",
      attentionAcceleration: {
        ready: false,
        supported: true
      },
      pythonRuntimes: []
    } as unknown as EnvironmentScanResult;
    const idleMarkup = renderSettingsPage(viewModel({ settingsTab: "nodes" }), renderOptions);
    const accelerationMarkup = renderSettingsPage(viewModel({ settingsTab: "acceleration" }), renderOptions);
    const installingMarkup = renderSettingsPage(viewModel({
      settingsTab: "nodes",
      environmentScan,
      attentionAccelerationInstalling: true,
      attentionAccelerationLog: "正在升级 PyTorch"
    }), renderOptions);

    expect(idleMarkup).toContain('id="attention-install-log-details"  hidden');
    expect(idleMarkup).toContain('id="attention-install-log"></pre>');
    expect(installingMarkup).toContain('id="attention-install-progress" aria-live="polite"');
    expect(installingMarkup).toContain('role="progressbar" aria-label="H3 环境升级进度"');
    expect(installingMarkup).toContain('id="attention-install-stage">正在升级 PyTorch</strong>');
    expect(installingMarkup).toContain('id="attention-install-log-details" open');
    expect(installingMarkup).toContain('data-cancel-dependency-install="attention-acceleration"');
    expect(installingMarkup).not.toContain('id="install-attention-acceleration"');
    expect(accelerationMarkup).toContain('id="h3-attention-mode"');
    expect(accelerationMarkup).not.toContain('id="install-attention-acceleration"');
    expect(installingMarkup).toContain('id="settings-tab-acceleration"');
    expect(installingMarkup).toContain('class="settings-tab-label">settings.tab.acceleration<span class="settings-update-dot" role="img" aria-label="待安装/修复" title="待安装/修复"></span>');
    expect(installingMarkup).toContain("检测到 ComfyUI Desktop");
    expect(installingMarkup).toContain("最低支持 PyTorch 2.10/cu130，2.10.0 是稳定回退");
    expect(idleMarkup).not.toContain("检测到 ComfyUI Desktop");
  });

  it("uses one split action for a failed node and keeps uninstall in its menu", () => {
    const environmentScan = {
      scannedAt: "2026-08-26T00:00:00.000Z",
      userHome: "C:\\Users\\Test",
      items: [],
      modelProfiles: [],
      issues: [],
      customNodes: [{
        id: "minimax-h3-prompt-writer",
        name: "MiniMax H3 Prompt Writer",
        purpose: "Prompt writer",
        repositoryUrl: "https://example.invalid/prompt-writer.git",
        installed: true,
        loaded: false,
        runtimeVerified: true,
        runtimeRepairable: true,
        loadError: "HTTP 404",
        directory: "C:\\ComfyUI\\custom_nodes\\PromptWriter",
        required: false,
        version: "0.4.1",
        minimumVersion: "0.4.1",
        recommendedVersion: "0.4.1",
        latestVersion: "0.4.1",
        updateAvailable: false
      }]
    } as unknown as EnvironmentScanResult;

    const markup = renderSettingsPage(viewModel({ settingsTab: "nodes", environmentScan }), renderOptions);

    expect(markup).toContain('data-install-node="minimax-h3-prompt-writer" data-node-operation="repair"');
    expect(markup).toContain('class="node-action-menu"');
    expect(markup).toContain('data-uninstall-node="minimax-h3-prompt-writer"');
    expect(markup).toContain('data-open-node-location="C:\\ComfyUI\\custom_nodes\\PromptWriter"');
    expect(markup).not.toContain('data-rescan-node="minimax-h3-prompt-writer"');
    const missing = renderSettingsPage(viewModel({ settingsTab: "nodes", environmentScan: {
      ...environmentScan, customNodes: environmentScan.customNodes.map((node) => ({ ...node, installed: false }))
    } }), renderOptions);
    expect(missing).not.toContain('data-open-node-location="C:\\ComfyUI\\custom_nodes\\PromptWriter"');
    expect(missing).toContain('data-open-node-source="https://example.invalid/prompt-writer.git"');
    expect(missing).not.toContain('data-uninstall-node="minimax-h3-prompt-writer"');
    const manual = renderSettingsPage(viewModel({ settingsTab: "nodes", environmentScan: {
      ...environmentScan, customNodes: environmentScan.customNodes.map((node) => ({ ...node, appInstallable: false }))
    } }), renderOptions);
    expect(manual).toContain('data-open-node-location="C:\\ComfyUI\\custom_nodes\\PromptWriter"');
    expect(manual).toContain('data-open-node-source="https://example.invalid/prompt-writer.git"');
    expect(manual).not.toContain('data-install-node="minimax-h3-prompt-writer"');
    expect(manual).not.toContain('data-uninstall-node="minimax-h3-prompt-writer"');
  });

  it("shows DLSS5 runtime failure instead of treating the node source check as readiness", () => {
    const environmentScan = {
      scannedAt: "2026-09-04T00:00:00.000Z",
      userHome: "C:\\Users\\Test",
      items: [],
      modelProfiles: [],
      issues: [],
      customNodes: [{
        id: "comfyui-dlss5",
        name: "ComfyUI DLSS5",
        purpose: "DLSS5 super resolution",
        repositoryUrl: "https://example.invalid/dlss5.git",
        installed: true,
        loaded: true,
        runtimeVerified: true,
        loadError: "",
        directory: "C:\\ComfyUI\\custom_nodes\\ComfyUI-DLSS5",
        required: false,
        version: "0.2.2",
        updateAvailable: false
      }],
      dlss5Runtime: {
        state: "invalid",
        srReady: false,
        error: "runtime/config.json 缺失或不是有效 JSON",
        missingFiles: ["config.json"]
      }
    } as unknown as EnvironmentScanResult;

    const markup = renderSettingsPage(viewModel({ settingsTab: "nodes", environmentScan }), renderOptions);

    expect(markup).toContain("已安装 · DLSS5 runtime 不可用");
    expect(markup).toContain("runtime/config.json 缺失或不是有效 JSON");
    expect(markup).toContain('data-install-node="comfyui-dlss5" data-node-operation="repair"');
    expect(markup).not.toContain("文件与版本检查通过");
  });

  it("hides a withdrawn H3 Optimizations node from Settings actions", () => {
    const environmentScan = {
      scannedAt: "2026-08-27T00:00:00.000Z",
      userHome: "C:\\Users\\Test",
      items: [],
      modelProfiles: [],
      issues: [],
      customNodes: [{
        id: "h3-optimizations",
        name: "H3 Optimizations",
        purpose: "H3 memory optimization",
        repositoryUrl: "https://github.com/Zironic/H3-Optimizations.git",
        installed: false,
        loaded: false,
        runtimeVerified: false,
        loadError: "",
        directory: "",
        required: false,
        version: "",
        minimumVersion: "0.2.16",
        recommendedVersion: "0.2.20",
        latestVersion: "0.2.20",
        updateAvailable: false,
        appInstallable: true,
        bulkInstall: true
      }]
    } as unknown as EnvironmentScanResult;

    const markup = renderSettingsPage(viewModel({ settingsTab: "nodes", environmentScan }), renderOptions);

    expect(markup).not.toContain("h3-optimizations");
    expect(markup).not.toContain("H3 Optimizations");
  });

  it("renders a user-triggered install action for the learned H3 upscaler", () => {
    const environmentScan = {
      scannedAt: "2026-09-02T00:00:00.000Z",
      userHome: "C:\\Users\\Test",
      items: [],
      modelProfiles: [],
      issues: [],
      customNodes: [{
        id: "minimax-h3-learned-upscaler",
        name: "MiniMax H3 Learned Latent Upscaler",
        purpose: "Learned 3D latent upscale",
        repositoryUrl: "https://github.com/LBH-123-AI/Comfyui_Minimax_h3_latent_Upscaler",
        installed: false,
        loaded: false,
        runtimeVerified: false,
        loadError: "",
        directory: "",
        required: false,
        version: "",
        updateAvailable: false,
        appInstallable: true,
        bulkInstall: false
      }]
    } as unknown as EnvironmentScanResult;

    const markup = renderSettingsPage(viewModel({ settingsTab: "nodes", environmentScan }), renderOptions);

    expect(markup).toContain('data-install-node="minimax-h3-learned-upscaler" data-node-operation="install"');
    expect(markup).not.toContain('data-rescan-node="minimax-h3-learned-upscaler"');
    expect(markup).not.toContain("手动安装");
    expect(markup).not.toContain('<span class="button-count">1</span>');
  });

  it("renders unified node versions without internal scan evidence", () => {
    const environmentScan = {
      scannedAt: "2026-09-03T00:00:00.000Z",
      userHome: "C:\\Users\\Test",
      items: [],
      modelProfiles: [],
      issues: [],
      customNodes: [{
        id: "mmh3-ultimate-upscale",
        name: "MMH3 Ultimate Upscale",
        purpose: "H3 tiled 1440p",
        repositoryUrl: "https://github.com/bbaudio-2025/Comfyui-MMH3-UltimateUpscale.git",
        installed: true,
        loaded: true,
        runtimeVerified: true,
        loadError: "",
        directory: "C:\\ComfyUI\\custom_nodes\\Comfyui-MMH3-UltimateUpscale",
        required: false,
        version: "",
        versionMode: "pinned",
        recommendedVersion: "",
        latestVersion: "",
        detectedRevision: H3_ULTIMATE_UPSCALE_REVISION,
        updateAvailable: false,
        appInstallable: true,
        bulkInstall: false,
        compatibilityEvidence: [{
          verifiedAt: "2026-09-03",
          sourceUrl: "https://github.com/bbaudio-2025/Comfyui-MMH3-UltimateUpscale",
          note: "RTX 4090 2592x1440 completed in 1274.815 seconds.",
          checks: ["static", "object-info", "minimal-run"]
        }]
      }]
    } as unknown as EnvironmentScanResult;

    const markup = renderSettingsPage(viewModel({ settingsTab: "nodes", environmentScan }), renderOptions);
    const root = markupRoot(markup);
    const versionMarkup = root.querySelector('[data-settings-node] .node-version-line')?.outerHTML ?? "";

    expect(versionMarkup).toContain('class="node-version-line"');
    expect(versionMarkup).toContain("固定版");
    expect(versionMarkup).not.toContain("本机");
    expect(versionMarkup).toContain("推荐");
    expect(versionMarkup).not.toContain("最新");
    expect(versionMarkup).not.toContain("0.0.6");
    expect(markup).not.toContain("验证依据");
    expect(markup).not.toContain("扫描来源");
    expect(markup).not.toContain("检查级别");
    expect(root.textContent).not.toContain(H3_ULTIMATE_UPSCALE_REVISION);
    expect(root.textContent).toContain(H3_ULTIMATE_UPSCALE_REVISION.slice(0, 8));
    expect(markup).not.toContain("1274.815 seconds");
  });

  it("keeps rolling and pinned node versions compact", () => {
    const environmentScan = {
      scannedAt: "2026-09-20T00:00:00.000Z",
      userHome: "C:\\Users\\Test",
      items: [],
      modelProfiles: [],
      issues: [],
      customNodes: [{
        id: "ltx-video",
        name: "ComfyUI LTXVideo",
        purpose: "LTX video nodes",
        repositoryUrl: "https://github.com/Lightricks/ComfyUI-LTXVideo.git",
        installed: true,
        loaded: true,
        runtimeVerified: true,
        loadError: "",
        directory: "C:\\ComfyUI\\custom_nodes\\ComfyUI-LTXVideo",
        required: false,
        version: "",
        versionMode: "rolling",
        revisionDate: "2026-09-19",
        recommendedVersion: "",
        latestVersion: "",
        updateAvailable: false,
        appInstallable: true,
        bulkInstall: true
      }, {
        id: "comfyui-dlss-frame-interpolation",
        name: "ComfyUI DLSS5 Visual Enhancer",
        purpose: "Pinned DLSS nodes",
        repositoryUrl: "https://github.com/Konohamaru04/ComfyUI-DLSS-Frame-Interpolation.git",
        installed: true,
        loaded: true,
        runtimeVerified: true,
        loadError: "",
        directory: "C:\\ComfyUI\\custom_nodes\\ComfyUI-DLSS-Frame-Interpolation",
        required: false,
        version: "",
        versionMode: "pinned",
        recommendedVersion: "",
        latestVersion: "",
        updateAvailable: false,
        appInstallable: true,
        bulkInstall: false
      }]
    } as unknown as EnvironmentScanResult;

    const markup = renderSettingsPage(viewModel({ settingsTab: "nodes", environmentScan }), renderOptions);

    const root = markupRoot(markup);
    expect(root.querySelectorAll('[data-settings-node] .node-version-line')).toHaveLength(2);
    expect(root.querySelectorAll('.settings-runtime-stack .node-version-line')).toHaveLength(2);
    expect(markup).toContain("滚动版");
    expect(markup).toContain("提交日期");
    expect(markup).toContain("2026-09-19");
    expect(markup).toContain("固定版");
  });

  it("places runtimes first and keeps product priority within node groups", () => {
    const environmentScan = {
      scannedAt: "2026-08-26T00:00:00.000Z",
      userHome: "C:\\Users\\Test",
      items: [],
      modelProfiles: [],
      issues: [],
      customNodes: [
        {
          id: "inpaint-nodes",
          name: "ComfyUI Inpaint Nodes",
          purpose: "LaMa",
          repositoryUrl: "https://example.invalid/inpaint.git",
          installed: false,
          loaded: false,
          runtimeVerified: false,
          loadError: "",
          directory: "",
          required: false,
          version: "",
          minimumVersion: "",
          recommendedVersion: "",
          latestVersion: "",
          updateAvailable: false
        },
        {
          id: "video-helper-suite",
          name: "VideoHelperSuite",
          purpose: "Video I/O",
          repositoryUrl: "https://example.invalid/video.git",
          installed: false,
          loaded: false,
          runtimeVerified: false,
          loadError: "",
          directory: "",
          required: true,
          version: "",
          minimumVersion: "",
          recommendedVersion: "",
          latestVersion: "",
          updateAvailable: false
        },
        {
          id: "comfyui-gguf",
          name: "ComfyUI-GGUF",
          purpose: "GGUF",
          repositoryUrl: "https://example.invalid/gguf.git",
          installed: false,
          loaded: false,
          runtimeVerified: false,
          loadError: "",
          directory: "",
          required: true,
          version: "",
          minimumVersion: "",
          recommendedVersion: "",
          latestVersion: "",
          updateAvailable: false
        }
      ]
    } as unknown as EnvironmentScanResult;
    const markup = renderSettingsPage(viewModel({ settingsTab: "nodes", environmentScan }), renderOptions);
    const videoIndex = markup.indexOf(">VideoHelperSuite</h3>");
    const ggufIndex = markup.indexOf(">ComfyUI-GGUF</h3>");
    const h3AccelerationIndex = markup.indexOf(">H3 加速运行时</h3>");
    const llamaIndex = markup.indexOf('data-settings-runtime="llama"');
    const inpaintIndex = markup.indexOf(">ComfyUI Inpaint Nodes</h3>");

    expect(videoIndex).toBeGreaterThan(-1);
    expect(videoIndex).toBeLessThan(ggufIndex);
    expect(h3AccelerationIndex).toBeLessThan(llamaIndex);
    expect(llamaIndex).toBeLessThan(videoIndex);
    expect(ggufIndex).toBeLessThan(inpaintIndex);
  });
});
