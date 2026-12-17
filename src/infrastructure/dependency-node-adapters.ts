import { createTranslator, type Translate } from "../core/i18n.js";
import { uiKeys } from "../core/i18n-keys.js";
import { promises as fs } from "node:fs";
import path from "node:path";
import { H3_REWRITER_NODE_MAX_OUTPUT_TOKENS } from "../core/h3-prompt.js";
import { patchMultimodalPromptLeanLogits } from "./multimodal-prompt-logits.js";
import {
  ltxAudioVaeCompatible,
  videoHelperBatchCompatible
} from "./dependency-compatibility.js";
import {
  DEPTH_ANYTHING_V2_SMALL_REPOSITORY
} from "../core/catalog/models/depth-anything.js";
import {
  DEPTH_ANYTHING_V2_SMALL_METADATA_RELATIVE_DIRECTORY,
  depthAnythingBuiltinMetadataFile
} from "./depth-anything-metadata.js";
import { KONOHAMARU_NEURAL_UPSTREAM_RELEASE } from "../core/catalog/dependencies/konohamaru.js";
import {
  KONOHAMARU_VIDEO2DLSSNR_SOURCE_FILENAME,
  konohamaruVideo2dlssnrSource
} from "./konohamaru-video2dlssnr.js";

const defaultNodeAdapterTranslator = createTranslator().t;

export {
  KONOHAMARU_VIDEO2DLSSNR_SOURCE_FILENAME,
  konohamaruVideo2dlssnrSource
};

function replaceRequired(source: string, before: string, after: string, label: string, t: Translate = defaultNodeAdapterTranslator): string {
  if (source.includes(after)) return source;
  if (!source.includes(before)) {
    throw new Error(t(uiKeys.nodeAdapter.sourceMissing, { package: "MMH3 Ultimate Upscale", part: label }));
  }
  return source.replace(before, after);
}

const konohamaruNeuralUpstreamPatchMarker =
  "# Local Video Studio neural-upstream runtime compatibility layer";
const konohamaruFrameCountPatchMarker =
  "# Local Video Studio full-video frame-count compatibility layer";

export const konohamaruNeuralUpstreamPatchFiles = [
  "__init__.py",
  "dlss_engine/core/paths.py",
  "dlss_engine/core/runtime.py",
  "dlss_engine/video/processor.py",
  "dlss_engine/frame_interpolation/processor.py",
  KONOHAMARU_VIDEO2DLSSNR_SOURCE_FILENAME
] as const;

function replaceKonohamaruRequired(
  source: string,
  before: string,
  after: string,
  label: string, t: Translate = defaultNodeAdapterTranslator
): string {
  if (source.includes(after)) return source;
  if (!source.includes(before)) {
    throw new Error(t(uiKeys.nodeAdapter.sourceMissing, { package: "ComfyUI-NVIDIA-DLSS-Frame-Interpolation", part: label }));
  }
  return source.replace(before, after);
}

export function patchKonohamaruPathsSource(source: string, t: Translate = defaultNodeAdapterTranslator): string {
  let patched = source.replace(/\r\n?/gu, "\n");
  if (!patched.includes(konohamaruNeuralUpstreamPatchMarker)) {
    patched = replaceKonohamaruRequired(
      patched,
      'ADDON = HOST_DIR / "renodx-dlss5.addon64"',
      'ADDON = HOST_DIR / "nvngx.dll.addon64"',
      t(uiKeys.nodeAdapter.addonPath), t
    );
    patched = replaceKonohamaruRequired(
      patched,
      'for name in ("nvngx.dll", "renodx-dlss5.addon64", "nvngx_dlssnr.dll", "_nvngx.dll"):',
      'for name in ("nvngx.dll", "nvngx.dll.addon64", "nvngx_dlssnr.dll", "_nvngx.dll"):',
      t(uiKeys.nodeAdapter.wineLinks), t
    );
    patched = patched.replace(
      'ADDON = HOST_DIR / "nvngx.dll.addon64"',
      `${konohamaruNeuralUpstreamPatchMarker}\nADDON = HOST_DIR / "nvngx.dll.addon64"`
    );
  }
  const video2dlssnrPathMarker =
    "# Local Video Studio video2dlssnr temporal video backend path";
  if (!patched.includes(video2dlssnrPathMarker) && patched.includes("NEURAL_RUNTIME = HOST_DIR")) {
    patched = replaceKonohamaruRequired(
      patched,
      'NEURAL_RUNTIME = HOST_DIR / "nvngx_dlssnr.dll"',
      [
        'NEURAL_RUNTIME = HOST_DIR / "nvngx_dlssnr.dll"',
        video2dlssnrPathMarker,
        'VIDEO2DLSSNR_RUNTIME_DIR = ROOT / "bin" / "runtime" / "video2dlssnr"',
        'VIDEO2DLSSNR_EXE = VIDEO2DLSSNR_RUNTIME_DIR / "video2dlssnr.exe"'
      ].join("\n"),
      t(uiKeys.nodeAdapter.videoRuntimePath), t
    );
  }
  return patched;
}

function replaceKonohamaruFeatureVerifier(source: string, t: Translate = defaultNodeAdapterTranslator): string {
  const start = source.indexOf("def verify_feature_18(");
  const end = start >= 0 ? source.indexOf("@dataclass", start) : -1;
  if (start < 0 || end < 0) {
    throw new Error(t(uiKeys.nodeAdapter.sourceMissing, { package: "ComfyUI-NVIDIA-DLSS-Frame-Interpolation", part: "feature-18 verifier" }));
  }
  const verifier = [
    konohamaruNeuralUpstreamPatchMarker,
    "def verify_feature_18(",
    "    worker_logs: list[str], reshade_log: str | None = None",
    ") -> dict[str, object]:",
    "    if reshade_log is None:",
    "        reshade_log_path = RESHADE_LOG",
    "        reshade_log = (",
    "            reshade_log_path.read_text(encoding=\"utf-8\", errors=\"replace\")",
    "            if reshade_log_path.exists()",
    "            else \"\"",
    "        )",
    "    # neural-upstream runs feature 18 at render resolution, then lets the",
    "    # ordinary DLSS SR path perform the requested output upscaling.",
    "    upstream_addon_loaded = \"DLSS5 NR Pre-Upscale\" in reshade_log",
    "    upstream_feature_created = bool(re.search(",
    "        r\"SNIPPET CreateFeature\\(18,\\s*[^)]*\\)\\s*->\\s*0x0*1\\b\",",
    "        reshade_log,",
    "    ))",
    "    upstream_feature_evaluated = \"ran=1 rebound colour\" in reshade_log",
    "    upstream_verified = upstream_addon_loaded and upstream_feature_created and upstream_feature_evaluated",
    "    legacy_feature_created = \"feature 18 created via the signed snippet\" in reshade_log",
    "    legacy_feature_evaluated = \"inline feature 18 evaluation succeeded\" in reshade_log",
    "    runtime_initialized = \"signed DLSSNR 310.8.0 D3D12 runtime initialized\" in reshade_log",
    "    legacy_verified = runtime_initialized and legacy_feature_created and legacy_feature_evaluated",
    "    if not (upstream_verified or legacy_verified):",
    "        evidence = \"\\n\".join(",
    "            line",
    "            for line in reshade_log.splitlines()",
    "            if \"DLSS 5 Neural Rendering\" in line",
    "            or \"DLSSNR\" in line",
    "            or \"DLSS5 NR Pre-Upscale\" in line",
    "            or \"SNIPPET CreateFeature(18\" in line",
    "            or \"feature 18\" in line",
    "        )",
    "        raise RuntimeError(",
    "            \"The carrier render completed, but neither neural-upstream render-resolution \"",
    "            \"enhancement nor legacy signed DLSSNR feature-18 execution was verified.\\n\"",
    "            + (evidence[-6000:] or \"ReShade produced no DLSSNR evidence.\")",
    "        )",
    "    carrier_matches = re.findall(",
    "        r\"DLSS carrier ready:.*result=0x([0-9A-Fa-f]{8})\", \"\\n\".join(worker_logs)",
    "    )",
    "    return {",
    "        \"reshade_log\": reshade_log,",
    "        \"nr_upscaling_active\": legacy_verified and \"[upscaling]\" in reshade_log,",
    "        \"nr_enhancement_active\": upstream_verified or legacy_feature_evaluated,",
    "        \"neural_pipeline\": (",
    "            \"neural-upstream-render-resolution\" if upstream_verified",
    "            else \"renodx-direct-feature18\"",
    "        ),",
    "        \"nr_native_fallback\": \"NR upscaling fell back to native\" in reshade_log,",
    "        \"carrier_create_result\": (",
    "            f\"0x{carrier_matches[-1].upper()}\" if carrier_matches else \"unreported\"",
    "        ),",
    "        \"feature_18_confirmed\": True,",
    "        \"evidence\": [",
    "            line",
    "            for line in reshade_log.splitlines()",
    "            if \"signed DLSSNR\" in line",
    "            or \"DLSS5 NR Pre-Upscale\" in line",
    "            or \"SNIPPET CreateFeature(18\" in line",
    "            or \"ran=1 rebound colour\" in line",
    "            or \"feature 18 created\" in line",
    "            or \"feature 18 evaluation succeeded\" in line",
    "            or \"NR upscaling fell back\" in line",
    "        ],",
    "    }",
    "",
  ].join("\n");
  return `${source.slice(0, start)}${verifier}${source.slice(end)}`;
}

export function patchKonohamaruRuntimeSource(source: string, t: Translate = defaultNodeAdapterTranslator): string {
  let patched = source.replace(/\r\n?/gu, "\n");
  if (patched.includes(konohamaruNeuralUpstreamPatchMarker)) return patched;
  patched = replaceKonohamaruRequired(
    patched,
    '"release": "RenoDX DLSS5 runtime (unlocked)",',
    `"release": "neural-upstream ${KONOHAMARU_NEURAL_UPSTREAM_RELEASE} add-on (app-managed)",`,
    t(uiKeys.nodeAdapter.runtimeRelease), t
  );
  patched = replaceKonohamaruRequired(
    patched,
    'f"RenoDX add-on: {runtime_bundle.get(\'addon\', {}).get(\'path\', \'unavailable\')}",',
    'f"DLSS5 add-on: {runtime_bundle.get(\'addon\', {}).get(\'path\', \'unavailable\')}",',
    t(uiKeys.nodeAdapter.runtimeFailure), t
  );
  patched = replaceKonohamaruRequired(
    patched,
    '        RUNTIME / "renodx-dlss5.addon64",\n',
    '        RUNTIME / "renodx-dlss5.addon64",\n        RUNTIME / "nvngx.dll.addon64",\n',
    t(uiKeys.nodeAdapter.flatRuntimeCheck), t
  );
  patched = replaceKonohamaruRequired(
    patched,
    '"Move host files (nvngx.dll, dxgi.dll, renodx-dlss5.addon64, ReShade.ini, "',
    '"Move host files (nvngx.dll, dxgi.dll, nvngx.dll.addon64, ReShade.ini, "',
    t(uiKeys.nodeAdapter.flatRuntimeError), t
  );
  return replaceKonohamaruFeatureVerifier(patched, t);
}

