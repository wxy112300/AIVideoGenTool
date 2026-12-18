import type { UiLocale } from "../../types.js";
import { zhTWWorkflowMessages } from "./workflow-messages.zh-TW.js";

export type WorkflowMessageKey =
  | "serializerApi"
  | "serializerUnique"
  | "continuumFirstSource"
  | "continuumFirstResolution"
  | "continuumRegeneratePrompt"
  | "continuumChunkBody"
  | "pddWorkflowRequired"
  | "h3PolicyUnavailable"
  | "h3OutputBudget"
  | "h3ContinuationTimelineMissing"
  | "h3ContinuationBodyOnly"
  | "h3ExpansionTimelineMissing"
  | "revisionPrecedingMissing"
  | "revisionAnnotationMissing"
  | "revisionReservedMarker"
  | "revisionAdjacent"
  | "revisionAnchorMissing"
  | "revisionOverlap"
  | "revisionResultMissing"
  | "revisionResultInvalid"
  | "revisionUnchanged"
  | "referenceAutoMode"
  | "referenceAutoMedia"
  | "h3ExpansionWordsWarning"
  | "h3ExpansionCharactersWarning"
  | "h3ExpansionSourceLengthWarning"
  | "spectrumConsumersMissing"
  | "spectrumOutputUnknown"
  | "spectrumOutputsDiffer"
  | "h3PatchConsumersMissing"
  | "h3PatchOutputsDiffer"
  | "h3PatchChainUnknown"
  | "h3PatchChainCycle"
  | "h3PatchDuplicate"
  | "h3MemoryChunkRowsInvalid"
  | "h3MemoryPlanRejected"
  | "h3AttentionConflict"
  | "h3PatchUnreachable"
  | "loraChainUnknown"
  | "loraChainsDiffer"
  | "loraChainCycle"
  | "slaConsumersMissing"
  | "slaOutputUnknown"
  | "slaOutputsDiffer"
  | "missingExtensionPlaceholders"
  | "workflowRootInvalid"
  | "missingExtensionSampler"
  | "missingWorkflowLoader"
  | "ggufPatchOnDevice"
  | "missingDualClipLoader"
  | "missingVaeLoader"
  | "missingVramDebug"
  | "missingTiledVae"
  | "durationFpsInvalid"
  | "durationLimit"
  | "resolutionLimit"
  | "frameBudget"
  | "h3SafeGuidance"
  | "h3BalancedGuidance"
  | "h3HeavyGuidance"
  | "h3FrameRange"
  | "continuumDurationFrozen"
  | "currentModel"
  | "modelFrameBudget"
  | "q3NoExtension"
  | "sourceVideoMissing"
  | "trimInvalid"
  | "h3BoundarySummary"
  | "motionContextMinimum"
  | "motionContextSpectrum"
  | "motionContextBudget"
  | "motionContextSummary"
  | "continuumMinimum"
  | "continuumDurationMinimum"
  | "continuumEndRequired"
  | "continuumBudget"
  | "continuumSummary"
  | "continuumV38Summary"
  | "sulphurOnly"
  | "contextMinimum"
  | "sulphurResolution"
  | "sulphurUnload"
  | "sulphurBudget"
  | "sulphurSummary"
  | "apiRootInvalid"
  | "uiWorkflowDetected"
  | "workflowEmpty"
  | "nodeNotObject"
  | "nodeClassMissing"
  | "nodeInputsMissing"
  | "promptPlaceholderMissing"
  | "mediaPlaceholderMissing"
  | "seedPlaceholderMissing"
  | "filenamePlaceholderMissing";

type RuntimeParams = Record<string, string | number>;
export type WorkflowLocale = Record<WorkflowMessageKey, string>;

