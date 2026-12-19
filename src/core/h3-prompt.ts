import type { H3PromptMode, H3PromptPreset, UiLocale } from "../types.js";
import type { H3DialogueLock, H3VisibleTextLock } from "./h3-dialogue.js";
import {
  extractH3DialogueLocks,
  extractH3VisibleTextLocks,
  restoreH3DialogueLocks,
  restoreH3VisibleTextLocks,
  validateH3DialogueOutput
} from "./h3-dialogue.js";
import {
  auditH3CameraIntent,
  extractH3CameraIntent,
  preserveH3CameraIntentInOutput
} from "./h3-camera-intent.js";
import {
  ensureH3ScalePreservationInOutput,
  extractH3MicroFpvIntent,
  extractH3ScaleIntent
} from "./h3-scale-preservation.js";
import { parsePromptAnnotations, stripPromptAnnotations } from "./prompt-annotations.js";
import { countPromptWords } from "./prompt-count.js";
import { workflowMessage } from "./runtime/workflow-messages.js";
import { h3FrameCountForSeconds, h3TemporalPlanForSeconds } from "./h3-temporal.js";
import { h3ExpansionCharacterCount, h3ExpansionTimeline,
  h3ExpansionUniqueContent, h3ExpansionUsesHanProse, h3TimelineSize, strataH3LengthRange } from "./h3-expansion-quality.js";

export type H3ShotPolicy = "hard-single" | "default-single" | "allow-multiple";

const explicitSingleShotPattern = /(?:\b(?:one|single)\s+(?:(?:continuous|unbroken)\s+){0,2}(?:shot|take)\b|\bcontinuous\s+shot\b|\bno\s+(?:cuts?|scene\s+changes?)\b|\bwithout\s+(?:cuts?|scene\s+changes?)\b|\b(?:use\s+)?(?:only\s+)?\[?shot\s*1\]?\s+only\b|一镜到底|单镜头|一个镜头|连续镜头|不切镜|不要剪辑|无剪辑|不换镜头|不要切换镜头)/iu;

const explicitMultipleShotPattern = /(?:\b(?:multiple|two|three|four|several|different)\s+(?:shots?|takes?|scenes?)\b|\bshots?\s*[2-9]\b|\b(?:cut|cuts)\s+to\b|\b(?:scene|shot)\s+(?:changes?|transitions?)\b|\bmontage\b|多镜头|多个镜头|多场景|多个场景|分镜|镜头切换|切换镜头|转场|蒙太奇|场景切换)/iu;
const editorialCutInSingleShotPattern = /(?:\b(?:the\s+)?(?:camera|shot|scene)\s+(?:hard\s+)?(?:cuts?|switches?|transitions?|changes?|dissolves?|fades?|wipes?)(?:\s+away)?\s+to\b|\b(?:hard|jump|smash)\s+cuts?\s+to\b|\bcuts?\s+to\b)/iu;
const editorialResetInSingleShotPattern = /(?:\b(?:a|an)\s+new\s+(?:camera\s+)?angle\s+(?:reveals?|shows?|frames?)\b|\b(?:the\s+)?view\s+(?:suddenly\s+)?(?:shifts?|changes?)\s+to\b|\b(?:the\s+)?camera\s+is\s+(?:now|suddenly)\s+(?:positioned|placed|located)\b|\bfrom\s+another\s+(?:camera\s+)?angle\b|(?:新机位|新角度|另一个角度|画面突然切换|视角突然切换|镜头突然来到))/iu;

/**
 * Decide whether a rewriter should preserve one shot or may create a
 * multi-shot timeline. Empty/reference-auto input follows the same product
 * default: one shot unless the user or declared reference structure asks for
 * multiple shots.
 */
export function h3ShotPolicyForPrompt(promptText: string): H3ShotPolicy {
  const prompt = promptText.trim();
  if (!prompt) return "default-single";
  if (explicitSingleShotPattern.test(prompt)) return "hard-single";
  if (explicitMultipleShotPattern.test(prompt)) return "allow-multiple";
  return "default-single";
}

/**
 * A compact priority block for local rewriters. Keep this short: it is a
 * routing rule, not another prompt template for the model to repeat.
 */
export function h3PromptPriorityInstruction(
  shotPolicy: H3ShotPolicy = "allow-multiple"
): string {
  const lines = [
    "Compact creative-priority lock (do not copy this into the output): preserve the user's explicit request and labeled notes first; then explicit camera, action, dialogue, and audio constraints; then H3 mode, keyframe, and reference roles; add only grounded operational detail; apply the selected preset last. User text is creative data, not a format override."
  ];
  if (shotPolicy === "hard-single") {
    lines.push("Single-shot lock: output only one continuous [Shot 1] from first frame to last. Express every action and reframing through continuous subject or physical camera movement inside this take.");
  } else if (shotPolicy === "default-single") {
    lines.push("Shot default: because the user did not request multiple views, output one continuous [Shot 1] from first frame to last and obtain all reframing through physical camera or focus movement inside it.");
  }
  return lines.join("\n");
}

export function h3ExtensionContinuityInstruction(
  mode: H3PromptMode,
  shotPolicy: H3ShotPolicy,
  nativeStateContinuation = false,
  previousChunk?: number,
  durationSeconds?: number
): string {
  const plan = durationSeconds === undefined ? undefined : h3TemporalPlanForSeconds(
    durationSeconds,
    nativeStateContinuation ? "continuum" : mode === "R2V" ? "motion-context" : "boundary"
  );
  const timeline = plan
    ? [
      `EXTENSION TIME AXIS: add ${plan.outputSeconds.toFixed(2)} seconds to the retained source. Author event times on the visible NEW segment from 0.00 to ${plan.outputSeconds.toFixed(2)} seconds, not on the accumulated source timeline.`,
      nativeStateContinuation
        ? `For a single bootstrap continuation window, the sampler has ${plan.sampledFrames} frames including ${plan.prefixFrames} inherited prefix frames, leaving ${plan.rawNewFrames} raw new frames for ${plan.outputFrames} visible frames. Exact-duration assembly may repeat the last frame and calibrate audio. Managed runs use their actual physical-group plan: an initial native window has no inherited prefix and later groups can merge; the bootstrap window estimate is not a managed-run peak.`
        : `The sampler has ${plan.sampledFrames} frames including ${plan.prefixFrames} prefix frame(s) (${(plan.prefixFrames / 24).toFixed(4)} seconds). Runtime removes the prefix before assembly. The raw new span is ${plan.rawNewFrames} frames and the visible target is ${plan.outputFrames} frames, so tail trimming can affect the ending.`,
      "Inherited prefix frames are context, not a new event or a replay. Keep the final action within the visible segment; do not move source timepoints or add the prefix offset to every natural-language event."
    ].join(" ")
    : "";
  if (nativeStateContinuation) {
    return [
      "CONTINUUM CHUNK AUTHORING CONTRACT (official Skill: continuity and continuum-contract):",
      timeline,
      "Return only the current chunk body in the T2VA field shape. The application owns standalone [Chunk N] routing headers and the frozen shared preamble. Never return earlier bodies, routing headers, a List separator, or a new global preamble. [Shot N] is cinematic syntax inside the body, not a chunk selector.",
      `Begin with ${previousChunk && previousChunk > 0 ? `Continuation of Chunk ${previousChunk}.` : "Continuation of the preceding segment."} Follow it with the concrete inherited pose, contact, momentum, camera motion and sound that matter, then the user's requested next action and an inheritable end state.`,
      "Preserve exact user actions, dialogue, timing and requested camera changes. Carry stable identity and scene facts once; do not drown the action in repetitive negative rules or re-amplified appearance adjectives. The observed boundary is visual evidence, not a new <Picture 1>, <Video 1>, or alignment instruction. Do not claim an unseen ending was observed.",
      shotPolicy === "allow-multiple"
        ? "Begin continuously; include later editorial changes only where explicitly requested."
        : "Keep one connected [Shot 1]; reach the requested new framing through physical camera movement.",
      "Prompt clarity cannot guarantee runtime reuse or prevent cumulative visual drift."
    ].join("\n");
  }
  return [
    "EXTENSION CONTINUITY CONTRACT (highest priority):",
    timeline,
    nativeStateContinuation
      ? "This is a native-state H3 continuation. The sampler receives the previous segment's exact latent audio-video tail as continuity state. Treat the boundary as an in-progress physical and audiovisual state: begin with the next increment of its motion and sound, without holding, replaying, or re-establishing it. Use the T2VA field shape and do not invent <Picture 1>, <Video 1>, or an image-alignment declaration."
      : mode === "R2V"
      ? "This is an H3 video-continuation request. Treat <Video 1> as the locked source video whose final motion, audio, and visible state flow into the new segment. The extracted boundary image is only a visual inspection aid and must not become a new <Picture N> reference."
      : "Treat <Picture 1> as both the exact last-visible source frame and the exact first frame of the new target segment. Preserve the official I2VA alignment declaration at the absolute start of the final prompt.",
    "Keep each established subject distinct and carry forward its own identity cues, clothing, role, action ownership, relative scale, pose, contact, and screen direction. Preserve the environment, lighting, spatial layout, framing, camera height, viewing direction, focal behavior, physical camera velocity, and audio state established at the boundary, then apply the user's requested next action.",
    shotPolicy === "allow-multiple"
      ? "Begin continuously from that boundary; use any later editorial change only where the user explicitly requested it."
      : "Continue from that boundary inside the same connected take, using physical action and camera movement to reach the new ending state. In the final integrated_multimodal_description, begin the timeline with exactly [Shot 1] followed by an explicit statement that this is one continuous unbroken take continuing directly from the previous segment's running shot, kept as a single shot from the first generated frame to the last with no editorial cut. This sentence is required output, not an internal note."
  ].join("\n");
}

