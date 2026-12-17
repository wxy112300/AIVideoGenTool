/**
 * Provenance for the API-format workflows bundled with Local Video Studio.
 *
 * The JSON files intentionally remain pure ComfyUI `/prompt` payloads.  A
 * top-level metadata object would be interpreted as a node by ComfyUI, so the
 * source/schema record lives here and is attached to BundledWorkflow at the
 * Electron boundary instead.  `nodePackages` contains ids from the custom
 * node catalog; the catalog remains the single source of repository URLs.
 */

import {
  H3_MOTION_CONTEXT_RECOMMENDED_COMFYUI_VERSION,
  H3_ULTIMATE_UPSCALE_REVISION
} from "./catalog/dependencies/nodes.js";
import { COMFYUI_RECOMMENDED_VERSION } from "./catalog/dependencies/comfy-core.js";
import { FASTH3_OMNI_MINIMUM_COMFY_VERSION } from "./catalog/models/minimax_h3_omni/definition.js";
import { PI_H3_MINIMUM_COMFY_VERSION, PI_H3_NODE_ID, PI_H3_NODE_REVISION, PI_H3_WORKFLOW_FILENAME } from "./catalog/models/minimax_h3_pi/definition.js";

export interface WorkflowSourceMetadata {
  schema: {
    id: "comfyui-api";
    version: 1;
    endpoint: "/prompt";
    sourceUrl: string;
  };
  comfyUi: {
    recommendedVersion: string;
    minimumVersion?: string;
  };
  nodePackages: readonly string[];
  source: {
    kind: "bundled";
    relativePath: string;
    upstreamUrl?: string;
  };
  verifiedAt: string;
}

const apiSchema: WorkflowSourceMetadata["schema"] = {
  id: "comfyui-api",
  version: 1,
  endpoint: "/prompt",
  sourceUrl: "https://docs.comfy.org/development/core-concepts/workflow"
};

const recommendedCore = COMFYUI_RECOMMENDED_VERSION;
const h3Core = {
  recommendedVersion: recommendedCore,
  minimumVersion: "0.31.0"
} as const;
const h3MotionContextCore = {
  recommendedVersion: H3_MOTION_CONTEXT_RECOMMENDED_COMFYUI_VERSION,
  minimumVersion: "0.32.0"
} as const;
const h3ContinuumCore = {
  recommendedVersion: recommendedCore,
  minimumVersion: "0.34.0"
} as const;
const qwenImage21Core = {
  recommendedVersion: recommendedCore,
  minimumVersion: "master (PR #16400+)"
} as const;

function metadata(
  filename: string,
  nodePackages: readonly string[],
  options: {
    comfyUi?: WorkflowSourceMetadata["comfyUi"];
    upstreamUrl?: string;
    verifiedAt?: string;
  } = {}
): WorkflowSourceMetadata {
  return {
    schema: apiSchema,
    comfyUi: options.comfyUi ?? { recommendedVersion: recommendedCore },
    nodePackages,
    source: {
      kind: "bundled",
      relativePath: `workflows/${filename}`,
      ...(options.upstreamUrl ? { upstreamUrl: options.upstreamUrl } : {})
    },
    verifiedAt: options.verifiedAt ?? "2026-08-18"
  };
}