const zhCN: WorkflowLocale = {
  serializerApi: "H3 AV serializer 只能附加到 API-format workflow。",
  serializerUnique: "H3 AV serializer 无法确定唯一最终 joint latent（找到 {count} 个）。",
  continuumFirstSource: "Continuum Run 缺少最初的首帧来源，不能用当前末帧替换后继续。",
  continuumFirstResolution: "Continuum 首帧来源不支持原生高分辨率二次采样档。",
  continuumRegeneratePrompt: "官方重抽本段必须保留原提示词；修改正文不属于此操作支持的重抽。",
  continuumChunkBody: "Continuum 每段提示词必须是非空 Chunk body，不能嵌套 Timeline 标题。",
  pddWorkflowRequired: "PDD Acc 需要包含 KSamplerSelect、BasicScheduler 与 BasicGuider 的原生 H3 工作流；Ref2VA 还需要 MiniMaxH3ReferenceToVideo。",
  h3PolicyUnavailable: "H3 执行策略不可用：{reasons}",
  h3OutputBudget: "{backend} 当前节点最多输出 {maximum} token，本次需要 {requested}。请在设置中更新对应节点并重启服务，或手动选择容量足够的增强模型。",
  h3ContinuationTimelineMissing: "Continuum 提示词增强未返回 integrated_multimodal_description 主时间线，无法确认单镜头接续；结果没有保存，原提示词已保持不变。",
  h3ContinuationBodyOnly: "Continuum 提示词增强只能返回当前 Chunk body，不能改写整份 Timeline。",
  h3ExpansionTimelineMissing: "影视细节扩写未返回 {section} 主时间线；原提示词已保持不变。",
  revisionPrecedingMissing: "批注前没有可修订的文字。请把批注放在需要修改的句子后面。",
  revisionAnnotationMissing: "批注修订需要至少一条带标签的批注，例如（批注：把这里改成……）。",
  revisionReservedMarker: "原提示词包含批注修订内部标记，请先移除 EDIT_TARGET 标签。",
  revisionAdjacent: "同一句存在相邻或重叠批注，请合并成一条批注后再修订。",
  revisionAnchorMissing: "无法定位第 {id} 条批注对应的原文，请把批注紧跟在需要修改的完整句子后面。",
  revisionOverlap: "多条批注指向了重叠文字，请合并批注或分别标注不同句子。",
  revisionResultMissing: "提示词模型没有按要求返回第 {id} 条局部修订；原提示词已保持不变。",
  revisionResultInvalid: "第 {id} 条局部修订为空或格式无效；原提示词已保持不变。",
  revisionUnchanged: "第 {id} 条批注没有产生修改；原提示词已保持不变。",
  referenceAutoMode: "参考图自动起稿仅支持 H3 视觉提示词模式。",
  referenceAutoMedia: "参考图自动起稿需要至少一份参考图片或视频。",
  h3ExpansionWordsWarning: "影视细节扩写的主时间线只有 {actualWords} 词，低于建议的至少 {minimumWords} 词；已保留结果，可按画面复杂度决定是否补充。",
  h3ExpansionCharactersWarning: "主时间线共 {actual} 字，低于建议的 {min} 字。结果已保留，请核对动作是否完整。",
  h3ExpansionSourceLengthWarning: "影视细节扩写的有效正文短于原始提示词；已保留结果，请核对关键内容是否完整。",
  spectrumConsumersMissing: "Spectrum 加速需要连接到 H3 的 BasicScheduler / BasicGuider 模型输入。",
  spectrumOutputUnknown: "Spectrum 加速无法识别 H3 模型补丁链的输出。",
  spectrumOutputsDiffer: "Spectrum 加速要求 BasicScheduler 与 BasicGuider 使用同一个 H3 模型输出。",
  h3PatchConsumersMissing: "H3 模型补丁需要 BasicScheduler 与 BasicGuider 共享可识别的模型输入。",
  h3PatchOutputsDiffer: "H3 的 BasicScheduler 与 BasicGuider 使用了不同的模型补丁链，无法安全规范化。",
  h3PatchChainUnknown: "无法安全识别 H3 模型补丁链；请使用单一模型输出并检查自定义工作流。",
  h3PatchChainCycle: "H3 模型补丁链存在循环引用，无法安全规范化。",
  h3PatchDuplicate: "H3 模型补丁链中存在重复的 {nodeType} 节点，无法依赖节点顺序继续执行。",
  h3MemoryChunkRowsInvalid: "H3 Memory Optimization 的 chunk_rows 必须是 256 到 65536 之间且为 256 的整数倍。",
  h3MemoryPlanRejected: "H3 Memory Optimization 当前组合不可用：{reasons}",
  h3AttentionConflict: "H3 工作流包含多个互斥的 Attention 实现，无法安全叠加。",
  h3PatchUnreachable: "H3 模型补丁链包含无法从 BasicScheduler / BasicGuider 到达的节点。",
  loraChainUnknown: "无法识别当前工作流的模型链，不能安全叠加所选 LoRA。",
  loraChainsDiffer: "当前工作流存在多条不同模型链，不能自动确定 LoRA 叠加位置。",
  loraChainCycle: "当前工作流的 LoRA 模型链存在循环引用，无法安全叠加应用 LoRA。",
  slaConsumersMissing: "Turbo-SLA 需要连接到 H3 的 BasicScheduler / BasicGuider 模型输入。",
  slaOutputUnknown: "Turbo-SLA 无法识别 H3 模型补丁链的输出。",
  slaOutputsDiffer: "Turbo-SLA 要求 H3 的模型补丁节点使用同一个上游模型输出。",
  missingExtensionPlaceholders: "缺少 SOURCE_VIDEO、EXTENSION_FRAMES 或 OVERLAP_FRAMES 输入占位符",
  workflowRootInvalid: "工作流根节点不是 API 对象",
  missingExtensionSampler: "缺少官方 LTXVExtendSampler 或 LTXVLoopingSampler",
  missingWorkflowLoader: "缺少 LowVRAMCheckpointLoader、UnetLoaderGGUFAdvanced 或 H3UnetLoaderGGUFAdvanced",
  ggufPatchOnDevice: "GGUF loader 必须关闭 patch_on_device",
  missingDualClipLoader: "GGUF 工作流缺少独立 DualCLIPLoader",
  missingVaeLoader: "GGUF 工作流缺少独立 VAELoader",
  missingVramDebug: "缺少采样后的 VRAM_Debug 显式卸载节点",
  missingTiledVae: "缺少 tiled VAE decode",
  durationFpsInvalid: "时长和帧率必须是大于 0 的有效数字。",
  durationLimit: "当前单段输出最长 {maxDurationSeconds} 秒；更长视频需要插帧、续写或分段生成。",
  resolutionLimit: "{label} 当前验证档只允许 {resolutions}p 分辨率。",
  frameBudget: "当前组合需要生成 {generatedFrames} 个模型帧，{label} 的当前验证预算是 {maxGeneratedFrames} 帧。请降低输出 FPS、启用 RIFE，或等待更高帧数实测通过。",
  h3SafeGuidance: "官方本地模板默认档，适合作为当前显卡的稳妥起步范围。",
  h3BalancedGuidance: "当前显卡可尝试的均衡档；请预留更长采样和解码时间。",
  h3HeavyGuidance: "当前显卡重负载档；允许生成但显存与耗时风险较高，请关闭其他 GPU 程序，并避免同时排多个长任务。",
  h3FrameRange: "{label} 当前采样预算：{generatedFrames}/{maxGeneratedFrames} 帧；官方公布范围约 4–15 秒。{guidance}",
  continuumDurationFrozen: "此 Continuum Run 的每段时长已固定为 {duration} 秒；请新建序列以选择其他时长。",
  currentModel: "当前模型",
  modelFrameBudget: "{label} 模型帧预算：{generatedFrames}/{maxGeneratedFrames}。",
  q3NoExtension: "H3 Q3 GGUF 3080 实验档只支持普通 FL2VA 图生视频，不支持视频续写。",
  sourceVideoMissing: "请先选择可读取的源视频。",
  trimInvalid: "视频裁剪范围无效。",
  h3BoundarySummary: "H3 结尾帧接续：生成 {generatedFrames}/{maxGeneratedFrames} 帧新片段；它不是 latent overlap 原生续写。{message}",
  motionContextMinimum: "H3 Motion Context 至少需要保留约 0.92 秒（22 帧）源视频。",
  motionContextSpectrum: "H3 Motion Context 续写必须关闭 Spectrum，避免预测固定上下文行导致音频和接缝退化。",
  motionContextBudget: "新增片段与 22 帧运动上下文合计需要采样 {sampledFrames} 帧，超过 H3 当前 {maxGeneratedFrames} 帧预算。请缩短新增时长。",
  motionContextSummary: "H3 Motion Context：采样 {sampledFrames}/{maxGeneratedFrames} 帧，其中前 22 帧承接上一段运动和音频并在输出前自动裁掉。",
  continuumMinimum: "H3 Continuum 至少需要保留约 0.92 秒（22 帧）源视频，并提供匹配的 Native AV artifact。",
  continuumDurationMinimum: "H3 Continuum V3.8 单次 chunk 至少需要 {minimum} 秒。",
  continuumEndRequired: "H3 Continuum 当前要求续写边界位于源视频末尾；Native AV 对应完整源视频，不能与中途裁剪边界混用。",
  continuumBudget: "H3 Continuum 需要采样 {sampledFrames} 帧，超过当前 {maxGeneratedFrames} 帧预算；请缩短新增时长。",
  continuumSummary: "H3 Continuum：从 Native AV 续写，采样 {sampledFrames}/{maxGeneratedFrames} 帧，保留 22 帧连续性上下文，输出新增 {visibleFrames} 帧。",
  continuumV38Summary: "H3 Continuum V3.8：使用 Native AV 上下文，采样 {sampledFrames}/{maxGeneratedFrames} 帧，输出 {visibleFrames} 帧；单次 chunk 至少 4 秒。",
  sulphurOnly: "当前只允许 Sulphur 2 使用原生视频续写任务。",
  contextMinimum: "至少保留 {seconds} 秒，才能提供 {frames} 帧续写上下文。",
  sulphurResolution: "Sulphur 2 续写只允许 360p 或 480p 基准分辨率。",
  sulphurUnload: "Sulphur 2 续写必须开启阶段间模型卸载。",
  sulphurBudget: "当前组合需要 {generatedFrames} 个模型帧，24GB 预设上限为 {maxGeneratedFrames} 帧。请缩短新增时长或启用 RIFE。",
  sulphurSummary: "GGUF 续写预算：{generatedFrames}/{maxGeneratedFrames} 模型帧，{frames} 帧上下文。",
  apiRootInvalid: "工作流根节点必须是 ComfyUI API 格式的对象",
  uiWorkflowDetected: "检测到普通 UI workflow；请使用 Export Workflow (API) 导出",
  workflowEmpty: "工作流没有节点",
  nodeNotObject: "节点 {nodeId} 不是对象",
  nodeClassMissing: "节点 {nodeId} 缺少 class_type；可能导出了普通 UI workflow",
  nodeInputsMissing: "节点 {nodeId} 缺少 inputs",
  promptPlaceholderMissing: "缺少 {{PROMPT}}，GUI 无法注入当前提示词",
  mediaPlaceholderMissing: "缺少 {{INPUT_IMAGE}}、{{SOURCE_VIDEO}} 或 H3 参考媒体占位符，GUI 无法注入输入媒体",
  seedPlaceholderMissing: "缺少 {{SEED}}，任务 Seed 不会传入工作流",
  filenamePlaceholderMissing: "缺少 {{OUTPUT_FILENAME}}，ComfyUI 将自行决定输出文件名",
};
const enUS: WorkflowLocale = {
  serializerApi: "H3 AV serializer can only be attached to an API-format workflow.",
  serializerUnique: "H3 AV serializer could not identify a unique final joint latent ({count} found).",
  continuumFirstSource: "The Continuum Run is missing its original first-frame source. It cannot continue by substituting the current last frame.",
  continuumFirstResolution: "The Continuum first-frame source does not support native high-resolution second-pass sampling.",
  continuumRegeneratePrompt: "Official segment regeneration must preserve the original prompt. Editing the body is not supported by this action.",
  continuumChunkBody: "Each Continuum prompt must be a non-empty Chunk body without nested Timeline headings.",
  pddWorkflowRequired: "PDD Acc requires a native H3 workflow with KSamplerSelect, BasicScheduler and BasicGuider. Ref2VA also requires MiniMaxH3ReferenceToVideo.",
  h3PolicyUnavailable: "H3 execution policy is unavailable: {reasons}",
  h3OutputBudget: "The current {backend} node supports up to {maximum} output tokens; this request needs {requested}. Update the node in Settings and restart the service, or select a prompt model with sufficient capacity.",
  h3ContinuationTimelineMissing: "Continuum prompt enhancement returned no integrated_multimodal_description timeline, so single-shot continuity cannot be verified. The result was not saved; the original prompt is unchanged.",
  h3ContinuationBodyOnly: "Continuum prompt enhancement must return only the current Chunk body and cannot rewrite the entire Timeline.",
  h3ExpansionTimelineMissing: "Cinematic detail expansion returned no {section} timeline; the original prompt is unchanged.",
  revisionPrecedingMissing: "There is no text to revise before the annotation. Place it after the sentence you want to change.",
  revisionAnnotationMissing: "Targeted revision needs at least one labeled annotation, such as (note: change this to…).",
  revisionReservedMarker: "The original prompt contains internal revision markers. Remove the EDIT_TARGET tags first.",
  revisionAdjacent: "The same sentence has adjacent or overlapping annotations. Merge them into one annotation before revising.",
  revisionAnchorMissing: "Could not locate the text for annotation {id}. Place the annotation directly after the complete sentence you want to change.",
  revisionOverlap: "Multiple annotations target overlapping text. Merge them or annotate separate sentences.",
  revisionResultMissing: "The prompt model did not return the required replacement for target {id}; the original prompt is unchanged.",
  revisionResultInvalid: "Replacement {id} is empty or has an invalid format; the original prompt is unchanged.",
  revisionUnchanged: "Annotation {id} produced no change; the original prompt is unchanged.",
  referenceAutoMode: "Reference-based auto-creation supports H3 vision prompt mode only.",
  referenceAutoMedia: "Reference-based auto-creation requires at least one image or video.",
  h3ExpansionWordsWarning: "The detailed timeline has {actualWords} words, below the recommended {minimumWords}. The result is saved; review whether the scene needs more detail.",
  h3ExpansionCharactersWarning: "The timeline has {actual} characters, below the suggested {min}. Result saved. Check that all actions are present.",
  h3ExpansionSourceLengthWarning: "The detailed result is shorter than the original prompt. The result is saved; check that key details are complete.",
  spectrumConsumersMissing: "Spectrum acceleration must connect to the H3 BasicScheduler / BasicGuider model input.",
  spectrumOutputUnknown: "Spectrum acceleration could not identify the output of the H3 model patch chain.",
  spectrumOutputsDiffer: "Spectrum acceleration requires BasicScheduler and BasicGuider to use the same H3 model output.",
  h3PatchConsumersMissing: "H3 model patching requires BasicScheduler and BasicGuider to share an identifiable model input.",
  h3PatchOutputsDiffer: "H3 BasicScheduler and BasicGuider use different model patch chains; normalization is unsafe.",
  h3PatchChainUnknown: "The H3 model patch chain could not be identified safely; use one model output in the custom workflow.",
  h3PatchChainCycle: "The H3 model patch chain contains a cycle and cannot be normalized safely.",
  h3PatchDuplicate: "The H3 model patch chain contains duplicate {nodeType} nodes; execution cannot depend on node order.",
  h3MemoryChunkRowsInvalid: "H3 Memory Optimization chunk_rows must be a multiple of 256 between 256 and 65536.",
  h3MemoryPlanRejected: "The H3 Memory Optimization combination is unavailable: {reasons}",
  h3AttentionConflict: "The H3 workflow contains multiple mutually exclusive attention implementations.",
  h3PatchUnreachable: "The H3 model patch chain contains nodes unreachable from BasicScheduler / BasicGuider.",
  loraChainUnknown: "The current workflow model chain could not be identified; the selected LoRA cannot be applied safely.",
  loraChainsDiffer: "The current workflow contains multiple different model chains, so the LoRA insertion point cannot be determined automatically.",
  loraChainCycle: "The current workflow LoRA chain contains a cycle and cannot be applied safely.",
  slaConsumersMissing: "Turbo-SLA must connect to the H3 BasicScheduler / BasicGuider model input.",
  slaOutputUnknown: "Turbo-SLA could not identify the output of the H3 model patch chain.",
  slaOutputsDiffer: "Turbo-SLA requires H3 model-patch nodes to share the same upstream model output.",
  missingExtensionPlaceholders: "Missing SOURCE_VIDEO, EXTENSION_FRAMES, or OVERLAP_FRAMES input placeholders",
  workflowRootInvalid: "Workflow root is not an API object",
  missingExtensionSampler: "Missing the official LTXVExtendSampler or LTXVLoopingSampler",
  missingWorkflowLoader: "Missing LowVRAMCheckpointLoader or UnetLoaderGGUFAdvanced",
  ggufPatchOnDevice: "The GGUF loader must disable patch_on_device",
  missingDualClipLoader: "GGUF workflow is missing an independent DualCLIPLoader",
  missingVaeLoader: "GGUF workflow is missing an independent VAELoader",
  missingVramDebug: "Missing the explicit post-sampling VRAM_Debug unload node",
  missingTiledVae: "Missing tiled VAE decode",
  durationFpsInvalid: "Duration and FPS must be valid numbers greater than 0.",
  durationLimit: "A single segment can be at most {maxDurationSeconds} seconds; longer videos need interpolation, extension, or segmented generation.",
  resolutionLimit: "The current verified {label} profile allows only {resolutions}p resolution.",
  frameBudget: "This combination needs {generatedFrames} model frames, while the current verified budget for {label} is {maxGeneratedFrames} frames. Lower output FPS, enable RIFE, or wait for higher-frame validation.",
  h3SafeGuidance: "The official local-template default is a safe starting range for the current GPU.",
  h3BalancedGuidance: "A balanced range for this GPU; allow more time for sampling and decoding.",
  h3HeavyGuidance: "A heavy load for this GPU; generation is allowed but VRAM and duration risk are higher. Close other GPU programs and avoid queuing several long tasks.",
  h3FrameRange: "{label} current sampling budget: {generatedFrames}/{maxGeneratedFrames} frames; the published range is about 4–15 seconds. {guidance}",
  continuumDurationFrozen: "This Continuum Run uses a frozen {duration}-second chunk duration; start a new sequence to select another duration.",
  currentModel: "Current model",
  modelFrameBudget: "{label} model-frame budget: {generatedFrames}/{maxGeneratedFrames}.",
  q3NoExtension: "The H3 Q3 GGUF 3080 experimental profile supports ordinary FL2VA image-to-video only, not video extension.",
  sourceVideoMissing: "Choose a readable source video first.",
  trimInvalid: "The video trim range is invalid.",
  h3BoundarySummary: "H3 end-frame continuation: generating {generatedFrames}/{maxGeneratedFrames} new frames; this is not native latent-overlap extension. {message}",
  motionContextMinimum: "H3 Motion Context needs about 0.92 seconds (22 frames) of source video.",
  motionContextSpectrum: "H3 Motion Context extension must disable Spectrum to avoid degraded audio and seams from predicting fixed context rows.",
  motionContextBudget: "The new segment plus 22 motion-context frames needs {sampledFrames} sampled frames, exceeding the current H3 budget of {maxGeneratedFrames}. Shorten the new segment.",
  motionContextSummary: "H3 Motion Context: sampling {sampledFrames}/{maxGeneratedFrames} frames; the first 22 carry motion and audio from the previous segment and are trimmed from output.",
  continuumMinimum: "H3 Continuum needs about 0.92 seconds (22 frames) of source video plus a matching Native AV artifact.",
  continuumDurationMinimum: "H3 Continuum V3.8 requires each chunk to be at least {minimum} seconds.",
  continuumEndRequired: "H3 Continuum currently requires the extension boundary to be the end of the source video; Native AV represents the complete source and cannot be mixed with a mid-video trim.",
  continuumBudget: "H3 Continuum needs {sampledFrames} sampled frames, exceeding the current budget of {maxGeneratedFrames}. Shorten the new segment.",
  continuumSummary: "H3 Continuum: continuing from Native AV, sampling {sampledFrames}/{maxGeneratedFrames} frames, retaining 22 continuity frames and outputting {visibleFrames} new frames.",
  continuumV38Summary: "H3 Continuum V3.8: using Native AV context, sampling {sampledFrames}/{maxGeneratedFrames} frames and outputting {visibleFrames} frames; each chunk is at least 4 seconds.",
  sulphurOnly: "Only Sulphur 2 may use native video extension tasks here.",
  contextMinimum: "Keep at least {seconds} seconds to provide {frames} frames of extension context.",
  sulphurResolution: "Sulphur 2 extension allows only 360p or 480p base resolution.",
  sulphurUnload: "Sulphur 2 extension must enable model unloading between stages.",
  sulphurBudget: "This combination needs {generatedFrames} model frames, exceeding the 24GB preset limit of {maxGeneratedFrames}. Shorten the new segment or enable RIFE.",
  sulphurSummary: "GGUF extension budget: {generatedFrames}/{maxGeneratedFrames} model frames, {frames} context frames.",
  apiRootInvalid: "Workflow root must be an object in ComfyUI API format",
  uiWorkflowDetected: "A standard UI workflow was detected; export it as Workflow (API)",
  workflowEmpty: "Workflow has no nodes",
  nodeNotObject: "Node {nodeId} is not an object",
  nodeClassMissing: "Node {nodeId} is missing class_type; it may be a standard UI workflow export",
  nodeInputsMissing: "Node {nodeId} is missing inputs",
  promptPlaceholderMissing: "Missing {{PROMPT}}; the GUI cannot inject the current prompt",
  mediaPlaceholderMissing: "Missing {{INPUT_IMAGE}}, {{SOURCE_VIDEO}}, or an H3 reference-media placeholder; the GUI cannot inject input media",
  seedPlaceholderMissing: "Missing {{SEED}}; the task Seed will not be passed into the workflow",
  filenamePlaceholderMissing: "Missing {{OUTPUT_FILENAME}}; ComfyUI will choose the output filename"
};
const catalogs: Record<UiLocale, WorkflowLocale> = {
  "zh-CN": zhCN,
  "zh-TW": zhTWWorkflowMessages,
  "en-US": enUS
};

export function workflowMessage(
  key: WorkflowMessageKey,
  params: RuntimeParams = {},
  locale: UiLocale = "zh-CN"
): string {
  const template = catalogs[locale][key] ?? zhCN[key];
  return template.replace(/\{([A-Za-z0-9_.-]+)\}/gu, (match, name: string) => {
    const value = params[name];
    return value == null ? match : String(value);
  });
}