export function patchKonohamaruProcessorSource(source: string, t: Translate = defaultNodeAdapterTranslator): string {
  let patched = source.replace(/\r\n?/gu, "\n");
  if (!patched.includes(konohamaruFrameCountPatchMarker)) {
    patched = replaceKonohamaruRequired(
      patched,
      [
        "            else:",
        '                frame_count = int(metadata["frames"])',
        "                if frame_count <= 0:",
        '                    exact = ffmpeg.probe_video(source, count_mode="exact")',
        '                    frame_count = int(exact["frames"])',
        '                    metadata["frames"] = frame_count',
        '                    metadata["frame_count_source"] = exact["frame_count_source"]'
      ].join("\n"),
      [
        "            else:",
        `                ${konohamaruFrameCountPatchMarker}`,
        '                frame_count = int(metadata["frames"])',
        '                duration_seconds = float(metadata.get("duration", 0.0) or 0.0)',
        '                expected_frame_count = duration_seconds * float(metadata.get("fps", 0.0) or 0.0)',
        "                # Some MP4 files expose nb_frames=1 even though the stream contains the full clip.",
        "                # Compare the metadata count with duration × FPS before trusting it.",
        "                if frame_count <= 0 or (",
        "                    expected_frame_count > max(1.5, frame_count * 1.5)",
        "                ):",
        '                    exact = ffmpeg.probe_video(source, count_mode="exact")',
        '                    frame_count = int(exact["frames"])',
        '                    metadata["frames"] = frame_count',
        '                    metadata["frame_count_source"] = exact["frame_count_source"]'
      ].join("\n"),
      t(uiKeys.nodeAdapter.videoFrameCheck), t
    );
  }
  const video2dlssnrImport =
    "from .video2dlssnr import convert_video_video2dlssnr";
  const fullVideoProcessor = patched.includes("def convert_video(");
  if (fullVideoProcessor && !patched.includes(video2dlssnrImport)) {
    patched = replaceKonohamaruRequired(
      patched,
      "from .sizing import resolve_native_settings, resolve_output_size, resolve_upscaling_mode",
      [
        "from .sizing import resolve_native_settings, resolve_output_size, resolve_upscaling_mode",
        video2dlssnrImport
      ].join("\n"),
      "video2dlssnr backend import", t
    );
  }
  const video2dlssnrDispatchMarker =
    "# Local Video Studio video2dlssnr temporal video backend dispatch";
  if (fullVideoProcessor && !patched.includes(video2dlssnrDispatchMarker)) {
    patched = replaceKonohamaruRequired(
      patched,
      "    is_preview = preview_seconds is not None or preview_frames is not None\n",
      [
        "    is_preview = preview_seconds is not None or preview_frames is not None",
        video2dlssnrDispatchMarker,
        "    return convert_video_video2dlssnr(",
        "        source,",
        "        options,",
        "        progress,",
        "        output_directory=output_directory,",
        "        jobs_directory=jobs_directory,",
        "        logs_directory=logs_directory,",
        "    )",
        ""
      ].join("\n"),
      "video2dlssnr backend dispatch", t
    );
  }
  if (patched.includes(konohamaruNeuralUpstreamPatchMarker)) return patched;
  patched = replaceKonohamaruRequired(
    patched,
    '                "pipeline": "renodx-dlssnr-feature18",',
    `                ${konohamaruNeuralUpstreamPatchMarker}\n                "pipeline": "neural-upstream-dlssnr-feature18",`,
    t(uiKeys.nodeAdapter.videoPipeline), t
  );
  patched = replaceKonohamaruRequired(
    patched,
    '                "nr_native_fallback": nr_native_fallback,\n',
    '                "nr_native_fallback": nr_native_fallback,\n                "nr_enhancement_active": bool(feature_evidence["nr_enhancement_active"]),\n                "neural_pipeline": feature_evidence["neural_pipeline"],\n',
    t(uiKeys.nodeAdapter.videoNeural), t
  );
  return patched.replace(
    '                    f"{HOST_DIR.name}/renodx-dlss5.addon64",',
    '                    f"{HOST_DIR.name}/nvngx.dll.addon64",'
  );
}

function patchKonohamaruFrameInterpolationProcessorSource(source: string, t: Translate = defaultNodeAdapterTranslator): string {
  let patched = source.replace(/\r\n?/gu, "\n");
  if (patched.includes(konohamaruFrameCountPatchMarker)) return patched;
  const sourceRateMatch = patched.match(/^(?<indent>\s*)source_rate = Fraction\(metadata\["rate"\]\)$/mu);
  const indent = sourceRateMatch?.groups?.indent;
  if (!indent) {
    throw new Error(t(uiKeys.nodeAdapter.sourceMissing, { package: "ComfyUI-NVIDIA-DLSS-Frame-Interpolation", part: t(uiKeys.nodeAdapter.sourceRateBlock) }));
  }
  const innerIndent = `${indent}    `;
  return replaceKonohamaruRequired(
    patched,
    [
      `${indent}source_rate = Fraction(metadata["rate"])`,
      `${indent}cfr = bool(metadata.get("cfr", True))`,
      `${indent}frames = int(metadata["frames"])`,
      `${indent}if frames <= 0:`,
      `${innerIndent}frames = int(ffmpeg.probe_video(source, count_mode="exact")["frames"])`
    ].join("\n"),
    [
      `${indent}source_rate = Fraction(metadata["rate"])`,
      `${indent}cfr = bool(metadata.get("cfr", True))`,
      `${indent}${konohamaruFrameCountPatchMarker}`,
      `${indent}frames = int(metadata["frames"])`,
      `${indent}duration_seconds = float(metadata.get("duration", 0.0) or 0.0)`,
      `${indent}expected_frame_count = duration_seconds * float(source_rate)`,
      `${indent}# Keep frame interpolation on the complete decoded stream when MP4 metadata under-counts it.`,
      `${indent}if frames <= 0 or (`,
      `${innerIndent}expected_frame_count > max(1.5, frames * 1.5)`,
      `${indent}):`,
      `${innerIndent}exact = ffmpeg.probe_video(source, count_mode="exact")`,
      `${innerIndent}frames = int(exact["frames"])`,
      `${innerIndent}metadata["frames"] = frames`,
      `${innerIndent}metadata["frame_count_source"] = exact["frame_count_source"]`
    ].join("\n"),
    t(uiKeys.nodeAdapter.interpolationFrames), t
  );
}

export function patchKonohamaruRootSource(source: string, t: Translate = defaultNodeAdapterTranslator): string {
  let patched = source.replace(/\r\n?/gu, "\n");
  if (patched.includes(konohamaruNeuralUpstreamPatchMarker)) return patched;
  const insertion = [
    konohamaruNeuralUpstreamPatchMarker,
    "def _lvs_neural_rendering_active(report):",
    "    return bool(report.get(\"nr_upscaling_active\") or report.get(\"nr_enhancement_active\"))",
    ""
  ].join("\n");
  patched = replaceKonohamaruRequired(
    patched,
    "UPSCALE_FACTORS = {mode[\"label\"]: factor for factor, mode in UPSCALING_MODES.items()}\n",
    `UPSCALE_FACTORS = {mode["label"]: factor for factor, mode in UPSCALING_MODES.items()}\n\n${insertion}`,
    t(uiKeys.nodeAdapter.guardInsertion), t
  );
  patched = replaceKonohamaruRequired(
    patched,
    'if require_neural_upscaling and options.upscaling_factor > 1.0 and not report["nr_upscaling_active"]:',
    'if require_neural_upscaling and options.upscaling_factor > 1.0 and not _lvs_neural_rendering_active(report):',
    t(uiKeys.nodeAdapter.videoGuard), t
  );
  patched = replaceKonohamaruRequired(
    patched,
    'if require_neural_upscaling and factor > 1.0 and not evidence["nr_upscaling_active"]:',
    'if require_neural_upscaling and factor > 1.0 and not (evidence["nr_upscaling_active"] or evidence.get("nr_enhancement_active")):',
    t(uiKeys.nodeAdapter.imageGuard), t
  );
  return replaceKonohamaruRequired(
    patched,
    '            "nr_upscaling_active": bool(evidence["nr_upscaling_active"]),\n',
    '            "nr_upscaling_active": bool(evidence["nr_upscaling_active"]),\n            "nr_enhancement_active": bool(evidence.get("nr_enhancement_active")),\n            "neural_pipeline": evidence.get("neural_pipeline", "unknown"),\n',
    t(uiKeys.nodeAdapter.imageNeural), t
  );
}

export function patchKonohamaruNeuralUpstreamSource(
  source: string,
  filename: string, t: Translate = defaultNodeAdapterTranslator
): string {
  switch (filename.replaceAll("\\", "/")) {
    case "__init__.py":
      return patchKonohamaruRootSource(source, t);
    case "dlss_engine/core/paths.py":
      return patchKonohamaruPathsSource(source, t);
    case "dlss_engine/core/runtime.py":
      return patchKonohamaruRuntimeSource(source, t);
    case "dlss_engine/video/processor.py":
      return patchKonohamaruProcessorSource(source, t);
    case "dlss_engine/frame_interpolation/processor.py":
      return patchKonohamaruFrameInterpolationProcessorSource(source, t);
    case KONOHAMARU_VIDEO2DLSSNR_SOURCE_FILENAME:
      return konohamaruVideo2dlssnrSource;
    default:
      throw new Error(t(uiKeys.nodeAdapter.unknownFile, { file: filename }));
  }
}

const aetherScaleCarrierPatchMarker =
  "# Local Video Studio AetherScale carrier registry ownership guard";
const aetherScaleCarrierInterruptPatchMarker =
  "# Local Video Studio AetherScale carrier cooperative interrupt";
const aetherScaleCarrierWorkerStatePatchMarker =
  "# Local Video Studio AetherScale carrier worker ownership state";

export const aetherScaleCarrierPatchFiles = [
  "backend/carrier.py"
] as const;

function replaceAetherScaleRequired(
  source: string,
  before: string,
  after: string,
  label: string, t: Translate = defaultNodeAdapterTranslator
): string {
  if (source.includes(after)) return source;
  if (!source.includes(before)) {
    throw new Error(t(uiKeys.nodeAdapter.sourceMissing, { package: "ComfyUI-AetherScale", part: label }));
  }
  return source.replace(before, after);
}

/**
 * Make the upstream carrier's per-user GPU preference transactional. The
 * worker is a closed native executable, so the guard records the previous
 * value before launch and restores it on both normal completion and failure.
 */