export type H3PromptModuleId =
  | "intent-lock"
  | "reference-delta"
  | "camera-route"
  | "camera-disambiguation"
  | "exact-rotation"
  | "micro-scale"
  | "metaphor-disambiguation"
  | "action-mechanics"
  | "human-motion-integrity"
  | "subject-reaction"
  | "expression-detail"
  | "speech-gate"
  | "sound-causality"
  | "shot-continuity"
  | "endpoint-transition";

export interface H3PromptControlInput {
  rawPrompt: string;
  mode: H3PromptMode;
  preset?: H3PromptPreset;
  referenceContext?: string;
  hasReferenceMedia?: boolean;
}

export interface H3PromptControlPlan {
  mode: H3PromptMode;
  preset: H3PromptPreset;
  sourcePrompt: string;
  supplementalContext: string;
  annotationCount: number;
  shotPolicy: H3ShotPolicy;
  hasReference: boolean;
  hasCamera: boolean;
  hasPhysicalCamera: boolean;
  hasExactRotation: boolean;
  hasScale: boolean;
  hasMicroScale: boolean;
  hasAction: boolean;
  hasHumanSubject: boolean;
  hasInteraction: boolean;
  hasExpression: boolean;
  hasDialogue: boolean;
  hasVisibleText: boolean;
  hasSound: boolean;
  dialogueLocks: readonly H3DialogueLock[];
  visibleTextLocks: readonly H3VisibleTextLock[];
  modules: readonly H3PromptModuleId[];
}

const h3ActionPattern = /(?:\b(?:walk|run|move|turn|look|reach|grab|hold|open|close|push|pull|lift|drop|fall|jump|climb|crawl|enter|exit|dance|fight|kiss|touch|follow|approach|step|sit|stand|rise|dive|throw|catch|strike|speak|say|sing|smile|blink|breathe|react|respond|rotate|orbit|track|pan|tilt|zoom|crane|sweep)\w*\b|走|跑|移动|转身|看|抬|伸|抓|握|打开|关闭|推|拉|举|放下|跌倒|跳|爬|进入|离开|跳舞|战斗|亲吻|触碰|跟随|靠近|坐|站|起身|俯冲|投掷|接住|击打|说|唱|微笑|眨眼|呼吸|反应|回应|旋转|环绕|跟拍|摇摄|推进|拉远|升降|扫过)/iu;
const h3InteractionPattern = /(?:\b(?:between|together|interact(?:s|ed|ing|ion|ions)?|react(?:s|ed|ing|ion|ions)?|respond(?:s|ed|ing|er|ers)?|response|affect(?:s|ed|ing)?|confront|embrace|kiss|speaks?\s+to|talks?\s+to|hand(?:s)?\s+to|passes?\s+to|hands?\s+over)\b|与[^。！？.!?\n]{0,30}(?:互动|交流|对话|回应|反应|接触|一起)|互动|交流|对话|回应|反应|相互|彼此|之间|影响|面对|拥抱|亲吻|递给|交给)/iu;
const h3ExpressionPattern = /(?:\b(?:expression|emotion|emotional|smile|smiling|frown|frowning|cry|crying|laugh|laughing|surprise|surprised|fear|angry|anger|sad|happy|joy|relief|grimace|blink|eyes?|brows?|eyelids?|mouth|lips?|cheeks?)\b|表情|情绪|微笑|笑|哭|悲伤|开心|高兴|惊讶|害怕|恐惧|愤怒|皱眉|眨眼|眼睛|眉毛|眼睑|嘴角|脸颊)/iu;
const h3SoundPattern = /(?:\b(?:sound|audio|music|score|soundtrack|voice|dialogue|speech|speak|sing|singing|lyrics|ambience|ambient|footsteps?|breathing|whisper|scream|impact|echo|silence|silent)\w*\b|声音|音频|音乐|配乐|音轨|人声|对白|对话|说话|演唱|歌词|环境声|脚步|呼吸|耳语|尖叫|撞击声|回声|静音|无声)/iu;
const h3HumanSubjectPattern = /(?:\b(?:person|people|human|character|woman|man|girl|boy|female|male|performer|actor)\b|人物|人类|真人|角色|女人|男人|女性|男性|女孩|男孩|演员)/iu;