export const bundledWorkflowMetadata: Readonly<Record<string, WorkflowSourceMetadata>> = {
  minimax_h3_pi_dwd_api: metadata(PI_H3_WORKFLOW_FILENAME, [PI_H3_NODE_ID], {
    comfyUi: { minimumVersion: PI_H3_MINIMUM_COMFY_VERSION, recommendedVersion: recommendedCore },
    upstreamUrl: `https://github.com/Lakonik/ComfyUI-piFlow/blob/${PI_H3_NODE_REVISION}/workflows/legacy/pi-H3-1.0/pi-H3-DWD-Spark-SM89.json`,
    verifiedAt: "2026-11-23"
  }),
  minimax_h3_omni_r2v_api: metadata("minimax_h3_omni_r2v_api.json", ["video-helper-suite", "kjnodes"], {
    comfyUi: { minimumVersion: FASTH3_OMNI_MINIMUM_COMFY_VERSION, recommendedVersion: recommendedCore },
    upstreamUrl: "https://huggingface.co/FastVideo/FastH3-Omni-Comfy/tree/82eff2a6eee6c962846879f4bab52610a4df24d3",
    verifiedAt: "2026-10-21"
  }),
  hunyuan15_i2v_api: metadata("hunyuan15_i2v_api.json", []),
  hunyuan15_sr_i2v_api: metadata("hunyuan15_sr_i2v_api.json", []),
  minimax_h3_fl2va_turbo_api: metadata("minimax_h3_fl2va_turbo_api.json", ["kjnodes"], {
    comfyUi: h3Core
  }),
  minimax_h3_fl2va_first_pass_av_api: metadata("minimax_h3_fl2va_first_pass_av_api.json", ["local-video-studio-h3-av"], {
    comfyUi: h3Core
  }),
  minimax_h3_fl2va_second_sample_av_api: metadata("minimax_h3_fl2va_second_sample_av_api.json", ["h3-latent-upscaler", "local-video-studio-h3-av"], {
    comfyUi: h3Core
  }),
  minimax_h3_fl2va_learned_3d_second_sample_av_api: metadata("minimax_h3_fl2va_learned_3d_second_sample_av_api.json", ["h3-latent-upscaler", "minimax-h3-learned-upscaler", "local-video-studio-h3-av"], {
    comfyUi: h3Core
  }),
  minimax_h3_fl2va_ultimate_tiled_second_sample_av_api: metadata("minimax_h3_fl2va_ultimate_tiled_second_sample_av_api.json", ["mmh3-ultimate-upscale", "h3-latent-upscaler", "kjnodes", "local-video-studio-h3-av"], {
    comfyUi: h3Core,
    upstreamUrl: `https://github.com/bbaudio-2025/Comfyui-MMH3-UltimateUpscale/tree/${H3_ULTIMATE_UPSCALE_REVISION}`
  }),
  minimax_h3_i2v_api: metadata("minimax_h3_i2v_api.json", ["kjnodes"], {
    comfyUi: h3Core,
    upstreamUrl: "https://raw.githubusercontent.com/Comfy-Org/workflow_templates/main/templates/video_minimax_h3_i2v.json"
  }),
  minimax_h3_i2v_gguf_q3_api: metadata("minimax_h3_i2v_gguf_q3_api.json", ["comfyui-gguf-h3", "kjnodes"], {
    comfyUi: h3Core
  }),
  minimax_h3_r2v_api: metadata("minimax_h3_r2v_api.json", ["video-helper-suite", "kjnodes"], {
    comfyUi: h3Core
  }),
  minimax_h3_r2v_extend_api: metadata("minimax_h3_r2v_extend_api.json", ["video-helper-suite", "h3-motion-context", "kjnodes"], {
    comfyUi: h3MotionContextCore,
    verifiedAt: "2026-09-03"
  }),
  minimax_h3_continuum_extend_api: metadata("minimax_h3_continuum_extend_api.json", ["h3-continuum", "local-video-studio-h3-av", "kjnodes"], {
    comfyUi: h3ContinuumCore,
    upstreamUrl: "https://github.com/ukr8b3g-cmyk/ComfyUI-H3-Continuum",
    verifiedAt: "2026-09-04"
  }),
  minimax_h3_continuum_v38_extend_api: metadata("minimax_h3_continuum_v38_extend_api.json", ["h3-continuum", "local-video-studio-h3-av", "kjnodes"], {
    comfyUi: h3ContinuumCore,
    upstreamUrl: "https://github.com/ukr8b3g-cmyk/ComfyUI-H3-Continuum/commit/c38c616d54feb0310a3ca7540f2f4addc499fd1f",
    verifiedAt: "2026-09-15"
  }),
  minimax_h3_continuum_v38_managed_extend_api: metadata("minimax_h3_continuum_v38_managed_extend_api.json", ["h3-continuum", "kjnodes"], {
    comfyUi: h3ContinuumCore,
    upstreamUrl: "https://github.com/ukr8b3g-cmyk/ComfyUI-H3-Continuum/commit/c38c616d54feb0310a3ca7540f2f4addc499fd1f",
    verifiedAt: "2026-09-18"
  }),
  minimax_h3_t2va_api: metadata("minimax_h3_t2va_api.json", ["kjnodes"], {
    comfyUi: h3Core
  }),
  minimax_h3_t2va_gguf_q3_api: metadata("minimax_h3_t2va_gguf_q3_api.json", ["comfyui-gguf-h3", "kjnodes"], {
    comfyUi: h3Core
  }),
  minimax_h3_t2va_turbo_api: metadata("minimax_h3_t2va_turbo_api.json", ["kjnodes"], {
    comfyUi: h3Core
  }),
  qwen_image_2_1_image_edit_api: metadata("qwen_image_2_1_image_edit_api.json", [], {
    comfyUi: qwenImage21Core,
    upstreamUrl: "https://raw.githubusercontent.com/Comfy-Org/workflow_templates/main/templates/image_qwen_image_2_1_image_edit.json",
    verifiedAt: "2026-09-21"
  }),
  qwen_image_2_1_turbo_image_edit_api: metadata("qwen_image_2_1_turbo_image_edit_api.json", [], {
    comfyUi: qwenImage21Core,
    upstreamUrl: "https://huggingface.co/Comfy-Org/Qwen-Image-2.1",
    verifiedAt: "2026-10-10"
  }),
  qwen_image_2_1_uncensored_gguf_image_edit_api: metadata("qwen_image_2_1_uncensored_gguf_image_edit_api.json", ["comfyui-gguf"], {
    comfyUi: qwenImage21Core,
    upstreamUrl: "https://huggingface.co/abenzerps/Qwen-Image-2.1-Uncensored-GGUF",
    verifiedAt: "2026-09-21"
  }),
  qwen36_h3_prompt_enhancer_api: metadata("qwen36_h3_prompt_enhancer_api.json", ["comfyui-multimodal-prompt-nodes"], {
    upstreamUrl: "https://raw.githubusercontent.com/wxy112300/AIVideoGenTool/main/workflows/qwen36_h3_prompt_enhancer_api.json"
  }),
  sulphur2_ltx23_extend_gguf_dev_api: metadata("sulphur2_ltx23_extend_gguf_dev_api.json", ["ltx-video", "comfyui-gguf", "video-helper-suite"]),
  sulphur2_ltx23_extend_gguf_q2_api: metadata("sulphur2_ltx23_extend_gguf_q2_api.json", ["ltx-video", "comfyui-gguf", "video-helper-suite"]),
  sulphur2_ltx23_i2v_api: metadata("sulphur2_ltx23_i2v_api.json", ["ltx-video"]),
  sulphur2_ltx23_i2v_gguf_dev_api: metadata("sulphur2_ltx23_i2v_gguf_dev_api.json", ["ltx-video", "comfyui-gguf"]),
  sulphur2_ltx23_i2v_gguf_q2_api: metadata("sulphur2_ltx23_i2v_gguf_q2_api.json", ["ltx-video", "comfyui-gguf"]),
  wan22_14b_gguf_i2v_api: metadata("wan22_14b_gguf_i2v_api.json", ["comfyui-gguf"]),
  wan22_14b_i2v_api: metadata("wan22_14b_i2v_api.json", []),
  wan22_5b_i2v_api: metadata("wan22_5b_i2v_api.json", [])
};

export function workflowMetadataForFilename(
  filename: string
): WorkflowSourceMetadata | undefined {
  const basename = filename.replaceAll("\\", "/").split("/").pop() ?? filename;
  const key = basename.replace(/\.json$/i, "");
  return bundledWorkflowMetadata[key];
}