export function patchAetherScaleCarrierSource(source: string, t: Translate = defaultNodeAdapterTranslator): string {
  let patched = source.replace(/\r\n?/gu, "\n");
  if (
    patched.includes(aetherScaleCarrierPatchMarker) &&
    patched.includes(aetherScaleCarrierInterruptPatchMarker) &&
    patched.includes(aetherScaleCarrierWorkerStatePatchMarker) &&
    patched.includes("_lvs_check_comfy_interrupt()") &&
    patched.includes("_lvs_write_worker_state(proc)") &&
    patched.includes("_lvs_clear_worker_state(proc.pid)")
  ) return patched;

  const registryGuard = [
    aetherScaleCarrierPatchMarker,
    "",
    "def _lvs_restore_windows_gpu_preference(info: dict[str, Any]) -> None:",
    "    if not isinstance(info, dict) or not info.get(\"applied\") or info.get(\"restored\"):",
    "        return",
    "    if os.name != \"nt\" or winreg is None:",
    "        info[\"restored\"] = True",
    "        return",
    "    worker = str(info.get(\"worker\") or \"\")",
    "    previous = info.get(\"previous\")",
    "    key_path = r\"Software\\Microsoft\\DirectX\\UserGpuPreferences\"",
    "    try:",
    "        with winreg.CreateKeyEx(",
    "            winreg.HKEY_CURRENT_USER,",
    "            key_path,",
    "            0,",
    "            winreg.KEY_SET_VALUE | winreg.KEY_QUERY_VALUE,",
    "        ) as key:",
    "            if isinstance(previous, dict) and previous.get(\"exists\"):",
    "                winreg.SetValueEx(",
    "                    key,",
    "                    worker,",
    "                    0,",
    "                    int(previous.get(\"type\", winreg.REG_SZ)),",
    "                    previous.get(\"value\", \"\"),",
    "                )",
    "            else:",
    "                try:",
    "                    winreg.DeleteValue(key, worker)",
    "                except FileNotFoundError:",
    "                    pass",
    "        info[\"restored\"] = True",
    "    except Exception as exc:",
    "        info[\"restore_error\"] = f\"{type(exc).__name__}: {exc}\"",
    "",
  ].join("\n");
  patched = replaceAetherScaleRequired(
    patched,
    "def _set_windows_gpu_preference(executable: Path, preference: str) -> dict[str, Any]:",
    `${registryGuard}\ndef _set_windows_gpu_preference(executable: Path, preference: str) -> dict[str, Any]:`,
    "registry guard insertion point", t
  );

  const workerStateConstant = [
    aetherScaleCarrierWorkerStatePatchMarker,
    "CARRIER_WORKER_STATE = CARRIER_ROOT / \"carrier_process.json\"",
    "",
    "def _lvs_write_worker_state(proc: Any) -> None:",
    "    pid = int(getattr(proc, \"pid\", 0) or 0)",
    "    if pid <= 0:",
    "        raise CarrierError(\"Carrier worker did not expose a process id.\")",
    "    payload = {",
    "        \"pid\": pid,",
    "        \"parent_pid\": int(os.getpid()),",
    "        \"worker\": str(WORKER.resolve()),",
    "        \"runtime\": str(CARRIER_RUNTIME.resolve()),",
    "        \"started_at\": time.time(),",
    "    }",
    "    temporary = CARRIER_WORKER_STATE.with_name(",
    "        CARRIER_WORKER_STATE.name + f\".{os.getpid()}.partial\"",
    "    )",
    "    try:",
    "        temporary.write_text(json.dumps(payload, sort_keys=True), encoding=\"utf-8\")",
    "        temporary.replace(CARRIER_WORKER_STATE)",
    "    except Exception as exc:",
    "        try:",
    "            temporary.unlink(missing_ok=True)",
    "        except Exception:",
    "            pass",
    "        raise CarrierError(\"Unable to publish the AetherScale carrier worker ownership state.\") from exc",
    "",
    "def _lvs_clear_worker_state(pid: Any) -> None:",
    "    try:",
    "        if not CARRIER_WORKER_STATE.is_file():",
    "            return",
    "        payload = json.loads(CARRIER_WORKER_STATE.read_text(encoding=\"utf-8\"))",
    "        if int(payload.get(\"pid\", 0)) != int(pid):",
    "            return",
    "        CARRIER_WORKER_STATE.unlink(missing_ok=True)",
    "    except Exception:",
    "        pass",
    ""
  ].join("\n");
  patched = replaceAetherScaleRequired(
    patched,
    'CARRIER_MANIFEST = CARRIER_ROOT / "carrier_manifest.json"',
    `CARRIER_MANIFEST = CARRIER_ROOT / "carrier_manifest.json"\n${workerStateConstant}`,
    "worker ownership state insertion point", t
  );

  const interruptHelper = [
    aetherScaleCarrierInterruptPatchMarker,
    "",
    "def _lvs_check_comfy_interrupt() -> None:",
    "    try:",
    "        import comfy.model_management as _lvs_comfy_model_management",
    "    except Exception:",
    "        return",
    "    _lvs_comfy_model_management.throw_exception_if_processing_interrupted()",
    "",
  ].join("\n");
  patched = replaceAetherScaleRequired(
    patched,
    "def process_carrier(\n",
    `${interruptHelper}def process_carrier(\n`,
    "cooperative interrupt insertion point", t
  );
  patched = replaceAetherScaleRequired(
    patched,
    '        "registry_value": None,\n',
    '        "registry_value": None,\n        "previous": None,\n        "restored": False,\n',
    "registry ownership record", t
  );
  patched = replaceAetherScaleRequired(
    patched,
    "            winreg.SetValueEx(\n                key,\n                str(executable.resolve()),\n",
    "            worker_path = str(executable.resolve())\n            try:\n                previous_value, previous_type = winreg.QueryValueEx(key, worker_path)\n                info[\"previous\"] = {\"exists\": True, \"value\": previous_value, \"type\": previous_type}\n            except OSError:\n                info[\"previous\"] = {\"exists\": False}\n            winreg.SetValueEx(\n                key,\n                worker_path,\n",
    "previous registry value capture", t
  );

  const popenBlock = [
    "    proc = subprocess.Popen(",
    "        [str(WORKER), \"--video\"],",
    "        cwd=str(CARRIER_RUNTIME),",
    "        stdin=subprocess.PIPE,",
    "        stdout=subprocess.PIPE,",
    "        stderr=subprocess.PIPE,",
    "        creationflags=creation_flags,",
    "    )"
  ].join("\n");
  const guardedPopenBlock = [
    "    try:",
    "        proc = subprocess.Popen(",
    "            [str(WORKER), \"--video\"],",
    "            cwd=str(CARRIER_RUNTIME),",
    "            stdin=subprocess.PIPE,",
    "            stdout=subprocess.PIPE,",
    "            stderr=subprocess.PIPE,",
    "            creationflags=creation_flags,",
    "        )",
    "    except Exception:",
    "        _lvs_restore_windows_gpu_preference(gpu_routing)",
    "        raise"
  ].join("\n");
  patched = replaceAetherScaleRequired(
    patched,
    popenBlock,
    guardedPopenBlock,
    "worker process launch guard", t
  );
  patched = replaceAetherScaleRequired(
    patched,
    `${guardedPopenBlock}\n    assert proc.stdin and proc.stdout and proc.stderr`,
    `${guardedPopenBlock}\n    try:\n        assert proc.stdin and proc.stdout and proc.stderr\n        _lvs_write_worker_state(proc)\n    except Exception:\n        try:\n            proc.terminate()\n        except Exception:\n            pass\n        _lvs_restore_windows_gpu_preference(gpu_routing)\n        raise`,
    "worker ownership state publication", t
  );
  patched = replaceAetherScaleRequired(
    patched,
    "        for i in range(batch):\n",
    "        for i in range(batch):\n            _lvs_check_comfy_interrupt()\n",
    "per-frame cooperative interrupt", t
  );
  patched = replaceAetherScaleRequired(
    patched,
    "                proc.terminate()\n                raise",
    "                proc.terminate()\n                _lvs_restore_windows_gpu_preference(gpu_routing)\n                _lvs_clear_worker_state(proc.pid)\n                raise",
    "internal motion failure cleanup", t
  );
  patched = replaceAetherScaleRequired(
    patched,
    "        t.join(timeout=2)\n        if code:",
    "        t.join(timeout=2)\n        _lvs_restore_windows_gpu_preference(gpu_routing)\n        if code:",
    "normal worker completion cleanup", t
  );
  patched = replaceAetherScaleRequired(
    patched,
    "        t.join(timeout=2)\n        _lvs_restore_windows_gpu_preference(gpu_routing)\n        if code:",
    "        t.join(timeout=2)\n        _lvs_restore_windows_gpu_preference(gpu_routing)\n        _lvs_clear_worker_state(proc.pid)\n        if code:",
    "normal worker ownership cleanup", t
  );
  patched = replaceAetherScaleRequired(
    patched,
    "    except Exception:\n        try:\n            proc.terminate()\n        except Exception:\n            pass\n        raise",
    "    except Exception:\n        try:\n            proc.terminate()\n        except Exception:\n            pass\n        _lvs_restore_windows_gpu_preference(gpu_routing)\n        _lvs_clear_worker_state(proc.pid)\n        raise",
    "worker failure cleanup", t
  );
  return patched;
}

export const dlss5DepthAnythingPatchFiles = [
  "nodes.py",
  `${DEPTH_ANYTHING_V2_SMALL_METADATA_RELATIVE_DIRECTORY}/config.json`,
  `${DEPTH_ANYTHING_V2_SMALL_METADATA_RELATIVE_DIRECTORY}/preprocessor_config.json`
] as const;

const dlss5DepthAnythingPatchMarker =
  "# Local Video Studio Depth Anything local-weight compatibility layer";

function replaceDlss5Required(
  source: string,
  before: string,
  after: string,
  label: string, t: Translate = defaultNodeAdapterTranslator
): string {
  if (source.includes(after)) return source;
  if (!source.includes(before)) {
    throw new Error(t(uiKeys.nodeAdapter.sourceMissing, { package: "ComfyUI-DLSS5", part: label }));
  }
  return source.replace(before, after);
}

/**
 * Make the app-managed Small profile use one ordinary ComfyUI model weight.
 * The upstream node accepts a Hugging Face repo id and would otherwise
 * download metadata and weights lazily during queue execution. The adapter
 * keeps Base/Large behavior intact while making the catalogued Small profile
 * deterministic and offline-safe.
 */
export function patchDlss5DepthAnythingSource(source: string, t: Translate = defaultNodeAdapterTranslator): string {
  let patched = source.replace(/\r\n?/gu, "\n");
  if (patched.includes(dlss5DepthAnythingPatchMarker)) return patched;

  const metadataPathExpression = DEPTH_ANYTHING_V2_SMALL_METADATA_RELATIVE_DIRECTORY
    .split("/")
    .map((part) => JSON.stringify(part))
    .join(" / ");
  const helper = [
    dlss5DepthAnythingPatchMarker,
    `_LVS_DEPTH_ANYTHING_SMALL_MODEL_ID = ${JSON.stringify(DEPTH_ANYTHING_V2_SMALL_REPOSITORY)}`,
    `_LVS_DEPTH_ANYTHING_SMALL_METADATA_DIR = PACKAGE / ${metadataPathExpression}`,
    "",
    "def _lvs_depth_anything_small_model_directory():",
    "    roots = []",
    "    try:",
    "        import folder_paths",
    "    except Exception:",
    "        folder_paths = None",
    "    if folder_paths is not None:",
    "        try:",
    "            roots.extend(Path(value) for value in folder_paths.get_folder_paths(\"depthanything\"))",
    "        except (AttributeError, KeyError, TypeError):",
    "            pass",
    "        models_dir = getattr(folder_paths, \"models_dir\", None)",
    "        if models_dir:",
    "            roots.append(Path(models_dir) / \"depthanything\")",
    "    roots.append(PROJECT.parent / \"models\" / \"depthanything\")",
    "    seen = set()",
    "    for root in roots:",
    "        candidate = root / \"Depth-Anything-V2-Small-hf\"",
    "        key = str(candidate).lower()",
    "        if key in seen:",
    "            continue",
    "        seen.add(key)",
    "        if (candidate / \"model.safetensors\").is_file():",
    "            return candidate",
    "    raise FileNotFoundError(\"Depth Anything V2 Small 权重未找到。请将 model.safetensors 放入 ComfyUI/models/depthanything/Depth-Anything-V2-Small-hf。\")",
    ""
  ].join("\n");
  patched = replaceDlss5Required(
    patched,
    "_DEPTH_CACHE = {}",
    `_DEPTH_CACHE = {}\n\n${helper}`,
    t(uiKeys.nodeAdapter.depthDiscovery), t
  );
  patched = replaceDlss5Required(
    patched,
    "from transformers import AutoImageProcessor, AutoModelForDepthEstimation",
    "from transformers import AutoConfig, AutoImageProcessor, AutoModelForDepthEstimation",
    t(uiKeys.nodeAdapter.depthImports), t
  );
  const before = [
    "        key = (model_id, str(device))",
    "        if key not in _DEPTH_CACHE:",
    "            processor = AutoImageProcessor.from_pretrained(model_id)",
    "            network = (",
    "                AutoModelForDepthEstimation.from_pretrained(model_id).eval().to(device)",
    "            )"
  ].join("\n");
  const after = [
    "        model_source = (",
    "            _lvs_depth_anything_small_model_directory()",
    "            if model_id == _LVS_DEPTH_ANYTHING_SMALL_MODEL_ID",
    "            else model_id",
    "        )",
    "        key = (model_id, str(model_source), str(device))",
    "        if key not in _DEPTH_CACHE:",
    "            if model_id == _LVS_DEPTH_ANYTHING_SMALL_MODEL_ID:",
    "                metadata_directory = str(_LVS_DEPTH_ANYTHING_SMALL_METADATA_DIR)",
    "                processor = AutoImageProcessor.from_pretrained(",
    "                    metadata_directory, local_files_only=True",
    "                )",
    "                config = AutoConfig.from_pretrained(",
    "                    metadata_directory, local_files_only=True",
    "                )",
    "                network = (",
    "                    AutoModelForDepthEstimation.from_pretrained(",
    "                        str(model_source),",
    "                        config=config,",
    "                        local_files_only=True,",
    "                        use_safetensors=True,",
    "                    ).eval().to(device)",
    "                )",
    "            else:",
    "                processor = AutoImageProcessor.from_pretrained(model_id)",
    "                network = (",
    "                    AutoModelForDepthEstimation.from_pretrained(model_id).eval().to(device)",
    "                )"
  ].join("\n");
  return replaceDlss5Required(
    patched,
    before,
    after,
    t(uiKeys.nodeAdapter.depthLoader), t
  );
}

