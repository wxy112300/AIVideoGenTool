import type { CatalogCustomNodeDefinition } from "./types.js";
import { PI_H3_NODE_ID, PI_H3_NODE_REVISION, PI_H3_NODE_TYPES } from "../models/minimax_h3_pi/definition.js";
import { COMFYUI_RECOMMENDED_VERSION } from "./comfy-core.js";
import {
  DLSS5_NODE_DIRECTORY,
  DLSS5_NODE_ID,
  DLSS5_NODE_REQUIRED_NODE_TYPES,
  DLSS5_NODE_REPOSITORY,
  DLSS5_NODE_REVISION,
  DLSS5_NODE_VERSION
} from "./dlss5.js";
import {
  AETHERSCALE_NODE_DIRECTORY,
  AETHERSCALE_NODE_ID,
  AETHERSCALE_NODE_REQUIRED_NODE_TYPES,
  AETHERSCALE_NODE_REPOSITORY,
  AETHERSCALE_NODE_REVISION,
  AETHERSCALE_NODE_VERSION,
  AETHERSCALE_RUNTIME_BUNDLE_ID
} from "./aetherscale.js";
import {
  KONOHAMARU_NODE_DIRECTORY,
  KONOHAMARU_NODE_ID,
  KONOHAMARU_NODE_REQUIRED_NODE_TYPES,
  KONOHAMARU_NODE_REPOSITORY,
  KONOHAMARU_NODE_REVISION,
  KONOHAMARU_NEURAL_UPSTREAM_ADDON,
  KONOHAMARU_NEURAL_UPSTREAM_RELEASE,
  KONOHAMARU_NEURAL_UPSTREAM_SOURCE_URL,
  KONOHAMARU_VIDEO2DLSSNR_DOWNLOAD_URL,
  KONOHAMARU_VIDEO2DLSSNR_RELEASE,
  KONOHAMARU_RUNTIME_BUNDLE_ID,
  KONOHAMARU_RUNTIME_SOURCE_URL
} from "./konohamaru.js";

export const SPECTRUM_MINIMUM_VERSION = "0.2.1";
export const SPECTRUM_TURBO_MINIMUM_VERSION = "0.2.6";
export const SPECTRUM_MODEL_AWARE_MINIMUM_VERSION = "0.2.7";
export const SPECTRUM_PDD_MINIMUM_VERSION = "0.2.21";
export const SPECTRUM_RECOMMENDED_VERSION = "0.2.30";
export const H3_COMFY_KITCHEN_VERSION = "0.2.44";
export const H3_COMFY_KITCHEN_MINIMUM_VERSION = "0.2.39";
export const COMFYUI_GGUF_REVISION = "ff8d48666758866bcc9e93b22e1e07cb636e084f";
export const MINIMAX_H3_PROMPT_WRITER_MINIMUM_VERSION = "0.3.1";
export const MINIMAX_H3_PROMPT_WRITER_RECOMMENDED_VERSION = "0.5.1";
export const MINIMAX_H3_PROMPT_WRITER_REVISION = "13ecd9bc393668363935d3e243806230f6539884";
export const MULTIMODAL_PROMPT_NODES_MINIMUM_VERSION = "1.0.15";
export const H3_MOTION_CONTEXT_MINIMUM_VERSION = "0.3.1";
export const H3_MOTION_CONTEXT_RECOMMENDED_VERSION = "0.9.3";
export const H3_MOTION_CONTEXT_RECOMMENDED_COMFYUI_VERSION = COMFYUI_RECOMMENDED_VERSION;
export const H3_SLA_ATTENTION_MINIMUM_VERSION = "1.3.8";
export const H3_SLA_ATTENTION_RECOMMENDED_VERSION = "1.7.4";
export const H3_SLA_ATTENTION_REVISION = "6f143cb7b87cb3e93f4c6006134272cdbbdd5c4a";
export const H3_MEMORY_MINIMUM_VERSION = "0.2.16";
export const H3_MEMORY_RECOMMENDED_VERSION = "0.2.20";
export const H3_MEMORY_LATEST_VERSION = H3_MEMORY_RECOMMENDED_VERSION;
export const H3_MEMORY_UPSTREAM_COMMIT = "e15f6534bb5841ff4e6a92ea5f9b42fca0e32746";
export const H3_LATENT_UPSCALER_REVISION = "a5ed6e9586f0b14250a0018f78568e0076e4bd9d";
export const H3_ULTIMATE_UPSCALE_REVISION = "c10e114aedd74cde458adcca43ed53dd47f7bd69";
export const H3_AV_SERIALIZER_REVISION = "0.4.4";
export const H3_CONTINUUM_MINIMUM_VERSION = "3.8.0";
export const H3_CONTINUUM_RECOMMENDED_VERSION = "3.10.4";
export const H3_CONTINUUM_REVISION = "4ceec35e617b6f8b386ff27c3b326df6b39b61ce";

type NodeVersionDefaults = Pick<
  CatalogCustomNodeDefinition,
  "versionMode" | "releaseSource" | "recommendedVersion" | "latestVersion"
>;

/**
 * User-facing package versions.  Installation pins and compatibility evidence
 * stay in the definitions below, but they are not version labels.  A rolling
 * entry has no upstream semantic release; a pinned entry is intentionally
 * identified by the app's immutable install target rather than exposing a
 * commit hash in Settings.
 */
const nodeVersionDefaults: Readonly<Record<string, NodeVersionDefaults>> = {
  "video-helper-suite": { versionMode: "release", releaseSource: "github-release", recommendedVersion: "1.7.11", latestVersion: "1.7.11" },
  "comfyui-gguf": { versionMode: "release", releaseSource: "github-release", recommendedVersion: "2.0.0", latestVersion: "2.0.0" },
  kjnodes: { versionMode: "release", releaseSource: "github-release", recommendedVersion: "1.5.6", latestVersion: "1.5.6" },
  "ltx-video": { versionMode: "release", releaseSource: "github-release", recommendedVersion: "1.1.1", latestVersion: "1.1.1" },
  "minimax-h3-prompt-writer": { versionMode: "release", releaseSource: "github-release", recommendedVersion: MINIMAX_H3_PROMPT_WRITER_RECOMMENDED_VERSION, latestVersion: MINIMAX_H3_PROMPT_WRITER_RECOMMENDED_VERSION },
  "comfyui-multimodal-prompt-nodes": { versionMode: "release", releaseSource: "github-release", recommendedVersion: "1.0.17", latestVersion: "1.0.17" },
  "comfyui-qwenvl-lora": { versionMode: "rolling", recommendedVersion: "", latestVersion: "" },
  "inpaint-nodes": { versionMode: "release", releaseSource: "github-release", recommendedVersion: "1.5.0", latestVersion: "1.5.0" },
  seedvr2: { versionMode: "release", releaseSource: "github-release", recommendedVersion: "2.5.24", latestVersion: "2.5.24" },
  flashvsr: { versionMode: "release", releaseSource: "github-release", recommendedVersion: "1.1.1", latestVersion: "1.1.1" },
  "frame-interpolation": { versionMode: "release", releaseSource: "github-release", recommendedVersion: "1.0.11", latestVersion: "1.0.11" },
  "comfyui-dlss-frame-interpolation": { versionMode: "pinned", recommendedVersion: "", latestVersion: "" },
  "h3-motion-context": { versionMode: "release", releaseSource: "github-release", recommendedVersion: H3_MOTION_CONTEXT_RECOMMENDED_VERSION, latestVersion: H3_MOTION_CONTEXT_RECOMMENDED_VERSION },
  "h3-continuum": { versionMode: "release", releaseSource: "github-release", recommendedVersion: H3_CONTINUUM_RECOMMENDED_VERSION, latestVersion: H3_CONTINUUM_RECOMMENDED_VERSION },
  "h3-latent-upscaler": { versionMode: "release", releaseSource: "github-release", recommendedVersion: "0.1.0", latestVersion: "0.1.0" },
  "minimax-h3-learned-upscaler": { versionMode: "pinned", recommendedVersion: "", latestVersion: "" },
  "local-video-studio-h3-av": { versionMode: "release", recommendedVersion: H3_AV_SERIALIZER_REVISION, latestVersion: H3_AV_SERIALIZER_REVISION },
  "mmh3-ultimate-upscale": { versionMode: "pinned", recommendedVersion: "", latestVersion: "" },
  [PI_H3_NODE_ID]: { versionMode: "release", recommendedVersion: "1.4.3", latestVersion: "1.4.3" },
  "spectrum-minimax-h3": { versionMode: "release", releaseSource: "github-release", recommendedVersion: SPECTRUM_RECOMMENDED_VERSION, latestVersion: SPECTRUM_RECOMMENDED_VERSION },
  "plaguekind-h3-sla": { versionMode: "release", releaseSource: "github-release", recommendedVersion: H3_SLA_ATTENTION_RECOMMENDED_VERSION, latestVersion: H3_SLA_ATTENTION_RECOMMENDED_VERSION },
  "comfyui-gguf-h3": { versionMode: "release", releaseSource: "github-release", recommendedVersion: "26.12.09", latestVersion: "26.12.09" },
  "comfyui-dlss5": { versionMode: "release", releaseSource: "github-release", recommendedVersion: "0.2.2", latestVersion: "0.2.2" },
  "comfyui-aetherscale": { versionMode: "release", releaseSource: "github-release", recommendedVersion: "0.5.5", latestVersion: "0.5.5" },
  "h3-optimizations": { versionMode: "release", recommendedVersion: "0.2.20", latestVersion: "0.2.20" }
};

