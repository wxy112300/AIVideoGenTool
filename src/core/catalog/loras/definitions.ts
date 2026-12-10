import type { ImageLoraSelection, VideoLoraSelection } from "../../../types.js";
import type { CatalogModelScanDefinition, CatalogModelVariant } from "../types.js";

export type VideoLoraSettingKey = "spectrumMode" | "attentionMode";

export interface VideoLoraSettingConflict {
  setting: VideoLoraSettingKey;
  values: string[];
  severity: "error" | "warning";
  localeKey?: string;
  message?: string;
}

export interface VideoLoraCombinationRule {
  loraId: string;
  severity: "error" | "warning";
  localeKey?: string;
  message?: string;
}

export interface VideoLoraRules {
  orderPriority: number;
  settingConflicts: VideoLoraSettingConflict[];
  combinations: VideoLoraCombinationRule[];
  referenceRequirements?: { minImages: number; minVideos: number; maxVideos: number };
  workflowRequirement?: "h3-turbo-sampling" | "h3-pdd-sampling";
}

export interface CatalogVideoLoraDefinition extends VideoLoraSelection {
  catalogOrder: number;
  retired?: boolean;
  variant?: CatalogModelVariant;
  rules: VideoLoraRules;
  scan: CatalogModelScanDefinition;
}

export interface CatalogImageLoraDefinition extends ImageLoraSelection {
  catalogOrder: number;
  requiredPictureCount?: number;
  pictureRoles?: readonly string[];
  defaultPrompt?: string;
  scan: CatalogModelScanDefinition;
}

/** Product IDs stay stable for persisted tasks; filenames identify the sampling revision. */
export const H3_LIGHTX2V_REVISION = "30f485ed874aa44c8183348ad361c5eabad318da";
export const H3_TURBO_LORA_ID = "minimax-h3-lightx2v-turbo-4step-768p-v1.2";
export const LEGACY_H3_TURBO_MODEL_ID = "minimax_h3_fl2va_turbo";
export const LEGACY_H3_REF2V_TURBO_MODEL_ID = "minimax_h3_ref2va_turbo";
export const H3_FL2VA_MODEL_ID = "minimax_h3_fl2va";
export const H3_TURBO_LORA_FILENAME =
  "minimax_h3_fl2v_turbo_4step_v1.3_768p_comfyui_bf16.safetensors";
export const H3_SLA_TURBO_LORA_ID = "minimax-h3-turbo-sla-4step";
export const H3_SLA_TURBO_LORA_FILENAME =
  "minimax_h3_fl2v_turbo_4step_v0.1_768p_sla_comfyui_bf16.safetensors";
export const H3_CAMERA_MOTION_LORA_ID = "minimax-h3-camera-motion-v1";
export const H3_CAMERA_MOTION_LORA_FILENAME =
  "camera_motion_h3_lora_v1_3000_pruned.safetensors";
export const H3_ORBIT_360_LORA_ID = "minimax-h3-360-orbit";
export const H3_ORBIT_360_LORA_FILENAME = "minimax_h3_flf2v_lora_v1.safetensors";
export const H3_ORBIT_360_LORA_REVISION = "5ddbc2d";
export const H3_CINEMATIC_REALISM_LORA_ID = "minimax-h3-cinematic-realism";
export const H3_CINEMATIC_REALISM_LORA_FILENAME =
  "H3电影感V2.0.safetensors";
export const LEGACY_H3_CINEMATIC_REALISM_LORA_FILENAME = "Minimax H3真实电影质感V0.1.safetensors";
export const H3_DETAIL_SLIDER_LORA_ID = "minimax-h3-detail-slider-v1";
export const H3_SPEED_SLIDER_LORA_ID = "minimax-h3-speed-slider-v1";
const H3_REALISM_SLIDER_V1_ID = "minimax-h3-mmh3-realism-slider-v1";
const H3_REALISM_SLIDER_V2_ID = "minimax-h3-mmh3-realism-slider-v2";
const H3_HMNSFW_V3_LORA_ID = "minimax-h3-hmnsfw-extreme-realism-v3";
const H3_HMNSFW_AIO_V25_LORA_ID = "minimax-h3-hmnsfw-aio-v25";
const H3_MYSTIC_XXX_V5_FL2VA_LORA_ID = "minimax-h3-mystic-xxx-v5-fl2va";
const H3_MYSTIC_XXX_V5_REF2VA_LORA_ID = "minimax-h3-mystic-xxx-v5-ref2va";
export const H3_BETTER_HUMAN_MOTION_LORA_ID = "minimax-h3-better-human-motion";
export const H3_BETTER_HUMAN_MOTION_LORA_FILENAME =
  "better_motion_h3_lora_v1_500.safetensors";
export const H3_BETTER_HUMAN_MOTION_LORA_REVISION = "11229b6";
export const H3_EQUI360_LORA_ID = "minimax-h3-equi360";
export const H3_EQUI360_LORA_FILENAME = "h3-equi360-reviewed-v2-step2500.safetensors";
export const H3_EQUI360_LORA_REVISION = "main";
export const H3_VR180_SBS_LORA_ID = "minimax-h3-vr180-sbs";
export const H3_VR180_SBS_LORA_FILENAME = "h3-vr180-sbs-lora-v2.safetensors";
export const H3_VR180_SBS_LORA_REVISION = "b2c4323";
export const H3_TURBO_V4_LORA_ID = "minimax-h3-turbo-v4-step600-ema-pruned";
export const H3_TURBO_V4_LORA_FILENAME =
  "minimax_h3_turbo_v4_step600_ema_pruned_comfyui.safetensors";
export const H3_TURBO_8STEP_V1_LORA_ID = "minimax-h3-lightx2v-turbo-8step-v1";
export const H3_TURBO_8STEP_V1_LORA_FILENAME =
  "minimax_h3_fl2v_turbo_8step_v1.2_768p_comfyui_bf16.safetensors";
export const H3_LIGHTX2V_8STEP_REVISION = "745a0e425c54c9032a126bb0a85fe703503bb1ab";
export const LEGACY_H3_TURBO_8STEP_V11_FILENAME = "minimax_h3_fl2v_turbo_8step_v1.1_768p_comfyui_bf16.safetensors";
export const H3_REF2V_TURBO_8STEP_LORA_ID = "minimax-h3-ref2v-turbo-8step-v1.1";
export const H3_REF2V_TURBO_8STEP_LORA_FILENAME = "minimax_h3_ref2v_turbo_8step_v1.1_768p_comfyui_bf16.safetensors";
export const H3_REF2V_TURBO_LORA_ID = "minimax-h3-ref2v-turbo-4step-v01";
export const H3_REF2V_TURBO_LORA_FILENAME =
  "minimax_h3_ref2v_turbo_4step_v1.0_768p_comfyui_bf16.safetensors";
export const H3_PDD_COMFY_REVISION = "f94b1bcc9442e531b73e0ee819ddfc3656072648";
export const H3_PDD_FL2VA_LORA_ID = "h3-pdd-fl2va-8step";
export const H3_PDD_FL2VA_LORA_FILENAME =
  "MiniMax-H3-FL2VA-Acc-8Step_pruned_comfy.safetensors";
export const H3_PDD_REF2VA_LORA_ID = "h3-pdd-ref2va-8step";
export const H3_PDD_REF2VA_LORA_FILENAME =
  "MiniMax-H3-Ref2VA-Acc-8Step_pruned_comfy.safetensors";
export const H3_PDD_LORA_IDS = [
  H3_PDD_FL2VA_LORA_ID,
  H3_PDD_REF2VA_LORA_ID
] as const;
export const H3_AFTER_MIDNIGHT_LORA_ID = "minimax-h3-after-midnight-ref2va-nsfw";
export const H3_AFTER_MIDNIGHT_LORA_FILENAME =
  "AfterMidnight_ref2va_h3_sexytime_rank64-v1.2.safetensors";
const H3_HMNSFW_V3_FILENAME = "HMNSFW-Extreme-Realism.safetensors";
const H3_HMNSFW_V3_REVISION = "9c8390e0b65a07c115c6744739821d7cbd1763a8";
export const H3_TURBO_LORA_IDS = [
  H3_TURBO_V4_LORA_ID,
  H3_SLA_TURBO_LORA_ID,
  H3_TURBO_LORA_ID,
  H3_TURBO_8STEP_V1_LORA_ID,
  H3_REF2V_TURBO_LORA_ID,
  H3_REF2V_TURBO_8STEP_LORA_ID
] as const;
export const H3_REALISM_PEOPLE_LORA_ID = "minimax-h3-realism-people";
export const H3_REALISM_PEOPLE_LORA_FILENAME =
  "h3-realism-people-t2v-i2v-r2v.safetensors";
export const H3_FACIAL_REALISM_CLOSEUP_LORA_ID = "minimax-h3-facial-realism-closeup";
export const H3_FACIAL_REALISM_CLOSEUP_LORA_FILENAME =
  "minimax-h3-facial-realism-closeup-cp2000.safetensors";