async function writeIfChanged(filename: string, contents: string): Promise<boolean> {
  const current = await fs.readFile(filename, "utf8").catch(() => null);
  if (current === contents) return false;
  await fs.mkdir(path.dirname(filename), { recursive: true });
  await fs.writeFile(filename, contents, "utf8");
  return true;
}

export async function prepareKonohamaruNeuralUpstream(
  targetDirectory: string,
  report: (message: string) => void,
  t: Translate = defaultNodeAdapterTranslator
): Promise<void> {
  const results = await Promise.all(konohamaruNeuralUpstreamPatchFiles.map(async (filename) => {
    const sourcePath = path.join(targetDirectory, ...filename.split("/"));
    const source = filename === KONOHAMARU_VIDEO2DLSSNR_SOURCE_FILENAME
      ? konohamaruVideo2dlssnrSource
      : await fs.readFile(sourcePath, "utf8");
    const patched = filename === KONOHAMARU_VIDEO2DLSSNR_SOURCE_FILENAME
      ? source
      : patchKonohamaruNeuralUpstreamSource(source, filename, t);
    const changed = await writeIfChanged(sourcePath, patched);
    return { filename, changed };
  }));
  const changed = results.some((result) => result.changed);
  report(
    changed
      ? t(uiKeys.nodeAdapter.konohamaruPatched)
      : t(uiKeys.nodeAdapter.konohamaruReady)
  );
}

export async function prepareAetherScaleCarrier(
  targetDirectory: string,
  report: (message: string) => void,
  t: Translate = defaultNodeAdapterTranslator
): Promise<void> {
  const carrierPath = path.join(targetDirectory, "backend", "carrier.py");
  const source = await fs.readFile(carrierPath, "utf8");
  const patched = patchAetherScaleCarrierSource(source, t);
  if (patched !== source) {
    await fs.writeFile(carrierPath, patched, "utf8");
    report(t(uiKeys.nodeAdapter.aetherPatched));
  } else {
    report(t(uiKeys.nodeAdapter.aetherReady));
  }
}

export async function prepareDlss5DepthAnything(
  targetDirectory: string,
  report: (message: string) => void,
  t: Translate = defaultNodeAdapterTranslator
): Promise<void> {
  const nodesPath = path.join(targetDirectory, "nodes.py");
  const source = await fs.readFile(nodesPath, "utf8");
  const patched = patchDlss5DepthAnythingSource(source, t);
  const metadataDirectory = path.join(
    targetDirectory,
    ...DEPTH_ANYTHING_V2_SMALL_METADATA_RELATIVE_DIRECTORY.split("/")
  );
  const [nodesChanged, configChanged, preprocessorChanged] = await Promise.all([
    patched !== source
      ? fs.writeFile(nodesPath, patched, "utf8").then(() => true)
      : Promise.resolve(false),
    writeIfChanged(
      path.join(metadataDirectory, "config.json"),
      depthAnythingBuiltinMetadataFile("config.json")
    ),
    writeIfChanged(
      path.join(metadataDirectory, "preprocessor_config.json"),
      depthAnythingBuiltinMetadataFile("preprocessor_config.json")
    )
  ]);
  report(
    nodesChanged || configChanged || preprocessorChanged
      ? t(uiKeys.nodeAdapter.depthPatched)
      : t(uiKeys.nodeAdapter.depthReady)
  );
}

export function patchMmh3UltimateUpscaleSource(source: string, t: Translate = defaultNodeAdapterTranslator): string {
  let patched = source.replace(/\r\n?/gu, "\n");
  patched = replaceRequired(
    patched,
    "def sample_piece(piece, cond, model, noise, sampler, sigmas, negative, cfg):",
    "def sample_piece(piece, cond, model, noise, sampler, sigmas, negative, cfg, progress_state=None):",
    t(uiKeys.nodeAdapter.sampleFunction), t
  );
  patched = replaceRequired(
    patched,
    "    callback = latent_preview.prepare_callback(guider.model_patcher, sigmas.shape[-1] - 1, x0_output)",
    `    if progress_state is None:
        callback = latent_preview.prepare_callback(guider.model_patcher, sigmas.shape[-1] - 1, x0_output)
    else:
        previewer = latent_preview.get_previewer(
            guider.model_patcher.load_device,
            guider.model_patcher.model.latent_format,
        )

        def callback(step, x0, _sample, total_steps):
            x0_output["x0"] = x0
            preview_bytes = None
            if previewer:
                preview_latent = x0.tensors[0] if x0.is_nested else x0
                preview_bytes = previewer.decode_latent_to_preview_image("JPEG", preview_latent)
            piece_progress = (step + 1) / max(1, total_steps)
            progress_state["bar"].update_absolute(
                progress_state["piece"] + piece_progress,
                progress_state["total_pieces"],
                preview_bytes,
            )`,
    "sampler progress callback", t
  );
  patched = replaceRequired(
    patched,
    "    samples = samples.to(comfy.model_management.intermediate_device())",
    `    if progress_state is not None:
        progress_state["piece"] += 1
    samples = samples.to(comfy.model_management.intermediate_device())`,
    t(uiKeys.nodeAdapter.sampleEnd), t
  );
  patched = replaceRequired(
    patched,
    `def spatial_process(chunk_v, chunk_a, cond, sp, model, noise, sampler, sigmas, negative, cfg,
                    fun_control=None, inpaint=None):`,
    `def spatial_process(chunk_v, chunk_a, cond, sp, model, noise, sampler, sigmas, negative, cfg,
                    fun_control=None, inpaint=None, progress_state=None):`,
    t(uiKeys.nodeAdapter.spatialFunction), t
  );
  patched = replaceRequired(
    patched,
    "                out = sample_piece(piece, cond_tile, model, noise, sampler, sigmas, negative, cfg)",
    `                out = sample_piece(
                    piece, cond_tile, model, noise, sampler, sigmas, negative, cfg,
                    progress_state=progress_state,
                )`,
    t(uiKeys.nodeAdapter.tileSampler), t
  );
  patched = replaceRequired(
    patched,
    `        segments_debug = []
        tiles_debug = []`,
    `        segments_debug = []
        tiles_debug = []

        target_h, target_w = video.shape[3], video.shape[4]
        if latent_upscale_param is not None:
            target_h, target_w, _ = _compute_upscale_target(
                latent_upscale_param["width"], latent_upscale_param["height"],
                target_h, target_w,
            )
        pieces_per_chunk = 1
        if spatial_split_param is not None:
            sp = spatial_split_param
            rows, cols, _, _, _, _ = compute_spatial_grid(
                target_h, target_w,
                int(sp["tile_height"]) // 16, int(sp["tile_width"]) // 16,
                int(sp["spatial_h_overlap"]) // 16, int(sp["spatial_w_overlap"]) // 16,
                int(sp["min_tile_size"]) // 16, int(sp["min_tile_size"]) // 16,
            )
            pieces_per_chunk = len(rows) * len(cols)
        progress_state = {
            "bar": comfy.utils.ProgressBar(len(bounds) * pieces_per_chunk),
            "piece": 0,
            "total_pieces": len(bounds) * pieces_per_chunk,
        }`,
    t(uiKeys.nodeAdapter.aggregateInit), t
  );
  patched = replaceRequired(
    patched,
    `                    fun_control=fun_control, inpaint=inpaint_param,
                )`,
    `                    fun_control=fun_control, inpaint=inpaint_param,
                    progress_state=progress_state,
                )`,
    t(uiKeys.nodeAdapter.spatialProgress), t
  );
  patched = replaceRequired(
    patched,
    "                out = sample_piece(piece, cond_i, model, noise, sampler, sigmas, negative, cfg)",
    `                out = sample_piece(
                    piece, cond_i, model, noise, sampler, sigmas, negative, cfg,
                    progress_state=progress_state,
                )`,
    t(uiKeys.nodeAdapter.wholeSampler), t
  );
  const v010Before = `            # 3. pin frame-0 keyframe to the previous chunk's re-sampled frame.
            #    A seam on a detected SHOT CUT is exempt: the two sides are
            #    different shots, so there is nothing to keep, and pinning the new
            #    shot's first frame to the old shot's last one would drag the old
            #    picture into the new one.
            if i > 0 and acc_v is not None and k0 not in cut_seams:
                cond_i = anchor_conditioning(cond_i, acc_v, f0, anchor_strength)`;
  const v010After = `            # 3. pin frame-0 keyframe to the latent that owns this boundary.
            # The first chunk uses its learned-upscaled source token; later chunks
            # use the previous chunk's re-sampled boundary token unless on a shot cut.
            if i == 0:
                cond_i = anchor_conditioning(cond_i, chunk_v, f0, anchor_strength)
            elif acc_v is not None and k0 not in cut_seams:
                cond_i = anchor_conditioning(cond_i, acc_v, f0, anchor_strength)`;
  const v005Before = `            # 3. pin frame-0 keyframe to the previous chunk's re-sampled frame
            if i > 0 and acc_v is not None:
                cond_i = anchor_conditioning(cond_i, acc_v, f0, anchor_strength)`;
  const v005After = `            # 3. pin frame-0 keyframe to the latent that owns this boundary.
            # The first chunk uses its learned-upscaled source token; later chunks
            # use the previous chunk's re-sampled boundary token.
            anchor_video = acc_v if i > 0 and acc_v is not None else chunk_v
            cond_i = anchor_conditioning(cond_i, anchor_video, f0, anchor_strength)`;
  if (!patched.includes(v010After) && !patched.includes(v005After)) {
    patched = patched.includes(v010Before)
      ? patched.replace(v010Before, v010After)
      : replaceRequired(
          patched,
          v005Before,
          v005After,
          t(uiKeys.nodeAdapter.firstAnchor), t
        );
  }
  return patched;
}