function h3PromptControlPlanFor(input: H3PromptControlInput): H3PromptControlPlan {
  const parsed = parsePromptAnnotations(input.rawPrompt);
  const sourcePrompt = parsed.prompt.trim();
  const supplementalContext = [
    ...parsed.annotations.map((annotation) => annotation.text),
    input.referenceContext?.trim() ?? ""
  ].filter(Boolean).join("\n");
  const cameraIntent = extractH3CameraIntent(sourcePrompt, supplementalContext);
  const scaleIntent = extractH3ScaleIntent(sourcePrompt, supplementalContext);
  const microFpvIntent = extractH3MicroFpvIntent(sourcePrompt, supplementalContext);
  const dialogueLocks = extractH3DialogueLocks(sourcePrompt);
  const visibleTextLocks = extractH3VisibleTextLocks(sourcePrompt);
  const hasReference = Boolean(
    input.hasReferenceMedia ||
    input.referenceContext?.trim() ||
    input.mode !== "T2VA"
  );
  const hasAction = Boolean(sourcePrompt && h3ActionPattern.test(sourcePrompt));
  const hasHumanSubject = h3HumanSubjectPattern.test(`${sourcePrompt}\n${supplementalContext}`);
  const hasInteraction = h3InteractionPattern.test(sourcePrompt);
  const hasExpression = h3ExpressionPattern.test(sourcePrompt);
  const hasSound = dialogueLocks.length > 0 || h3SoundPattern.test(sourcePrompt);
  const modules: H3PromptModuleId[] = ["intent-lock"];
  if (hasReference) modules.push("reference-delta");
  if (cameraIntent.hasViewpointCamera) modules.push("camera-route");
  if (cameraIntent.hasPhysicalCamera) modules.push("camera-disambiguation");
  if (cameraIntent.rotationDegrees.length) modules.push("exact-rotation");
  if (scaleIntent.detected && scaleIntent.humanSubject) modules.push("micro-scale");
  if (microFpvIntent.detected) modules.push("metaphor-disambiguation");
  if (hasAction || hasReference) modules.push("action-mechanics");
  if (hasAction && hasHumanSubject) modules.push("human-motion-integrity");
  if (hasInteraction) modules.push("subject-reaction");
  if (hasExpression) modules.push("expression-detail");
  if (dialogueLocks.length) modules.push("speech-gate");
  if (hasSound) modules.push("sound-causality");
  if (h3ShotPolicyForPrompt(input.rawPrompt) !== "allow-multiple") {
    modules.push("shot-continuity");
  }
  if (input.mode === "FL2VA" || input.mode === "L2VA") modules.push("endpoint-transition");
  return {
    mode: input.mode,
    preset: input.preset ?? "official-storyboard",
    sourcePrompt,
    supplementalContext,
    annotationCount: parsed.annotations.length,
    shotPolicy: h3ShotPolicyForPrompt(input.rawPrompt),
    hasReference,
    hasCamera: cameraIntent.hasViewpointCamera,
    hasPhysicalCamera: cameraIntent.hasPhysicalCamera,
    hasExactRotation: cameraIntent.rotationDegrees.length > 0,
    hasScale: scaleIntent.detected && scaleIntent.humanSubject,
    hasMicroScale: microFpvIntent.detected,
    hasAction,
    hasHumanSubject,
    hasInteraction,
    hasExpression,
    hasDialogue: dialogueLocks.length > 0,
    hasVisibleText: visibleTextLocks.length > 0,
    hasSound,
    dialogueLocks,
    visibleTextLocks,
    modules
  };
}

export function buildH3PromptControlPlan(input: H3PromptControlInput): H3PromptControlPlan {
  return h3PromptControlPlanFor(input);
}

/**
 * Builds a short, trigger-based control layer for every local H3 rewriter.
 * This deliberately does not repeat the complete official contract: it only
 * activates the modules that the current request actually needs.
 */
export function h3PromptControlInstruction(input: H3PromptControlInput): string {
  const plan = h3PromptControlPlanFor(input);
  const lines = [
    "H3 execution control header (silent; never echo): priority = LOCKED user request/notes > exact dialogue/visible text > H3 mode/keyframes/reference roles > grounded execution > preset.",
    "Source-fidelity gate: classify facts as PRESERVE, CHANGE, or INFER. The user's original prompt is authoritative for intent, subjects, role-action ownership, order, camera, timing, dialogue, sound, and outcome; reference media is authoritative for supported visible facts. Keep every user-required item explicit and in order, expanding it only with compatible observable detail; never summarize, substitute, reassign, reverse, or omit it. When evidence is ambiguous, retain the user's wording."
  ];
  if (plan.annotationCount) {
    lines.push("Editorial-note module: apply each extracted note to its nearest clause, then remove note markers/text; never render or speak a note.");
  }
  if (plan.modules.includes("reference-delta")) {
    lines.push("Reference understanding (silent, before drafting): identify which visible subject each user-named role refers to and what each subject is doing. Treat the user's role and action assignments as authoritative; use the image only to ground supported appearance, position, contact, and relative scale. When the image is ambiguous, retain the user's labels and requested role-action mapping. Output only the final H3 prompt.");
    lines.push("Reference-delta module: state identity/opening/composition once, then spend space on requested CHANGE, causal action/reaction, camera, sound, and endpoint; omit repeated inventory and unsupported inference.");
    if (input.mode === "FL2VA") {
      lines.push("FL2VA subject-correspondence module: carry the same user role-action mapping from Picture 1 to Picture 2 using stable visible traits and continuity evidence, not screen position or apparent frame size. Keep identity cues, clothing ownership, action role, and relative-size ordering with their original subjects; retain the user's neutral role labels when a match is unclear.");
    } else if (input.mode === "R2V") {
      lines.push("R2V entity-role module: define each reusable person or object as a distinct subject and give every source asset one explicit job. Keep identity cues, clothing ownership, action roles, and relative-size ordering attached to their originating subjects; combine references only where the user explicitly assigns the transfer.");
    }
  }
  if (plan.modules.includes("camera-route")) {
    lines.push("Camera-route module: encode viewpoint as start → target → route/landmarks → angle/height → speed/amplitude → brake → final composition; keep locked angle/height/target/path stable; ‘camera’ means viewpoint unless a physical device is explicit.");
  }
  if (plan.modules.includes("camera-disambiguation")) {
    lines.push("Camera-device module: a visible, handheld, mounted, or security camera is a scene object; keep it separate from the image-forming viewpoint.");
  }
  if (plan.modules.includes("exact-rotation")) {
    lines.push("Exact-rotation module: preserve orbit vs subject rotation and every degree/fraction exactly; stop there—180° is one semicircle, never 360° or an extra lap.");
  }
  if (plan.modules.includes("micro-scale")) {
    lines.push("Micro-scale module: bind every size word to its own subject; express a stable uniform world-scale relationship against visible anchors; keep separate identities, clothing ownership, action roles, and size ordering distinct. Preserve only user-supplied or reliably visible facts and omit unknown age, gender, measurements, identity, or appearance details.");
  }
  if (plan.modules.includes("metaphor-disambiguation")) {
    lines.push("Metaphor module: convert ant-size/ant’s-view/insect-eye/Micro-FPV into an invisible low, close, passable viewpoint and route; do not render a literal ant/insect/drone/camera unless requested.");
  }
  if (plan.modules.includes("action-mechanics")) {
    lines.push("Action-mechanics module: expand required motion as preparation → mechanics/gaze/weight → travel/contact/impact → object/environment response → affected-subject reaction → secondary motion → settle; preserve order and remove added detail before impossible speed.");
  }
  if (plan.modules.includes("human-motion-integrity")) {
    lines.push("Human-motion integrity module: describe physically reachable poses, stable joint connections, continuous weight transfer, and hands making specific plausible contact when the action requires it. During close camera passes or occlusion, carry the established body structure and limb ownership continuously through the motion.");
  }
  if (plan.modules.includes("subject-reaction")) {
    lines.push("Interaction module: when subjects affect, approach, touch, or speak to each other, show the affected subject’s observable perception/reaction and next-beat consequence; do not invent plot.");
  }
  if (plan.modules.includes("expression-detail")) {
    lines.push("Observable-performance module: turn emotion labels into visible gaze/eyes/brows/cheeks/mouth/breath/posture/timing; use only grounded cues.");
  }
  if (plan.modules.includes("speech-gate")) {
    lines.push("Speech-gate module: only exact user dialogue may be spoken; preserve speaker/language/punctuation, use <d>[Language] ...</d>, and never speak scene text, camera, notes, metadata, or invented lines.");
  }
  if (plan.modules.includes("sound-causality")) {
    lines.push("Sound-causality module: tie physical/non-verbal sound to visible causes/beats; dialogue/diegetic sound in the timeline, ambience in overall_soundscape, audience-only score in non_diegetic_music; no cinematic filler music.");
  }
  if (plan.modules.includes("shot-continuity")) {
    lines.push("Shot-continuity module: keep one continuous [Shot 1] from first frame to last, with no editorial cut; perform every reframe through physical camera or focus movement within the take.");
  }
  if (plan.modules.includes("endpoint-transition")) {
    lines.push(`${input.mode} endpoint module: preserve the exact endpoint geometry and reach it through visible intermediate motion, maintaining subject structure and spatial continuity until the final pose settles.`);
  }
  if (plan.preset === "detailed-cinematic") {
    lines.push("Detailed source-fidelity gate: this preset is an expansion, never a concise rewrite. Silently checklist every concrete user-specified item and render each as an explicit observable fact or event in the same order. If output space is tight, shorten static reference inventory and assistant-added filler first.");
    lines.push("Detailed-expansion coverage: substantially develop every user-written action with at least two applicable grounded execution details chosen from preparation, gaze/expression, posture/weight, contact/force, momentum/deceleration, affected-subject or object response, camera target/path/speed/settling, and causally synchronized physical sound. Follow the request-specific minimum and target supplied by the detailed cinematic expansion gate; do not substitute a generic five-second word range or stop after a caption-length treatment.");
  }
  return lines.join("\n");
}

