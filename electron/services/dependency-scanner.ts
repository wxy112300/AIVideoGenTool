import { createNativeTranslator } from "../ui-translator.js";
import { localizeNodeRuntimeRequirement } from "../../src/core/catalog/dependencies/localized.js";
import type { Translate } from "../../src/core/i18n.js";
import { uiKeys } from "../../src/core/i18n-keys.js";
import { promises as fs } from "node:fs";
import os from "node:os";
import { multimodalPromptSupportsLeanLogits } from "../../src/infrastructure/multimodal-prompt-logits.js";
import path from "node:path";
import {
  customNodeCatalog,
  KONOHAMARU_NODE_ID,
  KONOHAMARU_NEURAL_UPSTREAM_ADDON,
  KONOHAMARU_RUNTIME_FILES
} from "../../src/core/catalog/index.js";
import {
  compareReleaseVersions,
  normalizeReleaseVersion
} from "../../src/core/release-version.js";
import type { CustomNodeStatus, Settings } from "../../src/types.js";
import type {
  CatalogCustomNodeDefinition,
  DependencyBadRange
} from "../../src/core/catalog/dependencies/types.js";
import {
  ltxAudioVaeCompatible,
  videoHelperBatchCompatible
} from "../../src/infrastructure/dependency-compatibility.js";
import { readComfyGitCommitDate, readComfyGitRevision } from "./comfy-discovery.js";
import {
  multimodalPromptRecognizesQwen38,
  multimodalPromptSupportsAdaptiveGeneration,
  patchH3PromptWriterLlamaCppCompatibility,
  qwenVlNeedsComfyDesktopLoggingShim,
  qwenVlNeedsCooperativeInterrupt,
  qwenVlSupportsLongOutput
} from "../../src/infrastructure/dependency-node-adapters.js";
import {
  konohamaruNeuralUpstreamRuntimeProblems,
  konohamaruVideo2dlssnrRuntimeProblems
} from "./konohamaru-runtime.js";

export interface LocalNodeVersion {
  version: string;
  source: string;
}

export async function readLocalNodeVersion(directory: string): Promise<LocalNodeVersion> {
  if (!directory) return { version: "", source: "" };
  const readText = (filename: string) =>
    fs.readFile(path.join(directory, filename), "utf8").catch(() => "");

  const pyproject = await readText("pyproject.toml");
  const pyprojectVersion = normalizeReleaseVersion(
    pyproject.match(/^version\s*=\s*["']([^"']+)["']/m)?.[1] ?? ""
  );
  if (pyprojectVersion) return { version: pyprojectVersion, source: "pyproject.toml" };

  const packageJson = await readText("package.json");
  if (packageJson) {
    try {
      const packageVersion = normalizeReleaseVersion(
        String((JSON.parse(packageJson) as { version?: unknown }).version ?? "")
      );
      if (packageVersion) return { version: packageVersion, source: "package.json" };
    } catch {
      // Continue to other package-owned version sources.
    }
  }

  for (const filename of ["VERSION", "VERSION.txt", "version.txt"]) {
    const version = normalizeReleaseVersion((await readText(filename)).split(/\r?\n/u)[0] ?? "");
    if (version) return { version, source: filename };
  }

  for (const filename of ["__init__.py", "nodes.py", "version.py"]) {
    const source = await readText(filename);
    const version = normalizeReleaseVersion(
      source.match(/^(?:__version__|VERSION|PACKAGE_VERSION)\s*=\s*["']([^"']+)["']/m)?.[1] ?? ""
    );
    if (version) return { version, source: filename };
  }

  return { version: "", source: "" };
}