export async function prepareMmh3UltimateUpscale(
  targetDirectory: string,
  report: (message: string) => void,
  t: Translate = defaultNodeAdapterTranslator
): Promise<void> {
  const filename = path.join(targetDirectory, "nodes", "nodes.py");
  const source = await fs.readFile(filename, "utf8");
  const patched = patchMmh3UltimateUpscaleSource(source, t);
  if (patched !== source) {
    await fs.writeFile(filename, patched, "utf8");
    report(t(uiKeys.nodeAdapter.mmh3Patched));
  } else {
    report(t(uiKeys.nodeAdapter.mmh3Ready));
  }
}

export function patchVideoHelperBatchCompatibility(
  utilsSource: string,
  nodesSource: string,
  loadVideoSource: string, t: Translate = defaultNodeAdapterTranslator
): { utilsSource: string; nodesSource: string; loadVideoSource: string } {
  let patchedUtils = utilsSource;
  if (!patchedUtils.includes("if len(value) == 6")) {
    patchedUtils = patchedUtils
      .replace(
        "    (_, _, prompt, extra_data, outputs_to_execute) = next(iter(currently_running.values()))",
        "    value = next(iter(currently_running.values()))\n    if len(value) == 6:\n        (_, prompt_id, prompt, extra_data, outputs_to_execute, _) = value\n    else:\n        (_, prompt_id, prompt, extra_data, outputs_to_execute) = value"
      )
      .replace(
        "    prompt_queue.put((number, prompt_id, prompt, extra_data, outputs_to_execute))",
        "    sensitive = value[5] if len(value) > 5 else {}\n    prompt_queue.put((number, prompt_id, prompt, extra_data, outputs_to_execute, sensitive))"
      )
      .replace(
        "    (run_number, _, prompt, _, _) = next(iter(prompt_queue.currently_running.values()))",
        "    value = next(iter(prompt_queue.currently_running.values()))\n    if len(value) == 6:\n        (run_number, _, prompt, extra_data, outputs_to_execute, _) = value\n    else:\n        (run_number, _, prompt, extra_data, outputs_to_execute) = value"
      );
  }
  let patchedNodes = nodesSource;
  if (!patchedNodes.includes("batch_manager_states = {}")) {
    patchedNodes = patchedNodes.replace(
      /(^|\r?\n)class BatchManager:/,
      "$1batch_manager_states = {}\n\nclass BatchManager:"
    );
  }
  if (!patchedNodes.includes("frames_per_batch = int(frames_per_batch)")) {
    patchedNodes = patchedNodes.replace(
      /(    def update_batch\(self, frames_per_batch, prompt=None, unique_id=None\):\r?\n)(        if unique_id is not None and prompt is not None:)/,
      "$1        frames_per_batch = int(frames_per_batch)\n$2"
    );
  }
  patchedNodes = patchedNodes.replace(
    /(        frames_per_batch = int\(frames_per_batch\)\r?\n)        self\.frames_per_batch = frames_per_batch\r?\n/,
    "$1"
  );
  if (!patchedNodes.includes("batch_manager_states.get(self.unique_id) is self")) {
    patchedNodes = patchedNodes.replace(
      /(    def reset\(self\):\r?\n)(        self\.close_inputs\(\))/,
      "$1        if self.unique_id is not None and batch_manager_states.get(self.unique_id) is self:\n            batch_manager_states.pop(self.unique_id, None)\n$2"
    );
  }
  if (!patchedNodes.includes("batch_manager_states[unique_id] = self")) {
    patchedNodes = patchedNodes.replace(
      /(            self\.unique_id = unique_id\r?\n)(        else:\r?\n)/,
      "$1            batch_manager_states[unique_id] = self\n$2            if unique_id not in batch_manager_states:\n                raise RuntimeError(\"Meta-Batch state was lost before the workflow completed\")\n            self = batch_manager_states[unique_id]\n            self.frames_per_batch = frames_per_batch\n"
    );
  }
  if (!patchedNodes.includes("previous = batch_manager_states.pop(unique_id, None)")) {
    patchedNodes = patchedNodes.replace(
      /(        if requeue == 0:\r?\n)(            self\.reset\(\))/,
      "$1            previous = batch_manager_states.pop(unique_id, None)\n            if previous is not None and previous is not self:\n                previous.reset()\n$2"
    );
  }
  let patchedLoadVideo = loadVideoSource;
  if (
    !patchedLoadVideo.includes(
      "meta_batch.frames_per_batch = int(meta_batch.frames_per_batch)"
    )
  ) {
    patchedLoadVideo = patchedLoadVideo.replace(
      /(    if meta_batch is not None:\r?\n)(        if 'frames' in format:)/,
      "$1        meta_batch.frames_per_batch = int(meta_batch.frames_per_batch)\n$2"
    );
  }
  patchedLoadVideo = patchedLoadVideo.replace(
    "gen = itertools.islice(gen, meta_batch.frames_per_batch)",
    "gen = itertools.islice(gen, int(meta_batch.frames_per_batch))"
  );
  if (!videoHelperBatchCompatible(patchedUtils, patchedNodes, patchedLoadVideo)) {
    throw new Error(
      t(uiKeys.nodeAdapter.vhsMismatch)
    );
  }
  return {
    utilsSource: patchedUtils,
    nodesSource: patchedNodes,
    loadVideoSource: patchedLoadVideo
  };
}

export function patchLtxAudioVaeCompatibility(source: string, t: Translate = defaultNodeAdapterTranslator): string {
  if (!source.includes("audio_vae = AudioVAE(sd, metadata)")) return source;
  const patched = source
    .replace(
      "from comfy.ldm.lightricks.vae.audio_vae import AudioVAE",
      "from comfy.sd import VAE"
    )
    .replace(
      "        audio_vae = AudioVAE(sd, metadata)",
      [
        "        sd_audio = comfy.utils.state_dict_prefix_replace(",
        '            dict(sd), {"audio_vae.": "autoencoder.", "vocoder.": "vocoder."}, filter_keys=True',
        "        )",
        "        audio_vae = VAE(sd=sd_audio, metadata=metadata)",
        "        audio_vae.throw_exception_if_invalid()"
      ].join("\n")
    );
  if (!ltxAudioVaeCompatible(patched)) {
    throw new Error(
      t(uiKeys.nodeAdapter.ltxMismatch)
    );
  }
  return patched;
}

const llamaCppKvTypeFallback = (indent: string) => [
  `${indent}try:`,
  `${indent}    from llama_cpp import GGML_TYPE_F16, GGML_TYPE_Q8_0`,
  `${indent}except ImportError:`,
  `${indent}    from llama_cpp._ggml import GGMLType`,
  `${indent}    GGML_TYPE_F16 = GGMLType.GGML_TYPE_F16`,
  `${indent}    GGML_TYPE_Q8_0 = GGMLType.GGML_TYPE_Q8_0`
].join("\n");

const llamaCppLogCallbackFallback = (indent: string) => [
  `${indent}try:`,
  `${indent}    from llama_cpp import llama_log_callback`,
  `${indent}except ImportError:`,
  `${indent}    from llama_cpp import ggml_log_callback as llama_log_callback`
].join("\n");

export function patchH3PromptWriterLlamaCppCompatibility(source: string): string {
  // Writer 0.4.7 predates the shared JamePeng 0.4.x runtime. Keep its
  // architecture/minimum-version checks, extending only the known upper bound.
  let patched = source
    .replace(/^(MAXIMUM_VERSION = )\(0, 4, 0\)(\r?)$/gmu, "$1(0, 5, 0)$2")
    .replace(/(return parsed >= adapter\.minimum_runtime and parsed < )\(0, 4, 0\)/gu,
      "$1(0, 5, 0)");
  if (!source.includes("from llama_cpp import ggml_log_callback as llama_log_callback")) {
    patched = patched.replace(
      /^(\s*)from llama_cpp import llama_log_callback\r?$/gmu,
      (_match, indent: string) => llamaCppLogCallbackFallback(indent)
    );
  }
  return patched
    .replace(
      /^(\s*)from llama_cpp\._ggml import GGML_TYPE_F16, GGML_TYPE_Q8_0$/gmu,
      (_match, indent: string) => [
        `${indent}from llama_cpp._ggml import GGMLType`,
        `${indent}GGML_TYPE_F16 = GGMLType.GGML_TYPE_F16`,
        `${indent}GGML_TYPE_Q8_0 = GGMLType.GGML_TYPE_Q8_0`
      ].join("\n")
    )
    .replace(
      /^(\s*)from llama_cpp import GGML_TYPE_F16, GGML_TYPE_Q8_0, Llama, LogitsProcessorList$/mu,
      (_match, indent: string) => [
        `${indent}from llama_cpp import Llama, LogitsProcessorList`,
        llamaCppKvTypeFallback(indent)
      ].join("\n")
    )
    .replace(
      /^(\s*)from llama_cpp import GGML_TYPE_F16, GGML_TYPE_Q8_0, Llama$/mu,
      (_match, indent: string) => [
        `${indent}from llama_cpp import Llama`,
        llamaCppKvTypeFallback(indent)
      ].join("\n")
    )
    .replace(
      /    def unload\(self\) -> None:\r?\n        if self\.model is not None:\r?\n            self\.model\.close\(\)\r?\n        if self\.chat_handler is not None:\r?\n            self\.chat_handler\._exit_stack\.close\(\)\r?\n        self\.model = None\r?\n        self\.chat_handler = None\r?\n        self\.model_id = None\r?\n        self\.runtime_signature = None\r?\n        gc\.collect\(\)/u,
      [
        "    def unload(self) -> None:",
        "        # Llama.close() in llama-cpp-python 0.3.46+ also closes its",
        "        # chat handler. Clear ownership first and make the secondary",
        "        # handler close idempotent so cleanup cannot mask the real error.",
        "        model = self.model",
        "        chat_handler = self.chat_handler",
        "        self.model = None",
        "        self.chat_handler = None",
        "        self.model_id = None",
        "        self.runtime_signature = None",
        "        try:",
        "            if model is not None:",
        "                model.close()",
        "        finally:",
        "            if chat_handler is not None and getattr(chat_handler, \"_exit_stack\", None) is not None:",
        "                chat_handler.close()",
        "            gc.collect()"
      ].join("\n")
    )
    .replace(
      /^(\s*)self\.chat_handler\._exit_stack\.close\(\)$/gmu,
      (_match, indent: string) => [
        `${indent}chat_handler = self.chat_handler`,
        `${indent}if chat_handler is not None:`,
        `${indent}    exit_stack = getattr(chat_handler, "_exit_stack", None)`,
        `${indent}    if exit_stack is not None:`,
        `${indent}        exit_stack.close()`
      ].join("\n")
    );
}