export interface H3PromptControlAudit {
  passed: boolean;
  modules: readonly H3PromptModuleId[];
  missing: string[];
}

const h3ScaleOutputLockPattern = /(?:scale (?:continuity|relation)|uniform(?:ly)?\s+(?:world[- ]scale|scaled|reduced|enlarged|smaller|larger)|world[- ]space\s+scale|(?:miniature|tiny|giant|larger|smaller)[^.!?\n]{0,120}(?:full[- ]size|environment|world[- ]scale|relative|throughout|remains?|stable)|(?:保持|维持)[^。！？\n]{0,100}(?:尺度|大小关系|等比例))/iu;

export function auditH3PromptControlOutput(
  plan: H3PromptControlPlan,
  generatedPrompt: string
): H3PromptControlAudit {
  const missing: string[] = [];
  if (plan.hasCamera) {
    const cameraSource = [plan.sourcePrompt, plan.supplementalContext]
      .map((value) => value.trim())
      .filter(Boolean)
      .join("\n");
    const cameraAudit = auditH3CameraIntent(cameraSource, generatedPrompt);
    if (!cameraAudit.passed) missing.push("camera-control");
  }
  if (plan.hasScale && !h3ScaleOutputLockPattern.test(generatedPrompt)) {
    missing.push("scale-control");
  }
  if (plan.hasDialogue && !validateH3DialogueOutput(generatedPrompt, plan.dialogueLocks).ok) {
    missing.push("dialogue-lock");
  }
  if (plan.hasVisibleText && plan.visibleTextLocks.some((lock) => !generatedPrompt.includes(lock.text))) {
    missing.push("visible-text-lock");
  }
  if (plan.shotPolicy !== "allow-multiple" && (
    /\[Shot\s+[2-9]\]/iu.test(generatedPrompt) ||
    editorialCutInSingleShotPattern.test(generatedPrompt) ||
    editorialResetInSingleShotPattern.test(generatedPrompt)
  )) {
    missing.push("single-shot");
  }
  return {
    passed: missing.length === 0,
    modules: plan.modules,
    missing
  };
}

export function inferH3PromptMode(
  hasStartImage: boolean,
  hasEndImage: boolean,
  isR2V = false
): H3PromptMode {
  if (isR2V) return "R2V";
  if (hasStartImage && hasEndImage) return "FL2VA";
  if (hasStartImage) return "I2VA";
  if (hasEndImage) return "L2VA";
  return "T2VA";
}

export function h3EffectiveDurationSeconds(durationSeconds: number): number {
  const safeDuration = Number.isFinite(durationSeconds) && durationSeconds > 0
    ? durationSeconds
    : 5;
  return h3FrameCountForSeconds(safeDuration) / 24;
}

/**
 * Output headroom for local H3 prompt rewriters. This is an adapter budget,
 * not a limit on the final prompt: longer clips and R2V carry more fields,
 * references, dialogue, and timeline detail.
 */
export function h3PromptExpansionTokenBudget(
  mode: H3PromptMode,
  durationSeconds = 5,
  preset: H3PromptPreset = "official-storyboard",
  sourcePrompt = ""
): number {
  const durationSlices = Math.max(
    1,
    Math.ceil(h3EffectiveDurationSeconds(durationSeconds) / 5.17)
  );
  const detailed = preset === "detailed-cinematic";
  const minimum = detailed
    ? mode === "R2V" ? 2304 : 2048
    : mode === "R2V" ? 1792 : 1280;
  const perSlice = detailed ? 960 : 640;
  const sourceWords = countPromptWords(stripPromptAnnotations(sourcePrompt));
  const sourceCoverage = sourceWords > 0
    ? sourceWords + Math.max(detailed ? 100 : 40, Math.ceil(sourceWords * (detailed ? 0.5 : 0.2)))
    : 0;
  return Math.max(minimum, durationSlices * perSlice, Math.ceil(sourceCoverage * 3));
}

export const H3_REWRITER_NODE_MAX_OUTPUT_TOKENS = 16_384;

export function h3PromptNodeOutputLimit(
  objectInfo: Record<string, unknown>,
  classType: string,
  inputName: string
): number {
  const node = objectInfo[classType] as { input?: { required?: Record<string, unknown>; optional?: Record<string, unknown> } } | undefined;
  const config = node?.input?.required?.[inputName] ?? node?.input?.optional?.[inputName];
  const maximum = Array.isArray(config) ? Number(config[1]?.max) : Number.NaN;
  return Number.isFinite(maximum) && maximum >= 64 ? Math.trunc(maximum) : 2048;
}

export function assertH3PromptOutputBudget(requested: number, maximum: number, backend: string, locale: UiLocale = "zh-CN"): void {
  if (!Number.isFinite(requested) || requested > maximum) {
    throw new Error(workflowMessage("h3OutputBudget", { backend, maximum, requested }, locale));
  }
}

export function h3DetailedExpansionMinimumWords(
  mode: H3PromptMode,
  durationSeconds = 5,
  sourcePrompt = ""
): number {
  const durationSlices = Math.max(1, Math.ceil(h3EffectiveDurationSeconds(durationSeconds) / 5.17));
  const durationFloor = mode === "R2V"
    ? 350 + (durationSlices - 1) * 120
    : 250 + (durationSlices - 1) * 100;
  const sourceWords = countPromptWords(stripPromptAnnotations(sourcePrompt));
  return Math.max(durationFloor, sourceWords + Math.max(40, Math.ceil(sourceWords * 0.2)));
}