const customNodeDefinitions: CatalogCustomNodeDefinition[] = [{
  id: "tessera", priority: 107, name: "Tessera", purpose: "H3参考引导分块视频放大与流式编码/解码",
  repositoryUrl: "https://github.com/hashu786/ComfyUI-Tessera", directoryName: "ComfyUI-Tessera", aliases: ["ComfyUI-Tessera"],
  versionMode: "release", releaseSource: "github-release", recommendedVersion: "1.0.0", latestVersion: "1.0.0",
  installRevision: "1e35ce7726e79298384f494d32e4ae3902bc0fab",
  installRevisionPolicy: "recommended",
  license: "MIT",
  nodeTypes: ["TesseraEncode", "TesseraRefine", "TesseraArgs"],
  compatibilityEvidence: [{
    verifiedAt: "2026-12-16",
    sourceUrl: "https://github.com/hashu786/ComfyUI-Tessera/tree/1e35ce7726e79298384f494d32e4ae3902bc0fab",
    commit: "1e35ce7726e79298384f494d32e4ae3902bc0fab",
    note: "固定 1.0.0 后续优化提交 1e35ce77：包含 tessera/nodes.py 性能改进与示例修复，节点接口及声明依赖不变；仅静态对比，未实测 GPU 加速。",
    checks: ["static"]
  }],
  required: false
}, {
  // Tombstone retains explicit uninstall lookup; no scan, readiness or install route.
  id: "minimax-h3-image-studio",
  retired: true,
  priority: 135,
  name: "MiniMax H3 Image Studio",
  purpose: "已移除的 H3 图片功能；仅保留节点卸载身份",
  repositoryUrl: "https://github.com/astropuzzo/ComfyUI-MiniMax-H3-Image-Studio.git",
  directoryName: "ComfyUI-MiniMax-H3-Image-Studio",
  aliases: ["comfyui-minimax-h3-image-studio", "ComfyUI-MiniMax-H3-Image-Studio"],
  nodeTypes: [],
  appInstallable: true,
  bulkInstall: false,
  required: false
}, {
  id: "inpaint-nodes",
  priority: 90,
  name: "ComfyUI Inpaint Nodes",
  purpose: "加载 LaMa 局部修补模型、扩张 Mask 并移除目标",
  repositoryUrl: "https://github.com/Acly/comfyui-inpaint-nodes.git",
  directoryName: "comfyui-inpaint-nodes",
  aliases: ["comfyui-inpaint-nodes"],
  releaseSource: "github-release",
  installRevision: "c0801942cf3c1ccdd5d56cf338d8b2b479572999",
  installRevisionPolicy: "recommended",
  nodeTypes: ["INPAINT_LoadInpaintModel", "INPAINT_ExpandMask", "INPAINT_InpaintWithModel"],
  compatibilityEvidence: [{
    verifiedAt: "2026-12-16",
    sourceUrl: "https://github.com/Acly/comfyui-inpaint-nodes/tree/c0801942cf3c1ccdd5d56cf338d8b2b479572999",
    commit: "c0801942cf3c1ccdd5d56cf338d8b2b479572999",
    note: "固定源码 1.5.0（新增 Krea 2 AnyPaint LoRA 支持）；现有 LaMa 局部修补节点与依赖未变，仅静态核对。",
    checks: ["static"]
  }],
  required: false
}, {
  id: "inpaint-cropandstitch",
  retired: true,
  priority: 100,
  name: "ComfyUI Inpaint Crop & Stitch",
  purpose: "已移除的 Qwen 局部融合修复；仅保留节点卸载身份",
  repositoryUrl: "https://github.com/lquesada/ComfyUI-Inpaint-CropAndStitch.git",
  directoryName: "ComfyUI-Inpaint-CropAndStitch",
  aliases: ["comfyui-inpaint-cropandstitch", "ComfyUI-Inpaint-CropAndStitch", "comfyui-crop-and-stitch"],
  appInstallable: true,
  nodeTypes: [],
  required: false
}, {
  id: "comfyui-gguf",
  priority: 20,
  name: "ComfyUI-GGUF",
  purpose: "加载原生 ComfyUI GGUF 扩散模型，包括 Qwen Image 2.1 和历史视频模型",
  repositoryUrl: "https://github.com/leejet/ComfyUI-GGUF.git",
  directoryName: "ComfyUI-GGUF",
  aliases: ["comfyui-gguf"],
  installRevision: COMFYUI_GGUF_REVISION,
  compatibleInstalledRevisions: ["373048b8403a7820620065210a691263d4da0a61"],
  releaseSource: "github-release",
  nodeTypes: ["UnetLoaderGGUF", "UnetLoaderGGUFAdvanced", "CLIPLoaderGGUF"],
  runtimeRequirement: "维护版 fork；当前 requirements.txt 需要 gguf>=0.13.0、sentencepiece、protobuf，并要求较新的 ComfyUI custom ops 支持。Qwen Image 2.1 GGUF 默认使用 Q8_0，Q6_K 作为 4090 显存余量档；Q4/Q5 不再作为应用默认路径。",
  compatibilityEvidence: [{
    verifiedAt: "2026-12-16",
    sourceUrl: "https://github.com/leejet/ComfyUI-GGUF/commit/ff8d48666758866bcc9e93b22e1e07cb636e084f",
    commit: COMFYUI_GGUF_REVISION,
    note: "仅在 loader.py 新增 Qwen3.5 GGUF 文本编码器映射，原有节点、依赖及 Qwen Image 2.1/LTX 映射未变；仅静态核对。",
    checks: ["static"]
  }],
  required: true
}, {
  id: "comfyui-gguf-h3",
  priority: 170,
  name: "ComfyUI-GGUF H3",
  purpose: "为 MiniMax H3 Q3 3080 实验档加载 H3 GGUF 扩散模型和文本编码器",
  repositoryUrl: "https://github.com/molbal/ComfyUI-GGUF.git",
  directoryName: "ComfyUI-GGUF-H3",
  aliases: ["comfyui-gguf-h3"],
  releaseSource: "github-release",
  installRevision: "81f36548bbe866dbf30053ff8fac6f8a49ccaa2c",
  installRevisionPolicy: "recommended",
  nodeTypes: ["H3UnetLoaderGGUFAdvanced", "H3CLIPLoaderGGUF"],
  runtimeRequirement: "只注册 H3 专用 loader 名称，与通用 ComfyUI-GGUF 并存；Q3_K 扩散模型仍需 CPU/RAM offload。",
  compatibilityEvidence: [{
    verifiedAt: "2026-12-10",
    sourceUrl: "https://github.com/molbal/ComfyUI-GGUF/releases/tag/v26-12-09",
    commit: "81f36548bbe866dbf30053ff8fac6f8a49ccaa2c",
    note: "新增 Ideogram 4.6、修复 Z-Image 的部分量化转换；H3 专用别名输入保持原样，新增 model_name 输出位于 MODEL/CLIP 之后。现有 Q3 图继续使用输出槽 0。",
    workflowIds: ["minimax_h3_i2v_gguf_q3_api", "minimax_h3_t2va_gguf_q3_api"],
    checks: ["static"]
  }, {
    verifiedAt: "2026-11-17",
    sourceUrl: "https://github.com/molbal/ComfyUI-GGUF/tree/3ae2b682c5fdb77609171ceb66cc93f18b976ba1",
    commit: "3ae2b682c5fdb77609171ceb66cc93f18b976ba1",
    note: "固定v26-11-16源码26.11.16，新增H3 Image架构识别、预转换Qwen3.5键名保护、混合Q4/Q8原生INT8及HIP W4A8能力判断。依赖声明、nodes.py、dequant.py、quant_ops.py与26.10.30一致；应用H3别名补丁保留。选中核心c844cb6隔离CPU注册两个H3 loader，84项上游H3/K量化/Qwen3.5/Q4回归通过；不自动接入新架构或扩大Q3实验档能力，未安装或验证GPU输出收益。",
    checks: ["static"]
  }],
  required: false
}, {
  id: "video-helper-suite",
  priority: 10,
  name: "VideoHelperSuite",
  purpose: "视频读取、合成、编码和音频封装",
  repositoryUrl: "https://github.com/Kosinkadink/ComfyUI-VideoHelperSuite.git",
  directoryName: "comfyui-videohelpersuite",
  aliases: ["comfyui-videohelpersuite"],
  installRevision: "079c7abc852394afeec2f516696b13372e23fb35",
  installRevisionPolicy: "recommended",
  releaseSource: "github-release",
  nodeTypes: [
    "VHS_LoadVideo",
    "VHS_LoadVideoFFmpeg",
    "VHS_VideoCombine",
    "VHS_VideoInfoSource",
    "VHS_BatchManager"
  ],
  compatibilityEvidence: [{
    verifiedAt: "2026-12-17",
    sourceUrl: "https://github.com/Kosinkadink/ComfyUI-VideoHelperSuite/commit/079c7abc852394afeec2f516696b13372e23fb35",
    commit: "079c7abc852394afeec2f516696b13372e23fb35",
    note: "源码 1.7.11 收紧编码格式参数和输出删除路径的校验，保留现有节点注册、H.264 MP4 编码选项和 Python 依赖。",
    checks: ["static"]
  }, {
    verifiedAt: "2026-11-27",
    sourceUrl: "https://github.com/Kosinkadink/ComfyUI-VideoHelperSuite/tree/775ae691ecbab6a6d09a2c186f95d130cf8a10d3",
    commit: "775ae691ecbab6a6d09a2c186f95d130cf8a10d3",
    note: "源码1.7.10（无GitHub Release），修复MP4 metadata双转义与播放兼容、新增H3输入格式、将VHS_Unbatch迁至comfy_api.v0_0_2.IO并补全step回退值；依赖声明不变。应用batch兼容补丁可干净作用于1.7.10源码（utils已原生兼容6元组），在ComfyUI 0.46.0隔离CPU进程注册40节点，五个现用VHS节点与VHS_Unbatch schema均通过；待本机手动更新后验证在线schema与实跑。",
    checks: ["static"]
  }],
  required: true
}, {
  id: "ltx-video",
  priority: 40,
  name: "ComfyUI-LTXVideo",
  purpose: "Sulphur 2 原生视频续写、低显存加载与分阶段卸载",
  repositoryUrl: "https://github.com/Lightricks/ComfyUI-LTXVideo.git",
  directoryName: "ComfyUI-LTXVideo",
  aliases: ["comfyui-ltxvideo"],
  releaseSource: "github-release",
  installRevision: "ced6bad92b82f90028e1e1fd5a37527302550fc5",
  installRevisionPolicy: "recommended",
  nodeTypes: ["LTXVExtendSampler", "LTXVSpatioTemporalTiledVAEDecode"],
  compatibilityEvidence: [{
    verifiedAt: "2026-12-16",
    sourceUrl: "https://github.com/Lightricks/ComfyUI-LTXVideo/releases/tag/v1.1.1",
    commit: "ced6bad92b82f90028e1e1fd5a37527302550fc5",
    note: "推荐 GitHub release v1.1.1；LTXVExtendSampler 与 LTXVSpatioTemporalTiledVAEDecode 保留注册，low_vram_loaders.py 音频 VAE 兼容补丁静态通过；requirements 新增 openimageio（PyPI 有 Windows cp310-cp314 wheel）。未实跑 GPU。",
    checks: ["static"]
  }],
  required: false
}, {
  id: "seedvr2",
  priority: 110,
  name: "SeedVR2 Video Upscaler",
  purpose: "SeedVR2 视频超分工作流",
  repositoryUrl: "https://github.com/numz/ComfyUI-SeedVR2_VideoUpscaler.git",
  directoryName: "ComfyUI-SeedVR2_VideoUpscaler",
  aliases: ["comfyui-seedvr2_videoupscaler", "seedvr2_videoupscaler"],
  releaseSource: "github-release",
  nodeTypes: ["SeedVR2LoadDiTModel", "SeedVR2LoadVAEModel", "SeedVR2VideoUpscaler"],
  minimumVersion: "2.5.24",
  recommendedVersion: "2.5.24",
  required: true
}, {
  id: "flashvsr",
  priority: 120,
  name: "ComfyUI-FlashVSR",
  purpose: "FlashVSR 视频超分工作流",
  repositoryUrl: "https://github.com/1038lab/ComfyUI-FlashVSR.git",
  directoryName: "ComfyUI-FlashVSR",
  aliases: ["comfyui-flashvsr"],
  releaseSource: "github-release",
  nodeTypes: ["AILab_FlashVSR"],
  required: true
}, {
  id: "kjnodes",
  priority: 30,
  name: "ComfyUI-KJNodes",
  purpose: "模型补丁、显存调试与 MiniMax H3 TAE 实时预览",
  repositoryUrl: "https://github.com/kijai/ComfyUI-KJNodes.git",
  directoryName: "comfyui-kjnodes",
  aliases: ["comfyui-kjnodes"],
  releaseSource: "github-release",
  installRevision: "01cec8f4519e35fdbd4f3e40c8e72bcf3fe692db",
  installRevisionPolicy: "recommended",
  nodeTypes: ["VRAM_Debug", "PathchSageAttentionKJ"],
  features: [{
    id: "h3-sage-attention",
    name: "H3 SageAttention",
    nodeTypes: ["PathchSageAttentionKJ"],
    description: "仅在 H3 Attention 选择 SageAttention 时需要。"
  }, {
    id: "h3-live-preview",
    name: "H3 TAE 实时预览",
    nodeTypes: ["ModelPreviewOverrideKJ"],
    description: "仅在启用 H3 实时预览时尝试使用；缺少时预览自动降级，不阻塞生成。"
  }, {
    id: "vram-debug",
    name: "显存调试",
    nodeTypes: ["VRAM_Debug"],
    description: "用于运行统计与显存调试，不是生成必需节点。"
  }],
  compatibilityEvidence: [{
    verifiedAt: "2026-12-16",
    sourceUrl: "https://github.com/kijai/ComfyUI-KJNodes/tree/01cec8f4519e35fdbd4f3e40c8e72bcf3fe692db",
    commit: "01cec8f4519e35fdbd4f3e40c8e72bcf3fe692db",
    note: "固定 1.5.6 后续提交 01cec8f4：修复 ModelPreviewOverride 热键、Autogrow 恢复、矩形 LoRA 降秩并新增 Ideogram 4.6 构建节点；PathchSageAttentionKJ 与 VRAM_Debug 兼容不变，仅静态核对。",
    checks: ["static"]
  }, {
    verifiedAt: "2026-12-01",
    sourceUrl: "https://github.com/kijai/ComfyUI-KJNodes/tree/3775437db9f8ab0cca54d1afc79d589a9a27feb7",
    commit: "3775437db9f8ab0cca54d1afc79d589a9a27feb7",
    note: "源码1.5.6，新增SkipDiTBlocksKJ、MingImagePromptBuilderKJ和LatentPatchGridRemoveKJ，修复Ideogram颜色输入容错。依赖声明、Sage补丁/get_sage_func、VRAM_Debug和ModelPreviewOverrideKJ与1.5.5不变，未移除注册节点；新增功能不自动接入应用图。保留跟随HEAD的安装策略，本轮仅静态验证，不自动安装或外推GPU收益。",
    checks: ["static"]
  }],
  required: false
}, {
  id: "frame-interpolation",
  priority: 130,
  name: "ComfyUI Frame Interpolation",
  purpose: "使用 RIFE/FILM 将快速模式生成帧插值到 24 或 30 FPS",
  repositoryUrl: "https://github.com/Fannovel16/ComfyUI-Frame-Interpolation.git",
  directoryName: "ComfyUI-Frame-Interpolation",
  aliases: ["comfyui-frame-interpolation"],
  releaseSource: "github-release",
  installRevision: "1dc610da0a3785753c8746eea1ffda77db1b2665",
  installRevisionPolicy: "recommended",
  nodeTypes: ["RIFE VFI"],
  compatibilityEvidence: [{
    verifiedAt: "2026-12-16",
    sourceUrl: "https://github.com/Fannovel16/ComfyUI-Frame-Interpolation/tree/1dc610da0a3785753c8746eea1ffda77db1b2665",
    commit: "1dc610da0a3785753c8746eea1ffda77db1b2665",
    note: "固定 1.0.11 后续提交 1dc610da：按关键字传递 RIFE fastmode/ensemble（#145）并在跳过尾对时保留最后一帧（#144）；仅静态核对。",
    checks: ["static"]
  }],
  required: false
}, {
  id: KONOHAMARU_NODE_ID,
  priority: 132,
  name: "ComfyUI NVIDIA DLSS 5 Visual Enhancer · Temporal Neural",
  purpose: "Konohamaru04 的 DLSS5 视频超分、时序 Neural enhancement 与 DLSSG 补帧节点",
  repositoryUrl: KONOHAMARU_NODE_REPOSITORY,
  directoryName: KONOHAMARU_NODE_DIRECTORY,
  aliases: ["comfyui-dlss-frame-interpolation", "ComfyUI-DLSS-Frame-Interpolation"],
  installRevision: KONOHAMARU_NODE_REVISION,
  runtimeBundleId: KONOHAMARU_RUNTIME_BUNDLE_ID,
  nodeTypes: KONOHAMARU_NODE_REQUIRED_NODE_TYPES,
  requiresGitLfs: true,
  bulkInstall: false,
  appInstallable: true,
  runtimeRequirement: `需要当前 ComfyUI Python、FFmpeg/FFprobe、NVIDIA RTX 与兼容驱动；DLSS SR/DLSSG DLL、worker、旧 image-path DLSSNR runtime 由上游 Git LFS 管理，${KONOHAMARU_NEURAL_UPSTREAM_ADDON} 由应用固定下载 ${KONOHAMARU_NEURAL_UPSTREAM_RELEASE} 并校验 SHA-256。视频时序 Neural enhancement 使用应用固定下载并校验的 video2dlssnr ${KONOHAMARU_VIDEO2DLSSNR_RELEASE} 四文件 runtime，不复制其内置 FFmpeg；视频链为 LoadVideo → video2dlssnr temporal Neural enhancement/upscale → 可选 DLSS Frame Interpolation → SaveVideo。`,
  compatibilityEvidence: [{
    verifiedAt: "2026-09-09",
    sourceUrl: KONOHAMARU_RUNTIME_SOURCE_URL,
    note: "固定 upstream commit；静态复核确认三个节点使用原生 VIDEO/IMAGE 类型，README 提供 3× 视频超分与 120 FPS 补帧组合示例。上游公开样例不是本机 RTX 4090 smoke 证据。",
    commit: KONOHAMARU_NODE_REVISION,
    checks: ["static"]
  }, {
    verifiedAt: "2026-09-10",
    sourceUrl: KONOHAMARU_NEURAL_UPSTREAM_SOURCE_URL,
    note: `本机 RTX 4090 的 neural-upstream ${KONOHAMARU_NEURAL_UPSTREAM_RELEASE} 结果保留为历史 image-path 证据；render resolution 的 feature 18 产生并执行成功，但视频路径未继续采用其固定 jitter carrier。`,
    checks: ["static", "minimal-run"]
  }, {
    verifiedAt: "2026-09-10",
    sourceUrl: KONOHAMARU_VIDEO2DLSSNR_DOWNLOAD_URL,
    note: `本机 RTX 4090 使用 video2dlssnr ${KONOHAMARU_VIDEO2DLSSNR_RELEASE} 对同一段 124 帧素材实测：124/124 帧输出，约 5.9 fps，首帧后的帧差持续正常；这是时序 feature-18 minimal-run 证据，不代表所有片源的画质验收。`,
    checks: ["static", "minimal-run"]
  }],
  required: false
}, {
  id: DLSS5_NODE_ID,
  retired: true,
  priority: 135,
  name: "ComfyUI DLSS5",
  purpose: "HECer 原版 NVIDIA DLSS 5 Super Resolution 节点与 Depth/Optical Flow 导引节点",
  repositoryUrl: DLSS5_NODE_REPOSITORY,
  directoryName: DLSS5_NODE_DIRECTORY,
  aliases: ["comfyui-dlss5", "ComfyUI-DLSS5"],
  releaseSource: "github-release",
  installRevision: DLSS5_NODE_REVISION,
  nodeTypes: DLSS5_NODE_REQUIRED_NODE_TYPES,
  minimumVersion: DLSS5_NODE_VERSION,
  recommendedVersion: DLSS5_NODE_VERSION,
  latestVersion: DLSS5_NODE_VERSION,
  bulkInstall: false,
  appInstallable: true,
  runtimeRequirement: "HECer v0.2.2 的 requirements 必须安装到当前选中的 ComfyUI Python（Python 3.10–3.13）；SR 还需要 Windows/NVIDIA/D3D12、VapourKit Python、vsdlsssr.dll 与 nvngx_dlss.dll。本条只记录固定来源和静态要求，尚无本机运行证据。",
  compatibilityEvidence: [{
    verifiedAt: "2026-09-03",
    sourceUrl: `https://github.com/HECer/ComfyUI-DLSS5/tree/${DLSS5_NODE_REVISION}`,
    note: "固定 HECer v0.2.2 revision；首发只登记 DLSSSuperResolution、Depth Anything V2 和 Farneback Optical Flow 所需节点。",
    commit: DLSS5_NODE_REVISION,
    checks: ["static"]
  }],
  required: false
}, {
  id: AETHERSCALE_NODE_ID,
  retired: true,
  priority: 136,
  name: "ComfyUI AetherScale",
  purpose: "AetherScale v0.5.5 的 Motion Analysis 与 carrier-backed Neural Rendering 节点",
  repositoryUrl: AETHERSCALE_NODE_REPOSITORY,
  directoryName: AETHERSCALE_NODE_DIRECTORY,
  aliases: ["comfyui-aetherscale", "ComfyUI-AetherScale"],
  releaseSource: "github-release",
  installRevision: AETHERSCALE_NODE_REVISION,
  runtimeBundleId: AETHERSCALE_RUNTIME_BUNDLE_ID,
  nodeTypes: AETHERSCALE_NODE_REQUIRED_NODE_TYPES,
  minimumVersion: AETHERSCALE_NODE_VERSION,
  recommendedVersion: AETHERSCALE_NODE_VERSION,
  latestVersion: AETHERSCALE_NODE_VERSION,
  bulkInstall: false,
  appInstallable: true,
  runtimeRequirement: "需要当前选中的 ComfyUI Python（Python 3.10+）；requirements.txt 按上游 v0.5.5 保持为空。carrier runtime 单独由应用按固定 Merserk Visual Enhancer v1.0 白名单安装，生产 workflow 禁止自动 bootstrap；nvidia-vfx 仅是可选 VFX 能力，不阻塞 carrier。",
  compatibilityEvidence: [{
    verifiedAt: "2026-09-04",
    sourceUrl: `https://github.com/vizart-vj/ComfyUI-AetherScale/tree/${AETHERSCALE_NODE_REVISION}`,
    note: "固定 AetherScale v0.5.5 commit；生产图只允许 Motion Analysis 与 carrier-backed Neural Rendering，Runtime/VFX/Diagnostics 节点不参与应用 workflow。",
    commit: AETHERSCALE_NODE_REVISION,
    checks: ["static"]
  }],
  required: false
}, {
  id: "comfyui-multimodal-prompt-nodes",
  priority: 70,
  name: "ComfyUI MultiModal Prompt Nodes",
  purpose: "在 ComfyUI 内运行 Qwen3.6/Qwen3.8 GGUF 与 vision 投影文件，按参考图片和文字生成提示词",
  repositoryUrl: "https://github.com/kantan-kanto/ComfyUI-MultiModal-Prompt-Nodes.git",
  directoryName: "ComfyUI-MultiModal-Prompt-Nodes",
  aliases: ["comfyui-multimodal-prompt-nodes", "ComfyUI-MultiModal-Prompt-Nodes"],
  releaseSource: "github-release",
  installRevision: "ec98dd78fd3a3eeeda893a98fcc4d3ff441ca19f",
  installRevisionPolicy: "recommended",
  nodeTypes: ["VisionLLMNode"],
  minimumVersion: MULTIMODAL_PROMPT_NODES_MINIMUM_VERSION,
  runtimeRequirement: "可选节点：Qwen3.6/Qwen3.8 vision 与 Gemma Prompt Writer 共用固定的 JamePeng llama-cpp-python GPU 后端；Windows 使用预编译 wheel，不需要另装 CUDA Toolkit、Visual Studio 或 llama-server。普通增强使用 8K/≤2048，影视细节扩写按需使用 16K/≤3072，并提供不含正文的停止原因/token 诊断。支持 Python 3.10–3.14 和已登记的 CUDA 12/13 组合，安装后必须通过 CUDA 自检。",
  required: false
}, {
  id: "comfyui-qwenvl-lora",
  priority: 80,
  name: "ComfyUI Qwen-VL LoRA",
  purpose: "在 ComfyUI 内加载 Qwen3-VL 基座与 PEFT Prompt LoRA，输出 H3 提示词文本",
  repositoryUrl: "https://github.com/Dangocan/comfyui_qwenvl_lora.git",
  directoryName: "comfyui_qwenvl_lora",
  aliases: ["comfyui-qwenvl-lora", "comfyui_qwenvl_lora"],
  releaseSource: "github-release",
  nodeTypes: ["QwenVLModelLoader", "QwenVLLoRALoader", "QwenVLCaption"],
  runtimeRequirement: "需要当前 ComfyUI Python 中的 transformers、peft、accelerate、safetensors、Pillow 和 bitsandbytes；4090 建议 4-bit + SDPA。显式启动后模型会在连续扩写期间驻留，并在手动退出、开始队列或关闭应用时释放。",
  compatibilityEvidence: [{
    verifiedAt: "2026-08-19",
    sourceUrl: "https://github.com/Dangocan/comfyui_qwenvl_lora",
    note: "节点提供 Qwen-VL Model Loader、Qwen-VL LoRA Loader 与 Qwen-VL Caption；当前条目用于 Qwen3-VL-8B-Instruct + MiniMax H3 Prompt Rewriter LoRA 的工作流。",
    checks: ["static", "object-info"]
  }],
  required: false
}, {
  id: "minimax-h3-prompt-writer",
  priority: 50,
  name: "MiniMax H3 Prompt Writer",
  purpose: "在 ComfyUI 内运行 Gemma 4，多模态理解素材并生成 H3 官方格式提示词",
  repositoryUrl: "https://github.com/duckyshell/ComfyUI-MiniMaxH3-Prompt-Writer.git",
  directoryName: "ComfyUI-MiniMaxH3-Prompt-Writer",
  aliases: ["comfyui-minimaxh3-prompt-writer"],
  releaseSource: "github-release",
  runtimeEndpoint: "/h3studio/status",
  installRevision: MINIMAX_H3_PROMPT_WRITER_REVISION,
  installRevisionPolicy: "recommended",
  minimumVersion: MINIMAX_H3_PROMPT_WRITER_MINIMUM_VERSION,
  recommendedVersion: MINIMAX_H3_PROMPT_WRITER_RECOMMENDED_VERSION,
  compatibilityEvidence: [{
    verifiedAt: "2026-12-16",
    sourceUrl: "https://github.com/duckyshell/ComfyUI-MiniMaxH3-Prompt-Writer/tree/13ecd9bc393668363935d3e243806230f6539884",
    commit: MINIMAX_H3_PROMPT_WRITER_REVISION,
    note: "升级到 0.5.1（含 v0.5.0 Writer 节点、多标签历史/队列与主题重构）。/h3studio/* 路由与原生 abort 保留，七个受管理补丁文件对 0.5.1 回放与幂等静态通过，声明依赖未变；尚未实测本机模型推理。",
    checks: ["static"]
  }, {
    verifiedAt: "2026-11-28",
    sourceUrl: "https://github.com/duckyshell/ComfyUI-MiniMaxH3-Prompt-Writer/tree/be692a495ac347634fef9334502477c93f2ba86e",
    note: "固定v0.4.9，保留/h3studio接口与原生abort取消。新增H3Image、Ollama上下文选择和Sequence诊断不自动接入应用；七个受管理文件适配回放、幂等和语法通过，声明依赖未变。尚未安装或验证本机模型推理。",
    commit: "be692a495ac347634fef9334502477c93f2ba86e",
    checks: ["static"]
  }],
  runtimeRequirement: "上游 0.4.x 的 Direct GGUF 依赖由本应用统一安装；Gemma GGUF 需要当前 ComfyUI Python 中的 llama-cpp-python CUDA 后端。旧版 0.3.x 可通过应用修复流程回补输出预算与卸载兼容层。更新节点不会覆盖已通过自检的后端；请在设置 → 节点与依赖中安装或重装/修复，不要重复安装第二个版本。",
  required: false
}, {
  id: "h3-motion-context",
  priority: 140,
  name: "H3 Motion Context",
  purpose: "让 H3 R2V 续写继承上一段的运动方向、速度和 32 kHz 音频，并保存 latent 供下一次无损接续",
  repositoryUrl: "https://github.com/NikoDemon80/ComfyUI-H3-Motion-Context.git",
  directoryName: "ComfyUI-H3-Motion-Context",
  aliases: ["comfyui-h3-motion-context"],
  releaseSource: "github-release",
  installRevision: "96cc4d768499cec1228a932e88690c6b155ba4f7",
  installRevisionPolicy: "recommended",
  nodeTypes: [
    "MiniMaxH3MotionContext",
    "MiniMaxH3MotionContextTrim",
    "MiniMaxH3MotionContextSaveLatent",
    "MiniMaxH3MotionContextLoadLatent"
  ],
  minimumVersion: H3_MOTION_CONTEXT_MINIMUM_VERSION,
  recommendedVersion: H3_MOTION_CONTEXT_RECOMMENDED_VERSION,
  latestVersion: H3_MOTION_CONTEXT_RECOMMENDED_VERSION,
  runtimeRequirement: "v0.9.3 需要 ComfyUI 0.34.0+、Python 3.10+。旧核心请使用 v0.3.1。更新后重启 ComfyUI。",
  compatibilityEvidence: [{
    verifiedAt: "2026-12-10",
    sourceUrl: "https://github.com/NikoDemon80/ComfyUI-H3-Motion-Context/releases/tag/v0.9.3",
    commit: "96cc4d768499cec1228a932e88690c6b155ba4f7",
    note: "Chain Upscale 在 Dynamic VRAM 下释放显存并保留 RAM 中的模型。Studio 四个续写节点的源码与 0.9.2 一致，续写仍使用 pinned。",
    workflowIds: ["minimax_h3_r2v_extend_api"],
    checks: ["static"]
  }, {
    verifiedAt: "2026-12-08",
    sourceUrl: "https://github.com/NikoDemon80/ComfyUI-H3-Motion-Context/releases/tag/v0.9.2",
    note: "上游默认改为 masked。Studio 按在线节点接口显式传入 pinned，延续纯视频和已有 latent 的相同采样接线。旧节点不接收新增字段，显式自定义值优先。",
    comfyUi: "0.47.0",
    python: "3.12.11",
    pytorch: "2.10.0+cu130",
    commit: "a2bc9596aa5f1783c8cb0a3b856fb941261aff89",
    workflowIds: ["minimax_h3_r2v_extend_api"],
    checks: ["static", "object-info", "minimal-run"]
  }, {
    verifiedAt: "2026-11-30",
    sourceUrl: "https://github.com/NikoDemon80/ComfyUI-H3-Motion-Context/releases/tag/v0.8.0",
    note: "按已注册 schema 补齐旧 API 图缺少的 hold、geiru_drop 和 sound_release，保留 pinned 接续、旧节点参数和时长。新版 Trim 默认校正接缝首帧。Masked Hold、Geiru Drop 和 Chain Upscale 未接入应用。",
    comfyUi: "0.34.0",
    python: ">=3.10",
    commit: "81f782e09f509c990fc141dbb316db2132440699",
    workflowIds: ["minimax_h3_r2v_extend_api"],
    checks: ["static"]
  }, {
    verifiedAt: "2026-10-25",
    sourceUrl: "https://github.com/NikoDemon80/ComfyUI-H3-Motion-Context/releases/tag/v0.7.1",
    note: "v0.7.1 保留四个基础节点；Save 增加 ui.latents，Load 新增可选 folder=output/input 和 stock_format=false。无新增 pip 依赖，仍需 ComfyUI 0.34.0+、Python 3.10+ 及已有 torch/safetensors。新增的 Join Match、Refine Blend、Sigmas Tail 未接入应用图；上游建议音频上下文 18，本应用保持显式 24。官方无 GPU mock/layout smoke 通过，尚未安装新版或验证真实续写。",
    comfyUi: "0.34.0",
    python: ">=3.10",
    commit: "518c083d11d80fa5920222ad89889924ee4401c9",
    workflowIds: ["minimax_h3_r2v_extend_api"],
    checks: ["static"]
  }, {
    verifiedAt: "2026-09-10",
    sourceUrl: "https://github.com/NikoDemon80/ComfyUI-H3-Motion-Context/releases/tag/v0.6.2",
    note: "v0.6.2 要求 ComfyUI 0.34.0+，修复旧 Chain 画布中空字符串 segments 无法通过 INT 校验的问题，并更新官方示例为 segments=0；v0.6.1 还为槽位检查/清理接口增加同源保护并限制 latent 路径在 output 目录内，v0.6.0 增加 Chain 自动串联、segments 和 Clear latents。上游变更主要影响手工画布串联；本应用 API workflow 仍不引入 Chain。本条是上游发布与静态证据，不代表本机 object-info 或真实 smoke 已通过。",
    comfyUi: "0.34.0",
    commit: "5335715",
    workflowIds: ["minimax_h3_r2v_extend_api"],
    checks: ["static"]
  }, {
    verifiedAt: "2026-09-03",
    sourceUrl: "https://github.com/NikoDemon80/ComfyUI-H3-Motion-Context/releases/tag/v0.5.1",
    note: "v0.5.1 是 v0.5.0 核心升级后的补充发布，更新官方 example workflow；仍要求 ComfyUI 0.34.0+。本应用 API workflow 不依赖上游示例图，因此不改变现有四个基础节点、显式正数 slot 或 Chain 不参与应用执行的判断。本条是上游发布与静态证据，不代表本机 object-info 或真实 smoke 已通过。",
    comfyUi: "0.34.0",
    commit: "429e952",
    workflowIds: ["minimax_h3_r2v_extend_api"],
    checks: ["static"]
  }, {
    verifiedAt: "2026-09-03",
    sourceUrl: "https://github.com/NikoDemon80/ComfyUI-H3-Motion-Context/releases/tag/v0.5.0",
    note: "v0.5.0 要求 ComfyUI 0.34.0+，改用原生 H3 keyframe layout contract，不再修改 ComfyUI 的 layout/payload；Load 0 表示首个 clip 的无 context，新增 Chain 用于画布中的 Load/Save 槽位顺序。本应用 API workflow 仍使用四个基础节点和显式正数 slot，不依赖 Chain。本条是上游发布与静态证据，不代表本机 object-info 或真实 smoke 已通过。",
    comfyUi: "0.34.0",
    commit: "6a8267e",
    workflowIds: ["minimax_h3_r2v_extend_api"],
    checks: ["static"]
  }, {
    verifiedAt: "2026-08-18",
    sourceUrl: "https://github.com/NikoDemon80/ComfyUI-H3-Motion-Context",
    note: "v0.3.1 作为 ComfyUI 0.32/0.33 的回退线，兼容旧 H3 layout；修复 ComfyUI 0.33 的 PackedLayout frame_count 变化，并保留 Ref2VA 音频 latent。",
    comfyUi: "0.33.1",
    commit: "725a731",
    workflowIds: ["minimax_h3_r2v"],
    checks: ["static", "object-info"]
  }],
  required: false
}, {
  id: "h3-continuum",
  priority: 142,
  name: "ComfyUI H3 Continuum",
  purpose: "使用 H3 Continuum 的 V3.8 兼容 state 引擎和 Finalize 进行分块长视频与接续；History JointAV 通过应用 bridge 恢复为连续状态",
  repositoryUrl: "https://github.com/ukr8b3g-cmyk/ComfyUI-H3-Continuum.git",
  directoryName: "ComfyUI-H3-Continuum",
  aliases: ["ComfyUI-H3-Continuum", "comfyui-h3-continuum"],
  releaseSource: "github-release",
  installRevision: H3_CONTINUUM_REVISION,
  installRevisionPolicy: "recommended",
  license: "MIT",
  nodeTypes: [
    "H3ContinuumSamplerV38",
    "H3ContinuumLoadVideo",
    "H3ContinuumAssembleSeamV35"
  ],
  minimumVersion: H3_CONTINUUM_MINIMUM_VERSION,
  recommendedVersion: H3_CONTINUUM_RECOMMENDED_VERSION,
  latestVersion: H3_CONTINUUM_RECOMMENDED_VERSION,
  bulkInstall: false,
  appInstallable: true,
  runtimeRequirement: `要求 ComfyUI >=0.34.0；当前推荐 H3 Continuum package ${H3_CONTINUUM_RECOMMENDED_VERSION}（GitHub stable），保留 V3.8 兼容节点。旧 v5 Take 可读，但不能复用为新 v6 接续前缀；需要新 Run 或恢复兼容运行环境。公开运行面为 Sampler V3.8 + Core Video/Audio Decode + Finalize；安装后必须重启并通过 /object_info 与真实 H3 smoke 验证。旧 V3.7 Join/Finish/SaveState 图不属于当前支持路径。`,
  compatibilityEvidence: [{
    verifiedAt: "2026-11-29",
    sourceUrl: `https://github.com/ukr8b3g-cmyk/ComfyUI-H3-Continuum/releases/tag/v${H3_CONTINUUM_RECOMMENDED_VERSION}`,
    note: "修复 Core 0.46.0/0.46.2 配合受审计 KJ Preview Override 时的新 Take 续跑。保留 Run Storage v3 / Sampling v6 / Graph v4 和 V38/V39 接口。JointAV 双张量读写、官方尾状态和 Run 守卫通过候选包 CPU 探针。本应用 Full Run 不接入示例的 KJ Preview Override，正式实例待验在线 schema 与 GPU 生成。",
    commit: H3_CONTINUUM_REVISION,
    checks: ["static"]
  }],
  required: false
}, {
  id: "plaguekind-h3-sla",
  priority: 160,
  name: "ComfyUI-PlagueKind H3 SLA Attention",
  purpose: "提供 H3 SLA 旧工作流兼容节点；应用当前 Turbo-SLA 使用 ComfyUI 核心 BlockSparseAttention。",
  repositoryUrl: "https://github.com/PlagueKind/ComfyUI-PlagueKind-Nodes.git",
  directoryName: "ComfyUI-PlagueKind-Nodes",
  aliases: ["comfyui-plaguekind-nodes", "ComfyUI-PlagueKind-Nodes"],
  releaseSource: "github-release",
  installRevision: H3_SLA_ATTENTION_REVISION,
  installRevisionPolicy: "recommended",
  nodeTypes: ["H3SLAAttention"],
  minimumVersion: H3_SLA_ATTENTION_MINIMUM_VERSION,
  recommendedVersion: H3_SLA_ATTENTION_RECOMMENDED_VERSION,
  latestVersion: H3_SLA_ATTENTION_RECOMMENDED_VERSION,
  features: [{
    id: "h3-sla-attention",
    name: "H3 SLA Attention",
    nodeTypes: ["H3SLAAttention"],
    description: "提供 H3SLAAttention 兼容 schema；现用 Turbo-SLA 的原生稀疏节点由应用自动配置。"
  }],
  compatibilityEvidence: [{
    verifiedAt: "2026-12-16",
    sourceUrl: "https://github.com/PlagueKind/ComfyUI-PlagueKind-Nodes/tree/6f143cb7b87cb3e93f4c6006134272cdbbdd5c4a",
    commit: H3_SLA_ATTENTION_REVISION,
    note: "固定源码 1.7.4。引入 spark engine、Heavy/Light/Off 参考保护档位（默认 Off）、tau 旋钮并修复 Light 档 aimdo 崩溃；H3SLAAttention 输入契约向后兼容，无新增声明依赖，应用现用 Turbo-SLA 仍走核心 BlockSparseAttention；仅静态核对。",
    checks: ["static"]
  }, {
    verifiedAt: "2026-11-30",
    sourceUrl: "https://github.com/PlagueKind/ComfyUI-PlagueKind-Nodes/tree/f30339eb697c5d82ff227eac209bda0538122520",
    commit: "f30339eb697c5d82ff227eac209bda0538122520",
    note: "固定源码1.6.10。新增RefMod Master及参考模块处理，包内放大器更新低显存分块/face_pass/预览；SLA本体、根入口和声明依赖与1.6.8完全相同。实际核心隔离CPU注册19节点，旧节点及SLA schema完整保留。应用现用稀疏/独立MMH3放大路径不变；未安装或验证GPU生成。",
    checks: ["static"]
  }, {
    verifiedAt: "2026-11-28",
    sourceUrl: "https://github.com/PlagueKind/ComfyUI-PlagueKind-Nodes/tree/b4570da666c991f8f1661dc0f6b84c550eba29e8",
    commit: "b4570da666c991f8f1661dc0f6b84c550eba29e8",
    note: "固定源码1.6.8，无正式Release。改进Kitchen dtype/连续保护区开销，新增默认关闭的token_aug/ref_bias，并改为包装核心_run_blocks的缓存边界。实际核心0.46.0隔离CPU导入注册18节点，旧SLA输入保留，无新增声明依赖。应用现用稀疏策略、旧工作流和独立MMH3放大路径不变；未安装或验证GPU收益。",
    checks: ["static"]
  }, {
    verifiedAt: "2026-11-27",
    sourceUrl: "https://github.com/PlagueKind/ComfyUI-PlagueKind-Nodes/tree/0ad29e48adc45ca2d9d7cb2b6bdfa577130f6ee0",
    commit: "0ad29e48adc45ca2d9d7cb2b6bdfa577130f6ee0",
    note: "固定源码1.6.5（无GitHub Release），修复根加载walker在未列包与同名模块上覆盖ComfyUI核心模块的问题，并修复Media Loader子目录查找与Vue/Nodes 2.0预览；SLA六个源文件与依赖声明未变。在ComfyUI 0.46.0隔离CPU进程导入注册18节点，H3SLAAttention及全部应用输入schema完整；应用仍用核心BlockSparseAttention与独立MMH3放大路径。待本机手动更新后验证在线schema与实跑。",
    checks: ["static"]
  }, {
    verifiedAt: "2026-11-15",
    sourceUrl: "https://github.com/PlagueKind/ComfyUI-PlagueKind-Nodes/tree/cc944b5064d1b15fc77664c7138d9752bba66302",
    note: "固定源码1.6.4（无GitHub Release），相较1.6.2的变化集中于视频upsampler的IC重绘、放大及标志修复；SLA六个源文件与包加载入口未变，无新增声明依赖。选中核心c844cb6上隔离CPU导入注册18节点，H3SLAAttention存在；应用仍用核心BlockSparseAttention和独立MMH3放大路径，不自动接入新upsampler。未安装或GPU生成。",
    commit: "cc944b5064d1b15fc77664c7138d9752bba66302",
    checks: ["static"]
  }, {
    verifiedAt: "2026-11-13",
    sourceUrl: "https://github.com/PlagueKind/ComfyUI-PlagueKind-Nodes/tree/cfb88a01d8922ca634d4ac1e753c7ae2c3c4273e",
    note: "源码版本1.6.2（无正式Release），SLA子目录六个文件与固定1.5.6完全相同，隔离CPU进程导入与H3SLAAttention注册通过。新增媒体/H3图片节点及替换包内旧放大节点不参与应用现用图；1440p仍由独立固定MMH3包提供，Turbo-SLA仍用核心BlockSparseAttention。不自动启用新节点，未实测新放大/图片功能或GPU性能。",
    commit: "cfb88a01d8922ca634d4ac1e753c7ae2c3c4273e",
    checks: ["static"]
  }, {
    verifiedAt: "2026-10-09",
    sourceUrl: "https://github.com/PlagueKind/ComfyUI-PlagueKind-Nodes/tree/d58d006a4ea32c25c06499f2ff104f0852a045a6",
    note: "固定HEAD源码1.5.6，H3SLAAttention保留旧输入并新增engine/INT8 QK/参考保护选项；实际schema通过。现用Turbo-SLA执行图采用核心BlockSparseAttention，并非本包的新内核；本包新后端性能与画质尚未实测。",
    commit: "d58d006a4ea32c25c06499f2ff104f0852a045a6",
    checks: ["static"]
  }],
  runtimeRequirement: "需要支持 comfy_api.latest 的 ComfyUI。现用 H3 Turbo-SLA 由核心 BlockSparseAttention 采用 SLA 选择及 exact_kv_and_rows 音频/条件保护；本包 H3SLAAttention 保留旧工作流兼容，不自动切换其新实验内核。",
  required: false
}, {
  id: "h3-optimizations",
  retired: true,
  priority: 155,
  name: "H3 Optimizations",
  purpose: "为 MiniMax H3 提供可选的 QKV streaming、MLP chunking 和精度策略节点",
  repositoryUrl: "https://github.com/Zironic/H3-Optimizations.git",
  directoryName: "H3-Optimizations",
  aliases: ["h3-optimizations", "H3-Optimizations", "h3_optimizations"],
  nodeTypes: ["H3MemoryOptimization"],
  minimumVersion: H3_MEMORY_MINIMUM_VERSION,
  recommendedVersion: H3_MEMORY_RECOMMENDED_VERSION,
  latestVersion: H3_MEMORY_LATEST_VERSION,
  bulkInstall: false,
  appInstallable: false,
  runtimeRequirement: "已撤回：不再参与应用工作流、依赖扫描或安装；仅保留定义供旧状态读取和拒绝误安装。请使用 ComfyUI 0.37.0 原生 ModelAttentionBackend / BlockSparseAttention。",
  features: [{
    id: "h3-memory-optimization",
    name: "H3 Memory Optimization",
    nodeTypes: ["H3MemoryOptimization"],
    description: "已撤回；旧任务/状态只做读取兼容，不再安装或执行。"
  }],
  compatibilityEvidence: [{
    verifiedAt: "2026-08-27",
    sourceUrl: "https://github.com/Zironic/H3-Optimizations",
    note: "静态复核上游 main 的 pyproject.toml（version 0.2.20）与当前发布提交：H3MemoryOptimization 输出 MODEL，提供 precision_mode、qkv_streaming_mode、mlp_memory、chunk_rows 及 legacy hidden inputs。GitHub Releases 当前没有独立条目，因此 Settings 的 latestVersion 跟随上游发布版本；commit 仅作证据。应用按用户显式安装请求直接获取上游节点代码，不内置源码或二进制。",
    comfyUi: ">=0.33.0",
    python: ">=3.10",
    commit: H3_MEMORY_UPSTREAM_COMMIT,
    checks: ["static"]
  }],
  required: false
}, {
  id: "h3-latent-upscaler",
  priority: 145,
  name: "ComfyUI H3 Latent Upscaler",
  purpose: "拆分/拼接 H3 joint AV latent，并分别处理二次采样的 video/audio noise 与 sigma",
  repositoryUrl: "https://github.com/rockerBOO/h3-latent-upscaler.git",
  directoryName: "h3-latent-upscaler",
  aliases: ["h3-latent-upscaler", "ComfyUI-H3-Latent-Upscaler"],
  installRevision: H3_LATENT_UPSCALER_REVISION,
  license: "GPL-3.0",
  nodeTypes: [
    "MiniMaxH3LatentUpscale",
    "MiniMaxH3ConditioningUpscale",
    "MiniMaxH3AddNoise",
    "MiniMaxH3ShiftSigmas"
  ],
  runtimeRequirement: "仅作为 H3 二次采样的受管外部节点安装；必须固定到登记 commit，并在 ComfyUI /object_info 与真实 workflow smoke 中分别验证。",
  compatibilityEvidence: [{
    verifiedAt: "2026-09-03",
    sourceUrl: "https://github.com/rockerBOO/h3-latent-upscaler/tree/a5ed6e9586f0b14250a0018f78568e0076e4bd9d",
    note: "已核对 pinned commit 的四个节点 class mapping；本项目不复制第三方源码。当前只完成 catalog/static 证据，object-info、workflow 和真实 smoke 仍是后续 Gate。",
    commit: H3_LATENT_UPSCALER_REVISION,
    checks: ["static"]
  }],
  required: false
}, {
  id: "minimax-h3-learned-upscaler",
  priority: 146,
  name: "MiniMax H3 Learned Latent Upscaler",
  purpose: "加载 H3 learned 3D latent upscaler 权重并放大分离后的 24 通道 video latent",
  repositoryUrl: "https://github.com/LBH-123-AI/Comfyui_Minimax_h3_latent_Upscaler",
  directoryName: "Comfyui_Minimax_h3_latent_Upscaler",
  aliases: ["Comfyui_Minimax_h3_latent_Upscaler", "ComfyUI-Minimax-H3-Latent-Upscaler"],
  installRevision: "d7c01b9011f2e8439493f6c02c29995a27df276f",
  nodeTypes: ["MinimaxH3LatentUpscaler3D"],
  bulkInstall: false,
  appInstallable: true,
  runtimeRequirement: "用户可从设置页主动将固定 commit 克隆到所选 ComfyUI；节点源码和权重不随应用分发，权重仍由用户按来源链接下载。运行前必须通过 /object_info schema 校验。",
  compatibilityEvidence: [{
    verifiedAt: "2026-09-02",
    sourceUrl: "https://github.com/LBH-123-AI/Comfyui_Minimax_h3_latent_Upscaler/tree/d7c01b9011f2e8439493f6c02c29995a27df276f",
    note: "在 ComfyUI 0.33.0、Python 3.12.11、Torch 2.10.0+cu130 和 RTX 4090 上通过 /object_info、24-channel Conv3D minimal run 及应用完整 1952x1088 二次采样 smoke；DynamicCombo API 使用扁平 mode/mode.width/mode.height。设置页只在用户主动操作时克隆该固定 commit，不随应用分发节点源码或权重。",
    comfyUi: "0.33.0",
    python: "3.12.11",
    pytorch: "2.10.0+cu130",
    cuda: "13.0",
    commit: "d7c01b9011f2e8439493f6c02c29995a27df276f",
    workflowIds: ["minimax_h3_fl2va_learned_3d_second_sample_av_api.json"],
    checks: ["static", "object-info", "minimal-run"]
  }],
  required: false
}, {
  id: "mmh3-ultimate-upscale",
  priority: 148,
  name: "MMH3 Ultimate Upscale",
  purpose: "通过时间分块和空间 tile 逐块二次采样 H3 joint AV latent，降低 1440p 峰值显存",
  repositoryUrl: "https://github.com/bbaudio-2025/Comfyui-MMH3-UltimateUpscale.git",
  directoryName: "Comfyui-MMH3-UltimateUpscale",
  aliases: ["comfyui-mmh3-ultimateupscale", "Comfyui-MMH3-UltimateUpscale"],
  installRevision: H3_ULTIMATE_UPSCALE_REVISION,
  compatibleInstalledRevisions: ["d91be5ac41797a3789b4765cdb6eb6d9129a4a4d"],
  license: "MIT",
  nodeTypes: [
    "MMH3UltimateUpscale",
    "MMH3LatentUpscaleWithModelParams",
    "MMH3TemporalSplitParams",
    "MMH3SpatialSplitParams"
  ],
  bulkInstall: false,
  appInstallable: true,
  runtimeRequirement: "1440p 路径推荐 c10e114，并使用应用管理的首块 source-anchor 与聚合进度补丁。安装后重启 ComfyUI 验证在线节点接口。模型权重许可证独立于节点源码。",
  compatibilityEvidence: [{
    verifiedAt: "2026-12-16",
    sourceUrl: "https://github.com/bbaudio-2025/Comfyui-MMH3-UltimateUpscale/tree/c10e114aedd74cde458adcca43ed53dd47f7bd69",
    commit: H3_ULTIMATE_UPSCALE_REVISION,
    note: "升级到源码 0.1.0（c10e114）：更新分块与 shot-cut 接缝豁免，现有工作流四节点输入键完整保留；应用首块 anchor 与聚合进度补丁已适配并静态通过，未实跑 GPU。",
    checks: ["static"]
  }, {
    verifiedAt: "2026-09-02",
    sourceUrl: "https://github.com/bbaudio-2025/Comfyui-MMH3-UltimateUpscale/tree/d91be5ac41797a3789b4765cdb6eb6d9129a4a4d",
    note: "固定 commit 加应用补丁后完成第二次 RTX 4090 2592x1440、124 帧、20 steps 全流程：12 个空间 tile 的聚合进度单调可见，耗时 1274.815 秒，GPU 平均 94.62%、峰值 100%，VRAM 峰值约 22.67 GiB；GPU 视频/音频 VAE、MP4、JointAV 与同一 History 资产持久化通过。输出画面仍有异常，质量根因按用户要求留待后续排查，不影响本条运行与设置证据。",
    commit: "d91be5ac41797a3789b4765cdb6eb6d9129a4a4d",
    checks: ["static", "object-info", "minimal-run"]
  }],
  required: false
}, {
  id: "local-video-studio-h3-av",
  priority: 147,
  name: "Local Video Studio H3 AV Serializer",
  purpose: "保存/加载 H3 AV artifact，桥接 legacy Continuum state，并为官方 Run Storage 路径输出可审计的 managed receipt",
  repositoryUrl: "builtin://LocalVideoStudio-H3",
  directoryName: "LocalVideoStudio-H3",
  aliases: ["local-video-studio-h3-av", "LocalVideoStudio-H3"],
  source: "bundled",
  installRevision: H3_AV_SERIALIZER_REVISION,
  installRevisionPolicy: "recommended",
  minimumVersion: "0.3.6",
  license: "MIT",
  nodeTypes: [
    "LocalVideoStudioH3SaveJointAV",
    "LocalVideoStudioH3LoadJointAV",
    "LocalVideoStudioH3ArtifactToContinuumState",
    "LocalVideoStudioH3ContinuumSamplerV38",
    "LocalVideoStudioH3ContinuumDiagnostics",
    "LocalVideoStudioH3ContinuumManagedReceipt",
    "LocalVideoStudioH3ManagedSageAttention",
    "LocalVideoStudioRequireGpuVAE",
    "LocalVideoStudioH3RequireGpuVAE",
    "LocalVideoStudioH3AnchorConditioning"
  ],
  features: [{
    id: "h3-continuum-groups",
    name: "Continuum 分组检查点",
    nodeTypes: ["LocalVideoStudioH3ContinuumGroupReceipt"],
    description: "长视频内部执行使用的独立分组收据；需要应用H3节点0.4.0+，旧AV与managed路径保留0.3.6兼容。"
  }, {
    id: "h3-tessera", name: "Tessera 采样配方", nodeTypes: ["LocalVideoStudioH3TesseraSigmas", "LocalVideoStudioH3TesseraLoad"], description: "Tessera 独立sigma与Qwen→卸载→H3串行加载，需要应用H3节点0.4.3+。"
  }, {
    id: "h3-refiner",
    name: "H3 Refiner 视频桥接",
    nodeTypes: ["LocalVideoStudioH3RefinerPrepare", "LocalVideoStudioH3RefinerOutput", "LocalVideoStudioH3RefinerLoraGuard"],
    description: "Refiner 的24 FPS重采样、H3时间网格补齐与交付帧数/尺寸恢复；需要应用H3节点0.4.2+，移除旧15秒拦截。"
  }],
  runtimeRequirement: `应用原创节点；安装或更新后必须重启 ComfyUI，并通过 /object_info 确认 serializer、legacy diagnostics 与 managed Run Storage receipt 均已加载。Continuum bridge/facade/receipt 委托已加载的 ComfyUI-H3-Continuum；推荐 ${H3_CONTINUUM_RECOMMENDED_VERSION}，新 managed receipt 记录实际 manifest 的 v6 sampling contract/hash/resume_safe，旧 AV 保持兼容读取。委托其 state、sampler 与 Run Storage contract，不复制采样逻辑。`,
  required: false
}, {
  id: PI_H3_NODE_ID,
  priority: 149,
  name: "ComfyUI-piFlow",
  purpose: "运行 MiniMax H3 · Pi-H3",
  repositoryUrl: "https://github.com/Lakonik/ComfyUI-piFlow.git",
  directoryName: "ComfyUI-piFlow",
  aliases: ["comfyui-piflow"],
  installRevision: PI_H3_NODE_REVISION,
  installRevisionPolicy: "recommended",
  nodeTypes: PI_H3_NODE_TYPES,
  compatibilityEvidence: [{
    verifiedAt: "2026-12-08",
    sourceUrl: `https://github.com/Lakonik/ComfyUI-piFlow/blob/${PI_H3_NODE_REVISION}/README.md#changelog`,
    note: "1.4.3 修复关闭 DynamicVRAM 时 DWD 的 dtype 兼容性。节点接口和 ComfyUI 0.45.0 下限与 1.4.2 一致，Studio 继续使用 pi-H3 1.0 配方。",
    commit: PI_H3_NODE_REVISION,
    workflowIds: ["minimax_h3_pi_dwd_api"],
    checks: ["static"]
  }],
  license: "Apache-2.0",
  required: false
}, {
  id: "spectrum-minimax-h3",
  priority: 150,
  name: "Spectrum MiniMax H3",
  purpose: "预测部分 H3 采样步骤；支持标准 FL2VA / R2V、LightX2V Turbo，并可选互操作 H3 Continuum、Diff-Aid 与 Untwisting RoPE",
  repositoryUrl: "https://github.com/xmarre/ComfyUI-Spectrum-MiniMax-H3.git",
  directoryName: "ComfyUI-Spectrum-MiniMax-H3",
  aliases: ["comfyui-spectrum-minimax-h3"],
  releaseSource: "github-release",
  nodeTypes: ["SpectrumApplyMiniMaxH3"],
  minimumVersion: SPECTRUM_MINIMUM_VERSION,
  recommendedVersion: SPECTRUM_RECOMMENDED_VERSION,
  compatibilityEvidence: [{
    verifiedAt: "2026-11-13",
    sourceUrl: "https://github.com/xmarre/ComfyUI-Spectrum-MiniMax-H3/releases/tag/v0.2.30",
    note: "v0.2.30修复新旧PackedLayout的frame_count构造差异及FinalLayer四参/shifts/grids三类PDD接口；无新增Python依赖，节点定义与0.2.29逐字节相同，应用图参数及采样公式不变。本机核心74eb0c4的grids接口上，102项上游CPU兼容/数值回归通过；仅在隔离CPU进程将不可用的Kitchen CUDA能力探针返回false，不改生产环境。未安装到本机或执行GPU生成，不外推速度/画质。",
    commit: "7df883bb2361b7884ad789e97effd1dc37c8963a",
    workflowIds: ["minimax_h3_t2va_api.json", "minimax_h3_r2v_api.json"],
    checks: ["static"]
  }, {
    verifiedAt: "2026-10-09",
    sourceUrl: "https://github.com/xmarre/ComfyUI-Spectrum-MiniMax-H3/releases/tag/v0.2.29",
    note: "v0.2.28 规范化 Windows CRLF source audit；v0.2.29 按实际 Core BSA/Flow/Untwist 的运行结构、route/layout/conditioning 与 actual-call receipt 判断兼容，不再仅凭整文件 hash 拒绝普通 forecast，并强化 cold-to-primed 校准所有权与历史身份。当前应用的 Spectrum 节点接口和 RES/ER-SDE 图参数不变；未知 wrapper、无效 receipt 或校准证明失败仍安全执行 actual。本条为发布及源码核对；本机生成、forecast 计数和适用边界另见本次升级任务证据，不推广为所有 backend/旧 Run 已验或性能/画质提升。",
    commit: "806fe498d574a726fecb8818917f00a4b993fd77",
    workflowIds: ["minimax_h3_t2va_api.json", "minimax_h3_r2v_api.json"],
    checks: ["static"]
  }, {
    verifiedAt: "2026-09-18",
    sourceUrl: "https://github.com/xmarre/ComfyUI-Spectrum-MiniMax-H3/releases/tag/v0.2.27",
    note: "v0.2.18–v0.2.20 增加并修复可选 MiniMax H3 RefDelta Solver v0.2.0+ API-v1 互操作；v0.2.21 兼容 ComfyUI 0.34+ PDD H3 FinalLayer 新接口；v0.2.22 新增原生 SEEDS-2/SEEDS-3 与 SA-Solver 的状态感知 forecast；v0.2.23 完成 active SA-Solver PECE 与 RefDelta 多后端互操作，并将 active-PECE 默认策略设为 balanced；v0.2.24 移除已验证 few-step/progressive 流程中不必要的 actual-evaluation barriers，并使 RES Multistep 的 tail_actual_steps 按工作流值生效；v0.2.25 修复当前 ComfyUI DynamicVRAM/Comfy Compiler 下 Spectrum H3 solver 与 Aimdo malloc-graph 的崩溃边界，不全局关闭 DynamicVRAM 或 Compiler；v0.2.26 增加 provider-generic numerical-attention history/receipt 合约，无法证明后端连续性时安全退回 actual-only；v0.2.27 增加预测头流式投影与 CUDA target lifetime 修复，并恢复审查过的 Core BlockSparseAttention Mixed-Grid forecast recovery，主要降低预测头 CUDA 显存压力，不承诺整体速度提升。当前内置 H3 仍使用 RES/ER-SDE，不切换为 SA/PECE；现有模型、LoRA、Continuum、Diff-Aid、Untwisting RoPE 与工作流结构保持兼容，RefDelta、SEEDS 和 SA-Solver 仍不是本应用硬依赖；本条为上游发布与静态核对，目标机器仍需重启后做 /object_info 与最小 H3 smoke。",
    comfyUi: "0.35.0",
    commit: "120d72e",
    workflowIds: ["minimax_h3_i2v", "minimax_h3_r2v"],
    checks: ["static"]
  }],
  required: false
}];