export function patchH3PromptWriterGemmaChatHandler(source: string): string {
  let patched = source;
  if (!patched.includes("Gemma4ChatHandler")) {
    patched = patched.replace(
      /(^[ \t]*)from llama_cpp\.llama_chat_format import MTMDChatHandler\r?\n\r?\n\1self\.chat_handler = MTMDChatHandler\(\r?\n\1    clip_model_path=model_info\["projector"\],\r?\n\1    verbose=False,\r?\n\1    use_gpu=True,\r?\n\1\)/mu,
      (_match, indent: string) => [
        `${indent}from llama_cpp.llama_chat_format import Gemma4ChatHandler, MTMDChatHandler`,
        "",
        `${indent}if model_info.get("architecture_adapter") == "gemma":`,
        `${indent}    self.chat_handler = Gemma4ChatHandler(`,
        `${indent}        clip_model_path=model_info["projector"],`,
        `${indent}        verbose=False,`,
        `${indent}        use_gpu=True,`,
        `${indent}        enable_thinking=False,`,
        `${indent}    )`,
        `${indent}else:`,
        `${indent}    self.chat_handler = MTMDChatHandler(`,
        `${indent}        clip_model_path=model_info["projector"],`,
        `${indent}        verbose=False,`,
        `${indent}        use_gpu=True,`,
        `${indent}    )`
      ].join("\n")
    );
  }
  if (!patched.includes("self.chat_handler.enable_thinking =")) {
    patched = patched.replace(
      /^(\s*)self\.chat_handler\.verbose = False\r?\n/mu,
      (_match, indent: string) => [
        `${indent}self.chat_handler.verbose = False`,
        `${indent}if model_info.get("architecture_adapter") == "gemma":`,
        `${indent}    self.chat_handler.enable_thinking = (`,
        `${indent}        thinking and model_info.get("template_controls", {}).get("enable_thinking") is True`,
        `${indent}    )`
      ].join("\n") + "\n"
    );
  }
  return patched;
}