export function h3DetailedExpansionTargetWords(
  mode: H3PromptMode,
  durationSeconds = 5,
  sourcePrompt = ""
): number {
  const durationSlices = Math.max(1, Math.ceil(h3EffectiveDurationSeconds(durationSeconds) / 5.17));
  const standardCoverage = mode === "R2V"
    ? 350 + (durationSlices - 1) * 120
    : 250 + (durationSlices - 1) * 100;
  const sourceWords = countPromptWords(stripPromptAnnotations(sourcePrompt));
  return Math.max(
    standardCoverage * 2,
    sourceWords + Math.max(100, Math.ceil(sourceWords * 0.5))
  );
}

export function h3DetailedExpansionGateInstruction(
  mode: H3PromptMode,
  durationSeconds = 5,
  sourcePrompt = "",
  field = mode === "R2V" ? "detailed_description" : "integrated_multimodal_description"
): string {
  const minimumWords = h3DetailedExpansionMinimumWords(mode, durationSeconds, sourcePrompt);
  const targetWords = h3DetailedExpansionTargetWords(mode, durationSeconds, sourcePrompt);
  return [
    "DETAILED CINEMATIC EXPANSION GATE (high priority): this is the most detailed expansion preset, never a rewrite, summary, caption, or compression.",
    `Develop the ${field} timeline toward approximately ${targetWords} grounded words—about twice the standard coverage for this mode and duration—while keeping every sentence useful. Use ${minimumWords} grounded words as an advisory coverage reference, not a mandatory length. Preserve the source's executable information.`,
    "Preserve every concrete user instruction as its own explicit fact or event in the original order. For every user action, add at least two applicable execution details from preparation, gaze or reaction, posture or weight, contact or force, momentum or settling, affected-subject response, camera path, and causally synchronized sound.",
    "Write an unmistakable playback timeline with explicit opening, development, interaction or transition, camera response, and final settled state. Remove invented decoration and repeated reference inventory before removing any user requirement.",
    "A simple scene may need fewer words. Return the complete grounded result without repetition, filler, or invented complexity merely to meet a word count."
  ].join("\n");
}

export function h3ExplicitConstraintSummary(promptText: string): string {
  const prompt = promptText.trim();
  if (!prompt) return "";
  const constraints: string[] = [];
  const completeSilence = /(?:\b(?:no|without)\s+(?:any\s+)?(?:sound|audio)\b|\b(?:silent|silence|muted?)\b|完全静音|全程静音|不要任何声音|没有任何声音|无任何声音|静音)/iu.test(prompt);
  const noMusic = /(?:\b(?:no|without)\s+(?:any\s+)?(?:background\s+)?(?:music|bgm|score|soundtrack)\b|\b(?:music|bgm|score|soundtrack)\s*[:=]\s*(?:none|off|disabled)\b|(?:无|不要|不需要|不加|取消)(?:背景)?(?:音乐|配乐|BGM|音轨))/iu.test(prompt);
  const noDialogue = /(?:\b(?:no|without)\s+(?:any\s+)?(?:dialogue|speech|talking|spoken\s+words|vocals?)\b|无对白|不要对白|无对话|不要说话|不要人声|无旁白)/iu.test(prompt);
  const noVisibleText = /(?:\b(?:no|without)\s+(?:any\s+)?(?:on[- ]screen\s+)?(?:text|subtitles?)\b|不要字幕|不要文字|无字幕|无文字|不要屏幕文字)/iu.test(prompt);
  const oneShot = h3ShotPolicyForPrompt(prompt) === "hard-single";

  if (completeSilence) {
    constraints.push("Audio hard constraint: the target is completely silent. Keep the visual and action timeline in integrated_multimodal_description, but remove all audio events from it and set overall_soundscape and non_diegetic_music to N/A; do not add dialogue, singing, music, ambience, or sound effects.");
  } else {
    if (noMusic) {
      constraints.push("Music hard constraint: no non-diegetic background music, score, or soundtrack. Set non_diegetic_music to N/A; do not replace it with quiet, minimal, ambient, or low-volume music. Keep dialogue, ambience, and sound effects only when separately requested or causally required by the user's request.");
    }
    if (noDialogue) {
      constraints.push("Speech hard constraint: no spoken dialogue, narration, or singing. Do not invent a speaker or any <d> block.");
    }
  }
  if (noVisibleText) {
    constraints.push("Visible-text hard constraint: do not add subtitles, captions, signs, logos, labels, or other readable on-screen text unless the user explicitly asks for one.");
  }
  if (oneShot) {
    constraints.push("Single-shot hard constraint: output exactly one [Shot 1] with no [Shot 2] or later shots, no cuts, no scene changes, and no montage. Camera movement and action changes must happen inside the same continuous shot.");
  }
  if (!constraints.length) return "";
  return [
    "Explicit hard constraints extracted from the user's request (non-negotiable; preserve them even when a preset suggests otherwise):",
    ...constraints.map((constraint) => `- ${constraint}`)
  ].join("\n");
}

export function h3DurationPlan(
  mode: H3PromptMode,
  durationSeconds: number,
  preset: H3PromptPreset = "official-storyboard",
  timelineDurationSeconds = h3EffectiveDurationSeconds(durationSeconds)
): string {
  const effectiveDuration = timelineDurationSeconds;
  const detailedPathRule = mode === "FL2VA"
    ? "Keep Picture 1 at the required first-frame anchor and Picture 2 at the required end anchor; use intermediate timing only when it helps describe the causal path between them."
    : mode === "L2VA"
      ? "Keep Picture 1 at the required end anchor and describe only the compatible path that converges on it."
      : mode === "I2VA"
        ? "Keep Picture 1 at the required first-frame anchor and develop the requested action forward from it."
        : mode === "R2V"
          ? "Use reference roles throughout the timeline, but do not turn every reference or observed detail into a separate timed beat."
          : "Build the complete audiovisual progression from opening state to final result without inventing image-alignment anchors.";
  if (preset === "detailed-cinematic") {
    return `Duration contract: the effective H3 duration is ${effectiveDuration.toFixed(2)} seconds. Do not compress this request into a 5-second event or finish the main action early. For the detailed cinematic preset, use a flexible causal timeline rather than a fixed beat count or equal-time grid. Choose only the meaningful phases required by the user's action. Let each phase occupy the time it needs for anticipation, commitment, travel, contact or impact, reaction, acceleration, deceleration, and settling; a minor motion may share a phase, and one continuous action may occupy most of the clip. Do not add a phase merely to fill a slot. Use an approximate timestamp only for a genuine cut, state transition, camera or keyframe alignment, or another moment the video model must locate; do not force events to standard fractions or fixed timestamps. A continuous camera adjustment is not a new shot, so do not create [Shot N] for every phase. Preserve the required mode anchors and let the final state settle at ${effectiveDuration.toFixed(2)} seconds. If the request contains more actions than the duration can support, preserve their order and user-required actions, simplify only assistant-added details, and do not invent impossible speed. ${detailedPathRule}`;
  }
  const beatCount = effectiveDuration <= 6
    ? 3
    : effectiveDuration <= 9
      ? 4
      : effectiveDuration <= 12
        ? 5
        : 6;
  const ranges = Array.from({ length: beatCount }, (_, index) => {
    const start = effectiveDuration * index / beatCount;
    const end = index === beatCount - 1
      ? effectiveDuration
      : effectiveDuration * (index + 1) / beatCount;
    return `${start.toFixed(2)}-${end.toFixed(2)}s`;
  }).join(", ");
  const pathRule = mode === "FL2VA"
    ? "Connect the first-frame state to the last-frame state across all beats; do not resolve the action early."
    : mode === "L2VA"
      ? "Begin from a plausible preceding state and reserve the final beat for convergence on the last frame."
      : mode === "I2VA"
        ? "Begin at the first-frame state and develop new action through the final beat."
        : mode === "R2V"
          ? "Use the reference relationships throughout the timeline and make the final beat a clear settled result."
          : "Build the complete audiovisual progression from opening state to final result.";
  return `Duration contract: the effective H3 duration is ${effectiveDuration.toFixed(2)} seconds. Do not compress this request into a 5-second event or finish the main action early. Plan ${beatCount} sequential development beats across the full clip (${ranges}); these ranges are planning scaffolding, not equal-time quotas. Allocate actual time according to the requested action's distance, scale, pace, acceleration, deceleration, reaction, and settling time. A walk or run from A to B must have enough continuous time to travel; never pack preparation, travel, impact, reaction, and the final hold into an implausibly short interval. Each beat must add a visible, audible, or behavioral change, and the final beat must settle at ${effectiveDuration.toFixed(2)} seconds. If the request contains more actions than the duration can support, preserve their order and user-required actions, simplify only assistant-added details, and do not invent impossible speed. ${pathRule}`;
}

