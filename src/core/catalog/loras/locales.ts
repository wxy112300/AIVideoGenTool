import type { UiLocale } from "../../../types.js";
import { zhTWLoraLocales } from "./locale.zh-TW.js";

export interface CatalogLoraGuideLocale {
  summary: string;
  recommendedStrength: string;
  effects: string;
  stacking: string;
  compatibility: string;
  source: string;
}

export interface CatalogLoraLocale {
  guide: CatalogLoraGuideLocale;
  rules: Record<string, string>;
}

const zhCN: Record<string, CatalogLoraLocale> = {
  "minimax-h3-hmnsfw-extreme-realism-v3": {
    guide: {
      summary: "MiniMax H3 的 HMNSFW v3 内容 LoRA。",
      recommendedStrength: "默认强度 0.8。上游建议 Euler、18 步、视频 shift 12，scheduler 可选 Simple、Beta 或 Normal。",
      effects: "用于成人内容的写实音视频生成，无触发词。",
      stacking: "建议先用标准采样单独对照。上游报告可叠加 Turbo，本应用当前 Turbo 配方的组合效果待实测。",
      compatibility: "适用于普通 H3 FL2VA INT8 和 Ref2VA INT8（R2V），共用同一份权重。",
      source: "Sentinel7 / h3 · 2834417/3446189"
    },
    rules: {}
  },
  "minimax-h3-faceswap-ref2va-v1": {
    guide: {
      summary: "UntMods 的 H3 Ref2VA 视频换脸 LoRA；从参考脸迁移身份到原视频人物，执行时自动去重补入 Faceswap。",
      recommendedStrength: "作者建议 1.0；先用标准采样做基准。Picture 1 放紧裁人脸，Video 1 放原片，Prompt 明确要替换的人物。",
      effects: "适合原视频 + 参考脸的身份替换；属于重新生成，动作、表情、口型、衣服、音轨和背景都需逐项检查，不保证逐帧或像素一致。",
      stacking: "先单独使用，不自动启用作者示例中的 8-step Turbo；现有 Ref2V Turbo/PDD 叠加仅作独立对照，不能据此宣称质量或速度。",
      compatibility: "仅普通 H3 Ref2VA INT8 R2V：至少一张有效人脸图、恰好一段有效原视频。使用短单镜头、24fps、原片比例和接近原片的时长；FL2VA、INT4、续写和 Continuum 不开放。无需为此安装 CRT-Nodes。",
      source: "UntMods / FaceSwap_MiniMaxH3_REF2VA · Apache-2.0（基座另遵守 MiniMax 许可）"
    },
    rules: {
      referenceInputs: "H3 FaceSwap 需要至少一张参考人脸图片（Picture 1）和恰好一段原视频（Video 1）；请补齐并移除多余视频。",
      faceswapTurbo: "FaceSwap 与低步数加速的组合尚未实测；作者示例的 8-step Turbo 不等于当前 Ref2V 4-step/PDD，请先保留标准采样的独立对照。"
    }
  },
  "qwen-image-2-1-bfs-head-v1-1": {
    guide: {
      summary: "BFS Head V1.1 是作者推荐的 Qwen Image 2.1 换脸/整头 LoRA，包含头发替换，并非仅替换五官。",
      recommendedStrength: "默认 1.0；先沿用普通 Qwen 2.1 采样参数做同 Seed 对照。添加时给空 Prompt 填入作者指令，已有文本保留；执行时补齐 head_swap: 触发词。",
      effects: "Picture 1 提供目标身体、姿态、表情和背景，Picture 2 提供参考身份及头发。作者称 V1.1 减轻皮肤平滑；小脸、遮挡、大角度及背景保真需逐图检查。",
      stacking: "一次只使用一个图片 LoRA；不要与 AnyAngle、Fix、Lighting Blend 或 Pruna 加速叠加。",
      compatibility: "恰好两张 Picture，不能反序；Paint 批注会占额外输入，请先清除。用于普通 Qwen Image 2.1 官方/Q8_0/Q6_K 路径，独立 Turbo 不开放；不使用旧 Qwen Edit 或 Klein 权重。GGUF 与实际质量仍需分别验证。",
      source: "Alissonerdx / BFS-Best-Face-Swap · bfs_head_v1.1_qwen_2.1.safetensors · MIT"
    },
    rules: {}
  },
  "h3-pdd-fl2va-8step": {
    guide: {
      summary: "ComfyUI 0.35 原生 PDD Acc FL2VA 8 步 LoRA；通过输出 head bank 在每个 sigma 区间使用对应 head，不依赖 H3-Optimizations。",
      recommendedStrength: "固定 1.0；应用会固定 8 步、Euler、Simple、video shift 12、audio shift 3 和 CFG 1.0。",
      effects: "把 FL2VA 采样预算压缩到 8 步，同时保留 PDD head bank 对不同 sigma 区间的适配；先与标准 20 步 Base 做同 Seed 对照。",
      stacking: "这是独立的性能路径，只与 pruned INT8 ConvRot FL2VA 基座配套；不要与任何 Turbo LoRA 叠加，也不要把非 pruned 文件混到当前条目。",
      compatibility: "仅 MiniMax H3 FL2VA pruned INT8 ConvRot 图生视频；需要 ComfyUI 0.35 原生 PDD 支持和普通 LoraLoaderModelOnly，Ref2VA、INT4、Q3 与视频续写不开放。",
      source: "Kijai / MiniMax-H3-experimental · pinned ComfyUI PDD conversion"
    },
    rules: {
      incompatible: "{name} 不兼容当前基础模型或输入模式。",
      pddTurbo: "PDD Acc 与 Turbo LoRA 不能同时使用；请保留独立的 8 步 PDD 对照。",
      orderSuggestion: "建议将 {current} 放在 {previous} 前面；PDD 是独立性能路径，先单独验证，再考虑与内容 LoRA 组合。"
    }
  },
  "h3-pdd-ref2va-8step": {
    guide: {
      summary: "ComfyUI 0.35 原生 PDD Acc Ref2VA 8 步 LoRA；通过输出 head bank 支持多参考图 R2V 的分段采样。",
      recommendedStrength: "固定 1.0；应用会固定 8 步、Euler、Simple、video shift 12、audio shift 3 和 CFG 1.0。",
      effects: "把 Ref2VA 多参考图采样预算压缩到 8 步；参考图一致性、运动和音频需要与标准 R2V 同 Seed 对照。",
      stacking: "这是独立的 R2V 性能路径，只与 pruned INT8 ConvRot Ref2VA 基座配套；不要与任何 Turbo LoRA 叠加，也不要用于 FL2VA 或视频续写。",
      compatibility: "仅 MiniMax H3 Ref2VA pruned INT8 ConvRot 多参考图生成；需要 ComfyUI 0.35 原生 PDD 支持、普通 LoraLoaderModelOnly 和 MiniMaxH3ReferenceToVideo。",
      source: "Kijai / MiniMax-H3-experimental · pinned ComfyUI PDD conversion"
    },
    rules: {
      incompatible: "{name} 不兼容当前基础模型或输入模式。",
      pddTurbo: "PDD Acc 与 Turbo LoRA 不能同时使用；请保留独立的 8 步 PDD R2V 对照。",
      orderSuggestion: "建议将 {current} 放在 {previous} 前面；PDD 是独立性能路径，先单独验证，再考虑与 R2V 内容 LoRA 组合。"
    }
  },
  "minimax-h3-turbo-sla-4step": {
    guide: {
      summary: "官方 MiniMax H3 Turbo-SLA 4 步 768p 稀疏注意力 LoRA；需要配合 H3 SLA Attention 节点。",
      recommendedStrength: "固定 1.0；创建页会自动切换 4 步、Euler + Beta、video shift 6 和 audio shift 3。",
      effects: "通过约 85% 块稀疏注意力减少注意力计算，目标是降低 4 步 Turbo 的采样时间；未启用 SLA 节点时不会获得稀疏加速。",
      stacking: "性能 LoRA 放在人物、质量或内容 LoRA 前面；Turbo-SLA 与其他 Turbo 变体互斥，不能单独叠加 SLA 节点或 LoRA。",
      compatibility: "仅当前已接入的 MiniMax H3 FL2VA 图生视频 768p 路径；需要设置 → 节点与依赖中的 H3 SLA Attention 节点。",
      source: "LightX2V / Minimax-h3-Turbo-SLA · ComfyUI BF16 conversion"
    },
    rules: {
      incompatible: "{name} 不兼容当前基础模型或输入模式。",
      turboVariant: "Turbo-SLA 与其他 Turbo 变体不可同时使用；请保留单独对照。",
      slaNodeMissing: "Turbo-SLA 需要 H3 SLA Attention 节点；请先在设置 → 节点与依赖中安装。",
      slaNodeRestart: "H3 SLA Attention 已安装但尚未被当前 ComfyUI 加载；请重启 ComfyUI 后重新扫描。",
      turboSpectrum: "Turbo-SLA 技术上可与 Spectrum 共存，但请先保留关闭 Spectrum 的同 Seed 基准。",
      orderSuggestion: "建议将 {current} 放在 {previous} 前面；性能 LoRA 通常先加载。"
    }
  },
  "minimax-h3-lightx2v-turbo-4step-768p-v1.2": {
    guide: {
      summary: "官方 FL2VA v1.3 四步 768p，Euler + Simple，video/audio shift 6/3。",
      recommendedStrength: "默认 1.0；官方 FL2VA v1.3 四步 768p，Euler + Simple，video/audio shift 6/3。",
      effects: "少步数生成；运动、参考保真与音频需和基础模型对照。",
      stacking: "不要叠加其他 Turbo；内容 LoRA 与稀疏 attention 有上游退化反馈，组合需独立验证。",
      compatibility: "仅 MiniMax H3 FL2VA 图生视频；不适用于 Ref2VA 或视频续写。",
      source: "LightX2V / Minimax-h3-Turbo · FL2VA v1.3 4-step 768p"
    },
    rules: {
      incompatible: "{name} 不兼容当前基础模型或输入模式。",
      turboSpectrum: "Spectrum 需同 Seed 独立对照；质量退化时先关闭。",
      orderSuggestion: "建议将 {current} 放在 {previous} 前面；性能 LoRA 通常先加载。"
    }
  },
  "minimax-h3-camera-motion-v1": {
    guide: {
      summary: "社区 MiniMax H3 Camera Motion 运镜 LoRA，增强推近、拉远、环绕、跟拍和航拍等镜头运动。",
      recommendedStrength: "默认 0.8；作者建议 0.8–1.0，超过 1.2 可能不稳定。与 Realism People 组合时先保持 0.8。",
      effects: "通过 camera motion 触发词增强镜头运动控制；需要电影感镜头时，可保留光学景深、镜头衰减和克制的手持微抖等摄影语言。",
      stacking: "可与 Realism People 组成可选双 LoRA：Camera Motion 0.80 + Realism People 0.85；先做同 Prompt/Seed 对照，再加入其他 LoRA。",
      compatibility: "仅当前已验证的 MiniMax H3 FL2VA INT8 pruned ConvRot 图生视频；暂不开放 INT4、Q3、R2V 或视频续写。",
      source: "Jojocodex / minimax-h3-Camera-Motion-lora v1 3000"
    },
    rules: {
      incompatible: "{name} 不兼容当前基础模型或输入模式。",
      orderSuggestion: "建议将 {current} 放在 {previous} 前面；运镜 LoRA 建议先单独验证，再与性能或人物 LoRA 组合。"
    }
  },
  "minimax-h3-360-orbit": {
    guide: {
      summary: "MiniMax H3 360° Orbit FL2VA 运镜 LoRA，让静止场景中的相机绕主体连续旋转 360° 并回到起始视角；首尾帧应使用同一张图片。",
      recommendedStrength: "固定 1.0；模型卡基准为 768×768、73 帧、28 步，不使用 CFG 或负面提示词。",
      effects: "只让相机移动，保持人物和物体的世界位置、姿态与形状稳定，利用视差呈现完整环绕并回到起始帧。",
      stacking: "建议单独使用并保留同 Prompt/Seed 的无 LoRA 对照；不要先与 Turbo、Camera Motion 或 360/VR180 空间布局 LoRA 叠加。",
      compatibility: "仅 MiniMax H3 FL2VA pruned INT8 ConvRot 图生视频；模型卡训练集是 768 方形、73 帧的人体 Gaussian splat 场景，其他主体、比例和时长尚未验证。",
      source: "pablodawson / MiniMax-H3-360-Orbit-LoRA · 5ddbc2d"
    },
    rules: {
      incompatible: "{name} 不兼容当前基础模型或输入模式。",
      orbitTurbo: "模型卡建议 28 步；当前应用的 H3 FL2VA 策略使用受支持的 20/16/12 步档。与 Turbo 叠加尚未验证，建议先分别做同 Seed 对照。",
      orbitCameraMotion: "360° Orbit 与 Camera Motion 都会改变镜头轨迹；组合尚未验证，先单独确认完整回环和主体稳定性。",
      orbitSpatialLayout: "360° Orbit 与 Equirectangular/VR180 空间布局 LoRA 的几何先验不同；请先分别生成，避免同时叠加。",
      orderSuggestion: "建议将 {current} 放在 {previous} 前面；先加载性能 LoRA，再加载运镜或空间布局适配器。"
    }
  },
  "minimax-h3-cinematic-realism": {
    guide: {
      summary: "Cinematic Realism V2 强化电影光影和肤质。V2 无触发词。",
      recommendedStrength: "默认 0.85，与发布者建议一致。",
      effects: "改善景深、肢体稳定性和连续运镜。",
      stacking: "建议先单独使用并保留无 LoRA 同 Seed 基线；可与 Better Human Motion、Camera Motion 或 Realism People 试验叠加，但未完成真实 smoke，出现变形、过度调色或运动不稳时先降低强度。",
      compatibility: "沿用 FL2VA 视频工作流，包括对应量化和衍生模型。",
      source: "TuTu_1018 / Civitai · V2"
    },
    rules: {
      incompatible: "{name} 不兼容当前基础模型或输入模式。",
      cinematicRealismTurbo: "Cinematic Realism 可与 Turbo 叠加，但低步数路径尚未验证；建议 Turbo 在前，并用标准步数做同 Seed 对照。",
      cinematicRealismCameraMotion: "Cinematic Realism + Camera Motion 可作为风格/运镜组合，但尚未完成真实 smoke；先用 0.50 + 0.80 对照，出现过度调色或运镜不稳时降低强度。",
      cinematicRealismBetterMotion: "Cinematic Realism + Better Human Motion 可作为风格/人体动作组合，但尚未完成真实 smoke；先用 0.50 + 0.40 同 Seed 对照，出现 warping 时优先降低 Cinema。",
      cinematicRealismPeople: "Cinematic Realism + Realism People 都会改变画面质感；组合尚未充分验证，先保留无 LoRA 基线并分别降低强度检查肤色、对比度和细节。",
      orderSuggestion: "建议将 {current} 放在 {previous} 前面；性能 LoRA 通常先加载，动作 LoRA 其次，风格和人物质量 LoRA 后加载。"
    }
  },
  "minimax-h3-better-human-motion": {
    guide: {
      summary: "Better Human Motion H3 人体动作 LoRA，增强更自然、更连贯的身体运动和动作节奏；不注入额外触发词。",
      recommendedStrength: "应用默认 0.4；模型卡建议 0.4–0.8，先从 0.4–0.5 起步，并用 15–30 步做同 Seed 对照。",
      effects: "改善人体动作的自然度、连续性和重量转移；强度过高可能放大身体变形、手部瑕疵或动作过冲。",
      stacking: "建议先单独使用并保留无 LoRA 同 Seed 基线；可与 Camera Motion、Cinematic Realism 或 Realism People 试验叠加，优先保持 Better Human Motion 在前。",
      compatibility: "模型卡标注 H3 T2V/I2V；当前应用仅开放给已验证的 MiniMax H3 FL2VA INT8 pruned ConvRot 图生视频，R2V、Ref2VA、INT4、Q3 和视频续写暂未验证。",
      source: "vpakarinen / better-human-motion-h3-lora · 11229b6 · Apache-2.0"
    },
    rules: {
      incompatible: "{name} 不兼容当前基础模型或输入模式。",
      betterHumanMotionTurbo: "Better Human Motion 可与 Turbo 叠加，但低步数和人体动作适配尚未验证；建议 Turbo 在前，并与标准步数做同 Seed 对照。",
      betterHumanMotionCameraMotion: "Better Human Motion + Camera Motion 都会改变运动轨迹；组合尚未充分验证，先分别检查人体动作与镜头运动，再从较低强度开始。",
      betterHumanMotionCinematicRealism: "Better Human Motion + Cinematic Realism 可作为动作/风格组合；建议 Better Human Motion 在前（0.40 + 0.50），先保留无 LoRA 基线。",
      betterHumanMotionPeople: "Better Human Motion + Realism People 都会改变人物细节；组合尚未充分验证，先分别检查动作、手部和皮肤细节。",
      orderSuggestion: "建议将 {current} 放在 {previous} 前面；人体动作 LoRA 通常先加载，风格和人物质量 LoRA 后加载。"
    }
  },
  "minimax-h3-equi360": {
    guide: {
      summary: "MiniMax H3 360° 等距柱状全景 LoRA，专门把画面组织成可封装为球面视频的全景投影。",
      recommendedStrength: "固定 1.0；先使用 H3 原生 T2VA、21:9、768p 做基准。",
      effects: "增强完整球面投影、中央水平线和环境环绕感；应用会自动把触发词 equirect360 放到执行 Prompt 开头。",
      stacking: "建议先单独使用；不要一开始与 Camera Motion、人物写实或 Turbo 叠加，先做同 Seed 对照。",
      compatibility: "当前接入为 MiniMax H3 FL2VA 非续写生成模式；模型卡只验证原生 T2VA 21:9/768p，I2V、Ref2VA、8-step Turbo 和视频续写未验证。",
      source: "shamanic / minimax-h3-equi360-lora · reviewed v2 · step2500"
    },
    rules: {
      incompatible: "{name} 不兼容当前基础模型或输入模式。",
      ratio21By9: "{name} 推荐使用 21:9；当前比例为 {ratio}，其他比例可能破坏空间布局。",
      orderSuggestion: "建议将 {current} 放在 {previous} 前面；360° 几何 LoRA 建议先单独验证，再与运镜、人物或性能 LoRA 组合。"
    }
  },
  "minimax-h3-vr180-sbs": {
    guide: {
      summary: "MiniMax H3 VR180 SBS 立体 LoRA，将同一 180° 场景的左眼/右眼画面并排输出；应用会自动加入触发词 vr180sbs。",
      recommendedStrength: "固定 1.0；使用 21:9、768p；保留左半为左眼、右半为右眼的固定布局说明。",
      effects: "把画面组织为左右眼并排的 180° 立体布局，并保留轻微水平视差；不会提升基础 H3 的人物、文字或音频质量。",
      stacking: "建议单独使用；不要与 Equirectangular 360° 或其他空间布局/几何 LoRA 叠加，先检查左右眼一致性、边缘暗角和快速横摇。",
      compatibility: "模型卡按 H3 原生 T2VA 的 21:9/768p 评估；当前应用沿用 H3 FL2VA 非续写创建路径，I2V、其他比例、8-step Turbo 和视频续写未验证。生成后仍需外部拉伸为 2:1 并写入立体球面元数据。",
      source: "rehan-fal / minimax-h3-vr180-sbs-lora · v2 · 2500 steps"
    },
    rules: {
      incompatible: "{name} 不兼容当前基础模型或输入模式。",
      ratio21By9: "{name} 推荐使用 21:9；当前比例为 {ratio}，其他比例可能破坏空间布局。",
      orderSuggestion: "建议将 {current} 放在 {previous} 前面；VR180 空间布局 LoRA 应单独验证，不要与 360° 几何或其他布局适配器叠加。"
    }
  },
  "minimax-h3-turbo-v4-step600-ema-pruned": {
    guide: {
      summary: "社区 MiniMax H3 Turbo v4 step600 EMA pruned 转换，面向 6–8 步质量优先路径。",
      recommendedStrength: "默认 1.0；建议 6–8 步，优先 8 步；Euler + Beta、video shift 12、audio shift 6（作者给出 4–6）。",
      effects: "相比 4-step 更重视细节、运动连续性和同步音频；仍需与官方 v1.3 做同 Seed 对照。",
      stacking: "作为独立 Turbo 变体，不要与官方 v1.3、8-step v1.2 或其他 Turbo 同时叠加；建议放在人物或内容 LoRA 前。",
      compatibility: "仅当前已验证的 MiniMax H3 FL2VA INT8 pruned ConvRot 图生视频；暂不开放 R2V、INT4、Q3 或视频续写。",
      source: "drbaph / MiniMax-H3-Turbo-Lora-ComfyUI v4 step600 EMA pruned"
    },
    rules: {
      incompatible: "{name} 不兼容当前基础模型或输入模式。",
      turboVariant: "v4 step600 与其他 Turbo 变体不可同时使用；请保留单独对照。",
      orderSuggestion: "建议将 {current} 放在 {previous} 前面；性能 LoRA 通常先加载，人物和内容 LoRA 后加载。"
    }
  },
  "minimax-h3-lightx2v-turbo-8step-v1": {
    guide: {
      summary: "官方 FL2VA v1.2 八步 768p，Euler + Simple，video/audio shift 6/3。",
      recommendedStrength: "默认 1.0；官方 FL2VA v1.2 八步 768p，Euler + Simple，video/audio shift 6/3。",
      effects: "少步数生成；运动、参考保真与音频需和基础模型对照。",
      stacking: "不要叠加其他 Turbo；内容 LoRA 与稀疏 attention 有上游退化反馈，组合需独立验证。",
      compatibility: "仅 MiniMax H3 FL2VA 图生视频；不适用于 Ref2VA 或视频续写。",
      source: "LightX2V / Minimax-h3-Turbo · FL2VA v1.2 8-step 768p"
    },
    rules: {
      incompatible: "{name} 不兼容当前基础模型或输入模式。",
      turboSpectrum: "Spectrum 需同 Seed 独立对照；质量退化时先关闭。",
      orderSuggestion: "建议将 {current} 放在 {previous} 前面；性能 LoRA 通常先加载。"
    }
  },
  "minimax-h3-ref2v-turbo-4step-v01": {
    guide: {
      summary: "官方 Ref2VA v1.0 四步 768p，Euler + Simple，video/audio shift 12/3。",
      recommendedStrength: "默认 1.0；官方 Ref2VA v1.0 四步 768p，Euler + Simple，video/audio shift 12/3。",
      effects: "少步数生成；运动、参考保真与音频需和基础模型对照。",
      stacking: "不要叠加其他 Turbo；内容 LoRA 与稀疏 attention 有上游退化反馈，组合需独立验证。",
      compatibility: "仅 MiniMax H3 Ref2VA；不适用于 FL2VA 或视频续写。",
      source: "LightX2V / Minimax-h3-Turbo · Ref2VA v1.0 4-step 768p"
    },
    rules: {
      incompatible: "{name} 不兼容当前基础模型或输入模式。",
      turboSpectrum: "Spectrum 需同 Seed 独立对照；质量退化时先关闭。",
      orderSuggestion: "建议将 {current} 放在 {previous} 前面；性能 LoRA 通常先加载。"
    }
  },
  "minimax-h3-after-midnight-ref2va-nsfw": {
    guide: {
      summary: "当前确认的 AfterMidnight v1.2 Ref2VA NSFW 内容 LoRA，仅用于 H3 多参考图路径。",
      recommendedStrength: "默认 1.0；README 提供 sexytime 1.0 和 softer 0.8–1.0 两档，先固定 1.0 做基准。",
      effects: "改变成人内容、身体细节和姿态响应；这是内容 LoRA，不会替代 Prompt，也不应移植到 FL2VA。",
      stacking: "放在 Ref2V Turbo 后、Realism People 等人物 LoRA 后面；与 Turbo 组合时固定 Euler + Beta 并保留单 LoRA 对照。",
      compatibility: "仅 MiniMax H3 Ref2VA 多参考图图生视频；不适用于 FL2VA 首帧、视频续写或 INT4/GGUF。",
      source: "SexGod1979 / AfterMidnight-MiniMax-H3-NSFW v1.2"
    },
    rules: {
      incompatible: "{name} 不兼容当前基础模型或输入模式。",
      afterMidnightTurbo: "AfterMidnight 仅用于 Ref2VA；与 Ref2V Turbo 组合时必须使用 Euler + Beta，并检查音频与时序稳定性。",
      afterMidnightSimpleConflict: "AfterMidnight 需要 Beta，{name} 固定 Simple。移除其中一个再生成。",
      orderSuggestion: "建议将 {current} 放在 {previous} 前面；性能 LoRA 通常先加载。"
    }
  },
  "minimax-h3-realism-people": {
    guide: {
      summary: "人物/皮肤写实质量 LoRA，增强自然皮肤纹理、毛孔、透光感、近景面部、微表情和手部活动，缓解油光与塑料感。应用会自动把触发词 r34l1sm 放到执行 Prompt 开头。",
      recommendedStrength: "应用默认 0.85；作者 intended strength 为 1.0，0.6–0.8 更轻。与 Camera Motion 组合时先保持 0.85。",
      effects: "改善皮肤质感、面部表演和人物细节；强度过高时仍可能改变肤色、调色、镜头运动或放大手部瑕疵。",
      stacking: "可与 Camera Motion 组成可选双 LoRA（Camera Motion 0.80 + Realism People 0.85）；建议 Camera Motion 在前、Realism People 在后，并保留无 LoRA 对照。",
      compatibility: "作者权重支持 H3 T2V/I2V/R2V；当前应用开放给已接入的 INT8 FL2VA 图生视频与 INT8 R2V，多参考续写和 INT4/GGUF 尚未验证。",
      source: "fal / MiniMax-H3-Realism-People-LoRA"
    },
    rules: {
      incompatible: "{name} 不兼容当前基础模型或输入模式。",
      realismTurbo: "Realism People 可与 Turbo 叠加，但低步数可能削弱人物细节；建议 Turbo 在前，并与标准 20 步做同 Seed 对照。",
      realismAfterMidnight: "Realism People 与 AfterMidnight 都会改变人物和身体细节；组合属于未充分验证路径，建议分别降低强度并检查肤色、手部和动作。",
      realismCameraMotion: "Realism People + Camera Motion 可作为可选双 LoRA（0.85 + 0.80）；当前组合尚未完成真实 smoke，先用同 Prompt/Seed 对照，出现塑料感、过锐或运镜不稳时降低强度。",
      orderSuggestion: "建议将 {current} 放在 {previous} 前面；推荐顺序为性能 LoRA、人物/质量 LoRA、内容 LoRA。"
    }
  },
  "minimax-h3-facial-realism-closeup": {
    guide: {
      summary: "实验性 H3 人脸写实特写 LoRA；触发词为 Facial Realism。",
      recommendedStrength: "作者未提供固定强度；应用默认 0.8，建议先用 0.6–0.8 做同 Seed 对照。",
      effects: "增强近景皮肤纹理、眼神、自然眨眼和微表情；不会自行加速采样。",
      stacking: "建议放在 Turbo 后；先不要与 Realism People 等人物写实 LoRA 叠加，分别做对照。",
      compatibility: "当前仅开放给已验证的 MiniMax H3 FL2VA INT8 pruned ConvRot 图生视频；Ref2VA、INT4、Q3 和视频续写暂未验证。",
      source: "prithivMLmods / MiniMax-H3-Facial-Realism-CloseUp · cp2000"
    },
    rules: {
      incompatible: "{name} 不兼容当前基础模型或输入模式。",
      facialRealismTurbo: "Facial Realism CloseUp 可与 Turbo 技术上叠加，但低步数与实验性人脸适配器需要同 Seed 对照；建议 Turbo 在前。",
      facialRealismPeople: "Facial Realism CloseUp 与 Realism People 都会改变人物写实细节；未经充分验证，请先分别使用并检查伪影、肤色和身份一致性。",
      orderSuggestion: "建议将 {current} 放在 {previous} 前面；性能 LoRA 通常先加载，人物和质量 LoRA 后加载。"
    }
  },
  "qwen-image-2-1-anyangle": {
    guide: {
      summary: "Qwen Image 2.1 AnyAngle 视角控制 LoRA；Picture 1 是目标视角粗 3D/高斯渲染，Picture 2 是原图。",
      recommendedStrength: "固定 1.0；官方建议至少 20 步，先用 CFG 3.0 做基准。",
      effects: "根据目标视角粗渲染改变相机角度，同时尽量保持主体身份、材质和场景结构。",
      stacking: "这是 Qwen Image 2.1 的单 LoRA 相机控制路径；不要与其他图片 LoRA 叠加。",
      compatibility: "仅 Qwen Image 2.1 官方、Q8_0 GGUF 和 Q6_K GGUF 图片工作流；必须正好两张 Picture。Prompt：Change the camera angle from <image2> to <image1>。",
      source: "lilylilith / QI_2.1_AnyAngle · Apache-2.0"
    },
    rules: {
      incompatible: "{name} 不兼容当前图片模型或输入模式。",
      orderSuggestion: "建议先加载 AnyAngle，再由 Prompt 指定目标视角；不要叠加其他图片 LoRA。"
    }
  },
  "qwen-image-2-1-fix": {
    guide: {
      summary: "社区 Qwen Image 2.1 Fix 适配器，配合官方 ComfyUI 专用权重改善颜色、细节纹理、手部稳定性和整体出图质量。",
      recommendedStrength: "固定 1.0；工作流会自动使用 20 步、CFG 3、seeds_2、sgm_uniform，以及 APG 和 FreSca 的推荐参数。",
      effects: "减少褪色、粗糙纹理、模糊细节和手部/手指错误；同时让 T2I 与参考图编辑使用同一套质量修复路径。",
      stacking: "这是 Qwen Image 2.1 的单适配器质量路径；不要与 AnyAngle、Lighting Blend 或其他图片 LoRA 叠加，先做同 Prompt/Seed 的无适配器对照。",
      compatibility: "仅适用于当前 Qwen Image 2.1 官方、Q8_0 GGUF 和 Q6_K GGUF 工作流；需要 ComfyUI 0.37 中内置的 APG 与 FreSca 节点。它是社区适配器，不是新的基础模型。",
      source: "e-n-v-y / Qwen-Image-2.1-Fix · qwen-image-2.1-fix-1.0-comfy.safetensors"
    },
    rules: {
      incompatible: "{name} 不兼容当前图片模型或输入模式。",
      orderSuggestion: "先单独使用 Fix 做同 Prompt/Seed 对照；不要和其他 Qwen Image 2.1 图片 LoRA 同时加载。"
    }
  },
  "qwen-image-2-1-lighting-blend": {
    guide: {
      summary: "RunningHub 的 Qwen Image 2.1 光影溶图 LoRA，面向产品或物体与背景的自然融合。",
      recommendedStrength: "模型卡未声明固定强度；应用默认 1.0，执行 Prompt 会自动把触发词 pengyu 放在最前。",
      effects: "改善统一光照、反射高光、前后景空间关系和自然接触阴影，减少主体像后贴入背景的感觉。",
      stacking: "这是单图片 LoRA 路径；不要与 AnyAngle 或其他图片 LoRA 叠加，先用同一 Prompt/Seed 做无 LoRA 对照。",
      compatibility: "适用于当前已接入的 Qwen Image 2.1 官方、Q8_0 GGUF 和 Q6_K GGUF 图片工作流；可用于 T2I，也可在有参考图的 P 图路径中使用。",
      source: "RunningHubAI / rh-qwen-image-2.1-lora-2104918997757157378 · 触发词 pengyu"
    },
    rules: {
      incompatible: "{name} 不兼容当前图片模型或输入模式。",
      orderSuggestion: "先单独加载光影溶图 LoRA，再与无 LoRA 基线比较；不要和 AnyAngle 同时使用。"
    }
  },
};