export function patchH3PromptWriterBriefLimit(source: string, t: Translate = defaultNodeAdapterTranslator): string {
  let patched = source.replace(
    /(^def _validated_generation_context\([\s\S]*?^\s*)if len\(brief\) > (?:2000|8000):\r?\n(\s*)raise AssemblyError\("BRIEF_TOO_LONG", "Creative brief cannot exceed (?:2,000|8,000) characters\."\)/mu,
    (_match, prefix: string, indent: string) =>
      `${prefix}if len(brief) > 20_000:\n${indent}raise AssemblyError("BRIEF_TOO_LONG", "Creative brief cannot exceed 20,000 characters.")`
  );
  patched = patched.replace(
    /(^[ \t]*brief = _required_text\(body, "creative_brief", "Creative brief"\)\r?\n)([ \t]*)if len\(brief\) > (?:2000|8000):\r?\n([ \t]*)raise AssemblyError\("BRIEF_TOO_LONG", "Creative brief cannot exceed (?:2,000|8,000) characters\."\)/mu,
    (_match, briefLine: string, checkIndent: string, raiseIndent: string) =>
      `${briefLine}${checkIndent}if len(brief) > 20_000:\n${raiseIndent}raise AssemblyError("BRIEF_TOO_LONG", "Creative brief cannot exceed 20,000 characters.")`
  );
  if (
    source.includes("def _validated_generation_context") &&
    /(^def _validated_generation_context[\s\S]*?^\s*)if len\(brief\) > (?:2000|8000):\r?\n\s*raise AssemblyError\("BRIEF_TOO_LONG", "Creative brief cannot exceed (?:2,000|8,000) characters\."\)/mu.test(patched)
  ) {
    throw new Error(
      t(uiKeys.nodeAdapter.briefMismatch)
    );
  }
  if (
    source.includes('brief = _required_text(body, "creative_brief", "Creative brief")') &&
    /brief = _required_text\(body, "creative_brief", "Creative brief"\)[\s\S]*?if len\(brief\) > (?:2000|8000):\r?\n\s*raise AssemblyError\("BRIEF_TOO_LONG", "Creative brief cannot exceed (?:2,000|8,000) characters\."\)/u.test(patched)
  ) {
    throw new Error(
      t(uiKeys.nodeAdapter.assembleMismatch)
    );
  }
  return patched;
}

/** Normalize older Writer releases and earlier app patches to the standard
 * 2,048-token non-Thinking budget. Gemma completion is owned by its native chat
 * handler; increasing this limit only consumes context when stop tokens fail.
 */
export function patchH3PromptWriterOutputBudget(source: string): string {
  return source
    .replace(
      /^(\s*STANDARD_OUTPUT_TOKENS\s*=\s*)(?:1_?536|2_?048|3_?584|4_?096)\b/gmu,
      (_match, prefix: string) => `${prefix}2_048`
    )
    .replace(
      /^(\s*(?:MAX_OUTPUT_TOKENS|max_output_tokens)\s*[:=]\s*)(?:1_?536|2_?048|3_?584|4_?096)\b/gmu,
      (_match, prefix: string) => `${prefix}2_048`
    )
    .replace(
      /(\bmax_tokens\s*=\s*)(?:1_?536|2_?048|3_?584|4_?096)\b/gu,
      (_match, prefix: string) => `${prefix}2_048`
    );
}

/** Let the writer promote Auto from Standard to Extended when the complete
 * input/output budget does not fit 16K. Its runtime memory preflight still
 * rejects profiles that do not fit the currently available VRAM.
 */
export function patchH3PromptWriterAutomaticContextLadder(source: string): string {
  return source.replace(
    /^(\s*"auto_context_ladder"\s*:\s*)(?:True|False|qwen_context)\s*,/gmu,
    (_match, prefix: string) => `${prefix}True,`
  );
}

export function patchH3PromptWriterBatchSize(source: string): string {
  return source.replace(
    /^(\s*"n_batch"\s*:\s*)512\b/gmu,
    (_match, prefix: string) => `${prefix}256`
  );
}

export function patchH3PromptWriterModelRoots(source: string): string {
  return source.replace(
    /    for category in \("LLM", "llm"\):\r?\n        for value in folder_paths\.get_folder_paths\(category\):/u,
    (matched) => [
      '    for category in ("LLM", "llm"):',
      '        if category not in folder_paths.folder_names_and_paths:',
      '            continue',
      '        for value in folder_paths.get_folder_paths(category):'
    ].join(matched.includes("\r\n") ? "\r\n" : "\n")
  );
}

export function patchH3PromptWriterSource(source: string, t: Translate = defaultNodeAdapterTranslator): string {
  return patchH3PromptWriterAutomaticContextLadder(
    patchH3PromptWriterOutputBudget(
      patchH3PromptWriterBatchSize(
        patchH3PromptWriterBriefLimit(
          patchH3PromptWriterGemmaChatHandler(
            patchH3PromptWriterLlamaCppCompatibility(patchH3PromptWriterModelRoots(source))
          ), t
        )
      )
    )
  );
}

export function patchMultimodalPromptContextSize(source: string): string {
  return source.replace(/n_ctx: int = 4096/gu, "n_ctx: int = 8192");
}

export function multimodalPromptSupportsAdaptiveGeneration(source: string): boolean {
  return new RegExp(`"max"\\s*:\\s*${H3_REWRITER_NODE_MAX_OUTPUT_TOKENS}\\b`, "u").test(source) &&
    source.includes("n_ctx=32_768 if max_tokens > 3_072 else (16_384 if max_tokens > 2_048 else 8_192)") &&
    source.includes("_lvs_last_generation_diagnostics");
}

/**
 * Keep ordinary rewrites on the existing 8K context while giving only
 * long-form requests a 16K/32K context and a bounded 16K-token
 * schema ceiling. The diagnostic payload contains counts and stop reason
 * only; prompt and generated text are never copied into it.
 */
export function patchMultimodalPromptAdaptiveGeneration(source: string, t: Translate = defaultNodeAdapterTranslator): string {
  let patched = source.replace(
    /("max_tokens"\s*:\s*\("INT"\s*,\s*\{[\s\S]{0,400}?"max"\s*:\s*)(?:2048|3072|16384)\b/u,
    (_match, prefix: string) => `${prefix}${H3_REWRITER_NODE_MAX_OUTPUT_TOKENS}`
  );
  const adaptiveContext = "n_ctx=32_768 if max_tokens > 3_072 else (16_384 if max_tokens > 2_048 else 8_192)";
  patched = patched.replace("n_ctx=16_384 if max_tokens > 2_048 else 8_192", adaptiveContext);
  if (!patched.includes(adaptiveContext)) {
    patched = patched.replace(
      /(enhanced_prompt\s*=\s*rewrite_prompt_with_gguf\([\s\S]*?^[ \t]*max_tokens=max_tokens,\r?\n)([ \t]*)(temperature=temperature,)/mu,
      (_match, prefix: string, indent: string, temperature: string) =>
        `${prefix}${indent}${adaptiveContext},\n${indent}${temperature}`
    );
  }
  if (!patched.includes("_lvs_last_generation_diagnostics")) {
    patched = patched.replace(
      /(def _run_chat_completion\([\s\S]*?\) -> str:\r?\n)([ \t]*)_throw_if_processing_interrupted\(\)/u,
      "$1$2global _lvs_last_generation_diagnostics\n$2_lvs_last_generation_diagnostics = {\"max_tokens\": int(max_tokens)}\n$2_throw_if_processing_interrupted()"
    );
    patched = patched.replace(
      /([ \t]*_raise_if_abort_detected\(abort_watch\.abort_requested, response\)\r?\n)([ \t]*)return response\["choices"\]\[0\]\["message"\]\["content"\]/u,
      [
        "$1",
        "$2choice = (response.get(\"choices\") or [{}])[0] if isinstance(response, dict) else {}\n",
        "$2usage = response.get(\"usage\") or {} if isinstance(response, dict) else {}\n",
        "$2_lvs_last_generation_diagnostics = {\n",
        "$2    \"finish_reason\": str(choice.get(\"finish_reason\") or \"\"),\n",
        "$2    \"prompt_tokens\": int(usage.get(\"prompt_tokens\") or 0),\n",
        "$2    \"completion_tokens\": int(usage.get(\"completion_tokens\") or 0),\n",
        "$2    \"total_tokens\": int(usage.get(\"total_tokens\") or 0),\n",
        "$2    \"max_tokens\": int(max_tokens),\n",
        "$2}\n",
        "$2return response[\"choices\"][0][\"message\"][\"content\"]"
      ].join("")
    );
  }
  if (!multimodalPromptSupportsAdaptiveGeneration(patched)) {
    throw new Error(t(uiKeys.nodeAdapter.adaptiveMismatch));
  }
  return patched;
}

function multimodalQwen35Method(source: string): string {
  const methodMatch = /^([\t ]+)def _infer_is_qwen35\([^\r\n]*\)[^\r\n:]*:/mu.exec(source);
  if (!methodMatch || methodMatch.index === undefined) return "";
  const start = methodMatch.index;
  const indent = methodMatch[1];
  const remainder = source.slice(start + methodMatch[0].length);
  const nextMethod = new RegExp(`^${indent}def `, "mu").exec(remainder);
  const end = nextMethod?.index === undefined
    ? source.length
    : start + methodMatch[0].length + nextMethod.index;
  return source.slice(start, end);
}

export function multimodalPromptRecognizesQwen38(source: string): boolean {
  const method = multimodalQwen35Method(source);
  return /["']qwen38["']/u.test(method) && /["']qwen3\.8["']/u.test(method);
}

export function patchMultimodalPromptQwen38Recognition(source: string, t: Translate = defaultNodeAdapterTranslator): string {
  let patched = source;
  if (
    patched.includes("def _infer_is_qwen35") &&
    !multimodalPromptRecognizesQwen38(patched)
  ) {
    patched = patched.replace(
      '("qwen35" in model_name_lower) or ("qwen3.5" in model_name_lower) or ("qwen36" in model_name_lower) or ("qwen3.6" in model_name_lower)',
      '("qwen35" in model_name_lower) or ("qwen3.5" in model_name_lower) or ("qwen36" in model_name_lower) or ("qwen3.6" in model_name_lower) or ("qwen38" in model_name_lower) or ("qwen3.8" in model_name_lower)'
    );
    if (!multimodalPromptRecognizesQwen38(patched)) {
      throw new Error(t(uiKeys.nodeAdapter.qwenArchitecture));
    }
  }
  if (patched.includes('families = ["qwen2"')) {
    patched = patched.replace(
      '"qwen36", "qwen3.6"]',
      '"qwen36", "qwen3.6", "qwen38", "qwen3.8"]'
    );
    if (!patched.includes('"qwen38", "qwen3.8"]')) {
      throw new Error(t(uiKeys.nodeAdapter.qwenProjector));
    }
  }
  if (patched.includes('if f.startswith("mmproj-") and f.endswith(".gguf")')) {
    patched = patched.replace(
      'if f.startswith("mmproj-") and f.endswith(".gguf")',
      'if (f.startswith("mmproj-") or "-vision-" in f.lower()) and f.endswith(".gguf")'
    );
  }
  return patched;
}

export function patchMultimodalPromptProjectorDiscovery(source: string, t: Translate = defaultNodeAdapterTranslator): string {
  if (source.includes("def _is_mmproj_filename(")) return source;
  const marker = "def discover_local_gguf_models(";
  const markerIndex = source.indexOf(marker);
  if (markerIndex < 0) {
    throw new Error(t(uiKeys.nodeAdapter.ggufScanner));
  }
  const helper = [
    "def _is_mmproj_filename(file_name: str) -> bool:",
    "    lower = file_name.lower()",
    "    return lower.startswith(\"mmproj\") or (\"-vision-\" in lower and lower.endswith(\".gguf\"))",
    "",
    ""
  ].join("\n");
  const withHelper = `${source.slice(0, markerIndex)}${helper}${source.slice(markerIndex)}`;
  const patched = withHelper.replace(
    /file_name\.startswith\("mmproj"\)/gu,
    "_is_mmproj_filename(file_name)"
  );
  const occurrences = patched.match(/_is_mmproj_filename\(file_name\)/gu)?.length ?? 0;
  if (occurrences < 2) {
    throw new Error(t(uiKeys.nodeAdapter.projectorMismatch));
  }
  return patched;
}

export function patchMultimodalPromptResidency(source: string, t: Translate = defaultNodeAdapterTranslator): string {
  let patched = source;
  if (!patched.includes('"keep_model_loaded": ("BOOLEAN"')) {
    const classStart = patched.indexOf("class VisionLLMNode:");
    const classEnd = patched.indexOf("# ComfyUI Node Registration", classStart);
    if (classStart < 0 || classEnd < 0) {
      throw new Error(t(uiKeys.nodeAdapter.visionDefinition));
    }
    let nodeSource = patched.slice(classStart, classEnd);
    nodeSource = nodeSource.replace(
      /(            "optional": \{\r?\n)(                "image":)/u,
      '$1                "keep_model_loaded": ("BOOLEAN", {"default": False}),\n$2'
    );
    nodeSource = nodeSource.replace(
      "temperature: float, device: str, image=None) -> tuple:",
      "temperature: float, device: str, image=None, keep_model_loaded: bool = False) -> tuple:"
    );
    nodeSource = nodeSource.replace(
      /(        finally:\r?\n)            cleanup\(\)/u,
      "$1            if not keep_model_loaded:\n                cleanup()"
    );
    patched = `${patched.slice(0, classStart)}${nodeSource}${patched.slice(classEnd)}`;
  }
  if (!patched.includes('/local-video-studio/multimodal-prompt/unload')) {
    const marker = "import atexit";
    const markerIndex = patched.indexOf(marker);
    if (markerIndex < 0) {
      throw new Error(t(uiKeys.nodeAdapter.unloadHook));
    }
    const route = [
      "try:",
      "    from aiohttp import web as _lvs_web",
      "    from server import PromptServer as _LvsPromptServer",
      "",
      "    @_LvsPromptServer.instance.routes.post(\"/local-video-studio/multimodal-prompt/unload\")",
      "    async def _lvs_unload_multimodal_prompt(_request):",
      "        cleanup()",
      "        return _lvs_web.json_response({\"unload_requested\": True})",
      "except ImportError:",
      "    pass",
      "",
      ""
    ].join("\n");
    patched = `${patched.slice(0, markerIndex)}${route}${patched.slice(markerIndex)}`;
  }
  if (!patched.includes('/local-video-studio/multimodal-prompt/diagnostics')) {
    const marker = "import atexit";
    const markerIndex = patched.indexOf(marker);
    if (markerIndex < 0) {
      throw new Error(t(uiKeys.nodeAdapter.diagnosticHook));
    }
    const route = [
      "try:",
      "    from aiohttp import web as _lvs_web",
      "    from server import PromptServer as _LvsPromptServer",
      "",
      "    @_LvsPromptServer.instance.routes.get(\"/local-video-studio/multimodal-prompt/diagnostics\")",
      "    async def _lvs_multimodal_prompt_diagnostics(_request):",
      "        payload = globals().get(\"_lvs_last_generation_diagnostics\", {})",
      "        return _lvs_web.json_response(payload if isinstance(payload, dict) else {})",
      "except ImportError:",
      "    pass",
      "",
      ""
    ].join("\n");
    patched = `${patched.slice(0, markerIndex)}${route}${patched.slice(markerIndex)}`;
  }
  if (
    !patched.includes('"keep_model_loaded": ("BOOLEAN"') ||
    !patched.includes("if not keep_model_loaded:") ||
    !patched.includes('/local-video-studio/multimodal-prompt/unload') ||
    !patched.includes('/local-video-studio/multimodal-prompt/diagnostics')
  ) {
    throw new Error(t(uiKeys.nodeAdapter.residencyMismatch));
  }
  return patched;
}

/**
 * ComfyUI Desktop can close stdout/stderr file descriptors after its embedded
 * console is detached. Protect both the node's bare ``print`` calls and
 * third-party model-loading progress writers while preserving healthy streams.
 */
export function qwenVlNeedsComfyDesktopLoggingShim(source: string): boolean {
  if (!source.includes("class QwenVLModelLoader")) return false;
  return /^[\t ]*print[\t ]*\(/mu.test(source) ||
    !source.includes("def _qwenvl_prepare_console_streams(") ||
    !source.includes("            stream.flush()") ||
    !/^[\t ]{8}_qwenvl_prepare_console_streams\(\)\r?$/mu.test(source);
}

export function patchQwenVlComfyDesktopLogging(source: string, t: Translate = defaultNodeAdapterTranslator): string {
  if (!qwenVlNeedsComfyDesktopLoggingShim(source)) {
    return source;
  }
  // Rewrite only calls that start a Python statement. This avoids touching
  // strings/comments and keeps the helper's builtins.print implementation
  // untouched when the patch is checked or applied more than once.
  let replaced = source.replace(/(^|\r?\n)([\t ]*)print[\t ]*\(/gmu, "$1$2_qwenvl_log(");
  const marker = "import folder_paths";
  const markerIndex = replaced.indexOf(marker);
  if (markerIndex < 0) {
    throw new Error(
      t(uiKeys.nodeAdapter.loggingImport)
    );
  }
  const lineEnd = replaced.indexOf("\n", markerIndex);
  const insertAt = lineEnd >= 0 ? lineEnd + 1 : replaced.length;
  const helpers: string[] = [];
  if (!replaced.includes("def _qwenvl_prepare_console_streams(")) {
    helpers.push(
      "",
      "def _qwenvl_prepare_console_streams():",
      "    import os",
      "    import sys",
      "    for stream_name in (\"stdout\", \"stderr\"):",
      "        stream = getattr(sys, stream_name, None)",
      "        try:",
      "            if stream is None:",
      "                raise OSError(9, \"Bad file descriptor\")",
      "            os.fstat(stream.fileno())",
      "            stream.flush()",
      "        except (OSError, ValueError, AttributeError):",
      "            setattr(sys, stream_name, open(os.devnull, \"w\", encoding=\"utf-8\"))",
      ""
    );
  }
  if (!replaced.includes("def _qwenvl_log(")) {
    helpers.push(
      "def _qwenvl_log(*args, **kwargs):",
      "    try:",
      "        import builtins",
      "        builtins.print(*args, **kwargs)",
      "    except OSError as exc:",
      "        if getattr(exc, \"errno\", None) != 9:",
      "            raise",
      ""
    );
  }
  if (helpers.length > 0) {
    replaced = `${replaced.slice(0, insertAt)}${helpers.join("\n")}${replaced.slice(insertAt)}`;
  }
  if (!replaced.includes("            stream.flush()")) {
    replaced = replaced.replace(
      /(def _qwenvl_prepare_console_streams\(\):[\s\S]*?^[\t ]{12}os\.fstat\(stream\.fileno\(\)\)\r?\n)/mu,
      "$1            stream.flush()\n"
    );
  }
  if (!/^[\t ]{8}_qwenvl_prepare_console_streams\(\)\r?$/mu.test(replaced)) {
    replaced = replaced.replace(
      /(class QwenVLModelLoader:[\s\S]*?\n    def load\([^\n]*\):\r?\n)/u,
      "$1        _qwenvl_prepare_console_streams()\n"
    );
  }
  if (!/^[\t ]{8}_qwenvl_prepare_console_streams\(\)\r?$/mu.test(replaced)) {
    throw new Error(
      t(uiKeys.nodeAdapter.loggingMismatch)
    );
  }
  if (!replaced.includes("            stream.flush()")) {
    throw new Error(
      t(uiKeys.nodeAdapter.loggingFlush)
    );
  }
  return replaced;
}

export function qwenVlNeedsCooperativeInterrupt(source: string): boolean {
  return source.includes("class QwenVLCaption") &&
    (!source.includes("class _LvsComfyInterruptStoppingCriteria(StoppingCriteria):") ||
      !source.includes("stopping_criteria=_lvs_stopping_criteria"));
}

export function patchQwenVlCooperativeInterrupt(source: string, t: Translate = defaultNodeAdapterTranslator): string {
  const marker = "class _LvsComfyInterruptStoppingCriteria(StoppingCriteria):";
  if (source.includes(marker) && source.includes("stopping_criteria=_lvs_stopping_criteria")) {
    return source;
  }
  if (!source.includes("class QwenVLCaption") || !source.includes("generated_ids = m.generate(**inputs, max_new_tokens=max_new_tokens)")) {
    throw new Error(t(uiKeys.nodeAdapter.interruptMismatch));
  }
  const importMarker = "import folder_paths";
  const importIndex = source.indexOf(importMarker);
  if (importIndex < 0) {
    throw new Error(t(uiKeys.nodeAdapter.interruptImport));
  }
  const importEnd = source.indexOf("\n", importIndex);
  const insertAt = importEnd >= 0 ? importEnd + 1 : source.length;
  const helper = [
    "from transformers import StoppingCriteria, StoppingCriteriaList",
    "import comfy.model_management as comfy_model_management",
    "",
    marker,
    "    def __call__(self, input_ids, scores, **kwargs):",
    "        comfy_model_management.throw_exception_if_processing_interrupted()",
    "        return False",
    "",
    "_lvs_stopping_criteria = StoppingCriteriaList([_LvsComfyInterruptStoppingCriteria()])",
    "",
    ""
  ].join("\n");
  let patched = `${source.slice(0, insertAt)}${helper}${source.slice(insertAt)}`;
  patched = patched.replace(
    "generated_ids = m.generate(**inputs, max_new_tokens=max_new_tokens)",
    "generated_ids = m.generate(**inputs, max_new_tokens=max_new_tokens, stopping_criteria=_lvs_stopping_criteria)"
  );
  if (!patched.includes(marker) || !patched.includes("stopping_criteria=_lvs_stopping_criteria")) {
    throw new Error(t(uiKeys.nodeAdapter.interruptIncomplete));
  }
  return patched;
}

export async function prepareQwenVlComfyDesktopLogging(
  targetDirectory: string,
  report: (message: string) => void,
  t: Translate = defaultNodeAdapterTranslator
): Promise<void> {
  const filename = path.join(targetDirectory, "nodes.py");
  const source = await fs.readFile(filename, "utf8");
  const patched = patchQwenVlOutputBudget(patchQwenVlCooperativeInterrupt(
    patchQwenVlComfyDesktopLogging(source, t), t
  ), t);
  if (patched !== source) {
    await fs.writeFile(filename, patched, "utf8");
    report(t(uiKeys.nodeAdapter.qwenPatched));
  } else {
    report(t(uiKeys.nodeAdapter.qwenReady));
  }
}

export function qwenVlSupportsLongOutput(source: string): boolean {
  return /"max_new_tokens"\s*:\s*\("INT"\s*,\s*\{[^}]*"max"\s*:\s*16384\b/u.test(source) &&
    source.includes("_lvs_context_limit") && source.includes("_lvs_input_tokens + max_new_tokens");
}

export function patchQwenVlOutputBudget(source: string, t: Translate = defaultNodeAdapterTranslator): string {
  if (qwenVlSupportsLongOutput(source)) return source;
  let patched = source.replace(
    /("max_new_tokens"\s*:\s*\("INT"\s*,\s*\{[^}]*"max"\s*:\s*)(?:2048|16384)\b/u,
    (_match, prefix: string) => `${prefix}${H3_REWRITER_NODE_MAX_OUTPUT_TOKENS}`
  );
  if (!patched.includes("_lvs_context_limit")) {
    patched = patched.replace(/^([ \t]*)with torch\.no_grad\(\):(?=\r?\n\s+generated_ids = m\.generate)/mu,
      (_match, indent: string) => [
        `${indent}_lvs_text_config = getattr(m.config, "text_config", m.config)`,
        `${indent}_lvs_context_limit = getattr(_lvs_text_config, "max_position_embeddings", 0)`,
        `${indent}_lvs_input_tokens = int(inputs["input_ids"].shape[1])`,
        `${indent}if not isinstance(_lvs_context_limit, int) or _lvs_context_limit < 1:`,
        `${indent}    raise ValueError("Qwen-VL model context capacity is unavailable.")`,
        `${indent}if _lvs_input_tokens + max_new_tokens > _lvs_context_limit:`,
        `${indent}    raise ValueError(f"Qwen-VL input ({_lvs_input_tokens}) plus output ({max_new_tokens}) exceeds context ({_lvs_context_limit}); input was not truncated.")`,
        `${indent}with torch.no_grad():`
      ].join("\n"));
  }
  if (!qwenVlSupportsLongOutput(patched)) throw new Error(t(uiKeys.nodeAdapter.outputMismatch));
  return patched;
}

export async function prepareMultimodalPromptNodes(
  targetDirectory: string,
  report: (message: string) => void,
  t: Translate = defaultNodeAdapterTranslator
): Promise<void> {
  const filename = path.join(targetDirectory, "vision_llm_node.py");
  const discoveryFilename = path.join(targetDirectory, "local_gguf_utils.py");
  const [source, discoverySource] = await Promise.all([
    fs.readFile(filename, "utf8"),
    fs.readFile(discoveryFilename, "utf8")
  ]);
  const patched = patchMultimodalPromptResidency(
    patchMultimodalPromptQwen38Recognition(
      patchMultimodalPromptAdaptiveGeneration(
        patchMultimodalPromptLeanLogits(patchMultimodalPromptContextSize(source)), t
      ), t
    ), t
  );
  const patchedDiscovery = patchMultimodalPromptProjectorDiscovery(discoverySource, t);
  const occurrences = patched.match(/n_ctx: int = 8192/gu)?.length ?? 0;
  if (occurrences < 2 || patched.includes("n_ctx: int = 4096")) {
    throw new Error(
      t(uiKeys.nodeAdapter.contextMismatch)
    );
  }
  if (!multimodalPromptSupportsAdaptiveGeneration(patched)) {
    throw new Error(t(uiKeys.nodeAdapter.longContextIncomplete));
  }
  if (patched !== source || patchedDiscovery !== discoverySource) {
    await Promise.all([
      patched !== source ? fs.writeFile(filename, patched, "utf8") : Promise.resolve(),
      patchedDiscovery !== discoverySource
        ? fs.writeFile(discoveryFilename, patchedDiscovery, "utf8")
        : Promise.resolve()
    ]);
    report(t(uiKeys.nodeAdapter.multimodalPatched));
  } else {
    report(t(uiKeys.nodeAdapter.multimodalReady));
  }
}

function hasLegacyLlamaKvImport(source: string): boolean {
  return /from\s+llama_cpp(?:\._ggml)?\s+import[^\r\n]*\bGGML_TYPE_(?:F16|Q8_0)\b/u.test(source);
}

function hasLlamaKvCompatibilityShim(source: string): boolean {
  return source.includes("from llama_cpp._ggml import GGMLType") &&
    /GGML_TYPE_F16\s*=\s*GGMLType\.GGML_TYPE_F16(?:\.value)?/u.test(source) &&
    /GGML_TYPE_Q8_0\s*=\s*GGMLType\.GGML_TYPE_Q8_0(?:\.value)?/u.test(source);
}

export async function prepareH3PromptWriter(
  targetDirectory: string,
  report: (message: string) => void,
  t: Translate = defaultNodeAdapterTranslator
): Promise<void> {
  // 0.3.x releases have used both the flat GGUF adapter path and the older
  // nested path shown by ComfyUI-MiniMaxH3-Prompt-Writer logs.  The context
  // and pipeline files are optional because their names changed between
  // releases; patch them when present and keep the backend itself required.
  const backendCandidates = [
    path.join(targetDirectory, "backend", "models", "gguf_backend.py"),
    path.join(targetDirectory, "backend", "models", "gguf", "_backend.py")
  ];
  let backendFilename: string | null = null;
  for (const candidate of backendCandidates) {
    if (await fs.access(candidate).then(() => true).catch(() => false)) {
      backendFilename = candidate;
      break;
    }
  }
  if (!backendFilename) {
    throw new Error(
      t(uiKeys.nodeAdapter.writerBackend)
    );
  }
  const files: Array<{ filename: string; required: boolean; reportMissing?: boolean }> = [
    { filename: backendFilename, required: true },
    { filename: path.join(targetDirectory, "backend", "models", "gguf_adapters.py"), required: false },
    { filename: path.join(targetDirectory, "backend", "assembly.py"), required: false },
    { filename: path.join(targetDirectory, "backend", "catalog.py"), required: false },
    { filename: path.join(targetDirectory, "backend", "context.py"), required: false },
    { filename: path.join(targetDirectory, "backend", "h3_pipeline.py"), required: false },
    {
      filename: path.join(targetDirectory, "backend", "runtime_diagnostics.py"),
      required: false,
      reportMissing: true
    }
  ];
  let changed = false;
  let patchedFiles = 0;
  for (const { filename, required, reportMissing } of files) {
    const source = await fs.readFile(filename, "utf8").catch((error) => {
      if (required) throw error;
      if (reportMissing) {
        report(t(uiKeys.nodeAdapter.writerDiagnostics));
      }
      return null;
    });
    if (source === null) continue;
    const patched = patchH3PromptWriterSource(source, t);
    if (hasLegacyLlamaKvImport(patched) && !hasLlamaKvCompatibilityShim(patched)) {
      throw new Error(
        t(uiKeys.nodeAdapter.writerMismatch)
      );
    }
    if (hasLegacyLlamaKvImport(source) && !hasLlamaKvCompatibilityShim(patched)) {
      throw new Error(
        t(uiKeys.nodeAdapter.writerKv)
      );
    }
    if (patched.includes("self.chat_handler._exit_stack.close()")) {
      throw new Error(
        t(uiKeys.nodeAdapter.writerCleanup)
      );
    }
    if (patched !== source) {
      await fs.writeFile(filename, patched, "utf8");
      changed = true;
      patchedFiles += 1;
    }
  }
  report(
    changed
      ? t(uiKeys.nodeAdapter.writerPatched, { count: patchedFiles })
      : t(uiKeys.nodeAdapter.writerReady)
  );
}

export const h3GgufInitSource = `WEB_DIRECTORY = "./web"

try:
    import comfy.utils
except ImportError:
    pass
else:
    from .nodes import NODE_CLASS_MAPPINGS as _NODE_CLASS_MAPPINGS
    NODE_CLASS_MAPPINGS = {
        "H3UnetLoaderGGUFAdvanced": _NODE_CLASS_MAPPINGS["UnetLoaderGGUFAdvanced"],
        "H3CLIPLoaderGGUF": _NODE_CLASS_MAPPINGS["CLIPLoaderGGUF"],
    }
    NODE_DISPLAY_NAME_MAPPINGS = {
        key: value.TITLE for key, value in NODE_CLASS_MAPPINGS.items()
    }
    __all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]
`;

export async function prepareH3Gguf(
  targetDirectory: string,
  report: (message: string) => void,
  t: Translate = defaultNodeAdapterTranslator
): Promise<void> {
  const nodesPath = path.join(targetDirectory, "nodes.py");
  const nodesSource = await fs.readFile(nodesPath, "utf8");
  if (!/["']UnetLoaderGGUFAdvanced["']/.test(nodesSource) ||
      !/["']CLIPLoaderGGUF["']/.test(nodesSource)) {
    throw new Error(
      t(uiKeys.nodeAdapter.ggufMismatch)
    );
  }
  await fs.writeFile(path.join(targetDirectory, "__init__.py"), h3GgufInitSource, "utf8");
  report(t(uiKeys.nodeAdapter.ggufPatched));
}

export async function prepareLtxVideo(
  targetDirectory: string,
  report: (message: string) => void,
  t: Translate = defaultNodeAdapterTranslator
): Promise<void> {
  const loaderPath = path.join(targetDirectory, "low_vram_loaders.py");
  const source = await fs.readFile(loaderPath, "utf8");
  const patched = patchLtxAudioVaeCompatibility(source, t);
  if (patched !== source) {
    await fs.writeFile(loaderPath, patched, "utf8");
    report(
      t(uiKeys.nodeAdapter.ltxPatched)
    );
  } else {
    report(t(uiKeys.nodeAdapter.ltxReady));
  }
}

export async function prepareVideoHelperSuite(
  targetDirectory: string,
  report: (message: string) => void,
  t: Translate = defaultNodeAdapterTranslator
): Promise<void> {
  const utilsPath = path.join(targetDirectory, "videohelpersuite", "utils.py");
  const nodesPath = path.join(targetDirectory, "videohelpersuite", "nodes.py");
  const loadVideoPath = path.join(
    targetDirectory,
    "videohelpersuite",
    "load_video_nodes.py"
  );
  const [utilsSource, nodesSource, loadVideoSource] = await Promise.all([
    fs.readFile(utilsPath, "utf8"),
    fs.readFile(nodesPath, "utf8"),
    fs.readFile(loadVideoPath, "utf8")
  ]);
  const patched = patchVideoHelperBatchCompatibility(
    utilsSource,
    nodesSource,
    loadVideoSource, t
  );
  await Promise.all([
    fs.writeFile(utilsPath, patched.utilsSource, "utf8"),
    fs.writeFile(nodesPath, patched.nodesSource, "utf8"),
    fs.writeFile(loadVideoPath, patched.loadVideoSource, "utf8")
  ]);
  report(
    t(uiKeys.nodeAdapter.vhsPatched)
  );
}
