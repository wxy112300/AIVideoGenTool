import type { CatalogModelEntry } from "../types.js";
import {
  IMAGE_LORA_DEFINITIONS,
  VIDEO_LORA_DEFINITIONS
} from "../loras/definitions.js";

const catalogLocales: Record<string, CatalogModelEntry["locales"]> = {
  "minimax-h3-mmh3-realism-slider-v2": {
    "zh-CN": { name: "MMH3 Realism Slider V2 · Base H3", description: "图生视频优先。减轻参考脸的油光，保留皮肤纹理。" },
    "zh-TW": { name: "MMH3 Realism Slider V2 · Base H3", description: "圖生影片優先。減輕參考臉部的油光，保留皮膚紋理。" },
    "en-US": { name: "MMH3 Realism Slider V2 · Base H3", description: "Try this first for I2V. Reduces shiny skin while preserving texture." }
  },
  "minimax-h3-mmh3-realism-slider-v1": {
    "zh-CN": { name: "MMH3 Realism Slider V1", description: "轻量原版。柔化油亮高光，保留毛孔和雀斑。" },
    "zh-TW": { name: "MMH3 Realism Slider V1", description: "輕量原版。柔化油亮高光，保留毛孔和雀斑。" },
    "en-US": { name: "MMH3 Realism Slider V1", description: "Lightweight original. Softens shine while retaining pores and freckles." }
  },
  "minimax-h3-natural-face-speech-v2": {
    "zh-CN": { name: "Natural Face & Speech V2 · H3", description: "改善说话时的口型和面部动作。作者主要验证英语短句。" },
    "zh-TW": { name: "Natural Face & Speech V2 · H3", description: "改善說話時的嘴形和臉部動作。作者主要驗證英語短句。" },
    "en-US": { name: "Natural Face & Speech V2 · H3", description: "Targets mouth and facial movement during speech. Tested by the author with English phrases." }
  },
  "minimax-h3-detail-slider-v1": {
    "zh-CN": { name: "MMH3 Detail Slider V1", description: "正值增加纹理和细节，负值减弱细节。" },
    "zh-TW": { name: "MMH3 Detail Slider V1", description: "正值增加紋理和細節，負值減弱細節。" },
    "en-US": { name: "MMH3 Detail Slider V1", description: "Positive values add texture and detail. Negative values soften them." }
  },
  "minimax-h3-mystic-xxx-v5-fl2va": {
    "zh-CN": { name: "Mystic XXX v5 · FL2VA", description: "成人向音视频 LoRA，FL2VA 专用权重。" },
    "zh-TW": { name: "Mystic XXX v5 · FL2VA", description: "成人向影音 LoRA，FL2VA 專用權重。" },
    "en-US": { name: "Mystic XXX v5 · FL2VA", description: "Adult audiovisual LoRA for FL2VA." }
  },
  "minimax-h3-mystic-xxx-v5-ref2va": {
    "zh-CN": { name: "Mystic XXX v5 · Ref2VA", description: "成人向参考生成 LoRA，Ref2VA 专用权重。" },
    "zh-TW": { name: "Mystic XXX v5 · Ref2VA", description: "成人向參考生成 LoRA，Ref2VA 專用權重。" },
    "en-US": { name: "Mystic XXX v5 · Ref2VA", description: "Adult reference-generation LoRA for Ref2VA." }
  },
  "minimax-h3-vbvr-pro-v2": {
    "zh-CN": { name: "H3 VBVR Pro V2", description: "视觉与物理空间推理 LoRA，减少多主体穿模、物体复制与瞬移。" },
    "zh-TW": { name: "H3 VBVR Pro V2", description: "視覺與物理空間推理 LoRA，減少多主體穿模、物體複製與瞬移。" },
    "en-US": { name: "H3 VBVR Pro V2", description: "Visual and physical reasoning LoRA to reduce clipping, duplication, and teleporting." }
  },
  "minimax-h3-speed-slider-v1": {
    "zh-CN": { name: "H3 Motion Speed Slider v1.1", description: "运动节奏滑块（−8 至 +8）：正值加快运动，负值放慢动作。" },
    "zh-TW": { name: "H3 Motion Speed Slider v1.1", description: "運動節奏滑塊（−8 至 +8）：正值加快運動，負值放慢動作。" },
    "en-US": { name: "H3 Motion Speed Slider v1.1", description: "Motion speed slider (−8 to +8): positive values speed up motion, negative values slow it down." }
  },
  "minimax-h3-mpov-v1": {
    "zh-CN": { name: "MMH3 First-Person POV (MPOV)", description: "第一人称 POV 视角控制 LoRA，自动注入触发词 mpov, first-person perspective pov video。" },
    "zh-TW": { name: "MMH3 First-Person POV (MPOV)", description: "第一人稱 POV 視角控制 LoRA，自動注入觸發詞 mpov, first-person perspective pov video。" },
    "en-US": { name: "MMH3 First-Person POV (MPOV)", description: "First-person POV camera LoRA with automatic mpov, first-person perspective pov video trigger." }
  },
  "minimax-h3-kissing-together-v1": {
    "zh-CN": { name: "Kissing Together v1 · H3", description: "专用接吻动作 LoRA，自动注入触发词 kiss_tg，减少贴脸融合变形。" },
    "zh-TW": { name: "Kissing Together v1 · H3", description: "專用接吻動作 LoRA，自動注入觸發詞 kiss_tg，減少貼臉融合變形。" },
    "en-US": { name: "Kissing Together v1 · H3", description: "Dedicated kissing LoRA with automatic kiss_tg trigger to reduce close-face fusion." }
  },
  "minimax-h3-unlocked-v3": {
    "zh-CN": { name: "MiniMax H3 NSFW Unlocked V3", description: "稳定版 V3 通用成人向动作与无审查 LoRA，适用于 FL2VA 与 Ref2VA。" },
    "zh-TW": { name: "MiniMax H3 NSFW Unlocked V3", description: "穩定版 V3 通用成人向動作與無審查 LoRA，適用於 FL2VA 與 Ref2VA。" },
    "en-US": { name: "MiniMax H3 NSFW Unlocked V3", description: "Stable V3 general adult motion and uncensored LoRA for FL2VA and Ref2VA." }
  },
  "minimax-h3-hmnsfw-aio-v25": {
    "zh-CN": { name: "HMNSFW AIO v2.5", description: "约 82 MB 轻量级成人向综合 LoRA，适用于 FL2VA 与 Ref2VA。" },
    "zh-TW": { name: "HMNSFW AIO v2.5", description: "約 82 MB 輕量級成人向綜合 LoRA，適用於 FL2VA 與 Ref2VA。" },
    "en-US": { name: "HMNSFW AIO v2.5", description: "Compact ~82 MB all-in-one adult LoRA for FL2VA and Ref2VA." }
  },
  "minimax-h3-hmbreasts-v2": {
    "zh-CN": { name: "HMBreasts v2 · H3", description: "通过提示词控制胸部的大小和形状。" },
    "zh-TW": { name: "HMBreasts v2 · H3", description: "透過提示詞控制胸部的大小和形狀。" },
    "en-US": { name: "HMBreasts v2 · H3", description: "Controls chest size and shape through the prompt." }
  },
  "minimax-h3-ref2v-turbo-8step-v1.1": {
    "zh-CN": { name: "LightX2V Ref2V Turbo 8-Step v1.1 · 768p", description: "Ref2VA 八步选项，Euler + Simple，音画 shift 6/3。" },
    "zh-TW": { name: "LightX2V Ref2V Turbo 8-Step v1.1 · 768p", description: "Ref2VA 八步選項，Euler + Simple，影音 shift 6/3。" },
    "en-US": { name: "LightX2V Ref2V Turbo 8-Step v1.1 · 768p", description: "Ref2VA eight-step option with Euler / Simple and video/audio shifts of 6/3." }
  },
  "minimax-h3-hmnsfw-extreme-realism-v3": {
    "zh-CN": { name: "HMNSFW Extreme Realism v3", badge: "H3 FL2VA / R2V · NSFW", description: "用于 MiniMax H3 FL2VA 和 Ref2VA INT8 的内容 LoRA，默认强度 0.8，无触发词。" },
    "zh-TW": { name: "HMNSFW Extreme Realism v3", badge: "H3 FL2VA / R2V · NSFW", description: "適用於 MiniMax H3 FL2VA 和 Ref2VA INT8 的內容 LoRA，預設強度 0.8，無觸發詞。" },
    "en-US": { name: "HMNSFW Extreme Realism v3", badge: "H3 FL2VA / R2V · NSFW", description: "Content LoRA for MiniMax H3 FL2VA and Ref2VA INT8 with strength 0.8 by default and no trigger word." }
  },
  "minimax-h3-faceswap-ref2va-v1": {
    "zh-CN": { name: "MiniMax H3 FaceSwap · Ref2VA v1", badge: "H3 R2V · 视频换脸", description: "UntMods 的 H3 Ref2VA 换脸 LoRA。提供一段原视频和至少一张紧裁参考人脸，默认强度 1.0，执行时补齐 Faceswap；输出为重新生成的视频。" },
    "zh-TW": { name: "MiniMax H3 FaceSwap · Ref2VA v1", badge: "H3 R2V · 影片換臉", description: "UntMods 的 H3 Ref2VA 換臉 LoRA。提供一段原影片與至少一張緊裁參考人臉，預設強度 1.0，執行時補齊 Faceswap；輸出為重新生成的影片。" },
    "en-US": { name: "MiniMax H3 FaceSwap · Ref2VA v1", badge: "H3 R2V · video face swap", description: "UntMods' H3 Ref2VA face-swap LoRA. Supply one source video and at least one tightly cropped reference face; defaults to strength 1.0 and adds a missing Faceswap trigger. The output is a regenerated video." }
  },
  "h3-pdd-fl2va-8step": {
    "zh-CN": { name: "MiniMax H3 PDD FL2VA · 8 步", badge: "H3 专属 · PDD 加速", description: "ComfyUI 0.35 原生 PDD output head bank 路线；普通 LoRA loader、8 步 Euler + Simple，配套 pruned INT8 FL2VA 基座。" },
    "zh-TW": { name: "MiniMax H3 PDD FL2VA · 8 步", badge: "H3 專屬 · PDD 加速", description: "ComfyUI 0.35 原生 PDD output head bank 路線；普通 LoRA loader、8 步 Euler + Simple，搭配 pruned INT8 FL2VA 基座。" },
    "en-US": { name: "MiniMax H3 PDD FL2VA · eight-step", badge: "H3 only · PDD acceleration", description: "Native ComfyUI 0.35 PDD output-head-bank path using the stock LoRA loader, eight-step Euler + Simple, and the pruned INT8 FL2VA base." }
  },
  "h3-pdd-ref2va-8step": {
    "zh-CN": { name: "MiniMax H3 PDD Ref2VA · 8 步", badge: "H3 R2V 专属 · PDD 加速", description: "ComfyUI 0.35 原生 PDD output head bank R2V 路线；普通 LoRA loader、8 步 Euler + Simple，配套 pruned INT8 Ref2VA 基座。" },
    "zh-TW": { name: "MiniMax H3 PDD Ref2VA · 8 步", badge: "H3 R2V 專屬 · PDD 加速", description: "ComfyUI 0.35 原生 PDD output head bank R2V 路線；普通 LoRA loader、8 步 Euler + Simple，搭配 pruned INT8 Ref2VA 基座。" },
    "en-US": { name: "MiniMax H3 PDD Ref2VA · eight-step", badge: "H3 R2V only · PDD acceleration", description: "Native ComfyUI 0.35 PDD output-head-bank R2V path using the stock LoRA loader, eight-step Euler + Simple, and the pruned INT8 Ref2VA base." }
  },
  "minimax-h3-turbo-sla-4step": {
    "zh-CN": { name: "MiniMax H3 Turbo-SLA · 4 步", badge: "H3 专属 · 极速", description: "官方 768p 四步稀疏注意力 Turbo LoRA，需要 H3 SLA Attention 节点；追求最快速度时优先考虑。" },
    "zh-TW": { name: "MiniMax H3 Turbo-SLA · 4 步", badge: "H3 專屬 · 極速", description: "官方 768p 四步稀疏注意力 Turbo LoRA，需要 H3 SLA Attention 節點；追求最快速度時優先考慮。" },
    "en-US": { name: "MiniMax H3 Turbo-SLA · four-step", badge: "H3 only · fastest", description: "Official 768p four-step sparse-attention Turbo LoRA requiring the H3 SLA Attention node; prioritize it for the fastest path." }
  },
  "minimax-h3-lightx2v-turbo-4step-768p-v1.2": {
    "zh-CN": { name: "LightX2V Turbo 4-Step v1.3 · 768p", badge: "H3 专属 · 4 步快速", description: "官方 FL2VA v1.3 四步 768p，Euler + Simple，video/audio shift 6/3。" },
    "zh-TW": { name: "LightX2V Turbo 4-Step v1.3 · 768p", badge: "H3 專屬 · 4 步快速", description: "官方 FL2VA v1.3 四步 768p，Euler + Simple，video/audio shift 6/3。" },
    "en-US": { name: "LightX2V Turbo 4-Step v1.3 · 768p", badge: "H3 only · fast four-step", description: "Official FL2VA v1.3 four-step 768p, Euler + Simple, video/audio shifts 6/3." }
  },
  "minimax-h3-camera-motion-v1": {
    "zh-CN": { name: "MiniMax H3 Camera Motion v1", badge: "H3 专属 · 运镜", description: "社区运镜 LoRA，增强推近、拉远、环绕、跟拍和航拍等镜头运动；可配合提示词表达光学景深、镜头衰减和克制的手持微抖。" },
    "zh-TW": { name: "MiniMax H3 Camera Motion v1", badge: "H3 專屬 · 運鏡", description: "社群運鏡 LoRA，增強推近、拉遠、環繞、跟拍與航拍等鏡頭運動；可配合提示詞表達光學景深、鏡頭衰減與克制的手持微抖。" },
    "en-US": { name: "MiniMax H3 Camera Motion v1", badge: "H3 only · camera motion", description: "A community camera-motion LoRA for stronger push-ins, pull-outs, orbits, tracking shots, and aerial movement, with prompt guidance for optical depth of field, lens falloff, and restrained handheld micro-shake." }
  },
  "minimax-h3-360-orbit": {
    "zh-CN": { name: "MiniMax H3 360° Orbit", badge: "H3 专属 · 360° 运镜", description: "让相机绕静止主体连续旋转 360° 并回到起始帧；FL2VA 首尾使用同一张图，建议 768×768、73 帧、28 步、强度 1.0。" },
    "zh-TW": { name: "MiniMax H3 360° Orbit", badge: "H3 專屬 · 360° 運鏡", description: "讓相機繞靜止主體連續旋轉 360° 並回到起始幀；FL2VA 首尾使用同一張圖，建議 768×768、73 幀、28 步、強度 1.0。" },
    "en-US": { name: "MiniMax H3 360° Orbit", badge: "H3 only · 360° orbit", description: "Creates a continuous frozen-time 360° camera orbit that returns to the starting frame; use the same image for both FL2VA endpoints at 768×768, 73 frames, 28 steps, and strength 1.0." }
  },
  "minimax-h3-cinematic-realism": {
    "zh-CN": { name: "MiniMax H3 Cinematic Realism V2", badge: "H3 专属 · 电影质感", description: "强化电影光影、肤质和景深，改善连续运镜与长镜头稳定性。" },
    "zh-TW": { name: "MiniMax H3 Cinematic Realism V2", badge: "H3 專屬 · 電影質感", description: "強化電影光影、膚質和景深，改善連續運鏡與長鏡頭穩定性。" },
    "en-US": { name: "MiniMax H3 Cinematic Realism V2", badge: "H3 only · cinematic grade", description: "Enhances cinematic light, skin texture, and depth of field, and targets steadier long takes." }
  },
  "minimax-h3-better-human-motion": {
    "zh-CN": { name: "MiniMax H3 Better Human Motion", badge: "H3 专属 · 人体动作", description: "增强更自然、更连贯的人体动作和身体运动；不需要额外触发词。" },
    "zh-TW": { name: "MiniMax H3 Better Human Motion", badge: "H3 專屬 · 人體動作", description: "增強更自然、更連貫的人體動作和身體運動；不需要額外觸發詞。" },
    "en-US": { name: "MiniMax H3 Better Human Motion", badge: "H3 only · human motion", description: "Improves natural, consistent body movement and action timing without an additional trigger word." }
  },
  "minimax-h3-equi360": {
    "zh-CN": { name: "MiniMax H3 Equirectangular 360°", badge: "H3 专属 · 360° 全景", description: "生成 360° 等距柱状全景视频；触发词：equirect360。推荐 21:9、768p T2VA，输出需再封装为 2:1 球面视频。" },
    "zh-TW": { name: "MiniMax H3 Equirectangular 360°", badge: "H3 專屬 · 360° 全景", description: "生成 360° 等距柱狀全景影片；觸發詞：equirect360。建議 21:9、768p T2VA，輸出需再封裝為 2:1 球面影片。" },
    "en-US": { name: "MiniMax H3 Equirectangular 360°", badge: "H3 only · 360° panorama", description: "Generates 360° equirectangular video; trigger: equirect360. Use the 21:9 768p T2VA path, then package the output as 2:1 spherical video." }
  },
  "minimax-h3-vr180-sbs": {
    "zh-CN": { name: "MiniMax H3 VR180 SBS 立体", badge: "H3 专属 · VR180 立体", description: "生成左右眼并排的 VR180 立体视频；触发词：vr180sbs。推荐 21:9、768p、强度 1.0，输出需拉伸为 2:1 并写入立体球面元数据。" },
    "zh-TW": { name: "MiniMax H3 VR180 SBS 立體", badge: "H3 專屬 · VR180 立體", description: "生成左右眼並排的 VR180 立體影片；觸發詞：vr180sbs。建議 21:9、768p、強度 1.0，輸出需拉伸為 2:1 並寫入立體球面中繼資料。" },
    "en-US": { name: "MiniMax H3 VR180 SBS stereo", badge: "H3 only · VR180 stereo", description: "Generates side-by-side left/right-eye VR180 stereo video; trigger: vr180sbs. Use 21:9, 768p, and strength 1.0, then stretch to 2:1 and add spherical stereo metadata." }
  },
  "minimax-h3-turbo-v4-step600-ema-pruned": {
    "zh-CN": { name: "MiniMax H3 Turbo v4 · step600 EMA", badge: "H3 专属 · 综合首选", description: "社区 v4 step600 EMA pruned Turbo，建议 8 步，当前作为综合质量、稳定性和速度的首选。" },
    "zh-TW": { name: "MiniMax H3 Turbo v4 · step600 EMA", badge: "H3 專屬 · 綜合首選", description: "社群 v4 step600 EMA pruned Turbo，建議 8 步，目前作為綜合品質、穩定性與速度的首選。" },
    "en-US": { name: "MiniMax H3 Turbo v4 · step600 EMA", badge: "H3 only · overall pick", description: "A community v4 step600 EMA pruned Turbo and the current overall pick for quality, stability, and speed." }
  },
  "minimax-h3-lightx2v-turbo-8step-v1": {
    "zh-CN": { name: "LightX2V Turbo 8-Step v1.2 · 768p", badge: "H3 专属 · 8 步质量备选", description: "官方 FL2VA v1.2 八步 768p，Euler + Simple，video/audio shift 6/3。" },
    "zh-TW": { name: "LightX2V Turbo 8-Step v1.2 · 768p", badge: "H3 專屬 · 8 步品質備選", description: "官方 FL2VA v1.2 八步 768p，Euler + Simple，video/audio shift 6/3。" },
    "en-US": { name: "LightX2V Turbo 8-Step v1.2 · 768p", badge: "H3 only · eight-step fallback", description: "Official FL2VA v1.2 eight-step 768p, Euler + Simple, video/audio shifts 6/3." }
  },
  "minimax-h3-ref2v-turbo-4step-v01": {
    "zh-CN": { name: "LightX2V Ref2V Turbo 4-Step v1.0 · 768p", badge: "H3 R2V 专属 · 性能", description: "官方 Ref2VA v1.0 四步 768p，Euler + Simple，video/audio shift 12/3。" },
    "zh-TW": { name: "LightX2V Ref2V Turbo 4-Step v1.0 · 768p", badge: "H3 R2V 專屬 · 效能", description: "官方 Ref2VA v1.0 四步 768p，Euler + Simple，video/audio shift 12/3。" },
    "en-US": { name: "LightX2V Ref2V Turbo 4-Step v1.0 · 768p", badge: "H3 R2V only · performance", description: "Official Ref2VA v1.0 four-step 768p, Euler + Simple, video/audio shifts 12/3." }
  },
  "minimax-h3-after-midnight-ref2va-nsfw": {
    "zh-CN": { name: "AfterMidnight NSFW · Ref2VA v1.2", badge: "H3 R2V 专属 · NSFW", description: "当前确认的 AfterMidnight v1.2 内容 LoRA，仅适用于 MiniMax H3 Ref2VA。" },
    "zh-TW": { name: "AfterMidnight NSFW · Ref2VA v1.2", badge: "H3 R2V 專屬 · NSFW", description: "目前確認的 AfterMidnight v1.2 內容 LoRA，僅適用於 MiniMax H3 Ref2VA。" },
    "en-US": { name: "AfterMidnight NSFW · Ref2VA v1.2", badge: "H3 R2V only · NSFW", description: "The currently confirmed AfterMidnight v1.2 content LoRA for MiniMax H3 Ref2VA only." }
  },
  "minimax-h3-realism-people": {
    "zh-CN": { name: "MiniMax H3 Realism People", badge: "H3 专属 · 皮肤/人物写实", description: "增强自然皮肤纹理、毛孔、透光感和人物表演，缓解油光与塑料感；同时改善手部活动、电影灯光和轻微纪录片式镜头感。" },
    "zh-TW": { name: "MiniMax H3 Realism People", badge: "H3 專屬 · 皮膚/人物寫實", description: "增強自然皮膚紋理、毛孔、透光感與人物表演，減少油光與塑料感；同時改善手部活動、電影燈光和輕微紀錄片式鏡頭感。" },
    "en-US": { name: "MiniMax H3 Realism People", badge: "H3 only · skin/people realism", description: "Improves natural skin texture, pores, translucency, and human performance while reducing oily or plastic-looking skin; it also helps hands, film lighting, and subtle documentary camera motion." }
  },
  "minimax-h3-facial-realism-closeup": {
    "zh-CN": { name: "MiniMax H3 Facial Realism CloseUp", badge: "H3 专属 · 人脸特写", description: "增强人脸特写的皮肤纹理、眼神与微表情；触发词：Facial Realism。" },
    "zh-TW": { name: "MiniMax H3 Facial Realism CloseUp", badge: "H3 專屬 · 人臉特寫", description: "增強人臉特寫的皮膚紋理、眼神與微表情；觸發詞：Facial Realism。" },
    "en-US": { name: "MiniMax H3 Facial Realism CloseUp", badge: "H3 only · facial close-up", description: "Enhances close-up facial realism, skin texture, eyes, and micro-expressions; trigger: Facial Realism." }
  },
  "qwen-image-2-1-bfs-head-v1-1": {
    "zh-CN": { name: "Qwen Image 2.1 · BFS Head V1.1", badge: "Qwen 2.1 · 换脸/整头", description: "社区 BFS 整头替换 LoRA（包含头发）。Picture 1 放目标底图，Picture 2 放参考人脸；默认强度 1.0，添加时给空 Prompt 填入可编辑的换头指令。" },
    "zh-TW": { name: "Qwen Image 2.1 · BFS Head V1.1", badge: "Qwen 2.1 · 換臉/整頭", description: "社群 BFS 整頭替換 LoRA（包含頭髮）。Picture 1 放目標底圖，Picture 2 放參考人臉；預設強度 1.0，新增時給空 Prompt 填入可編輯的換頭指令。" },
    "en-US": { name: "Qwen Image 2.1 · BFS Head V1.1", badge: "Qwen 2.1 · face/head swap", description: "Community BFS head replacement, including hair. Picture 1 is the target image; Picture 2 is the reference face/head. Defaults to strength 1.0 and fills an empty prompt with an editable head-swap instruction when added." }
  },
  "qwen-image-2-1-fix": {
    "zh-CN": { name: "Qwen Image 2.1 · Fix", badge: "Qwen 2.1 · 质量修复", description: "Qwen Image 2.1 的社区 Fix 适配器；优先改善颜色、细节纹理和手部稳定性，并自动启用 APG、FreSca 与官方推荐采样设置。" },
    "zh-TW": { name: "Qwen Image 2.1 · Fix", badge: "Qwen 2.1 · 品質修復", description: "Qwen Image 2.1 的社群 Fix 適配器；優先改善色彩、細節紋理與手部穩定性，並自動啟用 APG、FreSca 與官方建議取樣設定。" },
    "en-US": { name: "Qwen Image 2.1 · Fix", badge: "Qwen 2.1 · quality fix", description: "A community Fix adapter for Qwen Image 2.1 that targets washed-out color, fine texture, and hand stability while enabling the recommended APG, FreSca, and sampling settings." }
  },
  "qwen-image-2-1-anyangle": {
    "zh-CN": { name: "Qwen Image 2.1 · AnyAngle", badge: "Qwen 2.1 · 任意视角", description: "Qwen Image 2.1 的官方 AnyAngle 视角控制 LoRA。Picture 1 放目标视角粗渲染，Picture 2 放原图；固定强度 1.0，使用官方两图相机角度 Prompt。" },
    "zh-TW": { name: "Qwen Image 2.1 · AnyAngle", badge: "Qwen 2.1 · 任意視角", description: "Qwen Image 2.1 的官方 AnyAngle 視角控制 LoRA。Picture 1 放目標視角粗渲染，Picture 2 放原圖；固定強度 1.0，使用官方兩圖相機角度 Prompt。" },
    "en-US": { name: "Qwen Image 2.1 · AnyAngle", badge: "Qwen 2.1 · arbitrary view", description: "Official AnyAngle camera-view LoRA for Qwen Image 2.1. Put the target-view coarse render in Picture 1 and the original image in Picture 2; use strength 1.0 and the official two-image camera-angle prompt." }
  },
  "qwen-image-2-1-lighting-blend": {
    "zh-CN": { name: "Qwen Image 2.1 · 光影溶图", badge: "Qwen 2.1 · 光影融合", description: "RunningHub 的 Qwen Image 2.1 光影融合 LoRA，触发词 pengyu；改善产品或物体与背景之间的光照、反射高光和接触阴影。" },
    "zh-TW": { name: "Qwen Image 2.1 · 光影溶圖", badge: "Qwen 2.1 · 光影融合", description: "RunningHub 的 Qwen Image 2.1 光影融合 LoRA，觸發詞 pengyu；改善產品或物體與背景之間的光照、反射高光與接觸陰影。" },
    "en-US": { name: "Qwen Image 2.1 · Lighting Blend", badge: "Qwen 2.1 · lighting blend", description: "RunningHub's Qwen Image 2.1 lighting-blend LoRA. It uses the pengyu trigger to improve lighting, specular highlights, spatial depth, and contact shadows when merging a product or object into a background." }
  },
};