const enUS: Record<string, CatalogLoraLocale> = {
  "minimax-h3-hmnsfw-extreme-realism-v3": {
    guide: {
      summary: "HMNSFW v3 content LoRA for MiniMax H3.",
      recommendedStrength: "Defaults to 0.8. Upstream recommends Euler, 18 steps, video shift 12, and Simple, Beta, or Normal scheduling.",
      effects: "For realistic adult audiovisual generation. No trigger word is required.",
      stacking: "Start with a standard sampling baseline. Upstream reports Turbo stacking support; the app's current Turbo recipes still need testing with this weight.",
      compatibility: "Uses the same weight file on standard H3 FL2VA INT8 and Ref2VA INT8 (R2V).",
      source: "Sentinel7 / h3 · 2834417/3446189"
    },
    rules: {}
  },
  "minimax-h3-faceswap-ref2va-v1": {
    guide: {
      summary: "UntMods' H3 Ref2VA video face-swap LoRA transfers reference-face identity to a source-video subject; execution deduplicates the Faceswap trigger.",
      recommendedStrength: "The author recommends 1.0. Start with standard sampling. Picture 1 is a tightly cropped reference face; Video 1 is the source. Identify the person to replace in the prompt.",
      effects: "The result is regenerated video. Inspect motion, expression, lip sync, clothing, audio and background; frame-accurate or pixel-exact preservation is not guaranteed.",
      stacking: "Start with FaceSwap alone. The example's eight-step Turbo is not enabled automatically; compare existing Ref2V Turbo/PDD combinations separately without assuming speed or quality benefits.",
      compatibility: "Ordinary H3 Ref2VA INT8 R2V only: at least one valid face image and exactly one valid source video. Start with a short continuous shot at 24 fps and matching aspect/duration. FL2VA, INT4, extension and Continuum are excluded. CRT-Nodes is not required for this path.",
      source: "UntMods / FaceSwap_MiniMaxH3_REF2VA · Apache-2.0; base-model license applies separately"
    },
    rules: {
      referenceInputs: "H3 FaceSwap requires at least one reference face image (Picture 1) and exactly one source video (Video 1); fill missing inputs and remove extra videos.",
      faceswapTurbo: "FaceSwap with low-step acceleration has not been tested here. The author's eight-step Turbo differs from the current Ref2V four-step/PDD paths; retain a standard-sampling baseline."
    }
  },
  "qwen-image-2-1-bfs-head-v1-1": {
    guide: {
      summary: "The author's recommended BFS Head V1.1 for Qwen Image 2.1 replaces the head, including hair, rather than only facial features.",
      recommendedStrength: "Default 1.0. Start with ordinary Qwen 2.1 sampling and a same-Seed baseline. Adding the LoRA fills an empty prompt with the author's instruction and preserves existing text; execution adds a missing head_swap: trigger.",
      effects: "Picture 1 supplies the target body, pose, expression and background; Picture 2 supplies identity and hair. The author reports reduced skin smoothing in V1.1. Inspect small faces, occlusion, angles and background changes.",
      stacking: "Use one image LoRA at a time; do not stack AnyAngle, Fix, Lighting Blend or Pruna acceleration.",
      compatibility: "Exactly two Pictures in this order; clear Paint annotations, which add extra inputs. Available for ordinary official/Q8_0/Q6_K Qwen Image 2.1 paths, excluding standalone Turbo. Do not use Qwen Edit or Klein weights. GGUF and output quality need separate validation.",
      source: "Alissonerdx / BFS-Best-Face-Swap · bfs_head_v1.1_qwen_2.1.safetensors · MIT"
    },
    rules: {}
  },
  "h3-pdd-fl2va-8step": {
    guide: {
      summary: "Native ComfyUI 0.35 PDD Acc FL2VA eight-step LoRA using the output head bank for sigma-range-specific heads, without H3-Optimizations.",
      recommendedStrength: "Keep strength at 1.0; the app fixes eight steps, Euler, Simple, video shift 12, audio shift 3, and CFG 1.0.",
      effects: "Compresses the FL2VA sampling budget to eight steps while retaining PDD head-bank selection across sigma ranges; compare it with standard 20-step Base using the same Seed.",
      stacking: "Treat it as a standalone performance path for the pruned INT8 ConvRot FL2VA base; do not combine it with any Turbo LoRA or substitute the non-pruned file.",
      compatibility: "MiniMax H3 FL2VA pruned INT8 ConvRot image-to-video only; requires native ComfyUI 0.35 PDD support and the stock LoraLoaderModelOnly. Ref2VA, INT4, Q3, and video extension are disabled.",
      source: "Kijai / MiniMax-H3-experimental · pinned ComfyUI PDD conversion"
    },
    rules: {
      incompatible: "{name} is incompatible with the current base model or input mode.",
      pddTurbo: "PDD Acc cannot be combined with a Turbo LoRA; keep a separate eight-step PDD comparison.",
      orderSuggestion: "Place {current} before {previous}; PDD is a standalone performance path, so validate it alone before adding content LoRAs."
    }
  },
  "h3-pdd-ref2va-8step": {
    guide: {
      summary: "Native ComfyUI 0.35 PDD Acc Ref2VA eight-step LoRA using the output head bank for multi-reference R2V sampling.",
      recommendedStrength: "Keep strength at 1.0; the app fixes eight steps, Euler, Simple, video shift 12, audio shift 3, and CFG 1.0.",
      effects: "Compresses multi-reference Ref2VA sampling to eight steps; compare reference consistency, motion, and audio with standard R2V using the same Seed.",
      stacking: "Treat it as a standalone R2V performance path for the pruned INT8 ConvRot Ref2VA base; do not combine it with any Turbo LoRA or use it for FL2VA or video extension.",
      compatibility: "MiniMax H3 Ref2VA pruned INT8 ConvRot multi-reference generation only; requires native ComfyUI 0.35 PDD support, the stock LoraLoaderModelOnly, and MiniMaxH3ReferenceToVideo.",
      source: "Kijai / MiniMax-H3-experimental · pinned ComfyUI PDD conversion"
    },
    rules: {
      incompatible: "{name} is incompatible with the current base model or input mode.",
      pddTurbo: "PDD Acc cannot be combined with a Turbo LoRA; keep a separate eight-step PDD R2V comparison.",
      orderSuggestion: "Place {current} before {previous}; PDD is a standalone R2V performance path, so validate it alone before adding R2V content LoRAs."
    }
  },
  "minimax-h3-turbo-sla-4step": {
    guide: {
      summary: "The official MiniMax H3 Turbo-SLA four-step 768p sparse-attention LoRA; it requires the H3 SLA Attention node.",
      recommendedStrength: "Keep strength at 1.0; the Create page automatically switches to four steps, Euler + Beta, video shift 6, and audio shift 3.",
      effects: "Uses roughly 85% block-sparse attention to reduce attention compute for four-step Turbo; without the SLA node there is no sparse acceleration.",
      stacking: "Load performance LoRAs before people, quality, or content LoRAs; Turbo-SLA is exclusive with other Turbo variants, and neither the node nor LoRA is useful alone.",
      compatibility: "Only the currently integrated MiniMax H3 FL2VA 768p image-to-video path; install H3 SLA Attention in Settings → Nodes & dependencies.",
      source: "LightX2V / Minimax-h3-Turbo-SLA · ComfyUI BF16 conversion"
    },
    rules: {
      incompatible: "{name} is incompatible with the current base model or input mode.",
      turboVariant: "Turbo-SLA cannot be combined with another Turbo variant; keep a separate comparison.",
      slaNodeMissing: "Turbo-SLA requires the H3 SLA Attention node; install it in Settings → Nodes & dependencies first.",
      slaNodeRestart: "H3 SLA Attention is installed but not loaded by the current ComfyUI; restart ComfyUI and rescan.",
      turboSpectrum: "Turbo-SLA can technically coexist with Spectrum, but keep a same-Seed Spectrum-off baseline first.",
      orderSuggestion: "Place {current} before {previous}; performance LoRAs usually load first."
    }
  },
  "minimax-h3-lightx2v-turbo-4step-768p-v1.2": {
    guide: {
      summary: "Official FL2VA v1.3 four-step 768p, Euler + Simple, video/audio shifts 6/3.",
      recommendedStrength: "Default 1.0; Official FL2VA v1.3 four-step 768p, Euler + Simple, video/audio shifts 6/3.",
      effects: "Few-step generation; validate motion, reference fidelity, and audio against the base model.",
      stacking: "Do not stack Turbo variants. Content LoRAs and sparse attention have upstream regression reports; validate combinations separately.",
      compatibility: "MiniMax H3 FL2VA image-to-video only; no Ref2VA or extension.",
      source: "LightX2V / Minimax-h3-Turbo · FL2VA v1.3 4-step 768p"
    },
    rules: {
      incompatible: "{name} is incompatible with the current base model or input mode.",
      turboSpectrum: "Validate Spectrum separately with the same seed; disable it first if quality drops.",
      orderSuggestion: "Place {current} before {previous}; performance LoRAs usually load first."
    }
  },
  "minimax-h3-camera-motion-v1": {
    guide: {
      summary: "A community MiniMax H3 Camera Motion LoRA for stronger push-ins, pull-outs, orbits, tracking shots, and aerial camera movement.",
      recommendedStrength: "Default 0.8; the author recommends 0.8–1.0, while values above 1.2 may become unstable. Keep 0.8 when pairing it with Realism People.",
      effects: "Uses the camera motion trigger to strengthen camera control; for cinematic shots, prompt guidance can preserve optical depth of field, lens falloff, and restrained handheld micro-shake.",
      stacking: "Optional dual stack with Realism People: Camera Motion 0.80 + Realism People 0.85. Compare the same Prompt/Seed before adding other LoRAs.",
      compatibility: "Currently enabled only for the validated MiniMax H3 FL2VA INT8 pruned ConvRot image-to-video path; INT4, Q3, R2V, and video extension remain disabled.",
      source: "Jojocodex / minimax-h3-Camera-Motion-lora v1 3000"
    },
    rules: {
      incompatible: "{name} is incompatible with the current base model or input mode.",
      orderSuggestion: "Place {current} before {previous}; validate the camera-motion LoRA alone before combining it with performance or people LoRAs."
    }
  },
  "minimax-h3-360-orbit": {
    guide: {
      summary: "A MiniMax H3 360° Orbit FL2VA camera-motion LoRA for a continuous frozen-time orbit that returns to the starting view; use the same image as both endpoints.",
      recommendedStrength: "Keep 1.0; the model-card baseline is 768×768, 73 frames, and 28 steps with no CFG or negative prompt.",
      effects: "Moves only the camera while keeping people and objects in the same world position, pose, and shape, using parallax for a complete orbit that closes on the starting frame.",
      stacking: "Use it alone first with a same Prompt/Seed no-LoRA baseline; do not initially combine it with Turbo, Camera Motion, or 360/VR180 spatial-layout adapters.",
      compatibility: "MiniMax H3 pruned INT8 ConvRot FL2VA image-to-video only. The training set covers 768-square, 73-frame human Gaussian-splat scenes; other subjects, aspect ratios, and durations remain unvalidated.",
      source: "pablodawson / MiniMax-H3-360-Orbit-LoRA · 5ddbc2d"
    },
    rules: {
      incompatible: "{name} is incompatible with the current base model or input mode.",
      orbitTurbo: "The model card recommends 28 steps; the app's current H3 FL2VA policy uses the supported 20/16/12-step tiers. Turbo stacking is unvalidated, so compare them separately with the same Seed.",
      orbitCameraMotion: "360° Orbit and Camera Motion both alter the camera trajectory; the combination is unvalidated, so confirm the closed loop and subject stability separately first.",
      orbitSpatialLayout: "360° Orbit and Equirectangular/VR180 spatial-layout adapters use different geometry priors; generate them separately instead of stacking them.",
      orderSuggestion: "Place {current} before {previous}; load performance LoRAs first, then camera-motion or spatial-layout adapters."
    }
  },
  "minimax-h3-cinematic-realism": {
    guide: {
      summary: "Cinematic Realism V2 targets cinematic lighting and natural skin. It uses no trigger word.",
      recommendedStrength: "Default 0.85, as recommended by the author.",
      effects: "Targets depth of field, steadier body motion, and continuous camera movement.",
      stacking: "Use it alone first with a no-LoRA same-Seed baseline. It can be tested with Better Human Motion, Camera Motion, or Realism People, but those stacks have not had a real smoke; lower strength if warping, over-grading, or unstable motion appears.",
      compatibility: "Uses the FL2VA video workflow on matching quantized and derived models.",
      source: "TuTu_1018 / Civitai · V2"
    },
    rules: {
      incompatible: "{name} is incompatible with the current base model or input mode.",
      cinematicRealismTurbo: "Cinematic Realism can stack with Turbo, but the low-step path is not validated; place Turbo first and compare against standard steps with the same Seed.",
      cinematicRealismCameraMotion: "Cinematic Realism + Camera Motion is an optional style/camera stack, but it has not had a real smoke; compare 0.50 + 0.80 first and lower strength if grading or camera motion becomes unstable.",
      cinematicRealismBetterMotion: "Cinematic Realism + Better Human Motion is an optional style/human-motion stack, but it has not had a real smoke; compare 0.50 + 0.40 first and lower Cinema if warping appears.",
      cinematicRealismPeople: "Cinematic Realism + Realism People both alter the visual grade; this stack is not fully validated. Keep a no-LoRA baseline and lower each strength while inspecting skin, contrast, and detail.",
      orderSuggestion: "Place {current} before {previous}; performance LoRAs usually load first, motion LoRAs next, and style or people-quality LoRAs afterward."
    }
  },
  "minimax-h3-better-human-motion": {
    guide: {
      summary: "A Better Human Motion H3 adapter for more natural, consistent body movement and action timing; it does not inject an extra trigger word.",
      recommendedStrength: "The app defaults to 0.4; the model card recommends 0.4–0.8. Start around 0.4–0.5 and compare with the same Seed at 15–30 steps.",
      effects: "Improves natural body mechanics, continuity, and weight transfer; excessive strength may amplify body warping, hand artifacts, or overextended motion.",
      stacking: "Use it alone first with a no-LoRA same-Seed baseline. It can be tested with Camera Motion, Cinematic Realism, or Realism People; keep Better Human Motion before style and people-quality adapters.",
      compatibility: "The model card lists H3 T2V/I2V; the app currently enables only the validated MiniMax H3 FL2VA INT8 pruned ConvRot image-to-video path. R2V, Ref2VA, INT4, Q3, and video extension remain unvalidated.",
      source: "vpakarinen / better-human-motion-h3-lora · 11229b6 · Apache-2.0"
    },
    rules: {
      incompatible: "{name} is incompatible with the current base model or input mode.",
      betterHumanMotionTurbo: "Better Human Motion can stack with Turbo, but the low-step human-motion path is not validated; place Turbo first and compare against standard steps with the same Seed.",
      betterHumanMotionCameraMotion: "Better Human Motion + Camera Motion both alter motion trajectories; this stack is not fully validated. Compare body motion and camera motion separately before starting at lower strengths.",
      betterHumanMotionCinematicRealism: "Better Human Motion + Cinematic Realism is an optional motion/style stack; place Better Human Motion first (0.40 + 0.50) and keep a no-LoRA baseline.",
      betterHumanMotionPeople: "Better Human Motion + Realism People both alter people detail; this stack is not fully validated. Inspect motion, hands, and skin separately before increasing strength.",
      orderSuggestion: "Place {current} before {previous}; human-motion LoRAs usually load before style and people-quality LoRAs."
    }
  },
  "minimax-h3-equi360": {
    guide: {
      summary: "A MiniMax H3 equirectangular 360° LoRA that organizes the frame as a spherical panorama ready for packaging.",
      recommendedStrength: "Keep 1.0; start with native H3 T2VA at 21:9 and 768p.",
      effects: "Strengthens full-sphere projection, the centered horizon, and wraparound environment cues. The app automatically prefixes the execution Prompt with equirect360.",
      stacking: "Use it alone first; do not initially combine it with Camera Motion, people-realism, or Turbo adapters. Keep a same-Seed comparison.",
      compatibility: "The app exposes it for the MiniMax H3 FL2VA non-extension generation path. The model card only evaluates native T2VA at 21:9/768p; I2V, Ref2VA, eight-step Turbo, and video extension remain unvalidated.",
      source: "shamanic / minimax-h3-equi360-lora · reviewed v2 · step2500"
    },
    rules: {
      incompatible: "{name} is incompatible with the current base model or input mode.",
      ratio21By9: "{name} is designed for 21:9; the current ratio is {ratio}. Other ratios may break the spatial layout.",
      orderSuggestion: "Place {current} before {previous}; validate the 360° geometry adapter alone before combining it with camera-motion, people, or performance adapters."
    }
  },
  "minimax-h3-vr180-sbs": {
    guide: {
      summary: "A MiniMax H3 VR180 side-by-side stereo LoRA that places the same 180-degree scene in left- and right-eye views; the app automatically prefixes vr180sbs.",
      recommendedStrength: "Keep 1.0; use 21:9 at 768p and retain the fixed left-eye-left/right-eye-right layout sentence.",
      effects: "Organizes the frame into side-by-side 180-degree stereo views with slight horizontal disparity; it does not improve base H3 people, text, or audio quality.",
      stacking: "Use it alone first; do not stack it with Equirectangular 360° or other spatial-layout/geometry LoRAs. Inspect eye consistency, edge vignette, and fast pans.",
      compatibility: "The model card evaluates native H3 T2VA at 21:9/768p; the app exposes the H3 FL2VA non-extension creation path. I2V, other ratios, eight-step Turbo, and video extension remain unvalidated. Stretch the output externally to 2:1 and add spherical stereo metadata.",
      source: "rehan-fal / minimax-h3-vr180-sbs-lora · v2 · 2500 steps"
    },
    rules: {
      incompatible: "{name} is incompatible with the current base model or input mode.",
      ratio21By9: "{name} is designed for 21:9; the current ratio is {ratio}. Other ratios may break the spatial layout.",
      orderSuggestion: "Place {current} before {previous}; validate the VR180 spatial-layout adapter alone and do not stack it with 360° geometry or another layout adapter."
    }
  },
  "minimax-h3-turbo-v4-step600-ema-pruned": {
    guide: {
      summary: "A community MiniMax H3 Turbo v4 step600 EMA pruned conversion for a quality-first six-to-eight-step path.",
      recommendedStrength: "Default 1.0; use six to eight steps, preferably eight, with Euler + Beta, video shift 12, and audio shift 6 (the author reports 4–6 for audio shift).",
      effects: "Prioritizes detail, temporal continuity, and synchronized audio over the four-step path; compare it with the official v1.3 using the same Seed.",
      stacking: "Treat it as a standalone Turbo variant; do not stack it with official v1.3, eight-step v1.2, or another Turbo variant. Load it before people or content LoRAs.",
      compatibility: "Currently enabled only for the validated MiniMax H3 FL2VA INT8 pruned ConvRot image-to-video path; R2V, INT4, Q3, and video extension remain disabled.",
      source: "drbaph / MiniMax-H3-Turbo-Lora-ComfyUI v4 step600 EMA pruned"
    },
    rules: {
      incompatible: "{name} is incompatible with the current base model or input mode.",
      turboVariant: "The v4 step600 variant cannot be combined with another Turbo variant; keep a separate comparison.",
      orderSuggestion: "Place {current} before {previous}; performance LoRAs usually load before people and content LoRAs."
    }
  },
  "minimax-h3-lightx2v-turbo-8step-v1": {
    guide: {
      summary: "Official FL2VA v1.2 eight-step 768p, Euler + Simple, video/audio shifts 6/3.",
      recommendedStrength: "Default 1.0; Official FL2VA v1.2 eight-step 768p, Euler + Simple, video/audio shifts 6/3.",
      effects: "Few-step generation; validate motion, reference fidelity, and audio against the base model.",
      stacking: "Do not stack Turbo variants. Content LoRAs and sparse attention have upstream regression reports; validate combinations separately.",
      compatibility: "MiniMax H3 FL2VA image-to-video only; no Ref2VA or extension.",
      source: "LightX2V / Minimax-h3-Turbo · FL2VA v1.2 8-step 768p"
    },
    rules: {
      incompatible: "{name} is incompatible with the current base model or input mode.",
      turboSpectrum: "Validate Spectrum separately with the same seed; disable it first if quality drops.",
      orderSuggestion: "Place {current} before {previous}; performance LoRAs usually load first."
    }
  },
  "minimax-h3-ref2v-turbo-4step-v01": {
    guide: {
      summary: "Official Ref2VA v1.0 four-step 768p, Euler + Simple, video/audio shifts 12/3.",
      recommendedStrength: "Default 1.0; Official Ref2VA v1.0 four-step 768p, Euler + Simple, video/audio shifts 12/3.",
      effects: "Few-step generation; validate motion, reference fidelity, and audio against the base model.",
      stacking: "Do not stack Turbo variants. Content LoRAs and sparse attention have upstream regression reports; validate combinations separately.",
      compatibility: "MiniMax H3 Ref2VA only; no FL2VA or extension.",
      source: "LightX2V / Minimax-h3-Turbo · Ref2VA v1.0 4-step 768p"
    },
    rules: {
      incompatible: "{name} is incompatible with the current base model or input mode.",
      turboSpectrum: "Validate Spectrum separately with the same seed; disable it first if quality drops.",
      orderSuggestion: "Place {current} before {previous}; performance LoRAs usually load first."
    }
  },
  "minimax-h3-after-midnight-ref2va-nsfw": {
    guide: {
      summary: "The currently confirmed AfterMidnight v1.2 Ref2VA NSFW content LoRA for the H3 multi-reference path.",
      recommendedStrength: "Default 1.0; the README describes a sexytime 1.0 flavor and a softer 0.8–1.0 range. Keep 1.0 as the baseline.",
      effects: "Changes adult-content, body-detail, and pose response; it is a content LoRA, does not replace the Prompt, and must not be moved to FL2VA.",
      stacking: "Place it after Ref2V Turbo and people LoRAs; when combined with Turbo, keep Euler + Beta and retain a single-LoRA comparison.",
      compatibility: "MiniMax H3 Ref2VA multi-reference image-to-video only; not for FL2VA first-frame, video extension, or INT4/GGUF.",
      source: "SexGod1979 / AfterMidnight-MiniMax-H3-NSFW v1.2"
    },
    rules: {
      incompatible: "{name} is incompatible with the current base model or input mode.",
      afterMidnightTurbo: "AfterMidnight is Ref2VA-only; when combined with Ref2V Turbo, use Euler + Beta and inspect audio and temporal stability.",
      afterMidnightSimpleConflict: "AfterMidnight requires Beta. {name} uses Simple. Remove one before generating.",
      orderSuggestion: "Place {current} before {previous}; performance LoRAs usually load first."
    }
  },
  "minimax-h3-realism-people": {
    guide: {
      summary: "A skin/people-realism quality LoRA for natural skin texture, visible pores, translucency, close-up faces, micro-expressions, hands, film lighting, and restrained documentary camera feel. It reduces oily or plastic-looking skin; the app automatically prefixes the execution Prompt with r34l1sm.",
      recommendedStrength: "The app defaults to 0.85; the author's intended strength is 1.0, with 0.6–0.8 for a lighter effect. Keep 0.85 when pairing it with Camera Motion.",
      effects: "Improves skin texture, facial performance, and people detail; excessive strength may still alter skin tone, grading, camera movement, or amplify hand artifacts.",
      stacking: "Optional dual stack with Camera Motion (Camera Motion 0.80 + Realism People 0.85). Place Camera Motion first, keep a no-LoRA baseline, and lower each strength if artifacts appear.",
      compatibility: "The author supplies one H3 T2V/I2V/R2V weight. The app currently enables validated INT8 FL2VA image-to-video and INT8 R2V; multi-reference extension and INT4/GGUF remain unvalidated.",
      source: "fal / MiniMax-H3-Realism-People-LoRA"
    },
    rules: {
      incompatible: "{name} is incompatible with the current base model or input mode.",
      realismTurbo: "Realism People can stack with Turbo, but low-step sampling may reduce people detail; place Turbo first and compare against standard 20-step sampling with the same Seed.",
      realismAfterMidnight: "Realism People and AfterMidnight both alter people and body detail. This stack is not fully validated; lower both strengths and inspect skin tone, hands, and motion.",
      realismCameraMotion: "Realism People + Camera Motion is an optional dual stack (0.85 + 0.80). The combination has not had a real smoke yet; compare the same Prompt/Seed first and lower strength if skin looks plastic/over-sharp or camera motion becomes unstable.",
      orderSuggestion: "Place {current} before {previous}; the recommended order is performance, people/quality, then content LoRAs."
    }
  },
  "minimax-h3-facial-realism-closeup": {
    guide: {
      summary: "An experimental H3 facial-realism close-up LoRA; its trigger is Facial Realism.",
      recommendedStrength: "The author does not publish a fixed strength; the app defaults to 0.8, so start with a same-Seed comparison around 0.6–0.8.",
      effects: "Improves close-up skin texture, eyes, natural blinks, and micro-expressions; it does not accelerate sampling by itself.",
      stacking: "Place it after Turbo; do not initially stack it with Realism People or another people-realism adapter. Compare them separately first.",
      compatibility: "Currently enabled only for the validated MiniMax H3 FL2VA INT8 pruned ConvRot image-to-video path; Ref2VA, INT4, Q3, and video extension remain unvalidated.",
      source: "prithivMLmods / MiniMax-H3-Facial-Realism-CloseUp · cp2000"
    },
    rules: {
      incompatible: "{name} is incompatible with the current base model or input mode.",
      facialRealismTurbo: "Facial Realism CloseUp can technically stack with Turbo, but low-step sampling and this experimental facial adapter need a same-Seed comparison; place Turbo first.",
      facialRealismPeople: "Facial Realism CloseUp and Realism People both alter people-realism detail. This stack is not fully validated; use them separately first and inspect artifacts, skin tone, and identity consistency.",
      orderSuggestion: "Place {current} before {previous}; performance LoRAs usually load before people and quality LoRAs."
    }
  },
  "qwen-image-2-1-anyangle": {
    guide: {
      summary: "Qwen Image 2.1 AnyAngle camera-view LoRA; Picture 1 is a coarse 3D/Gaussian render of the target view and Picture 2 is the original image.",
      recommendedStrength: "Keep strength at 1.0; the official baseline recommends at least 20 steps and CFG 3.0.",
      effects: "Changes the camera angle toward the coarse target-view render while preserving subject identity, materials, and scene structure as much as possible.",
      stacking: "This is a single-LoRA Qwen Image 2.1 camera-control path; do not stack other image LoRAs.",
      compatibility: "Enabled only for the official Qwen Image 2.1, Q8_0 GGUF, and Q6_K GGUF image workflows; exactly two Pictures are required. Prompt: Change the camera angle from <image2> to <image1>.",
      source: "lilylilith / QI_2.1_AnyAngle · Apache-2.0"
    },
    rules: {
      incompatible: "{name} is incompatible with the current image model or input mode.",
      orderSuggestion: "Load AnyAngle first and use the prompt to describe the target view; do not stack another image LoRA."
    }
  },
  "qwen-image-2-1-fix": {
    guide: {
      summary: "A community Qwen Image 2.1 Fix adapter using the ComfyUI-specific weight to improve color, fine texture, hand stability, and overall output quality.",
      recommendedStrength: "Keep strength at 1.0; the workflow fixes 20 steps, CFG 3, seeds_2, sgm_uniform, and the recommended APG and FreSca parameters.",
      effects: "Reduces washed-out color, rough or blurry detail, and hand/finger errors while applying the same quality-repair path to T2I and reference-image editing.",
      stacking: "Use this as the single Qwen Image 2.1 quality adapter; do not stack it with AnyAngle, Lighting Blend, or another image LoRA. Keep a no-adapter same Prompt/Seed baseline.",
      compatibility: "Enabled only for the current official Qwen Image 2.1, Q8_0 GGUF, and Q6_K GGUF workflows; it requires the APG and FreSca nodes built into ComfyUI 0.37. This is a community adapter, not a new base model.",
      source: "e-n-v-y / Qwen-Image-2.1-Fix · qwen-image-2.1-fix-1.0-comfy.safetensors"
    },
    rules: {
      incompatible: "{name} is incompatible with the current image model or input mode.",
      orderSuggestion: "Use Fix alone for a same Prompt/Seed comparison first; do not load another Qwen Image 2.1 image LoRA with it."
    }
  },
  "qwen-image-2-1-lighting-blend": {
    guide: {
      summary: "A RunningHub Qwen Image 2.1 lighting-blend LoRA for naturally merging a product or object into its background.",
      recommendedStrength: "The model card publishes no fixed strength; the app defaults to 1.0 and automatically prefixes the execution prompt with the pengyu trigger.",
      effects: "Improves consistent lighting, specular highlights, front-to-back spatial depth, and natural contact shadows so the subject feels integrated rather than pasted in.",
      stacking: "Use this as a single image-LoRA path; do not stack it with AnyAngle or another image LoRA. Keep a no-LoRA same Prompt/Seed baseline.",
      compatibility: "Enabled for the current official Qwen Image 2.1, Q8_0 GGUF, and Q6_K GGUF image workflows; it can run in T2I and reference-image editing paths.",
      source: "RunningHubAI / rh-qwen-image-2.1-lora-2104918997757157378 · trigger pengyu"
    },
    rules: {
      incompatible: "{name} is incompatible with the current image model or input mode.",
      orderSuggestion: "Load the lighting-blend adapter alone first and compare it with a no-LoRA baseline; do not combine it with AnyAngle."
    }
  },
};