export const H3_FACE_SWAP_LORA_ID = "minimax-h3-faceswap-ref2va-v1";
export const H3_FACE_SWAP_LORA_FILENAME = "SS_FaceSwap_MiniMax_H3_REF2VA.safetensors";
export const H3_FACE_SWAP_LORA_REVISION = "b2a5823ca64bc78d91725fbfcc576095bfceb764";
export const QWEN_IMAGE_21_ANYANGLE_LORA_ID = "qwen-image-2-1-anyangle";
export const QWEN_IMAGE_21_ANYANGLE_LORA_FILENAME = "QI2.1_AnyAngle.safetensors";
export const QWEN_IMAGE_21_BFS_HEAD_LORA_ID = "qwen-image-2-1-bfs-head-v1-1";
export const QWEN_IMAGE_21_BFS_HEAD_LORA_FILENAME = "bfs_head_v1.1_qwen_2.1.safetensors";
export const QWEN_IMAGE_21_BFS_HEAD_LORA_REVISION = "0ca3913ade4b4ada458d60c232354e8586c4c181";
export const QWEN_IMAGE_21_BFS_HEAD_PROMPT =
  "head_swap: start with <image1> as the base image, keeping its lighting, environment, and background. remove the head from <image1> completely and replace it with the head from <image2>, strictly preserving the hair, eye color, nose structure from <image2>. copy the direction of the eye, head rotation, micro expressions from <image1>, high quality, sharp details, 4k";
export const QWEN_IMAGE_21_LIGHTING_BLEND_LORA_ID = "qwen-image-2-1-lighting-blend";
export const QWEN_IMAGE_21_LIGHTING_BLEND_LORA_FILENAME = "Qwenimag21_c2-st2000.safetensors";
export const QWEN_IMAGE_21_FIX_LORA_ID = "qwen-image-2-1-fix";
export const QWEN_IMAGE_21_FIX_LORA_FILENAME = "qwen-image-2.1-fix-1.0-comfy.safetensors";
export const QWEN_IMAGE_21_FIX_LORA_BYTES = 111612000;
export const QWEN_IMAGE_21_FIX_LORA_SHA256 =
  "e4a369158b957aee3a8316d94dbe00c98f7d648ef3d1926ccf7283915b6db60c";

const h3PddTurboCombinationRules = (): VideoLoraCombinationRule[] =>
  H3_TURBO_LORA_IDS.map((loraId) => ({
    loraId,
    severity: "error",
    localeKey: "pddTurbo"
  }));

const h3OrbitCombinationRules = (): VideoLoraCombinationRule[] => [
  ...H3_TURBO_LORA_IDS
    .filter((loraId) => loraId !== H3_REF2V_TURBO_LORA_ID)
    .map((loraId) => ({
      loraId,
      severity: "warning" as const,
      localeKey: "orbitTurbo"
    })),
  {
    loraId: H3_CAMERA_MOTION_LORA_ID,
    severity: "warning",
    localeKey: "orbitCameraMotion"
  },
  {
    loraId: H3_EQUI360_LORA_ID,
    severity: "warning",
    localeKey: "orbitSpatialLayout"
  },
  {
    loraId: H3_VR180_SBS_LORA_ID,
    severity: "warning",
    localeKey: "orbitSpatialLayout"
  }
];

function communityVideoLora(
  { sourceLabel, downloadUrl, huggingFaceDownloadUrl, bytes, sha256, notes, combinations = [], promptPrefixes = [], ...selection }: Pick<CatalogVideoLoraDefinition,
    "id" | "name" | "filename" | "strength" | "compatibleModelIds" | "purpose" | "catalogOrder"> &
    { sourceLabel: string; downloadUrl: string; huggingFaceDownloadUrl?: string; bytes: number; sha256: string; notes: string; combinations?: VideoLoraCombinationRule[]; promptPrefixes?: string[] }
): CatalogVideoLoraDefinition {
  const escapedFilename = selection.filename.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return {
    ...selection,
    modelFamily: "minimax-h3",
    compatibleInputModes: ["image"],
    promptPrefixes,
    rules: { orderPriority: selection.purpose === "content" ? 50 : 30, settingConflicts: [], combinations },
    scan: {
      vram: `LoRA · strength ${selection.strength}`,
      integrated: true,
      components: [{
        label: selection.name,
        expected: `loras/${selection.filename}`,
        patterns: [new RegExp(`loras[\\\\/]${escapedFilename}$`, "i")],
        installGuide: {
          sourceLabel, downloadUrl, huggingFaceDownloadUrl, targetSubdirectory: "loras", recommendedFilename: selection.filename, bytes, sha256, notes
        }
      }]
    }
  };
}