const videoLoraModelEntries: CatalogModelEntry[] = VIDEO_LORA_DEFINITIONS.map((lora) => ({
  definition: {
    id: lora.id,
    family: lora.modelFamily,
    variant: lora.variant,
    category: "lora",
    adapterId: "video-lora",
    order: lora.catalogOrder,
    retired: lora.retired,
    inputModes: lora.compatibleInputModes,
    scan: lora.scan
  },
  locales: catalogLocales[lora.id] ?? {
    "zh-CN": { name: lora.name },
    "zh-TW": { name: lora.name },
    "en-US": { name: lora.name }
  }
}));

const imageLoraModelEntries: CatalogModelEntry[] = IMAGE_LORA_DEFINITIONS.map((lora) => ({
  definition: {
    id: lora.id,
    family: lora.modelFamily,
    category: "lora",
    adapterId: "image-lora",
    order: lora.catalogOrder,
    inputModes: lora.compatibleInputModes,
    scan: lora.scan
  },
  locales: catalogLocales[lora.id] ?? {
    "zh-CN": { name: lora.name },
    "zh-TW": { name: lora.name },
    "en-US": { name: lora.name }
  }
}));

export const loraModelEntries: CatalogModelEntry[] = [
  ...videoLoraModelEntries,
  ...imageLoraModelEntries
];