function normalizedRepositoryUrl(value: string): string {
  return value
    .trim()
    .replace(/^git\+/, "")
    .replace(/^https?:\/\//i, "")
    .replace(/^git@github\.com:/i, "github.com/")
    .replace(/\.git$/i, "")
    .replace(/\/+$/u, "")
    .toLowerCase();
}

async function gitRemoteUrl(directory: string): Promise<string> {
  const source = await fs.readFile(path.join(directory, ".git", "config"), "utf8")
    .catch(() => "");
  return source.match(/\[remote\s+"origin"\][\s\S]*?\n\s*url\s*=\s*([^\r\n]+)/i)?.[1]?.trim() ?? "";
}

async function directoryContainsMotionContextNodes(directory: string): Promise<boolean> {
  const candidates = [
    "nodes.py",
    "patch_layout.py",
    "__init__.py",
    path.join("nodes", "motion_context_node.py")
  ];
  const sources = await Promise.all(candidates.map((filename) =>
    fs.readFile(path.join(directory, filename), "utf8").catch(() => "")
  ));
  const combined = sources.join("\n");
  return [
    "MiniMaxH3MotionContext",
    "MiniMaxH3MotionContextTrim",
    "MiniMaxH3MotionContextSaveLatent",
    "MiniMaxH3MotionContextLoadLatent"
  ].some((nodeType) => combined.includes(nodeType));
}

async function konohamaruRuntimeProblems(directory: string, t: Translate): Promise<string[]> {
  const problems: string[] = [];
  for (const relativeFilename of KONOHAMARU_RUNTIME_FILES) {
    if (relativeFilename === `bin/runtime/host/${KONOHAMARU_NEURAL_UPSTREAM_ADDON}`) continue;
    const filename = path.join(directory, ...relativeFilename.split("/"));
    try {
      const bytes = await fs.readFile(filename);
      const header = bytes.subarray(0, 160).toString("utf8");
      if (!bytes.byteLength || header.startsWith("version https://git-lfs.github.com/spec/v1")) {
        problems.push(t(header.startsWith("version ") ? uiKeys.konohamaruRuntime.lfs : uiKeys.konohamaruRuntime.empty, { file: relativeFilename }));
      }
    } catch {
      problems.push(t(uiKeys.konohamaruRuntime.missing, { file: relativeFilename }));
    }
  }
  problems.push(...await konohamaruNeuralUpstreamRuntimeProblems(directory, t));
  problems.push(...await konohamaruVideo2dlssnrRuntimeProblems(directory, t));
  return problems;
}

async function findMotionContextDirectories(
  entries: readonly import("node:fs").Dirent[],
  customNodesDirectory: string
): Promise<string[]> {
  if (!customNodesDirectory) return [];
  const repository = normalizedRepositoryUrl(
    "https://github.com/NikoDemon80/ComfyUI-H3-Motion-Context.git"
  );
  const directories = entries.filter((entry) => entry.isDirectory());
  const matches = await Promise.all(directories.map(async (entry) => {
    const directory = path.join(customNodesDirectory, entry.name);
    const exactName = entry.name.toLowerCase() === "comfyui-h3-motion-context";
    if (exactName) return directory;
    const remote = await gitRemoteUrl(directory);
    if (remote && normalizedRepositoryUrl(remote) === repository) return directory;
    return await directoryContainsMotionContextNodes(directory) ? directory : "";
  }));
  return matches.filter(Boolean);
}

function badRangeMatches(
  range: DependencyBadRange,
  version: string,
  revision: string
): boolean {
  const revisionMatch = Boolean(revision) && (
    range.revisionFrom === revision ||
    range.revisionTo === revision ||
    Boolean(range.revisionFrom && range.revisionTo &&
      range.revisionFrom <= revision && revision <= range.revisionTo)
  );
  if (revisionMatch) return true;
  if (!version || (!range.versionFrom && !range.versionTo)) return false;
  const atLeastFrom = !range.versionFrom || compareReleaseVersions(version, range.versionFrom) >= 0;
  const atMostTo = !range.versionTo || compareReleaseVersions(version, range.versionTo) <= 0;
  return atLeastFrom && atMostTo;
}

function compatibilityForNode(
  definition: CatalogCustomNodeDefinition,
  installed: boolean,
  version: string,
  revision: string,
  runtimeVerified: boolean,
  loadError: string,
  updateAvailable: boolean,
  compatibilityNotice: string,
  requiresRestart: boolean,
  t: Translate = createNativeTranslator(undefined).t
): Pick<CustomNodeStatus, "compatibilityState" | "compatibilityNotice"> {
  if (!installed) return { compatibilityState: "unknown", compatibilityNotice: "" };
  if (loadError) {
    return {
      compatibilityState: requiresRestart ? "warning" : "error",
      compatibilityNotice
    };
  }
  const knownBad = definition.knownBadRanges?.find((range) =>
    badRangeMatches(range, version, revision)
  );
  if (knownBad) return { compatibilityState: "error", compatibilityNotice: knownBad.reason };
  if (!version && definition.minimumVersion) {
    const versionNotice = t(uiKeys.nodeScan.versionUnknownGit, { minimum: definition.minimumVersion });
    return {
      compatibilityState: "warning",
      compatibilityNotice: joinUniqueNotices(versionNotice, compatibilityNotice)
    };
  }
  if (definition.minimumVersion && version &&
      compareReleaseVersions(version, definition.minimumVersion) < 0) {
    return {
      compatibilityState: "error",
      compatibilityNotice: t(uiKeys.nodeScan.versionBelowSentence, { current: version, minimum: definition.minimumVersion })
    };
  }
  if (updateAvailable || compatibilityNotice) {
    return { compatibilityState: "warning", compatibilityNotice };
  }
  return {
    compatibilityState: "supported",
    // A stopped ComfyUI cannot prove registration, but the local package and
    // version checks are enough for a green static pass. Runtime registration
    // remains a separate pending evidence axis until ComfyUI is available.
    compatibilityNotice: runtimeVerified
      ? t(uiKeys.nodeScan.runtimeCheckPending)
      : ""
  };
}

function joinUniqueNotices(...notices: string[]): string {
  return [...new Set(notices.flatMap((notice) => notice.split("；")).map((notice) => notice.trim()).filter(Boolean))].join("；");
}

export function availableComfyNodeIds(objectInfo: unknown): Set<string> {
  return objectInfo && typeof objectInfo === "object" && !Array.isArray(objectInfo)
    ? new Set(Object.keys(objectInfo as Record<string, unknown>))
    : new Set<string>();
}

export interface ComfyLogFileInfo {
  filename: string;
  size: number;
  modifiedAt: number;
}

/**
 * Find the log file belonging to the selected ComfyUI installation.
 *
 * ComfyUI Desktop and manual/portable installs use different locations, so
 * the scanner keeps the same candidate order used by the environment panel.
 * The filename is intentionally returned separately from the content so the
 * runtime log bridge can tail a growing file without rereading the whole log.
 */
export async function latestComfyLogFile(
  comfyRoot: string
): Promise<ComfyLogFileInfo | null> {
  const appData =
    process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming");
  const candidates: Array<{ filename: string; priority: number }> = [];
  const userDirectory = comfyRoot ? path.join(comfyRoot, "user") : "";
  if (userDirectory) {
    const entries = await fs.readdir(userDirectory, { withFileTypes: true }).catch(() => []);
    candidates.push(
      ...entries
        .filter((entry) => entry.isFile() && /^comfyui.*\.log$/i.test(entry.name))
        .map((entry) => ({
          filename: path.join(userDirectory, entry.name),
          priority: 0
        }))
    );
  }
  if (comfyRoot) {
    candidates.push({
      filename: path.join(comfyRoot, "logs", "comfyui.log"),
      priority: 0
    });
  }
  candidates.push({
    filename: path.join(appData, "ComfyUI", "logs", "comfyui.log"),
    priority: 1
  });
  const available = (
    await Promise.all(
      candidates.map(async (candidate) => ({
        ...candidate,
        stat: await fs.stat(candidate.filename).catch(() => null)
      }))
    )
  )
    .filter((item) => item.stat?.isFile() && (item.stat.size ?? 0) > 0)
    .sort((left, right) =>
      left.priority - right.priority ||
      (right.stat?.mtimeMs ?? 0) - (left.stat?.mtimeMs ?? 0)
    );
  const selected = available[0];
  return selected?.stat
    ? {
        filename: selected.filename,
        size: selected.stat.size ?? 0,
        modifiedAt: selected.stat.mtimeMs ?? 0
      }
    : null;
}

export async function readLatestComfyLog(
  comfyRoot: string
): Promise<{ content: string; modifiedAt: number; filename?: string }> {
  const selected = await latestComfyLogFile(comfyRoot);
  if (!selected) return { content: "", modifiedAt: 0 };
  return {
    content: await fs.readFile(selected.filename, "utf8").catch(() => ""),
    modifiedAt: selected.modifiedAt,
    filename: selected.filename
  };
}

export interface H3PromptWriterRuntimeProbe {
  loaded: boolean | null;
  error: string;
  notice: string;
}

interface H3PromptWriterRuntimeDiagnostics {
  status?: unknown;
  message?: unknown;
  error?: unknown;
  return_code_hex?: unknown;
  gpu_offload?: unknown;
  backend?: unknown;
}

/**
 * The Prompt Writer 0.3.x diagnostic endpoint runs a small native probe which
 * can report `gpu_offload: false` before the ComfyUI Python process has loaded
 * its CUDA backend. That probe is useful evidence, but it must not override
 * the app's torch-first shared llama-cpp-python probe (the latter is the
 * authoritative check used before a Gemma/Qwen GGUF request).
 */
function promptWriterDiagnosticNotice(
  diagnostics: H3PromptWriterRuntimeDiagnostics | undefined, t: Translate = createNativeTranslator(undefined).t
): string {
  if (!diagnostics || String(diagnostics.status ?? "").toLowerCase() !== "ok") return "";
  const backend = typeof diagnostics.backend === "string"
    ? diagnostics.backend.trim()
    : "";
  if (diagnostics.gpu_offload === false && !backend) {
    return t(uiKeys.nodeScan.writerDiagnostic);
  }
  return "";
}

export async function inspectH3PromptWriterRuntime(
  serviceRoot: string,
  runtimeEndpoint: string, t: Translate = createNativeTranslator(undefined).t
): Promise<H3PromptWriterRuntimeProbe> {
  if (!serviceRoot || !runtimeEndpoint) {
    return { loaded: null, error: "", notice: "" };
  }
  try {
    const statusResponse = await fetch(`${serviceRoot}${runtimeEndpoint}`, {
      signal: AbortSignal.timeout(5_000)
    });
    if (!statusResponse.ok) {
      return {
        loaded: false,
        error: t(uiKeys.nodeScan.writerStatusUnavailable, { status: statusResponse.status }),
        notice: ""
      };
    }
    const modelsResponse = await fetch(`${serviceRoot}/h3studio/models`, {
      signal: AbortSignal.timeout(5_000)
    });
    if (!modelsResponse.ok) {
      return {
        loaded: false,
        error: t(uiKeys.nodeScan.writerModelsUnavailable, { status: modelsResponse.status }),
        notice: ""
      };
    }
    const modelBody = await modelsResponse.json().catch(() => ({})) as {
      models?: unknown;
    };
    const modelCount = Array.isArray(modelBody.models) ? modelBody.models.length : 0;
    let error = "";
    const diagnosticsResponse = await fetch(
      `${serviceRoot}/h3studio/runtime/gguf/diagnostics`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh: true }),
        signal: AbortSignal.timeout(20_000)
      }
    ).catch(() => null);
    let diagnosticNotice = "";
    if (diagnosticsResponse?.ok) {
      const diagnosticsBody = await diagnosticsResponse.json().catch(() => ({})) as {
        diagnostics?: H3PromptWriterRuntimeDiagnostics;
      };
      const diagnostics = diagnosticsBody.diagnostics;
      const status = String(diagnostics?.status ?? "").toLowerCase();
      const detail = [diagnostics?.message, diagnostics?.error]
        .filter((value) => typeof value === "string" && value.trim())
        .join("：");
      const code = String(diagnostics?.return_code_hex ?? "").toUpperCase();
      if (status === "crashed" && (code === "0XC000001D" || /illegal instruction|非法指令/iu.test(detail))) {
        error = t(uiKeys.nodeScan.writerCrash, { code: code || "0xC000001D", detail: detail ? `（${detail}）` : "" });
      } else if (["crashed", "timeout", "invalid_response"].includes(status)) {
        error = t(uiKeys.nodeScan.writerTestFailed, { reason: detail || status });
      }
      diagnosticNotice = promptWriterDiagnosticNotice(diagnostics, t);
    }
    return {
      loaded: !error,
      error,
      notice: [
        modelCount
          ? t(uiKeys.nodeScan.writerModelsFound, { count: modelCount })
          : t(uiKeys.nodeScan.writerNoModels),
        diagnosticNotice
      ].filter(Boolean).join("；")
    };
  } catch {
    return {
      // A stopped/offline ComfyUI is an unknown state, not an import failure.
      // Keep the file scan useful while allowing a connected service to prove
      // the node through /h3studio/status and /h3studio/models below.
      loaded: null,
      error: "",
      notice: ""
    };
  }
}