export const VIDEO_LORA_DEFINITIONS: readonly CatalogVideoLoraDefinition[] = [
  communityVideoLora({
    id: H3_REALISM_SLIDER_V2_ID, name: "MMH3 Realism Slider V2 · Base H3", filename: "MMH3-Realism-V2.safetensors",
    strength: 0.75, catalogOrder: 109, purpose: "quality", compatibleModelIds: [H3_FL2VA_MODEL_ID, "minimax_h3_ref2va"],
    sourceLabel: "voidhunter77 / Civitai", downloadUrl: "https://civitai.com/models/3041489?modelVersionId=3463554",
    bytes: 74572040, sha256: "6fa5c209518719fbe32945c8424d0c74a975308e980ef436962ac3ff706b5357",
    notes: "常用图生视频优先试 Base H3 版。打开版本页，登录 Civitai 后下载。",
    combinations: [{ loraId: H3_REALISM_SLIDER_V1_ID, severity: "warning", localeKey: "realismSliderVersions" }]
  }),
  communityVideoLora({
    id: H3_REALISM_SLIDER_V1_ID, name: "MMH3 Realism Slider V1", filename: "MMH3-RealismSlider-V1.safetensors",
    strength: 1, catalogOrder: 108, purpose: "quality", compatibleModelIds: [H3_FL2VA_MODEL_ID, "minimax_h3_ref2va"],
    sourceLabel: "alcaitiff / Civitai", downloadUrl: "https://civitai.com/api/download/models/3421124?fileId=3315156",
    bytes: 2700080, sha256: "96a7bed24f7aa1351c6066666495ee64046faf130f53224f4e4a44b3b49b038d",
    notes: "减轻皮肤油光和塑料感。轻量原版，适合与 V2 分开对照。"
  }),
  communityVideoLora({
    id: "minimax-h3-natural-face-speech-v2", name: "Natural Face & Speech V2 · H3", filename: "natural_face_speech_h3_lora_v2_500.safetensors",
    strength: 0.7, catalogOrder: 94, purpose: "quality", compatibleModelIds: [H3_FL2VA_MODEL_ID],
    sourceLabel: "AdaptiveVision / Hugging Face", downloadUrl: "https://huggingface.co/vpakarinen/natural-face-speech-h3-lora/resolve/bcefb764cc2167cc43c98a06259695ff54210533/natural_face_speech_h3_lora_v2_500.safetensors?download=true",
    bytes: 310168816, sha256: "40b1af6134ddf8597e6b9bfed1b97fc782bac6917e498f954effd34681ab881b",
    notes: "增强说话时的口型和面部动作。作者主要验证英语短句。"
  }),
  communityVideoLora({
    id: H3_DETAIL_SLIDER_LORA_ID, name: "MMH3 Detail Slider V1", filename: "DetailSlider-V1.safetensors",
    strength: 0.5, catalogOrder: 93, purpose: "quality", compatibleModelIds: [H3_FL2VA_MODEL_ID, "minimax_h3_ref2va"],
    sourceLabel: "alcaitiff / Kutches mirror", downloadUrl: "https://huggingface.co/Kutches/minmax/resolve/74b9524ce613aa84b5e6d1f611b28336413ffc1b/DetailSlider-V1.safetensors?download=true",
    bytes: 5621792, sha256: "3a996f26959bd2e2599f68634fb35d050489bbb544bff28f181c2555ed4ad05c",
    notes: "正值增加材质纹理和小细节，负值减弱细节。"
  }),
  communityVideoLora({
    id: "minimax-h3-mystic-xxx-v5-fl2va", name: "Mystic XXX v5 · FL2VA", filename: "MysticXXX_MMH3-V5.safetensors",
    strength: 0.8, catalogOrder: 88, purpose: "content", compatibleModelIds: [H3_FL2VA_MODEL_ID],
    sourceLabel: "alcaitiff / Civitai", downloadUrl: "https://civitai.com/api/download/models/3416478?fileId=3309543",
    bytes: 298932824, sha256: "4168917daeb6e570a004bc6994f73d091b9f3e887f7e946bd00c0f2f7573e5f3",
    notes: "成人向音视频 LoRA；使用 FL2VA 专用权重。",
    combinations: [{ loraId: H3_HMNSFW_V3_LORA_ID, severity: "warning", localeKey: "overlappingAdultMotion" }]
  }),
  communityVideoLora({
    id: H3_MYSTIC_XXX_V5_REF2VA_LORA_ID, name: "Mystic XXX v5 · Ref2VA", filename: "MysticXXX_MMH3-V5-ref2va.safetensors",
    strength: 0.8, catalogOrder: 87, purpose: "content", compatibleModelIds: ["minimax_h3_ref2va"],
    sourceLabel: "alcaitiff / Civitai", downloadUrl: "https://civitai.com/api/download/models/3416478?fileId=3311427",
    bytes: 138339432, sha256: "f57c76e761f7a5113e541ad58e84c648a5fe4d3cfbc277d0c44ae9763da29afe",
    notes: "成人向参考视频 LoRA；使用 Ref2VA 专用权重。",
    combinations: [H3_HMNSFW_V3_LORA_ID, H3_AFTER_MIDNIGHT_LORA_ID].map(loraId => ({
      loraId, severity: "warning", localeKey: "overlappingAdultMotion"
    }))
  }),
  communityVideoLora({
    id: "minimax-h3-vbvr-pro-v2", name: "H3 VBVR Pro V2", filename: "H3_VBVR_Pro-V2.safetensors",
    strength: 1, catalogOrder: 86, purpose: "motion", compatibleModelIds: [H3_FL2VA_MODEL_ID, "minimax_h3_ref2va"],
    sourceLabel: "MisticRain69 / Civitai", downloadUrl: "https://civitai.com/models/2497207?modelVersionId=3449495",
    huggingFaceDownloadUrl: "https://huggingface.co/p3cyc/minimax/resolve/8cf53daa14e30f6ab9446db49e21a00a343018b8/H3_VBVR_Pro-V2.safetensors?download=true",
    bytes: 1240538680, sha256: "cb3e9f2e395f63e0325213c0b802f26e6d4b6b1caf3f714a969b9aa56242bccb",
    notes: "从 Civitai 下载时需要登录。作者在原版 H3 和 Eros Max Beta 6 上均建议从 1.0 起步。"
  }),
  communityVideoLora({
    id: H3_SPEED_SLIDER_LORA_ID, name: "H3 Motion Speed Slider v1.1", filename: "H3_speed_slider_1.1.safetensors",
    strength: 1, catalogOrder: 85, purpose: "motion", compatibleModelIds: [H3_FL2VA_MODEL_ID, "minimax_h3_ref2va"],
    sourceLabel: "FrogOnStilts / Civitai", downloadUrl: "https://civitai.com/models/2951265?modelVersionId=3342524",
    huggingFaceDownloadUrl: "https://huggingface.co/RunningHubAI/rh-h3-speed-slider-1.1-lora/resolve/e1af402c4483fbf3c03894364a2403cbe316a584/H3_speed_slider_1.1.safetensors?download=true",
    bytes: 10093356, sha256: "593b074e8eb17bf9f858c3586fc12f53038dbfdd9634e146fe34a17e2661ca40",
    notes: "从 Civitai 下载时需要登录。正值加快画面中的动作，负值放慢动作。"
  }),
  communityVideoLora({
    id: "minimax-h3-mpov-v1", name: "MMH3 First-Person POV (MPOV)", filename: "MMH3-MPOV.safetensors",
    strength: 0.8, catalogOrder: 84, purpose: "motion", compatibleModelIds: [H3_FL2VA_MODEL_ID, "minimax_h3_ref2va"],
    promptPrefixes: ["mpov, first-person perspective pov video"],
    sourceLabel: "rmanb2 / Civitai", downloadUrl: "https://civitai.com/api/download/models/3361122?fileId=3248858",
    huggingFaceDownloadUrl: "https://huggingface.co/animemakerai/loras-sept2626/resolve/d142bab72fc7efa6ff676c8c82cb86d4eaf956b2/MMH3-MPOV.safetensors?download=true",
    bytes: 131265336, sha256: "5d5011942015fa45533b262dbde638895ca722d3d34d1efe9e4665a25d768e28",
    notes: "第一人称 POV 视角控制 LoRA；执行时自动注入触发词 mpov, first-person perspective pov video。"
  }),
  communityVideoLora({
    id: "minimax-h3-kissing-together-v1", name: "Kissing Together v1 · H3", filename: "kissing_together_v1.safetensors",
    strength: 0.8, catalogOrder: 83, purpose: "content", compatibleModelIds: [H3_FL2VA_MODEL_ID, "minimax_h3_ref2va"],
    promptPrefixes: ["kiss_tg"],
    sourceLabel: "Ai_Art_Vision / Civitai", downloadUrl: "https://civitai.com/models/2914094?modelVersionId=3296582",
    huggingFaceDownloadUrl: "https://huggingface.co/RunningHubAI/rh-kissing-together-minimax-h3-lora/resolve/1a96b72d2145658e0ea950fd0c15be7ab0b1ccbb/kissing_together_v1.safetensors?download=true",
    bytes: 310170000, sha256: "eb45e43956c106f2a5a4223210c5e68d8c3064f1378e0ef39375b10f6278e2e0",
    notes: "从 Civitai 下载时需要登录。作者推荐图生视频，强度 0.8–1.0。"
  }),
  communityVideoLora({
    id: "minimax-h3-unlocked-v3", name: "MiniMax H3 NSFW Unlocked V3", filename: "Minimax_H3_Unlocked_V3.safetensors",
    strength: 0.8, catalogOrder: 82, purpose: "content", compatibleModelIds: [H3_FL2VA_MODEL_ID, "minimax_h3_ref2va"],
    sourceLabel: "The_Midnight_Lab / Civitai", downloadUrl: "https://civitai.com/models/2925727?modelVersionId=3446226",
    huggingFaceDownloadUrl: "https://huggingface.co/TechScribe42/h3-pub/resolve/9018018f23363c4ceb1cab46b29e1b230ddf30c2/Minimax_H3_Unlocked_V3.safetensors?download=true",
    bytes: 155094079, sha256: "a423ceb3363ab5bf305d99236e6acc7fddab265896e7b4a3d85778396ebc4963",
    notes: "从 Civitai 下载时需要登录。V3 使用更高分辨率的视频训练，无需触发词。",
    combinations: [
      H3_HMNSFW_V3_LORA_ID,
      H3_HMNSFW_AIO_V25_LORA_ID,
      H3_AFTER_MIDNIGHT_LORA_ID,
      H3_MYSTIC_XXX_V5_FL2VA_LORA_ID,
      H3_MYSTIC_XXX_V5_REF2VA_LORA_ID
    ].map(loraId => ({ loraId, severity: "warning", localeKey: "overlappingAdultMotion" }))
  }),
  communityVideoLora({
    id: H3_HMNSFW_AIO_V25_LORA_ID, name: "HMNSFW AIO v2.5", filename: "HMNSFW-AIO-V2.5.safetensors",
    strength: 0.8, catalogOrder: 81, purpose: "content", compatibleModelIds: [H3_FL2VA_MODEL_ID, "minimax_h3_ref2va"],
    promptPrefixes: ["hmmotion"],
    sourceLabel: "HearmemanAI / Hugging Face", downloadUrl: "https://huggingface.co/Hearmeman/minimax-h3-loras/resolve/f85a4b77aa9bc1a81a96855d1e792a779743b322/HMNSFW-AIO-V2.5.safetensors?download=true",
    bytes: 86040232, sha256: "a07732a84fd733085eb5d910f602f918fa7a3658117116927e4329f5951a9d2d",
    notes: "作者推荐强度 0.5–0.9，应用会自动添加 hmmotion。",
    combinations: [
      H3_HMNSFW_V3_LORA_ID,
      H3_AFTER_MIDNIGHT_LORA_ID,
      H3_MYSTIC_XXX_V5_FL2VA_LORA_ID,
      H3_MYSTIC_XXX_V5_REF2VA_LORA_ID
    ].map(loraId => ({ loraId, severity: "warning", localeKey: "overlappingAdultMotion" }))
  }),
  communityVideoLora({
    id: "minimax-h3-hmbreasts-v2", name: "HMBreasts v2 · H3", filename: "HMBreastsV2.safetensors",
    strength: 0.8, catalogOrder: 80, purpose: "content", compatibleModelIds: [H3_FL2VA_MODEL_ID, "minimax_h3_ref2va"],
    sourceLabel: "HearmemanAI / Hugging Face", downloadUrl: "https://huggingface.co/Hearmeman/minimax-h3-loras/resolve/4b1d1def6d254290aac60c8223f0c562967a19cd/HMBreastsV2.safetensors?download=true",
    bytes: 77580016, sha256: "d260653bdf10775380a44c8f1486bcc4690bd57085cb034002a8fb878f1ad36f",
    notes: "作者在 V2 的示例里把 tits 写在描述句中，无需单独加在开头。"
  }),
{
  id: H3_PDD_FL2VA_LORA_ID,
  name: "MiniMax H3 PDD FL2VA · 8-step",
  filename: H3_PDD_FL2VA_LORA_FILENAME,
  strength: 1,
  modelFamily: "minimax-h3",
  compatibleModelIds: [H3_FL2VA_MODEL_ID],
  compatibleInputModes: ["image"],
  purpose: "performance",
  promptPrefixes: [],
  catalogOrder: 122,
  variant: "turbo",
  rules: {
    orderPriority: 5,
    settingConflicts: [],
    combinations: h3PddTurboCombinationRules(),
    workflowRequirement: "h3-pdd-sampling"
  },
  scan: {
    vram: "LoRA · PDD output head bank · 8 steps · pruned INT8 ConvRot only · strength 1.0",
    integrated: true,
    runtimeNodeTypes: ["LoraLoaderModelOnly", "MiniMaxH3SigmaShift", "ModelAttentionBackend"],
    components: [{
      label: "MiniMax H3 FL2VA PDD Acc 8-Step · pruned ComfyUI LoRA",
      expected: `loras/${H3_PDD_FL2VA_LORA_FILENAME}`,
      patterns: [/loras\/MiniMax-H3-FL2VA-Acc-8Step_pruned_comfy\.safetensors$/i],
      installGuide: {
        sourceLabel: "Kijai / MiniMax-H3-experimental",
        downloadUrl: `https://huggingface.co/Kijai/MiniMax-H3-experimental/resolve/${H3_PDD_COMFY_REVISION}/loras/${H3_PDD_FL2VA_LORA_FILENAME}?download=true`,
        targetSubdirectory: "loras",
        recommendedFilename: H3_PDD_FL2VA_LORA_FILENAME,
        revision: H3_PDD_COMFY_REVISION,
        bytes: 1725921392,
        sha256: "e97b813a6f857b9dab310f31ec30a8334f63a3e7dcb5d07c0c91933d3447a897",
        license: "Apache-2.0",
        notes: "ComfyUI 0.35 原生 PDD head-bank LoRA；使用普通 LoraLoaderModelOnly，不需要 H3-Optimizations 或其他自定义 PDD 节点。应用会固定 8 步、Euler、Simple、video shift 12、audio shift 3 和 CFG 1.0。当前只接受与 pruned INT8 ConvRot FL2VA 基座配套的 pruned 文件；同目录的非 pruned 文件不作为本条目的可用替代，避免基座错配。不要与任何 Turbo LoRA 叠加。"
      }
    }]
  }
}, {
  id: H3_PDD_REF2VA_LORA_ID,
  name: "MiniMax H3 PDD Ref2VA · 8-step",
  filename: H3_PDD_REF2VA_LORA_FILENAME,
  strength: 1,
  modelFamily: "minimax-h3",
  compatibleModelIds: ["minimax_h3_ref2va"],
  compatibleInputModes: ["image"],
  purpose: "performance",
  promptPrefixes: [],
  catalogOrder: 121,
  variant: "turbo",
  rules: {
    orderPriority: 5,
    settingConflicts: [],
    combinations: h3PddTurboCombinationRules(),
    workflowRequirement: "h3-pdd-sampling"
  },
  scan: {
    vram: "LoRA · PDD output head bank · 8 steps · pruned INT8 ConvRot only · strength 1.0",
    integrated: true,
    runtimeNodeTypes: ["LoraLoaderModelOnly", "MiniMaxH3SigmaShift", "ModelAttentionBackend"],
    components: [{
      label: "MiniMax H3 Ref2VA PDD Acc 8-Step · pruned ComfyUI LoRA",
      expected: `loras/${H3_PDD_REF2VA_LORA_FILENAME}`,
      patterns: [/loras\/MiniMax-H3-Ref2VA-Acc-8Step_pruned_comfy\.safetensors$/i],
      installGuide: {
        sourceLabel: "Kijai / MiniMax-H3-experimental",
        downloadUrl: `https://huggingface.co/Kijai/MiniMax-H3-experimental/resolve/${H3_PDD_COMFY_REVISION}/loras/${H3_PDD_REF2VA_LORA_FILENAME}?download=true`,
        targetSubdirectory: "loras",
        recommendedFilename: H3_PDD_REF2VA_LORA_FILENAME,
        revision: H3_PDD_COMFY_REVISION,
        bytes: 1725921392,
        sha256: "6f18e1c2eccb14b37322607730f26b16bf1169b56cd098ea006cffaec43d1e39",
        license: "Apache-2.0",
        notes: "ComfyUI 0.35 原生 PDD head-bank LoRA；使用普通 LoraLoaderModelOnly，不需要 H3-Optimizations 或其他自定义 PDD 节点。应用会固定 8 步、Euler、Simple、video shift 12、audio shift 3 和 CFG 1.0。当前只接受与 pruned INT8 ConvRot Ref2VA 基座配套的 pruned 文件；同目录的非 pruned 文件不作为本条目的可用替代，避免基座错配。不要与任何 Turbo LoRA 叠加。"
      }
    }]
  }
}, {
  id: H3_SLA_TURBO_LORA_ID,
  name: "MiniMax H3 Turbo-SLA · 4-step",
  filename: H3_SLA_TURBO_LORA_FILENAME,
  strength: 1,
  modelFamily: "minimax-h3",
  compatibleModelIds: [H3_FL2VA_MODEL_ID],
  compatibleInputModes: ["image"],
  purpose: "performance",
  promptPrefixes: [],
  catalogOrder: 119,
  variant: "turbo",
  rules: {
    orderPriority: 10,
    settingConflicts: [],
    combinations: [],
    workflowRequirement: "h3-turbo-sampling"
  },
  scan: {
    vram: "LoRA · Turbo-SLA · 4 steps · 768p · 85% sparse attention · strength 1.0",
    integrated: true,
    requiredCustomNodeIds: ["plaguekind-h3-sla"],
    components: [{
      label: "MiniMax H3 Turbo-SLA 4-step 768p LoRA",
      expected: `loras/${H3_SLA_TURBO_LORA_FILENAME}`,
      patterns: [/loras\/minimax_h3_fl2v_turbo_4step_v0\.1_768p_sla_comfyui_bf16\.safetensors$/i],
      installGuide: {
        sourceLabel: "LightX2V / Minimax-h3-Turbo-SLA",
        downloadUrl: `https://huggingface.co/lightx2v/Minimax-h3-Turbo-SLA/resolve/main/${H3_SLA_TURBO_LORA_FILENAME}?download=true`,
        targetSubdirectory: "loras",
        recommendedFilename: H3_SLA_TURBO_LORA_FILENAME,
        notes: "官方 ComfyUI BF16 Turbo-SLA LoRA；必须配合 H3 SLA Attention 节点。应用会自动插入节点并固定 4 步、Euler + Beta、video shift 6、audio shift 3 和 85% sparsity，不需要单独打开 SLA 开关。不要与其他 Turbo LoRA 同时叠加。"
      }
    }]
  }
}, {
  id: H3_TURBO_LORA_ID,
  name: "LightX2V Turbo 4-Step v1.3 · 768p",
  filename: H3_TURBO_LORA_FILENAME,
  strength: 1,
  modelFamily: "minimax-h3",
  compatibleModelIds: [H3_FL2VA_MODEL_ID],
  compatibleInputModes: ["image"],
  purpose: "performance",
  promptPrefixes: [],
  catalogOrder: 118,
  variant: "turbo",
  rules: {
    orderPriority: 10,
    settingConflicts: [],
    combinations: [],
    workflowRequirement: "h3-turbo-sampling"
  },
  scan: {
    vram: "LoRA · v1.3 · 4 steps · 768p · strength 1.0",
    integrated: true,
    components: [{
      label: "MiniMax H3 LightX2V Turbo 4-Step v1.3 768p LoRA",
      expected: `loras/${H3_TURBO_LORA_FILENAME}`,
      patterns: [/loras\/minimax_h3_fl2v_turbo_4step_v1\.3_768p_comfyui_bf16\.safetensors$/i],
      installGuide: {
        sourceLabel: "LightX2V / Minimax-h3-Turbo",
        downloadUrl: `https://huggingface.co/lightx2v/Minimax-h3-Turbo/resolve/${H3_LIGHTX2V_REVISION}/${H3_TURBO_LORA_FILENAME}`,
        targetSubdirectory: "loras",
        recommendedFilename: H3_TURBO_LORA_FILENAME,
        notes: "官方 FL2VA v1.3 四步 768p，Euler + Simple、video/audio shift 6/3。文件 1,956,193,000 bytes，SHA-256 70103fd0d80a947ed4e7fe6f88915863d54ef22c5cab03bd5d2fd649385ffe1e。不要与其他 Turbo 叠加；叠加内容 LoRA 或稀疏 attention 有上游退化反馈，需独立验证。"
      }
    }]
  }
}, {
  id: H3_TURBO_V4_LORA_ID,
  name: "MiniMax H3 Turbo v4 · step600 EMA",
  filename: H3_TURBO_V4_LORA_FILENAME,
  strength: 1,
  modelFamily: "minimax-h3",
  compatibleModelIds: [H3_FL2VA_MODEL_ID],
  compatibleInputModes: ["image"],
  purpose: "performance",
  promptPrefixes: [],
  catalogOrder: 120,
  variant: "turbo",
  rules: {
    orderPriority: 10,
    settingConflicts: [],
    combinations: [{
      loraId: H3_TURBO_LORA_ID,
      severity: "error",
      localeKey: "turboVariant"
    }, {
      loraId: H3_TURBO_8STEP_V1_LORA_ID,
      severity: "error",
      localeKey: "turboVariant"
    }, {
      loraId: H3_REF2V_TURBO_LORA_ID,
      severity: "error",
      localeKey: "turboVariant"
    }],
    workflowRequirement: "h3-turbo-sampling"
  },
  scan: {
    vram: "LoRA · v4 step600 EMA pruned · 6–8 steps · strength 1.0",
    integrated: true,
    components: [{
      label: "MiniMax H3 Turbo v4 step600 EMA pruned LoRA",
      expected: `loras/${H3_TURBO_V4_LORA_FILENAME}`,
      patterns: [/loras\/minimax_h3_turbo_v4_step600_ema_pruned_comfyui\.safetensors$/i],
      installGuide: {
        sourceLabel: "drbaph / MiniMax-H3-Turbo-Lora-ComfyUI",
        downloadUrl: `https://huggingface.co/drbaph/MiniMax-H3-Turbo-Lora-ComfyUI/resolve/main/${H3_TURBO_V4_LORA_FILENAME}?download=true`,
        targetSubdirectory: "loras",
        recommendedFilename: H3_TURBO_V4_LORA_FILENAME,
        notes: "社区 v4 step600 EMA pruned 转换。建议 8 步（可选 6–8 步），固定 Euler + Beta、video shift 12、audio shift 6；作者给出 audio shift 4–6。当前仅开放 H3 FL2VA pruned INT8 ConvRot 图生视频，不与其他 Turbo 变体叠加。"
      }
    }]
  }
}, {
  id: H3_ORBIT_360_LORA_ID,
  name: "MiniMax H3 360° Orbit",
  filename: H3_ORBIT_360_LORA_FILENAME,
  strength: 1,
  modelFamily: "minimax-h3",
  compatibleModelIds: [H3_FL2VA_MODEL_ID],
  compatibleInputModes: ["image"],
  purpose: "motion",
  promptPrefixes: [],
  catalogOrder: 102,
  variant: "fl2va",
  rules: {
    orderPriority: 20,
    settingConflicts: [],
    combinations: h3OrbitCombinationRules()
  },
  scan: {
    vram: "LoRA · frozen-time 360° orbit · rank 16 · 73 frames · 28 steps · strength 1.0",
    integrated: true,
    components: [{
      label: "MiniMax H3 360° Orbit FL2VA LoRA v1",
      expected: "loras/" + H3_ORBIT_360_LORA_FILENAME,
      patterns: [/loras\/minimax_h3_flf2v_lora_v1\.safetensors$/i],
      installGuide: {
        sourceLabel: "pablodawson / MiniMax-H3-360-Orbit-LoRA",
        downloadUrl: "https://huggingface.co/pablodawson/MiniMax-H3-360-Orbit-LoRA/resolve/" + H3_ORBIT_360_LORA_REVISION + "/" + H3_ORBIT_360_LORA_FILENAME + "?download=true",
        targetSubdirectory: "loras",
        recommendedFilename: H3_ORBIT_360_LORA_FILENAME,
        revision: H3_ORBIT_360_LORA_REVISION,
        license: "minimax-h3-community-license-agreement",
        notes: "模型卡针对 MiniMax H3 FL2VA pruned 基座训练与测试；同一张图片作为首帧和末帧，建议 768×768、73 帧、28 步、LoRA strength 1.0，不使用 CFG 或负面提示词。当前仅开放 H3 FL2VA 图生视频，不把它当作通用 360° 等距柱状或 R2V LoRA。"
      }
    }]
  }
}, {
  id: H3_CAMERA_MOTION_LORA_ID,
  name: "MiniMax H3 Camera Motion v1",
  filename: H3_CAMERA_MOTION_LORA_FILENAME,
  strength: 0.8,
  modelFamily: "minimax-h3",
  compatibleModelIds: [H3_FL2VA_MODEL_ID],
  compatibleInputModes: ["image"],
  purpose: "motion",
  promptPrefixes: ["camera motion"],
  catalogOrder: 99,
  variant: "fl2va",
  rules: {
    orderPriority: 20,
    settingConflicts: [],
    combinations: []
  },
  scan: {
    vram: "LoRA · camera motion · v1 · strength 0.8",
    integrated: true,
    components: [{
      label: "MiniMax H3 Camera Motion LoRA v1 3000",
      expected: `loras/${H3_CAMERA_MOTION_LORA_FILENAME}`,
      patterns: [/loras\/camera_motion_h3_lora_v1_3000_pruned\.safetensors$/i],
      installGuide: {
        sourceLabel: "Jojocodex / minimax-h3-Camera-Motion-lora",
        downloadUrl: `https://huggingface.co/Jojocodex/minimax-h3-Camera-Motion-lora/resolve/main/${H3_CAMERA_MOTION_LORA_FILENAME}?download=true`,
        targetSubdirectory: "loras",
        recommendedFilename: H3_CAMERA_MOTION_LORA_FILENAME,
        notes: "社区 Camera Motion v1 3000 权重。执行 Prompt 会自动加入触发词 camera motion；建议强度 0.8–1.0。当前仅开放 H3 FL2VA pruned INT8 ConvRot 图生视频。"
      }
    }]
  }
}, {
  id: H3_CINEMATIC_REALISM_LORA_ID,
  name: "MiniMax H3 Cinematic Realism V2",
  filename: H3_CINEMATIC_REALISM_LORA_FILENAME,
  strength: 0.85,
  modelFamily: "minimax-h3",
  compatibleModelIds: [H3_FL2VA_MODEL_ID],
  compatibleInputModes: ["image"],
  purpose: "style",
  promptPrefixes: [],
  catalogOrder: 101,
  variant: "fl2va",
  rules: {
    orderPriority: 30,
    settingConflicts: [],
    combinations: [{
      loraId: H3_TURBO_LORA_ID,
      severity: "warning",
      localeKey: "cinematicRealismTurbo"
    }, {
      loraId: H3_CAMERA_MOTION_LORA_ID,
      severity: "warning",
      localeKey: "cinematicRealismCameraMotion"
    }, {
      loraId: H3_BETTER_HUMAN_MOTION_LORA_ID,
      severity: "warning",
      localeKey: "cinematicRealismBetterMotion"
    }, {
      loraId: H3_REALISM_PEOPLE_LORA_ID,
      severity: "warning",
      localeKey: "cinematicRealismPeople"
    }]
  },
  scan: {
    vram: "LoRA · cinematic realism · V2 · strength 0.85",
    integrated: true,
    components: [{
      label: "MiniMax H3 Cinematic Realism LoRA V2",
      expected: `loras/${H3_CINEMATIC_REALISM_LORA_FILENAME}`,
      patterns: [/loras\/H3电影感V2\.0\.safetensors$/i],
      installGuide: {
        sourceLabel: "TuTu_1018 / Civitai",
        downloadUrl: "https://civitai.com/models/2890588?modelVersionId=3417955",
        targetSubdirectory: "loras",
        recommendedFilename: H3_CINEMATIC_REALISM_LORA_FILENAME,
        bytes: 155110296,
        sha256: "0fc33aeb08251b89f7113c55f8885fbf42ca9a68980da954bbc9972d1330b69f",
        notes: "作者推荐强度 0.85，V2 无触发词。打开版本页，登录 Civitai 后下载。"
      }
    }]
  }
}, {
  id: H3_FACE_SWAP_LORA_ID,
  name: "MiniMax H3 FaceSwap · Ref2VA v1",
  filename: H3_FACE_SWAP_LORA_FILENAME,
  strength: 1,
  modelFamily: "minimax-h3",
  compatibleModelIds: ["minimax_h3_ref2va"],
  compatibleInputModes: ["image"],
  purpose: "content",
  promptPrefixes: ["Faceswap"],
  catalogOrder: 101,
  rules: {
    orderPriority: 40,
    settingConflicts: [],
    combinations: [{ loraId: H3_REF2V_TURBO_LORA_ID, severity: "warning", localeKey: "faceswapTurbo" },
      { loraId: H3_REF2V_TURBO_8STEP_LORA_ID, severity: "warning", localeKey: "faceswapTurbo" },
      { loraId: H3_PDD_REF2VA_LORA_ID, severity: "warning", localeKey: "faceswapTurbo" }],
    referenceRequirements: { minImages: 1, minVideos: 1, maxVideos: 1 }
  },
  scan: {
    vram: "Ref2VA FaceSwap · 65.6 MB · strength 1.0 · trigger Faceswap",
    integrated: true,
    runtimeNodeTypes: ["LoraLoaderModelOnly", "MiniMaxH3ReferenceToVideo"],
    components: [{
      label: "UntMods H3 FaceSwap · Ref2VA v1",
      expected: `loras/${H3_FACE_SWAP_LORA_FILENAME}`,
      patterns: [/loras[\\/]SS_FaceSwap_MiniMax_H3_REF2VA\.safetensors$/i],
      installGuide: {
        sourceLabel: "UntMods / FaceSwap_MiniMaxH3_REF2VA",
        downloadUrl: `https://huggingface.co/UntMods/FaceSwap_MiniMaxH3_REF2VA/resolve/${H3_FACE_SWAP_LORA_REVISION}/${H3_FACE_SWAP_LORA_FILENAME}?download=true`,
        targetSubdirectory: "loras",
        recommendedFilename: H3_FACE_SWAP_LORA_FILENAME,
        revision: H3_FACE_SWAP_LORA_REVISION,
        bytes: 65623904,
        sha256: "1e032cf519cc143f434e67516d8ad0aacf4c6e146315b2dcc3b1c2800470326d",
        license: "Apache-2.0",
        notes: "H3 Ref2VA 视频换脸 LoRA；至少一张紧裁人脸参考图和恰好一段原视频，分别使用 Picture 1 / Video 1。默认强度 1.0，执行 Prompt 自动去重补入 Faceswap。先用短单镜头、24fps、原片比例和接近原片的时长做标准采样对照；不自动复制作者工作流中的 8-step Turbo 或采样器。仅当前 INT8 Ref2VA R2V，不适用于 FL2VA、INT4、视频续写或 Continuum。输出是重新生成的视频，音轨、口型、动作、衣服和背景不保证逐帧保真。"
      }
    }]
  }
}, {
  id: H3_BETTER_HUMAN_MOTION_LORA_ID,
  name: "MiniMax H3 Better Human Motion",
  filename: H3_BETTER_HUMAN_MOTION_LORA_FILENAME,
  strength: 0.4,
  modelFamily: "minimax-h3",
  compatibleModelIds: [H3_FL2VA_MODEL_ID],
  compatibleInputModes: ["image"],
  purpose: "motion",
  promptPrefixes: [],
  catalogOrder: 100,
  variant: "fl2va",
  rules: {
    orderPriority: 20,
    settingConflicts: [],
    combinations: [{
      loraId: H3_TURBO_LORA_ID,
      severity: "warning",
      localeKey: "betterHumanMotionTurbo"
    }, {
      loraId: H3_CAMERA_MOTION_LORA_ID,
      severity: "warning",
      localeKey: "betterHumanMotionCameraMotion"
    }, {
      loraId: H3_CINEMATIC_REALISM_LORA_ID,
      severity: "warning",
      localeKey: "betterHumanMotionCinematicRealism"
    }, {
      loraId: H3_REALISM_PEOPLE_LORA_ID,
      severity: "warning",
      localeKey: "betterHumanMotionPeople"
    }]
  },
  scan: {
    vram: "LoRA · better human motion · v1 step500 · strength 0.4",
    integrated: true,
    components: [{
      label: "MiniMax H3 Better Human Motion LoRA v1 step500",
      expected: `loras/${H3_BETTER_HUMAN_MOTION_LORA_FILENAME}`,
      patterns: [/loras\/better_motion_h3_lora_v1_500\.safetensors$/i],
      installGuide: {
        sourceLabel: "vpakarinen / better-human-motion-h3-lora",
        downloadUrl: `https://huggingface.co/vpakarinen/better-human-motion-h3-lora/resolve/${H3_BETTER_HUMAN_MOTION_LORA_REVISION}/${H3_BETTER_HUMAN_MOTION_LORA_FILENAME}?download=true`,
        targetSubdirectory: "loras",
        recommendedFilename: H3_BETTER_HUMAN_MOTION_LORA_FILENAME,
        revision: H3_BETTER_HUMAN_MOTION_LORA_REVISION,
        license: "Apache-2.0",
        notes: "Better Human Motion H3 LoRA；模型卡建议强度 0.4–0.8、15–30 步；应用默认 0.4，先用同 Seed 对照。当前仅开放 H3 FL2VA pruned INT8 ConvRot 图生视频。"
      }
    }]
  }
}, {
  id: H3_EQUI360_LORA_ID,
  name: "MiniMax H3 Equirectangular 360°",
  filename: H3_EQUI360_LORA_FILENAME,
  strength: 1,
  modelFamily: "minimax-h3",
  compatibleModelIds: [H3_FL2VA_MODEL_ID],
  compatibleInputModes: ["image"],
  purpose: "style",
  promptPrefixes: ["equirect360"],
  catalogOrder: 98,
  variant: "fl2va",
  rules: {
    orderPriority: 30,
    settingConflicts: [],
    combinations: []
  },
  scan: {
    vram: "LoRA · 360° 等距柱状 · reviewed v2 · step2500 · strength 1.0 · 131 MB",
    integrated: true,
    components: [{
      label: "MiniMax H3 Equirectangular 360° LoRA · reviewed v2 · step2500",
      expected: `loras/${H3_EQUI360_LORA_FILENAME}`,
      patterns: [/loras\/h3-equi360-reviewed-v2-step2500\.safetensors$/i],
      installGuide: {
        sourceLabel: "shamanic / minimax-h3-equi360-lora · reviewed v2",
        downloadUrl: `https://huggingface.co/shamanic/minimax-h3-equi360-lora/resolve/main/${H3_EQUI360_LORA_FILENAME}?download=true`,
        targetSubdirectory: "loras",
        recommendedFilename: H3_EQUI360_LORA_FILENAME,
        revision: H3_EQUI360_LORA_REVISION,
        license: "MiniMax Community License",
        notes: "Reviewed v2 · September 2026。该版本替代上游此前发布的 v1；执行 Prompt 会自动加入触发词 equirect360。推荐 H3 原生 T2VA、21:9、768p、强度 1.0；生成后需要把 21:9 输出拉伸为 2:1 并写入 equirectangular 球面元数据。8-step Turbo、I2V/Ref2VA 和视频续写未验证；模型卡提示接缝与镜头运动先验可能带来失真。"
      }
    }]
  }
}, {
  id: H3_VR180_SBS_LORA_ID,
  name: "MiniMax H3 VR180 SBS",
  filename: H3_VR180_SBS_LORA_FILENAME,
  strength: 1,
  modelFamily: "minimax-h3",
  compatibleModelIds: [H3_FL2VA_MODEL_ID],
  compatibleInputModes: ["image"],
  purpose: "style",
  promptPrefixes: ["vr180sbs"],
  catalogOrder: 97,
  variant: "fl2va",
  rules: {
    orderPriority: 30,
    settingConflicts: [],
    combinations: []
  },
  scan: {
    vram: "LoRA · VR180 SBS 立体 · v2 · strength 1.0 · 131 MB",
    integrated: true,
    components: [{
      label: "MiniMax H3 VR180 SBS LoRA · v2",
      expected: `loras/${H3_VR180_SBS_LORA_FILENAME}`,
      patterns: [/loras\/h3-vr180-sbs-lora-v2\.safetensors$/i],
      installGuide: {
        sourceLabel: "rehan-fal / minimax-h3-vr180-sbs-lora",
        downloadUrl: `https://huggingface.co/rehan-fal/minimax-h3-vr180-sbs-lora/resolve/${H3_VR180_SBS_LORA_REVISION}/${H3_VR180_SBS_LORA_FILENAME}?download=true`,
        targetSubdirectory: "loras",
        recommendedFilename: H3_VR180_SBS_LORA_FILENAME,
        revision: H3_VR180_SBS_LORA_REVISION,
        sha256: "c7f0b3bfa361cf54aabae1cc8d567b126145101f185934684ee2171bd2550969",
        license: "MiniMax Community License",
        notes: "VR180 立体 SBS LoRA；执行 Prompt 会自动加入触发词 vr180sbs，并要求固定的左右眼并排布局说明。推荐 H3 原生 T2VA、21:9、768p、强度 1.0；生成后需要把输出拉伸为 2:1 并写入立体球面元数据。不要改用 H3 8-step Turbo；I2V、快速横摇和左右眼一致性尚未在本应用中验证。"
      }
    }]
  }
}, {
  id: H3_TURBO_8STEP_V1_LORA_ID,
  name: "LightX2V Turbo 8-Step v1.2 · 768p",
  filename: H3_TURBO_8STEP_V1_LORA_FILENAME,
  strength: 1,
  modelFamily: "minimax-h3",
  compatibleModelIds: [H3_FL2VA_MODEL_ID],
  compatibleInputModes: ["image"],
  purpose: "performance",
  promptPrefixes: [],
  catalogOrder: 117,
  variant: "turbo",
  rules: {
    orderPriority: 10,
    settingConflicts: [],
    combinations: [],
    workflowRequirement: "h3-turbo-sampling"
  },
  scan: {
    vram: "LoRA · v1.2 · 8 steps · 768p · strength 1.0",
    integrated: true,
    components: [{
      label: "MiniMax H3 LightX2V Turbo 8-Step v1.2 768p LoRA",
      expected: `loras/${H3_TURBO_8STEP_V1_LORA_FILENAME}`,
      patterns: [/loras\/minimax_h3_fl2v_turbo_8step_v1\.2_768p_comfyui_bf16\.safetensors$/i],
      installGuide: {
        sourceLabel: "LightX2V / Minimax-h3-Turbo",
        downloadUrl: `https://huggingface.co/lightx2v/Minimax-h3-Turbo/resolve/${H3_LIGHTX2V_8STEP_REVISION}/${H3_TURBO_8STEP_V1_LORA_FILENAME}`,
        targetSubdirectory: "loras",
        recommendedFilename: H3_TURBO_8STEP_V1_LORA_FILENAME,
        revision: H3_LIGHTX2V_8STEP_REVISION,
        bytes: 2115772012,
        sha256: "2d8e2235c2f24c44507ab762f7b48e6f80dcd6cca3d304b9eb80212be2d93fd2",
        notes: "官方 FL2VA 八步 v1.2。应用使用 Euler / Simple、音画 shift 6/3、强度 1.0。旧任务保留原文件。"
      }
    }]
  }
}, {
  ...communityVideoLora({
    id: H3_REF2V_TURBO_8STEP_LORA_ID,
    name: "LightX2V Ref2V Turbo 8-Step v1.1 · 768p",
    filename: H3_REF2V_TURBO_8STEP_LORA_FILENAME,
    strength: 1,
    catalogOrder: 116,
    purpose: "performance",
    compatibleModelIds: ["minimax_h3_ref2va"],
    sourceLabel: "LightX2V / Minimax-h3-Turbo",
    downloadUrl: `https://huggingface.co/lightx2v/Minimax-h3-Turbo/resolve/${H3_LIGHTX2V_REVISION}/${H3_REF2V_TURBO_8STEP_LORA_FILENAME}`,
    bytes: 1956193000,
    sha256: "e56863a7524e0300729cbb7b64cc8b548d90698c1abbf7d83898b0122fbe1e81",
    notes: "Ref2VA 八步选项。应用使用 Euler / Simple、音画 shift 6/3、强度 1.0。"
  }),
  variant: "turbo",
  rules: { orderPriority: 10, settingConflicts: [], combinations: [], workflowRequirement: "h3-turbo-sampling" }
}, {
  id: H3_REF2V_TURBO_LORA_ID,
  name: "LightX2V Ref2V Turbo 4-Step v1.0 · 768p",
  filename: H3_REF2V_TURBO_LORA_FILENAME,
  strength: 1,
  modelFamily: "minimax-h3",
  compatibleModelIds: ["minimax_h3_ref2va", "minimax_h3_ref2va_int4"],
  compatibleInputModes: ["image"],
  purpose: "performance",
  promptPrefixes: [],
  catalogOrder: 115,
  variant: "turbo",
  rules: {
    orderPriority: 10,
    settingConflicts: [],
    combinations: [],
    workflowRequirement: "h3-turbo-sampling"
  },
  scan: {
    vram: "LoRA · Ref2VA · v1.0 · 4 steps · 768p · strength 1.0",
    integrated: true,
    components: [{
      label: "MiniMax H3 Ref2V Turbo 4-Step v1.0 768p LoRA",
      expected: `loras/${H3_REF2V_TURBO_LORA_FILENAME}`,
      patterns: [/loras\/minimax_h3_ref2v_turbo_4step_v1\.0_768p_comfyui_bf16\.safetensors$/i],
      installGuide: {
        sourceLabel: "LightX2V / Minimax-h3-Turbo",
        downloadUrl: `https://huggingface.co/lightx2v/Minimax-h3-Turbo/resolve/${H3_LIGHTX2V_REVISION}/${H3_REF2V_TURBO_LORA_FILENAME}`,
        targetSubdirectory: "loras",
        recommendedFilename: H3_REF2V_TURBO_LORA_FILENAME,
        notes: "官方 Ref2VA v1.0 四步 768p，Euler + Simple、video/audio shift 12/3、强度 1.0；不要套用 FL2V 的 shift 6。文件 1,956,193,000 bytes，SHA-256 b4da466e43588004097dfbcde245ccc439c34a26bc997cb76a0b53a1d549ea0d。仅用于 R2V；上游有参考保真/语音退化反馈，需独立质量验证。"
      }
    }]
  }
}, {
  id: H3_AFTER_MIDNIGHT_LORA_ID,
  name: "AfterMidnight NSFW · Ref2VA v1.2",
  filename: H3_AFTER_MIDNIGHT_LORA_FILENAME,
  strength: 1,
  modelFamily: "minimax-h3",
  compatibleModelIds: ["minimax_h3_ref2va"],
  compatibleInputModes: ["image"],
  purpose: "content",
  promptPrefixes: [],
  catalogOrder: 97,
  rules: {
    orderPriority: 50,
    settingConflicts: [],
    combinations: []
  },
  scan: {
    vram: "Ref2VA NSFW · rank 64 · v1.2 · strength 1.0",
    integrated: true,
    components: [{
      label: "AfterMidnight MiniMax H3 Ref2VA NSFW LoRA v1.2",
      expected: `loras/${H3_AFTER_MIDNIGHT_LORA_FILENAME}`,
      patterns: [/loras\/AfterMidnight_ref2va_h3_sexytime_rank64-v1\.2\.safetensors$/i],
      installGuide: {
        sourceLabel: "SexGod1979 / AfterMidnight-MiniMax-H3-NSFW",
        downloadUrl: `https://huggingface.co/SexGod1979/AfterMidnight-MiniMax-H3-NSFW/resolve/main/${H3_AFTER_MIDNIGHT_LORA_FILENAME}?download=true`,
        targetSubdirectory: "loras",
        recommendedFilename: H3_AFTER_MIDNIGHT_LORA_FILENAME,
        notes: "当前确认的 Ref2VA NSFW v1.2 权重；建议强度 1.0，并使用 Euler + Beta。仅适用于 R2V，多参考图工作流不能直接移植到 FL2VA。"
      }
    }]
  }
}, {
  id: H3_HMNSFW_V3_LORA_ID,
  name: "HMNSFW Extreme Realism v3",
  filename: H3_HMNSFW_V3_FILENAME,
  strength: 0.8,
  modelFamily: "minimax-h3",
  compatibleModelIds: [H3_FL2VA_MODEL_ID, "minimax_h3_ref2va"],
  compatibleInputModes: ["image"],
  purpose: "content",
  promptPrefixes: [],
  catalogOrder: 98,
  rules: {
    orderPriority: 50,
    settingConflicts: [],
    combinations: []
  },
  scan: {
    vram: "FL2VA / Ref2VA · NSFW · v3 · strength 0.8",
    integrated: true,
    runtimeNodeTypes: ["LoraLoaderModelOnly"],
    components: [{
      label: "HMNSFW Extreme Realism v3",
      expected: `loras/${H3_HMNSFW_V3_FILENAME}`,
      patterns: [/loras\/HMNSFW-Extreme-Realism\.safetensors$/i],
      installGuide: {
        sourceLabel: "Sentinel7 / h3 · 2834417/3446189",
        downloadUrl: `https://huggingface.co/Sentinel7/h3/resolve/${H3_HMNSFW_V3_REVISION}/2834417/3446189/${H3_HMNSFW_V3_FILENAME}?download=true`,
        targetSubdirectory: "loras",
        recommendedFilename: H3_HMNSFW_V3_FILENAME,
        revision: H3_HMNSFW_V3_REVISION,
        bytes: 620977128,
        sha256: "55aa39239ea4b408dee601cb0fa49157ec13fe2a54eccbb2fb725b124e43c1b5",
        notes: "默认强度 0.8，无触发词。上游建议先用标准采样：Euler、18 步、视频 shift 12，scheduler 可用 Simple、Beta 或 Normal。"
      }
    }]
  }
}, {
  id: H3_FACIAL_REALISM_CLOSEUP_LORA_ID,
  name: "MiniMax H3 Facial Realism CloseUp",
  filename: H3_FACIAL_REALISM_CLOSEUP_LORA_FILENAME,
  strength: 0.8,
  modelFamily: "minimax-h3",
  compatibleModelIds: [H3_FL2VA_MODEL_ID],
  compatibleInputModes: ["image"],
  purpose: "quality",
  promptPrefixes: ["Facial Realism"],
  catalogOrder: 96,
  variant: "fl2va",
  rules: {
    orderPriority: 40,
    settingConflicts: [],
    combinations: [{
      loraId: H3_TURBO_LORA_ID,
      severity: "warning",
      localeKey: "facialRealismTurbo"
    }, {
      loraId: H3_REALISM_PEOPLE_LORA_ID,
      severity: "warning",
      localeKey: "facialRealismPeople"
    }]
  },
  scan: {
    vram: "LoRA · rank 16 · 2000 steps · strength 0.8 · trigger Facial Realism",
    integrated: true,
    components: [{
      label: "MiniMax H3 Facial Realism CloseUp LoRA",
      expected: `loras/${H3_FACIAL_REALISM_CLOSEUP_LORA_FILENAME}`,
      patterns: [/loras\/minimax-h3-facial-realism-closeup-cp2000\.safetensors$/i],
      installGuide: {
        sourceLabel: "prithivMLmods / MiniMax-H3-Facial-Realism-CloseUp",
        downloadUrl: `https://huggingface.co/prithivMLmods/MiniMax-H3-Facial-Realism-CloseUp/resolve/main/${H3_FACIAL_REALISM_CLOSEUP_LORA_FILENAME}?download=true`,
        targetSubdirectory: "loras",
        recommendedFilename: H3_FACIAL_REALISM_CLOSEUP_LORA_FILENAME,
        notes: "实验性人脸写实特写 LoRA；触发词 Facial Realism。作者推荐 checkpoint 1800/2000，当前仓库提供 cp2000；未提供固定强度，应用默认 0.8，建议先做同 Seed 对照。"
      }
    }]
  }
}, {
  id: H3_REALISM_PEOPLE_LORA_ID,
  name: "MiniMax H3 Realism People",
  filename: H3_REALISM_PEOPLE_LORA_FILENAME,
  strength: 0.85,
  modelFamily: "minimax-h3",
  compatibleModelIds: [H3_FL2VA_MODEL_ID, "minimax_h3_ref2va"],
  compatibleInputModes: ["image"],
  purpose: "quality",
  promptPrefixes: ["r34l1sm"],
  catalogOrder: 95,
  rules: {
    orderPriority: 40,
    settingConflicts: [],
    combinations: [{
      loraId: H3_TURBO_LORA_ID,
      severity: "warning",
      localeKey: "realismTurbo"
    }, {
      loraId: H3_AFTER_MIDNIGHT_LORA_ID,
      severity: "warning",
      localeKey: "realismAfterMidnight"
    }, {
      loraId: H3_CAMERA_MOTION_LORA_ID,
      severity: "warning",
      localeKey: "realismCameraMotion"
    }]
  },
  scan: {
    vram: "rank 32 · strength 0.85 · trigger r34l1sm",
    integrated: true,
    components: [{
      label: "MiniMax H3 Realism People LoRA",
      expected: `loras/${H3_REALISM_PEOPLE_LORA_FILENAME}`,
      patterns: [/loras\/h3-realism-people-t2v-i2v-r2v\.safetensors$/i],
      installGuide: {
        sourceLabel: "fal / MiniMax-H3-Realism-People-LoRA",
        downloadUrl: `https://huggingface.co/fal/MiniMax-H3-Realism-People-LoRA/resolve/main/${H3_REALISM_PEOPLE_LORA_FILENAME}?download=true`,
        targetSubdirectory: "loras",
        recommendedFilename: H3_REALISM_PEOPLE_LORA_FILENAME,
        notes: "MiniMax H3 人物写实 LoRA。执行 Prompt 会自动加入触发词 r34l1sm；应用默认强度 0.85，作者 intended strength 为 1.0。"
      }
    }]
  }
}];