for (const definition of customNodeDefinitions) {
  const defaults = nodeVersionDefaults[definition.id];
  if (defaults) Object.assign(definition, defaults);
}

export const LLAMA_CPP_PYTHON_DEPENDENCY_ID = "llama-cpp-python";
export const LLAMA_CPP_PYTHON_DEPENDENCY_PRIORITY = 60;
/** Synthetic capability card for the H3 runtime package set managed together. */
export const H3_ACCELERATION_DEPENDENCY_ID = "h3-acceleration-runtime";
export const H3_ACCELERATION_DEPENDENCY_PRIORITY = 35;

export function compareCustomNodeDefinitions(
  left: Pick<CatalogCustomNodeDefinition, "id" | "name" | "priority">,
  right: Pick<CatalogCustomNodeDefinition, "id" | "name" | "priority">
): number {
  return left.priority - right.priority ||
    left.name.localeCompare(right.name, "zh-CN") ||
    left.id.localeCompare(right.id);
}

export function customNodePriority(id: string): number {
  if (id === H3_ACCELERATION_DEPENDENCY_ID) return H3_ACCELERATION_DEPENDENCY_PRIORITY;
  if (id === LLAMA_CPP_PYTHON_DEPENDENCY_ID) return LLAMA_CPP_PYTHON_DEPENDENCY_PRIORITY;
  return customNodeDefinitions.find((definition) => definition.id === id)?.priority ?? Number.MAX_SAFE_INTEGER;
}

export function compareDependencyIds(leftId: string, rightId: string): number {
  return customNodePriority(leftId) - customNodePriority(rightId) ||
    leftId.localeCompare(rightId);
}

export const customNodeCatalog: readonly CatalogCustomNodeDefinition[] =
  customNodeDefinitions
    .filter((definition) => definition.retired !== true)
    .sort(compareCustomNodeDefinitions);

export function customNodeDefinition(id: string): CatalogCustomNodeDefinition | undefined {
  return customNodeDefinitions.find((definition) => definition.id === id);
}
/** Retired identities remain available for maintenance, never for installation recommendations. */
export function customNodeMaintenanceDefinitions(): readonly CatalogCustomNodeDefinition[] {
  return customNodeDefinitions;
}