const genericRules: Record<UiLocale, Record<string, string>> = {
  "zh-CN": {
    incompatible: "{name} 不兼容当前基础模型或输入模式。",
    retired: "{name} 已停止用于新任务；请改用当前受支持的替代 LoRA。",
    turboVariant: "不同 Turbo 变体不可同时使用；请只保留一个 Turbo LoRA。",
    realismSliderVersions: "图生视频或参考脸需要去油光时，保留 Realism Slider V2，移除 V1。",
    overlappingAdultMotion: "两款 LoRA 都会改变人物动作。出现动作抽动或姿势漂移时，移除其中一款。",
    orderSuggestion: "建议将 {current} 放在 {previous} 前面；性能 LoRA 通常先加载，内容、人物和风格 LoRA 后加载。"
  },
  "zh-TW": {
    incompatible: "{name} 不相容目前的基礎模型或輸入模式。",
    retired: "{name} 已停止用於新任務；請改用目前受支援的替代 LoRA。",
    turboVariant: "不同 Turbo 變體不可同時使用；請只保留一個 Turbo LoRA。",
    realismSliderVersions: "圖生影片或參考臉部需要去油光時，保留 Realism Slider V2，移除 V1。",
    overlappingAdultMotion: "兩款 LoRA 都會改變人物動作。出現動作抽動或姿勢漂移時，移除其中一款。",
    orderSuggestion: "建議將 {current} 放在 {previous} 前面；效能 LoRA 通常先載入，內容、人物和風格 LoRA 後載入。"
  },
  "en-US": {
    incompatible: "{name} is incompatible with the current base model or input mode.",
    retired: "{name} is retired for new tasks; choose a currently supported replacement LoRA.",
    turboVariant: "Different Turbo variants cannot be used together; keep only one Turbo LoRA.",
    realismSliderVersions: "To reduce shiny skin in image-to-video or on reference faces, keep Realism Slider V2 and remove V1.",
    overlappingAdultMotion: "Both LoRAs alter character motion. Remove one if motion jitters or poses drift.",
    orderSuggestion: "Place {current} before {previous}; performance LoRAs usually load before content, character, and style LoRAs."
  }
};