export async function scanCustomNodes(
  comfyRoot: string,
  settings: Settings,
  latestSpectrumVersion = "",
  runtimeBaseUrl = "",
  latestMotionContextVersion = "",
  latestNodeVersions: Readonly<Record<string, string>> = {},
  runtimeEvidence?: { nodeIds: Set<string> | null; latestVersionSources?: Readonly<Record<string, string>> }
): Promise<CustomNodeStatus[]> {
  const t = createNativeTranslator(settings.uiLocale).t;
  const customNodesDirectory = comfyRoot
    ? path.join(comfyRoot, "custom_nodes")
    : "";
  const entries = customNodesDirectory
    ? await fs.readdir(customNodesDirectory, { withFileTypes: true }).catch(() => [])
    : [];
  const installedDirectories = new Map(
    entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => [entry.name.toLowerCase(), path.join(customNodesDirectory, entry.name)])
  );
  const motionContextDirectories = await findMotionContextDirectories(entries, customNodesDirectory);
  const serviceRoot = (runtimeBaseUrl || settings.comfyUrl).replace(/\/+$/, "");
  const serviceNodeIds = runtimeEvidence ? runtimeEvidence.nodeIds : await fetch(
    `${serviceRoot}/object_info`,
    { signal: AbortSignal.timeout(5_000) }
  )
    .then(async (response) => response.ok
      ? availableComfyNodeIds(await response.json())
      : null)
    .catch(() => null);
  const promptWriterEndpoint = customNodeCatalog.find(
    (definition) => definition.id === "minimax-h3-prompt-writer"
  )?.runtimeEndpoint;
  const h3PromptWriterRuntime = await inspectH3PromptWriterRuntime(
    promptWriterEndpoint ? serviceRoot : "",
    promptWriterEndpoint || "", t
  );

  const revisionCache = new Map<string, Promise<string>>();
  const readRevision = (directory: string): Promise<string> => {
    if (!directory) return Promise.resolve("");
    const cached = revisionCache.get(directory);
    if (cached) return cached;
    const pending = readComfyGitRevision(directory, true);
    revisionCache.set(directory, pending);
    return pending;
  };
  const revisionDateCache = new Map<string, Promise<string>>();
  const readRevisionDate = (directory: string): Promise<string> => {
    if (!directory) return Promise.resolve("");
    const cached = revisionDateCache.get(directory);
    if (cached) return cached;
    const pending = readComfyGitCommitDate(directory);
    revisionDateCache.set(directory, pending);
    return pending;
  };
  return Promise.all(customNodeCatalog.map(async (definition) => {
    const matchedName = definition.aliases.find((alias) =>
      installedDirectories.has(alias.toLowerCase())
    );
    const exactDirectory = matchedName
      ? installedDirectories.get(matchedName.toLowerCase()) ?? ""
      : "";
    const directory = definition.id === "h3-motion-context"
      ? exactDirectory || motionContextDirectories[0] || ""
      : exactDirectory;
    const duplicateDirectories = definition.id === "h3-motion-context"
      ? motionContextDirectories.filter((candidate) => candidate !== directory)
      : [];
    let compatibilityError = "";
    let compatibilityNotice = "";
    let updateNotice = "";
    let optionalUpdateRecommended = false;
    if (definition.id === KONOHAMARU_NODE_ID && directory) {
      const problems = await konohamaruRuntimeProblems(directory, t);
      if (problems.length) {
        compatibilityError = t(uiKeys.konohamaruRuntime.scanFailed, { problems: problems.join(t(uiKeys.nodeInstaller.listSeparator)) });
        compatibilityNotice = t(uiKeys.konohamaruRuntime.scanRepair);
        updateNotice = compatibilityNotice;
        optionalUpdateRecommended = true;
      }
    } else if (definition.id === "video-helper-suite" && directory) {
      compatibilityError = await Promise.all([
        fs.readFile(path.join(directory, "videohelpersuite", "utils.py"), "utf8"),
        fs.readFile(path.join(directory, "videohelpersuite", "nodes.py"), "utf8"),
        fs.readFile(
          path.join(directory, "videohelpersuite", "load_video_nodes.py"),
          "utf8"
        )
      ])
        .then(([utilsSource, nodesSource, loadVideoSource]) =>
          videoHelperBatchCompatible(utilsSource, nodesSource, loadVideoSource)
            ? ""
            : t(uiKeys.nodeScan.vhsOld)
        )
        .catch(() => t(uiKeys.nodeScan.vhsUnreadable));
    } else if (definition.id === "ltx-video" && directory) {
      compatibilityError = await fs
        .readFile(path.join(directory, "low_vram_loaders.py"), "utf8")
        .then((source) =>
          ltxAudioVaeCompatible(source)
            ? ""
            : t(uiKeys.nodeScan.ltxOld)
        )
        .catch(() => t(uiKeys.nodeScan.ltxUnreadable));
    } else if (definition.id === "seedvr2" && directory) {
      compatibilityError = await Promise.all([
        fs.readFile(path.join(directory, "src", "interfaces", "dit_model_loader.py"), "utf8"),
        fs.readFile(path.join(directory, "src", "interfaces", "vae_model_loader.py"), "utf8"),
        fs.readFile(path.join(directory, "src", "interfaces", "video_upscaler.py"), "utf8")
      ])
        .then(() => "")
        .catch(() => t(uiKeys.nodeScan.seedVrOld));
    } else if (definition.id === "kjnodes" && directory) {
      const previewSourceAvailable = await fs
        .readFile(path.join(directory, "nodes", "preview_override_node.py"), "utf8")
        .then((source) => source.includes("ModelPreviewOverrideKJ"))
        .catch(() => false);
      optionalUpdateRecommended = !previewSourceAvailable;
      updateNotice = !previewSourceAvailable
        ? t(uiKeys.nodeScan.taeMissing)
        : serviceNodeIds !== null && !serviceNodeIds.has("ModelPreviewOverrideKJ")
          ? t(uiKeys.nodeScan.taeRestart)
          : "";
    } else if (definition.id === "comfyui-qwenvl-lora" && directory) {
      const source = await fs
        .readFile(path.join(directory, "nodes.py"), "utf8")
        .catch(() => "");
      if (source && (qwenVlNeedsComfyDesktopLoggingShim(source) || qwenVlNeedsCooperativeInterrupt(source) || !qwenVlSupportsLongOutput(source))) {
        // This is a file-level compatibility check, not runtime proof. It
        // lets an offline scan explain why the node can be installed yet fail
        // later on ComfyUI Desktop, and gives the installer a deterministic
        // repair target for every machine/data directory.
        const notice = [
          qwenVlNeedsComfyDesktopLoggingShim(source) ? t(uiKeys.nodeScan.qwenLogging) : "",
          qwenVlNeedsCooperativeInterrupt(source) ? t(uiKeys.nodeScan.qwenCancellation) : "",
          !qwenVlSupportsLongOutput(source) ? t(uiKeys.nodeScan.qwenOutput) : "",
          t(uiKeys.nodeScan.repairRestart)
        ].filter(Boolean).join("；");
        compatibilityNotice = notice;
        updateNotice = notice;
        optionalUpdateRecommended = true;
      }
    } else if (definition.id === "minimax-h3-prompt-writer" && directory) {
      const sources = await Promise.all([
        "backend/models/gguf_adapters.py", "backend/runtime_diagnostics.py"
      ].map((filename) => fs.readFile(path.join(directory, filename), "utf8").catch(() => "")));
      if (sources.some((source) => patchH3PromptWriterLlamaCppCompatibility(source) !== source)) {
        const notice = t(uiKeys.nodeScan.writerApiOld);
        compatibilityNotice = notice;
        updateNotice = notice;
        optionalUpdateRecommended = true;
      }
    } else if (definition.id === "comfyui-multimodal-prompt-nodes" && directory) {
      const [visionSource, discoverySource] = await Promise.all([
        fs.readFile(path.join(directory, "vision_llm_node.py"), "utf8").catch(() => ""),
        fs.readFile(path.join(directory, "local_gguf_utils.py"), "utf8").catch(() => "")
      ]);
      const qwen38Compatible = !visionSource ||
        multimodalPromptRecognizesQwen38(visionSource);
      const projectorDiscoveryCompatible = !discoverySource ||
        discoverySource.includes("def _is_mmproj_filename(");
      const adaptiveGenerationCompatible = !visionSource ||
        (
          multimodalPromptSupportsAdaptiveGeneration(visionSource) &&
          visionSource.includes("/local-video-studio/multimodal-prompt/diagnostics")
        );
      const leanLogitsCompatible = !visionSource || multimodalPromptSupportsLeanLogits(visionSource);
      if (!qwen38Compatible || !projectorDiscoveryCompatible || !adaptiveGenerationCompatible || !leanLogitsCompatible) {
        const notice = !qwen38Compatible || !projectorDiscoveryCompatible
          ? t(uiKeys.nodeScan.projectorOld)
          : !adaptiveGenerationCompatible
            ? t(uiKeys.nodeScan.contextOld)
            : t(uiKeys.nodeScan.logitsOld);
        compatibilityNotice = notice;
        updateNotice = notice;
        optionalUpdateRecommended = true;
      }
    }
    const localVersion = await readLocalNodeVersion(directory);
    const version = localVersion.version;
    // Semantic releases, rolling repositories, and fixed revisions use
    // different update rules. Keep that distinction in the scanner so the
    // renderer can present one consistent version model without exposing the
    // underlying detection source.
    const versionMode = definition.versionMode ?? "release";
    const revisionDate = versionMode === "rolling"
      ? await readRevisionDate(directory)
      : "";
    // Git-backed packages report their exact commit. Bundled app-owned nodes
    // have no .git directory, so their VERSION is the immutable package
    // revision used by the same compatibility gate.
    const detectedRevision = definition.source === "bundled"
      ? version
      : await readRevision(directory);
    const sourceRemote = definition.id === "comfyui-gguf" && directory
      ? await gitRemoteUrl(directory)
      : "";
    if (definition.id === "comfyui-gguf" && directory &&
        normalizedRepositoryUrl(sourceRemote) !== normalizedRepositoryUrl(definition.repositoryUrl)) {
      compatibilityError = sourceRemote
        ? t(uiKeys.nodeScan.ggufWrongOrigin)
        : t(uiKeys.nodeScan.ggufUnknownOrigin);
      updateNotice = t(uiKeys.nodeScan.ggufUpdate);
    }
    const belowRecommendedVersion = Boolean(
      versionMode === "release" && directory && version && definition.recommendedVersion &&
      compareReleaseVersions(version, definition.recommendedVersion) < 0
    );
    if (belowRecommendedVersion) {
      updateNotice = joinUniqueNotices(
        updateNotice,
        t(uiKeys.nodeScan.recommendedVersion, { current: version, recommended: String(definition.recommendedVersion) })
      );
    }
    const belowMinimumVersion = Boolean(
      directory && definition.minimumVersion &&
      (!version || compareReleaseVersions(version, definition.minimumVersion) < 0)
    );
    if (!compatibilityError && belowMinimumVersion) {
      compatibilityError = version
        ? t(uiKeys.nodeScan.versionBelow, { current: version, minimum: String(definition.minimumVersion) })
        : "";
      compatibilityNotice = version
        ? ""
        : t(uiKeys.nodeScan.versionUnknown, { minimum: String(definition.minimumVersion) });
    }
    // Keep the two positional values for callers from older builds while all
    // catalog entries can now receive the same cached GitHub release lookup.
    const remoteVersion = latestNodeVersions[definition.id] ||
      (definition.id === "spectrum-minimax-h3"
        ? latestSpectrumVersion
        : definition.id === "h3-motion-context"
          ? latestMotionContextVersion
          : "") || (definition.releaseSource === "github-release" ? "" : definition.latestVersion || "");
    const latestVersion = versionMode === "release" && /^v?\d+(?:[.-]\d+)+(?:[-+][0-9A-Za-z.-]+)?$/u.test(remoteVersion)
      ? normalizeReleaseVersion(remoteVersion)
      : "";
    if (directory && definition.installRevision &&
        detectedRevision.toLowerCase() !== definition.installRevision.toLowerCase()) {
      const detectedLabel = detectedRevision || t(uiKeys.nodeScan.unread);
      if (definition.installRevisionPolicy === "recommended" ||
          definition.compatibleInstalledRevisions?.includes(detectedRevision.toLowerCase())) {
        optionalUpdateRecommended = true;
        if (!belowRecommendedVersion) {
          const shortRevision = (value: string) => /^[a-f0-9]{40}$/i.test(value) ? value.slice(0, 8) : value;
          updateNotice = joinUniqueNotices(updateNotice,
            t(uiKeys.nodeScan.recommendedRevision, { current: shortRevision(detectedLabel), recommended: shortRevision(definition.installRevision) }));
        }
      } else {
        compatibilityError = compatibilityError ||
          t(uiKeys.nodeScan.revisionMismatch, { current: detectedLabel, required: definition.installRevision });
      }
    }
    const requiredNodeTypes = definition.nodeTypes;
    // Prompt Writer exposes a more specific runtime contract than
    // /object_info. If its status/models endpoints respond, use that as
    // runtime evidence even when ComfyUI's broad object-info request is
    // temporarily unavailable during startup.
    const runtimeVerified = serviceNodeIds !== null || (
      definition.id === "minimax-h3-prompt-writer" &&
      h3PromptWriterRuntime.loaded === true
    );
    const runtimeMissingNodeTypes = serviceNodeIds !== null && requiredNodeTypes
      ? requiredNodeTypes.filter((nodeType) => !serviceNodeIds.has(nodeType))
      : [];
    const endpointRuntimeFailed = definition.id === "minimax-h3-prompt-writer" &&
      Boolean(directory) && runtimeVerified && h3PromptWriterRuntime.loaded === false;
    const runtimeRepairable = endpointRuntimeFailed || Boolean(
      directory && runtimeVerified && requiredNodeTypes?.length &&
      runtimeMissingNodeTypes.length === requiredNodeTypes.length
    );
    const registered = definition.runtimeEndpoint
      ? h3PromptWriterRuntime.loaded !== false
      : !runtimeVerified || !requiredNodeTypes ||
        runtimeMissingNodeTypes.length === 0;
    const pendingRestartError = Boolean(directory) && !compatibilityError &&
      requiredNodeTypes && runtimeVerified && !registered
      ? runtimeRepairable
        ? t(uiKeys.nodeScan.registrationRepair, { nodes: runtimeMissingNodeTypes.join(t(uiKeys.nodeInstaller.listSeparator)) })
        : t(uiKeys.nodeScan.registrationRestart, { nodes: runtimeMissingNodeTypes.join(t(uiKeys.nodeInstaller.listSeparator)) })
      : "";
    const duplicateNotice = duplicateDirectories.length
      ? definition.id === "h3-motion-context"
        ? t(uiKeys.nodeScan.motionDuplicates, { count: duplicateDirectories.length + 1 })
          : ""
      : "";
    const writerLoadError = definition.id === "minimax-h3-prompt-writer" && directory
      ? h3PromptWriterRuntime.error : "";
    const loadError = compatibilityError || writerLoadError || pendingRestartError;
    // App-owned restart state follows the branch that produced the error.
    // Preserve matching of unmodified native Writer diagnostics.
    const requiresRestart = !compatibilityError && (writerLoadError
      ? /尚未加载|重启/u.test(writerLoadError)
      : Boolean(pendingRestartError) && runtimeRepairable);
    const updateAvailable = Boolean(
      compatibilityError || optionalUpdateRecommended ||
      belowRecommendedVersion
    );
    const compatibility = compatibilityForNode(
      definition,
      Boolean(directory),
      version,
      detectedRevision,
      runtimeVerified,
      loadError,
      updateAvailable,
      joinUniqueNotices(
        compatibilityNotice,
        updateNotice,
        pendingRestartError,
        duplicateNotice
      ),
      requiresRestart,
      t
    );
    return {
      id: definition.id,
      name: definition.name,
      purpose: definition.purpose,
      repositoryUrl: definition.repositoryUrl,
      installed: Boolean(directory),
      loaded: Boolean(directory) && !loadError && registered,
      runtimeVerified,
      runtimeMissingNodeTypes,
      runtimeRepairable,
      loadError,
      updateNotice,
      runtimeNotice: definition.id === "minimax-h3-prompt-writer"
        ? h3PromptWriterRuntime.notice
        : "",
      directory,
      required: definition.required,
      version,
      versionMode,
      revisionDate,
      versionSource: localVersion.source || (detectedRevision ? ".git/HEAD" : ""),
      minimumVersion: definition.minimumVersion ?? "",
      recommendedVersion: definition.recommendedVersion ?? "",
      latestVersion,
      ...(runtimeEvidence?.latestVersionSources?.[definition.id]
        ? { latestVersionSource: runtimeEvidence.latestVersionSources[definition.id] } : {}),
      detectedRevision,
      installRevision: definition.installRevision ?? "",
      sourceRemote,
      revisionDirtyState: undefined,
      compatibilityState: compatibility.compatibilityState,
      compatibilityNotice: compatibility.compatibilityNotice,
      compatibilityEvidence: definition.compatibilityEvidence
        ? [...definition.compatibilityEvidence]
        : [],
      knownBadRanges: definition.knownBadRanges ? [...definition.knownBadRanges] : [],
      duplicateDirectories,
      runtimeRequirement: localizeNodeRuntimeRequirement(definition.id, definition.runtimeRequirement ?? "", t),
      bulkInstall: definition.bulkInstall !== false,
      appInstallable: definition.appInstallable !== false,
      updateAvailable
    };
  }));
}