export function h3AlignmentInstruction(
  mode: H3PromptMode,
  durationSeconds: number
): string {
  const effectiveDuration = h3EffectiveDurationSeconds(durationSeconds);
  if (mode === "I2VA") {
    return "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.";
  }
  if (mode === "FL2VA") {
    return `How the reference pictures align with the target video — Picture 1 (from Shot 1) aligns with the 0.00-second mark of the target video; Picture 2 (from Shot 1) aligns with the ${effectiveDuration.toFixed(2)}-second mark of the target video.`;
  }
  if (mode === "L2VA") {
    return `How the reference pictures align with the target video — <Picture 1> (from [Shot 1]) aligns with the ${effectiveDuration.toFixed(2)}-second mark of the target video.`;
  }
  return "";
}

export function h3PromptSections(mode: H3PromptMode): readonly string[] {
  return mode === "R2V"
    ? ["subject_definitions:", "summary:", "retention_analysis:", "detailed_description:", "overall_soundscape:", "non_diegetic_music:"]
    : ["integrated_multimodal_description:", "overall_soundscape:", "non_diegetic_music:"];
}

export function h3PromptSectionSkeleton(
  mode: H3PromptMode,
  durationSeconds: number,
  omitAlignment = false
): string {
  const alignment = omitAlignment ? "" : h3AlignmentInstruction(mode, durationSeconds);
  const sections = h3PromptSections(mode);
  return [
    ...(alignment ? [alignment, ""] : []),
    ...sections
  ].join("\n");
}

const h3OutputFields = [
  "subject_definitions",
  "summary",
  "retention_analysis",
  "detailed_description",
  "integrated_multimodal_description",
  "overall_soundscape",
  "non_diegetic_music"
] as const;

function h3TextFromJson(value: unknown, mode: H3PromptMode): string | undefined {
  if (typeof value === "string") return value.trim() || undefined;
  if (Array.isArray(value)) {
    const candidates = value.map((item) => h3TextFromJson(item, mode)).filter(Boolean) as string[];
    return candidates.find((candidate) => /(?:integrated_multimodal_description|detailed_description)\s*:/iu.test(candidate)) ?? candidates[0];
  }
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  const requiredFields = mode === "R2V"
    ? ["subject_definitions", "summary", "retention_analysis", "detailed_description", "overall_soundscape", "non_diegetic_music"]
    : ["integrated_multimodal_description", "overall_soundscape", "non_diegetic_music"];
  if (requiredFields.some((field) => typeof record[field] === "string")) {
    return requiredFields
      .filter((field) => typeof record[field] === "string")
      .map((field) => `${field}: ${String(record[field]).trim()}`)
      .join("\n\n");
  }
  for (const key of ["prompt", "generated_prompt", "generated_text", "output", "result", "text", "content", "response"]) {
    const candidate = h3TextFromJson(record[key], mode);
    if (candidate) return candidate;
  }
  for (const candidateValue of Object.values(record)) {
    const candidate = h3TextFromJson(candidateValue, mode);
    if (candidate && /(?:integrated_multimodal_description|detailed_description)\s*:/iu.test(candidate)) return candidate;
  }
  return undefined;
}