function communityGuide(summary: string, recommendedStrength: string, effects: string, compatibility: string, source: string, stacking = ""): CatalogLoraLocale {
  return { guide: { summary, recommendedStrength, effects, stacking, compatibility, source }, rules: {} };
}

const communityLocales: Record<string, Record<UiLocale, CatalogLoraLocale>> = {
  "minimax-h3-mmh3-realism-slider-v2": {
    "zh-CN": communityGuide("Realism Slider V2 · Base H3", "0.75", "降低油光，保留皮肤纹理。图生视频优先试此版。", "常规 FL2VA / Ref2VA。", "voidhunter77 / Civitai"),
    "zh-TW": communityGuide("Realism Slider V2 · Base H3", "0.75", "降低油光，保留皮膚紋理。圖生影片優先試此版。", "一般 FL2VA / Ref2VA。", "voidhunter77 / Civitai"),
    "en-US": communityGuide("Realism Slider V2 · Base H3", "0.75", "Reduces shine and preserves skin texture. Try this version first for I2V.", "Standard FL2VA / Ref2VA.", "voidhunter77 / Civitai")
  },
  "minimax-h3-mmh3-realism-slider-v1": {
    "zh-CN": communityGuide("Realism Slider V1", "1.0", "轻量原版，保留毛孔和雀斑。", "常规 FL2VA / Ref2VA。", "alcaitiff / Civitai"),
    "zh-TW": communityGuide("Realism Slider V1", "1.0", "輕量原版，保留毛孔和雀斑。", "一般 FL2VA / Ref2VA。", "alcaitiff / Civitai"),
    "en-US": communityGuide("Realism Slider V1", "1.0", "Lightweight original for retaining pores and freckles.", "Standard FL2VA / Ref2VA.", "alcaitiff / Civitai")
  },
  "minimax-h3-natural-face-speech-v2": {
    "zh-CN": communityGuide("Natural Face & Speech V2 · H3", "0.7", "改善说话时的嘴形与面部动作。", "FL2VA 文生／图生视频；作者测试了英语短句。", "AdaptiveVision / Hugging Face"),
    "zh-TW": communityGuide("Natural Face & Speech V2 · H3", "0.7", "改善說話時的嘴形與臉部動作。", "FL2VA 文生／圖生影片；作者測試了英語短句。", "AdaptiveVision / Hugging Face"),
    "en-US": communityGuide("Natural Face & Speech V2 · H3", "0.7", "Targets mouth and facial movement while speaking.", "FL2VA text- and image-to-video. Author examples use short English phrases.", "AdaptiveVision / Hugging Face")
  },
  "minimax-h3-detail-slider-v1": {
    "zh-CN": communityGuide("Detail Slider V1", "0.5", "正值增强细节，负值减弱细节。范围 −2 至 +2。", "FL2VA / Ref2VA。", "alcaitiff / Kutches mirror"),
    "zh-TW": communityGuide("Detail Slider V1", "0.5", "正值增強細節，負值減弱細節。範圍 −2 至 +2。", "FL2VA / Ref2VA。", "alcaitiff / Kutches mirror"),
    "en-US": communityGuide("Detail Slider V1", "0.5", "Positive values add detail and negative values soften it. Range: −2 to +2.", "FL2VA / Ref2VA.", "alcaitiff / Kutches mirror")
  },
  "minimax-h3-mystic-xxx-v5-fl2va": {
    "zh-CN": communityGuide("Mystic XXX v5 · FL2VA", "0.8", "成人向音视频 LoRA。", "FL2VA 专用。", "alcaitiff / Civitai"),
    "zh-TW": communityGuide("Mystic XXX v5 · FL2VA", "0.8", "成人向影音 LoRA。", "FL2VA 專用。", "alcaitiff / Civitai"),
    "en-US": communityGuide("Mystic XXX v5 · FL2VA", "0.8", "Adult audiovisual LoRA.", "FL2VA weights.", "alcaitiff / Civitai")
  },
  "minimax-h3-mystic-xxx-v5-ref2va": {
    "zh-CN": communityGuide("Mystic XXX v5 · Ref2VA", "0.8", "成人向参考生成 LoRA。", "Ref2VA 专用。", "alcaitiff / Civitai"),
    "zh-TW": communityGuide("Mystic XXX v5 · Ref2VA", "0.8", "成人向參考生成 LoRA。", "Ref2VA 專用。", "alcaitiff / Civitai"),
    "en-US": communityGuide("Mystic XXX v5 · Ref2VA", "0.8", "Adult reference-generation LoRA.", "Ref2VA weights.", "alcaitiff / Civitai")
  },
  "minimax-h3-ref2v-turbo-8step-v1.1": {
    "zh-CN": communityGuide("LightX2V Ref2V Turbo 8-Step v1.1", "1.0", "八步 Euler / Simple，音画 shift 6/3。", "用于普通 Ref2VA INT8／INT4。", "LightX2V / Hugging Face", "AfterMidnight 需要 Beta。使用 AfterMidnight 时移除此项。"),
    "zh-TW": communityGuide("LightX2V Ref2V Turbo 8-Step v1.1", "1.0", "八步 Euler / Simple，影音 shift 6/3。", "用於一般 Ref2VA INT8／INT4。", "LightX2V / Hugging Face", "AfterMidnight 需要 Beta。使用 AfterMidnight 時移除此項。"),
    "en-US": communityGuide("LightX2V Ref2V Turbo 8-Step v1.1", "1.0", "Eight steps with Euler / Simple and video/audio shifts of 6/3.", "Standard Ref2VA INT8 / INT4.", "LightX2V / Hugging Face", "AfterMidnight needs Beta. Remove this adapter when using AfterMidnight.")
  },
  "minimax-h3-vbvr-pro-v2": {
    "zh-CN": communityGuide("H3 VBVR Pro V2 视觉推理 LoRA", "1.0", "强化空间与物理交互推理，减少穿模、物体复制与瞬移。无需触发词。", "常规 FL2VA / Ref2VA。", "MisticRain69 / Civitai"),
    "zh-TW": communityGuide("H3 VBVR Pro V2 視覺推理 LoRA", "1.0", "強化空間與物理互動推理，減少穿模、物體複製與瞬移。無需觸發詞。", "一般 FL2VA / Ref2VA。", "MisticRain69 / Civitai"),
    "en-US": communityGuide("H3 VBVR Pro V2 visual reasoning LoRA", "1.0", "Improves spatial and physical reasoning to reduce clipping, duplication, and teleporting. No trigger word.", "Standard FL2VA / Ref2VA.", "MisticRain69 / Civitai")
  },
  "minimax-h3-speed-slider-v1": {
    "zh-CN": communityGuide("H3 Motion Speed Slider v1.1 速度滑块", "1.0（范围 −8 至 +8）", "正值加快运动速度，负值放慢动作节奏。无需触发词。", "常规 FL2VA / Ref2VA。", "FrogOnStilts / Civitai"),
    "zh-TW": communityGuide("H3 Motion Speed Slider v1.1 速度滑塊", "1.0（範圍 −8 至 +8）", "正值加快運動速度，負值放慢動作節奏。無需觸發詞。", "一般 FL2VA / Ref2VA。", "FrogOnStilts / Civitai"),
    "en-US": communityGuide("H3 Motion Speed Slider v1.1", "1.0 (range −8 to +8)", "Positive values speed up motion and negative values slow it down. No trigger word.", "Standard FL2VA / Ref2VA.", "FrogOnStilts / Civitai")
  },
  "minimax-h3-mpov-v1": {
    "zh-CN": communityGuide("MMH3 First-Person POV (MPOV) 第一人称视角 LoRA", "0.8", "增强第一人称 POV 镜头与主观视角连贯性；自动注入触发词 mpov, first-person perspective pov video。", "常规 FL2VA / Ref2VA。", "rmanb2 / Civitai"),
    "zh-TW": communityGuide("MMH3 First-Person POV (MPOV) 第一人稱視角 LoRA", "0.8", "增強第一人稱 POV 鏡頭與主觀視角連貫性；自動注入觸發詞 mpov, first-person perspective pov video。", "一般 FL2VA / Ref2VA。", "rmanb2 / Civitai"),
    "en-US": communityGuide("MMH3 First-Person POV (MPOV)", "0.8", "Strengthens first-person POV framing and subjective camera continuity; automatically injects mpov, first-person perspective pov video.", "Standard FL2VA / Ref2VA.", "rmanb2 / Civitai")
  },
  "minimax-h3-kissing-together-v1": {
    "zh-CN": communityGuide("Kissing Together v1 接吻专用 LoRA", "0.8", "优化双人贴近接吻的面部与嘴部过渡；自动注入触发词 kiss_tg。", "常规 FL2VA / Ref2VA。", "Ai_Art_Vision / Civitai"),
    "zh-TW": communityGuide("Kissing Together v1 接吻專用 LoRA", "0.8", "最佳化雙人貼近接吻的臉部與嘴部過渡；自動注入觸發詞 kiss_tg。", "一般 FL2VA / Ref2VA。", "Ai_Art_Vision / Civitai"),
    "en-US": communityGuide("Kissing Together v1 · H3", "0.8", "Improves close-contact kissing facial and lip transitions; automatically injects kiss_tg.", "Standard FL2VA / Ref2VA.", "Ai_Art_Vision / Civitai")
  },
  "minimax-h3-unlocked-v3": {
    "zh-CN": communityGuide("MiniMax H3 NSFW Unlocked V3", "0.8", "V3 采用更高分辨率的视频训练，无需触发词。", "FL2VA / Ref2VA。", "The_Midnight_Lab / Civitai"),
    "zh-TW": communityGuide("MiniMax H3 NSFW Unlocked V3", "0.8", "V3 採用更高解析度的影片訓練，無需觸發詞。", "FL2VA / Ref2VA。", "The_Midnight_Lab / Civitai"),
    "en-US": communityGuide("MiniMax H3 NSFW Unlocked V3", "0.8", "V3 was trained on higher-resolution video. No trigger word.", "FL2VA / Ref2VA.", "The_Midnight_Lab / Civitai")
  },
  "minimax-h3-hmnsfw-aio-v25": {
    "zh-CN": communityGuide("HMNSFW AIO v2.5 轻量成人综合 LoRA", "0.8（作者建议 0.5–0.9）", "自动添加 hmmotion。作者推荐用完整句子描述动作，少用标签。", "作者推荐图生视频。", "HearmemanAI / Hugging Face"),
    "zh-TW": communityGuide("HMNSFW AIO v2.5 輕量成人綜合 LoRA", "0.8（作者建議 0.5–0.9）", "自動加入 hmmotion。作者建議用完整句子描述動作，少用標籤。", "作者推薦圖生影片。", "HearmemanAI / Hugging Face"),
    "en-US": communityGuide("HMNSFW AIO v2.5 lightweight adult LoRA", "0.8 (author range 0.5–0.9)", "Adds hmmotion automatically. The author recommends describing the motion in full sentences.", "The author recommends image-to-video.", "HearmemanAI / Hugging Face")
  },
  "minimax-h3-hmbreasts-v2": {
    "zh-CN": communityGuide("HMBreasts v2 · H3 胸部形态 LoRA", "0.8", "按作者的 V2 示例，在自然句中用 tits 描述大小和形状。", "FL2VA / Ref2VA。", "HearmemanAI / Hugging Face"),
    "zh-TW": communityGuide("HMBreasts v2 · H3 胸部形態 LoRA", "0.8", "依作者的 V2 範例，在自然句中用 tits 描述大小和形狀。", "FL2VA / Ref2VA。", "HearmemanAI / Hugging Face"),
    "en-US": communityGuide("HMBreasts v2 · H3 chest shape LoRA", "0.8", "In V2, describe size and shape in plain prose using tits, as in the author's examples.", "FL2VA / Ref2VA.", "HearmemanAI / Hugging Face")
  },
};

export function loraLocaleFor(id: string, locale: UiLocale = "zh-CN"): CatalogLoraLocale | undefined {
  return communityLocales[id]?.[locale] ??
    (locale === "en-US" ? enUS[id] : locale === "zh-TW" ? zhTWLoraLocales[id] : undefined) ?? zhCN[id];
}

export function loraRuleText(
  id: string,
  key: string,
  locale: UiLocale = "zh-CN"
): string {
  return loraLocaleFor(id, locale)?.rules[key] ??
    loraLocaleFor(id, "zh-CN")?.rules[key] ??
    genericRules[locale][key] ??
    genericRules["zh-CN"][key] ??
    key;
}