export const IMAGE_LORA_DEFINITIONS: readonly CatalogImageLoraDefinition[] = [{
  id: QWEN_IMAGE_21_BFS_HEAD_LORA_ID,
  name: "Qwen Image 2.1 · BFS Head V1.1",
  filename: QWEN_IMAGE_21_BFS_HEAD_LORA_FILENAME,
  strength: 1,
  modelFamily: "qwen-image",
  compatibleModelIds: [
    "qwen-image-2-1",
    "qwen-image-2-1-uncensored-gguf",
    "qwen-image-2-1-uncensored-gguf-q6"
  ],
  compatibleInputModes: ["image"],
  promptPrefixes: ["head_swap:"],
  defaultPrompt: QWEN_IMAGE_21_BFS_HEAD_PROMPT,
  catalogOrder: 152,
  requiredPictureCount: 2,
  pictureRoles: ["目标底图（保留身体、姿态、构图和背景）", "参考人脸/头部（含头发）"],
  scan: {
    managedBy: "comfyui",
    vram: "LoRA · BFS Head V1.1 · 约 260 MB · strength 1.0 · 两图整头替换",
    integrated: true,
    runtimeNodeTypes: ["LoraLoaderModelOnly"],
    components: [{
      label: "BFS Head V1.1 · Qwen Image 2.1",
      expected: `loras/${QWEN_IMAGE_21_BFS_HEAD_LORA_FILENAME}`,
      patterns: [/loras[\\/]bfs_head_v1\.1_qwen_2\.1\.safetensors$/i],
      installGuide: {
        sourceLabel: "Alissonerdx / BFS-Best-Face-Swap · Qwen Image 2.1",
        downloadUrl: `https://huggingface.co/Alissonerdx/BFS-Best-Face-Swap/resolve/${QWEN_IMAGE_21_BFS_HEAD_LORA_REVISION}/${QWEN_IMAGE_21_BFS_HEAD_LORA_FILENAME}?download=true`,
        targetSubdirectory: "loras",
        recommendedFilename: QWEN_IMAGE_21_BFS_HEAD_LORA_FILENAME,
        revision: QWEN_IMAGE_21_BFS_HEAD_LORA_REVISION,
        bytes: 260096144,
        sha256: "d1d748d5601077f3b6d05766f6823510e901970d916afa404a97e85dc92fa88e",
        license: "MIT",
        notes: "作者推荐的 Qwen Image 2.1 整头替换版本（含头发），并非仅五官替换。Picture 1 放目标底图，Picture 2 放参考头部；默认强度 1.0。添加时为空 Prompt 填入作者指令，已有文本保留；执行时补齐 head_swap: 触发词。V1.1 旨在减轻皮肤平滑，实际身份、表情和背景保真需逐图检查。不要使用旧 Qwen Edit 2509/2511 或 Klein 的同名系列权重；不叠加 Pruna 加速或其他图片 LoRA。"
      }
    }]
  }
}, {
  id: QWEN_IMAGE_21_ANYANGLE_LORA_ID,
  name: "Qwen Image 2.1 · AnyAngle",
  filename: QWEN_IMAGE_21_ANYANGLE_LORA_FILENAME,
  strength: 1,
  modelFamily: "qwen-image",
  compatibleModelIds: [
    "qwen-image-2-1",
    "qwen-image-2-1-uncensored-gguf",
    "qwen-image-2-1-uncensored-gguf-q6"
  ],
  compatibleInputModes: ["image"],
  catalogOrder: 150,
  requiredPictureCount: 2,
  pictureRoles: ["目标视角粗渲染", "原图"],
  scan: {
    managedBy: "comfyui",
    vram: "LoRA · rank 24 · BF16 · 约 120 MB · strength 1.0",
    integrated: true,
    runtimeNodeTypes: ["LoraLoaderModelOnly"],
    components: [{
      label: "Qwen Image 2.1 AnyAngle LoRA",
      expected: `loras/${QWEN_IMAGE_21_ANYANGLE_LORA_FILENAME}`,
      patterns: [/loras[\\/]QI2\.1_AnyAngle\.safetensors$/i],
      installGuide: {
        sourceLabel: "lilylilith / QI_2.1_AnyAngle",
        downloadUrl: `https://huggingface.co/lilylilith/QI_2.1_AnyAngle/resolve/main/${QWEN_IMAGE_21_ANYANGLE_LORA_FILENAME}?download=true`,
        targetSubdirectory: "loras",
        recommendedFilename: QWEN_IMAGE_21_ANYANGLE_LORA_FILENAME,
        license: "Apache-2.0",
        notes: "官方工作流使用 LoraLoaderModelOnly，强度固定 1.0；Picture 1 放目标视角的粗 3D/高斯渲染，Picture 2 放原图，Prompt 使用：Change the camera angle from <image2> to <image1>。"
      }
    }]
  }
}, {
  id: QWEN_IMAGE_21_FIX_LORA_ID,
  name: "Qwen Image 2.1 · Fix",
  filename: QWEN_IMAGE_21_FIX_LORA_FILENAME,
  strength: 1,
  modelFamily: "qwen-image",
  compatibleModelIds: [
    "qwen-image-2-1",
    "qwen-image-2-1-uncensored-gguf",
    "qwen-image-2-1-uncensored-gguf-q6"
  ],
  compatibleInputModes: ["image"],
  workflowProfile: "qwen-image-2-1-fix",
  catalogOrder: 151,
  scan: {
    managedBy: "comfyui",
    vram: "LoRA/DoRA · 约 112 MB · 质量修复 · strength 1.0",
    integrated: true,
    runtimeNodeTypes: ["LoraLoaderModelOnly", "APG", "FreSca"],
    components: [{
      label: "Qwen Image 2.1 Fix LoRA/DoRA",
      expected: "loras/" + QWEN_IMAGE_21_FIX_LORA_FILENAME,
      patterns: [/loras[\\/]qwen-image-2\.1-fix-1\.0-comfy\.safetensors$/i],
      installGuide: {
        sourceLabel: "e-n-v-y / Qwen-Image-2.1-Fix",
        downloadUrl: "https://huggingface.co/e-n-v-y/Qwen-Image-2.1-Fix/resolve/main/qwen-image-2.1-fix-1.0-comfy.safetensors?download=true",
        targetSubdirectory: "loras",
        recommendedFilename: QWEN_IMAGE_21_FIX_LORA_FILENAME,
        bytes: QWEN_IMAGE_21_FIX_LORA_BYTES,
        sha256: QWEN_IMAGE_21_FIX_LORA_SHA256,
        notes: "社区 Qwen Image 2.1 Fix 适配器；当前文件是作者提供的 ComfyUI 专用权重。需要与 APG、FreSca 核心节点和固定的 20 步 / CFG 3 / seeds_2 + sgm_uniform 参数一起使用；应用不会把它当作新的基础模型。"
      }
    }]
  }
}, {
  id: QWEN_IMAGE_21_LIGHTING_BLEND_LORA_ID,
  name: "Qwen Image 2.1 · Lighting Blend",
  filename: QWEN_IMAGE_21_LIGHTING_BLEND_LORA_FILENAME,
  strength: 1,
  modelFamily: "qwen-image",
  compatibleModelIds: [
    "qwen-image-2-1",
    "qwen-image-2-1-uncensored-gguf",
    "qwen-image-2-1-uncensored-gguf-q6"
  ],
  compatibleInputModes: ["image"],
  promptPrefixes: ["pengyu"],
  catalogOrder: 149,
  scan: {
    managedBy: "comfyui",
    vram: "LoRA · 约 160 MiB · 光影融合 · trigger pengyu",
    integrated: true,
    runtimeNodeTypes: ["LoraLoaderModelOnly"],
    components: [{
      label: "Qwen Image 2.1 Lighting Blend LoRA",
      expected: "loras/" + QWEN_IMAGE_21_LIGHTING_BLEND_LORA_FILENAME,
      patterns: [/loras[\\/]Qwenimag21_c2-st2000\.safetensors$/i],
      installGuide: {
        sourceLabel: "RunningHubAI / rh-qwen-image-2.1-lora-2104918997757157378",
        downloadUrl: "https://huggingface.co/RunningHubAI/rh-qwen-image-2.1-lora-2104918997757157378/resolve/main/Qwenimag21_c2-st2000.safetensors?download=true",
        targetSubdirectory: "loras",
        recommendedFilename: QWEN_IMAGE_21_LIGHTING_BLEND_LORA_FILENAME,
        notes: "RunningHub 模型卡标注为 Qwen Image 2.1 光影溶图 LoRA；执行 Prompt 会把触发词 pengyu 放在最前。适合描述产品或物体的统一光照、反射高光、前后景空间关系、自然接触阴影和与背景的无缝融合。模型卡未声明固定强度或独立许可证，应用默认 strength 1.0。"
      }
    }]
  }
}];