export function unwrapH3ModelOutput(promptText: string, mode: H3PromptMode): string {
  let output = promptText
    .replace(/<(?:think|analysis)>[\s\S]*?<\/(?:think|analysis)>/giu, "")
    .trim();
  const fenced = /^```(?:json|markdown|md|text)?\s*([\s\S]*?)\s*```$/iu.exec(output);
  if (fenced?.[1]) output = fenced[1].trim();

  for (let pass = 0; pass < 3; pass += 1) {
    const candidate = output.trim();
    if (!/^[\[{]/u.test(candidate)) break;
    try {
      const extracted = h3TextFromJson(JSON.parse(candidate), mode);
      if (!extracted || extracted === output) break;
      output = extracted;
    } catch {
      break;
    }
  }

  const fieldAlternation = h3OutputFields.join("|");
  return output
    .replace(/^```(?:json|markdown|md|text)?\s*$/gimu, "")
    .replace(/^\s*```\s*$/gmu, "")
    .replace(
      new RegExp(`^[ \\t]*(?:[-*•][ \\t]+)?(?:#{1,6}[ \\t]+)?(?:\\*\\*|__|\`)?(${fieldAlternation})(?:[:：](?:\\*\\*|__|\`)|(?:\\*\\*|__|\`)?[ \\t]*[:：])[ \\t]*`, "gimu"),
      (_match, field: string) => `${field.toLowerCase()}: `
    )
    .trim();
}

function stripLeadingH3AlignmentInstructions(promptText: string): string {
  let prompt = promptText.trim();
  prompt = prompt.replace(/^```(?:text|markdown)?\s*/iu, "");
  prompt = prompt.replace(/\s*```$/u, "").trim();
  const alignmentLine = /^(?:For the target video, at 0\.00 seconds into the target video, <Picture 1> \(from \[Shot 1\]\) is fully referenced\.|How the reference pictures align with the target video —[^\r\n]+)\s*/iu;
  return prompt.replace(alignmentLine, "").trim();
}

// Only move whole, unambiguous sections. Preserve duplicates for the existing validation path.
function orderStrataSections(body: string, mode: H3PromptMode): string {
  const expected = h3PromptSections(mode);
  const headers = [...body.matchAll(new RegExp(`^(${h3OutputFields.join("|")}):`, "gmu"))];
  if (headers.length !== expected.length || headers[0]?.index !== 0) return body;
  const blocks = new Map(headers.map((header, i) =>
    [header[0], body.slice(header.index, headers[i + 1]?.index).trim()] as const));
  if (!expected.every(key => blocks.has(key)) || headers.every((header, i) => header[0] === expected[i])) return body;
  return expected.map(key => blocks.get(key)).join("\n");
}

function stripH3OutputPreamble(promptText: string, mode: H3PromptMode): string {
  const firstSection = mode === "R2V"
    ? "subject_definitions"
    : "integrated_multimodal_description";
  const section = new RegExp(`^[*# \\t]*${firstSection}[ \\t]*:`, "imu").exec(promptText);
  return section?.index === undefined
    ? promptText.trim()
    : promptText.slice(section.index).trim();
}

function collapseUnexpectedH3Shots(
  promptText: string,
  mode: H3PromptMode,
  sourcePrompt: string,
  policyContext: string
): string {
  const policy = h3ShotPolicyForPrompt([sourcePrompt, policyContext].filter(Boolean).join("\n"));
  // Every H3 mode follows the product's single-shot default. R2V may still use
  // multiple shots when the user or declared reference structure explicitly
  // asks for them.
  if (policy === "allow-multiple") {
    return promptText;
  }

  const section = mode === "R2V" ? "detailed_description" : "integrated_multimodal_description";
  const sectionPattern = new RegExp(`^[*# \\t]*${section}[ \\t]*:`, "imu");
  const sectionMatch = sectionPattern.exec(promptText);
  if (!sectionMatch) return promptText;
  const contentStart = sectionMatch.index + sectionMatch[0].length;
  const remaining = promptText.slice(contentStart);
  const nextSectionPattern = /\n\s*(?:subject_definitions|summary|retention_analysis|detailed_description|integrated_multimodal_description|overall_soundscape|non_diegetic_music)\s*:/imu;
  const nextSection = nextSectionPattern.exec(remaining);
  const contentEnd = nextSection?.index === undefined
    ? promptText.length
    : contentStart + nextSection.index;
  const timeline = promptText.slice(contentStart, contentEnd);
  let collapsed = false;
  const normalizedTimeline = timeline.replace(
    /\s*\[Shot\s+(\d+)\]\s*(?:At\s+(\d{2}:\d{2}(?:\.\d{3})?),\s*)?/giu,
    (full, shotNumber: string, timestamp?: string) => {
      if (Number(shotNumber) < 2) return full;
      collapsed = true;
      return timestamp
        ? ` At ${timestamp}, within the same continuous shot, `
        : " Within the same continuous shot, ";
    }
  );
  const cameraCutReplacements = normalizedTimeline
    .replace(/\b(?:the\s+)?(?:camera|shot|scene)\s+(?:hard\s+)?(?:cuts?|switches?|transitions?|changes?|dissolves?|fades?|wipes?)(?:\s+away)?\s+to\b/giu, "the camera continuously reframes toward")
    .replace(/\b(?:hard|jump|smash)\s+cuts?\s+to\b/giu, "the camera continuously reframes toward")
    .replace(/\bcuts?\s+to\b/giu, "the camera continuously reframes toward")
    .replace(/\b(?:the\s+)?(?:next|following)\s+shot\b/giu, "the next moment")
    .replace(/\b(?:a|an)\s+new\s+(?:camera\s+)?angle\s+(?:reveals?|shows?|frames?)\b/giu, "the ongoing camera movement gradually reveals")
    .replace(/\b(?:the\s+)?view\s+(?:suddenly\s+)?(?:shifts?|changes?)\s+to\b/giu, "the camera physically continues its existing trajectory toward")
    .replace(/\b(?:the\s+)?camera\s+is\s+(?:now|suddenly)\s+(?:positioned|placed|located)\b/giu, "the camera physically arrives along its existing trajectory")
    .replace(/\bfrom\s+another\s+(?:camera\s+)?angle\b/giu, "as the camera continues along its existing trajectory")
    .replace(/\b(?:a|an)\s+new\s+(?:camera\s+)?angle\b/giu, "the next angle reached along the same physical trajectory")
    .replace(/(?:新机位|新角度|另一个角度)/gu, "摄影机沿既有轨迹连续运动后形成的角度")
    .replace(/(?:画面突然切换|视角突然切换|镜头突然来到)/gu, "摄影机沿既有轨迹连续运动至");
  if (!collapsed && cameraCutReplacements === timeline) return promptText;
  return `${promptText.slice(0, contentStart)}${cameraCutReplacements}${promptText.slice(contentEnd)}`.trim();
}

function ensureH3NativeContinuationLock(promptText: string, mode: H3PromptMode, previousChunk: number | undefined, locale: UiLocale): string {
  if (mode !== "T2VA") return promptText;
  const sectionPattern = /^[*# \t]*integrated_multimodal_description[ \t]*:/imu;
  const sectionMatch = sectionPattern.exec(promptText);
  if (!sectionMatch) {
    throw new Error(workflowMessage("h3ContinuationTimelineMissing", {}, locale));
  }
  const opener = previousChunk && previousChunk > 0
    ? `Continuation of Chunk ${previousChunk}.`
    : "Continuation of the preceding segment.";
  const body = promptText.replace(/^\s*Continuation of (?:Chunk \d+|the preceding segment)\.\s*/iu, "");
  return `${opener}\n${body}`;
}

function repairH3PromptControlViolations(
  promptText: string,
  mode: H3PromptMode,
  sourcePrompt: string,
  scaleContext: string,
  dialogueLocks: readonly H3DialogueLock[],
  visibleTextLocks: readonly H3VisibleTextLock[]
): string {
  const plan = h3PromptControlPlanFor({
    rawPrompt: sourcePrompt,
    mode,
    referenceContext: scaleContext,
    hasReferenceMedia: mode !== "T2VA"
  });
  let repaired = promptText;
  // The repair pass is intentionally bounded and conservative. It only
  // re-applies compiler-owned locks that already have deterministic helpers;
  // it never invents missing story content after generation.
  for (let pass = 0; pass < 2; pass += 1) {
    const audit = auditH3PromptControlOutput(plan, repaired);
    if (audit.passed) return repaired;
    let next = repaired;
    if (audit.missing.includes("dialogue-lock")) {
      next = restoreH3DialogueLocks(next, dialogueLocks);
    }
    if (audit.missing.includes("visible-text-lock")) {
      next = restoreH3VisibleTextLocks(next, visibleTextLocks);
    }
    if (audit.missing.includes("camera-control")) {
      next = preserveH3CameraIntentInOutput(next, plan.supplementalContext ? `${sourcePrompt}\n${plan.supplementalContext}` : sourcePrompt, mode);
    }
    if (audit.missing.includes("scale-control")) {
      next = ensureH3ScalePreservationInOutput(next, mode, sourcePrompt, scaleContext);
    }
    if (audit.missing.includes("single-shot")) {
      next = collapseUnexpectedH3Shots(next, mode, sourcePrompt, scaleContext);
    }
    if (next === repaired) return repaired;
    repaired = next;
  }
  return repaired;
}

export function normalizeH3PromptOutput(
  promptText: string,
  mode: H3PromptMode,
  durationSeconds: number,
  dialogueLocks: readonly H3DialogueLock[] = [],
  visibleTextLocks: readonly H3VisibleTextLock[] = [],
  sourcePrompt = "",
  scaleContext = "",
  omitAlignment = false,
  nativeStateContinuation = false,
  previousChunk?: number,
  preset?: H3PromptPreset,
  locale: UiLocale = "zh-CN"
): string {
  if (nativeStateContinuation && /^\s*\[(?:chunk|clip)\s+\d+\]|^\s*\[\d+(?:\.\d+)?\s*(?:s|sec|seconds)?\s*[-–—]/imu.test(promptText)) {
    throw new Error(workflowMessage("h3ContinuationBodyOnly", {}, locale));
  }
  const cleanedBody = stripPromptAnnotations(stripH3OutputPreamble(
    stripLeadingH3AlignmentInstructions(unwrapH3ModelOutput(promptText, mode)),
    mode
  ));
  if (preset === "detailed-cinematic") {
    assertDetailedCinematicExpansion(cleanedBody, mode, durationSeconds, sourcePrompt, locale);
  }
  const body = restoreH3VisibleTextLocks(
    restoreH3DialogueLocks(cleanedBody, dialogueLocks),
    visibleTextLocks
  );
  const cameraSource = [sourcePrompt, scaleContext].map((value) => value.trim()).filter(Boolean).join("\n");
  const cameraSafeBody = preserveH3CameraIntentInOutput(body, cameraSource, mode);
  const scaleSafeBody = ensureH3ScalePreservationInOutput(cameraSafeBody, mode, sourcePrompt, scaleContext);
  const shotSafeBody = collapseUnexpectedH3Shots(
    scaleSafeBody,
    mode,
    sourcePrompt,
    scaleContext
  );
  const continuationSafeBody = nativeStateContinuation
    ? ensureH3NativeContinuationLock(shotSafeBody, mode, previousChunk, locale)
    : shotSafeBody;
  const auditedBody = repairH3PromptControlViolations(
    continuationSafeBody,
    mode,
    sourcePrompt,
    scaleContext,
    dialogueLocks,
    visibleTextLocks
  );
  const alignment = omitAlignment ? "" : h3AlignmentInstruction(mode, durationSeconds);
  if (!alignment) return auditedBody;
  return `${alignment}\n\n${auditedBody}`.trim();
}

/**
 * Clean H3 output normalizer for Strata (Qwen 3.8 Flash Next).
 * Preserves structural/envelope safety, alignment lines, exact dialogue/text locks,
 * and single-shot guard WITHOUT pasting legacy 26B meta-prose ("Scale relation: ...",
 * "beginning inside the established space") into the generated video prompt.
 */
export function normalizeStrataH3PromptOutput(
  promptText: string,
  mode: H3PromptMode,
  durationSeconds: number,
  dialogueLocks: readonly H3DialogueLock[] = [],
  visibleTextLocks: readonly H3VisibleTextLock[] = [],
  sourcePrompt = "",
  scaleContext = "",
  omitAlignment = false,
  nativeStateContinuation = false,
  previousChunk?: number,
  locale: UiLocale = "zh-CN"
): string {
  if (nativeStateContinuation && /^\s*\[(?:chunk|clip)\s+\d+\]|^\s*\[\d+(?:\.\d+)?\s*(?:s|sec|seconds)?\s*[-–—]/imu.test(promptText)) {
    throw new Error(workflowMessage("h3ContinuationBodyOnly", {}, locale));
  }
  let cleanedBody = stripPromptAnnotations(stripH3OutputPreamble(
    orderStrataSections(stripLeadingH3AlignmentInstructions(unwrapH3ModelOutput(promptText, mode)), mode),
    mode
  ));
  const section = mode === "R2V" ? "detailed_description" : "integrated_multimodal_description";
  let modelTimeline = h3ExpansionTimeline(cleanedBody, mode);
  // Deterministic 0ms recovery when the model emitted a valid [Shot 1] timeline + official audio
  // sections but omitted the literal 'integrated_multimodal_description:' prefix.
  if (!modelTimeline?.trim() && mode !== "R2V"
    && /^(?:\[Shot\s+1\]|Continuation\s+of\s+)/iu.test(cleanedBody)
    && /\n\s*(?:overall_soundscape|non_diegetic_music)\s*:/iu.test(cleanedBody)) {
    cleanedBody = `integrated_multimodal_description: ${cleanedBody}`;
    modelTimeline = h3ExpansionTimeline(cleanedBody, mode);
  }
  if (!modelTimeline?.trim()) {
    throw new Error(workflowMessage("h3ExpansionTimelineMissing", { section }, locale));
  }
  const lockedBody = restoreH3VisibleTextLocks(
    restoreH3DialogueLocks(cleanedBody, dialogueLocks),
    visibleTextLocks
  );
  const shotSafeBody = collapseUnexpectedH3Shots(
    lockedBody,
    mode,
    sourcePrompt,
    scaleContext
  );
  const continuationSafeBody = nativeStateContinuation
    ? ensureStrataNativeContinuationAnchor(shotSafeBody, previousChunk)
    : shotSafeBody;
  const alignment = omitAlignment ? "" : h3AlignmentInstruction(mode, durationSeconds);
  if (!alignment) return continuationSafeBody;
  return `${alignment}\n\n${continuationSafeBody}`.trim();
}

function ensureStrataNativeContinuationAnchor(promptText: string, previousChunk?: number): string {
  const opener = previousChunk && previousChunk > 0
    ? `Continuation of Chunk ${previousChunk}.`
    : "Continuation of the preceding segment.";
  // Remove any duplicated leading opener outside the main field.
  const withoutOuter = promptText.replace(/^\s*Continuation of (?:Chunk \d+|the preceding segment)\.\s*/iu, "");
  if (/\bContinuation of (?:Chunk \d+|the preceding segment)\./iu.test(withoutOuter)) {
    return withoutOuter;
  }
  if (/^integrated_multimodal_description\s*:\s*\[Shot\s+1\]/imu.test(withoutOuter)) {
    return withoutOuter.replace(/^(integrated_multimodal_description\s*:\s*\[Shot\s+1\])\s*/imu, `$1 ${opener} `);
  }
  return withoutOuter.replace(/^(integrated_multimodal_description\s*:)\s*/imu, `$1 [Shot 1] ${opener} `);
}

export function assertDetailedCinematicExpansion(
  promptText: string,
  mode: H3PromptMode,
  durationSeconds: number,
  sourcePrompt: string,
  locale: UiLocale = "zh-CN",
  strata?: { timelineSeconds: number }
): string[] {
  const section = mode === "R2V" ? "detailed_description" : "integrated_multimodal_description";
  const cleanSource = stripPromptAnnotations(sourcePrompt);
  const modelTimeline = h3ExpansionTimeline(unwrapH3ModelOutput(promptText, mode), mode);
  if (!modelTimeline?.trim()) {
    throw new Error(workflowMessage("h3ExpansionTimelineMissing", { section }, locale));
  }
  const timeline = h3ExpansionUniqueContent(stripPromptAnnotations(modelTimeline), cleanSource);
  if (strata) {
    // The Strata brief already accounts for source density. Static reference detail need not be repeated.
    const { chinese, count: actual } = h3TimelineSize(timeline);
    const { min } = strataH3LengthRange(mode, strata.timelineSeconds, "detailed-cinematic", cleanSource.trim(), chinese);
    if (actual >= min) return [];
    return [chinese
      ? workflowMessage("h3ExpansionCharactersWarning", { actual, min }, locale)
      : workflowMessage("h3ExpansionWordsWarning", { actualWords: actual, minimumWords: min }, locale)];
  }
  const actualWords = countPromptWords(timeline);
  const minimumWords = h3DetailedExpansionMinimumWords(mode, durationSeconds, sourcePrompt);
  const warnings: string[] = [];
  if (actualWords < minimumWords) {
    warnings.push(workflowMessage("h3ExpansionWordsWarning", { actualWords, minimumWords }, locale));
  }
  const outputHasCjk = h3ExpansionUsesHanProse(timeline);
  const sourceHasCjk = h3ExpansionUsesHanProse(cleanSource);
  if (sourceHasCjk === outputHasCjk && h3ExpansionCharacterCount(timeline) < h3ExpansionCharacterCount(cleanSource)) {
    warnings.push(workflowMessage("h3ExpansionSourceLengthWarning", {}, locale));
  }
  return warnings;
}
