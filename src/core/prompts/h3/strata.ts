import type { EnhanceRequest, H3PromptMode, H3PromptPreset, Settings } from "../../../types.js";
import { h3DurationPlan, h3ExplicitConstraintSummary, h3PromptSectionSkeleton } from "../../h3-prompt.js";
import { h3AutoPromptInstruction, h3PromptModeForRequest, h3ShotPolicyForRequest, h3TimelineDurationForRequest,
  isH3NativeStateContinuationRequest, isH3ReferenceAutoPrompt } from "../../h3-auto-prompter.js";
import { extractH3DialogueLocks, extractH3VisibleTextLocks, h3ContentLockInstruction } from "../../h3-dialogue.js";
import { h3PromptPresetForMode, h3PromptPresetTextForRequest } from "./index.js";
import { h3LoraPromptInstruction } from "./loras.js";
import {
  formatH3PromptSkills,
  formatH3SkillCatalogForLazyLoad,
  selectH3PromptSkills,
  unloadedH3SkillCatalog
} from "./skills.js";
import { hasIntimateContentLora } from "./skills/intimate.js";
import { h3PromptOutputLanguageInstruction } from "../../prompt-language.js";
import { parsePromptAnnotations, promptAnnotationInstruction } from "../../prompt-annotations.js";
import { formatStrataZoomCropCatalog } from "../../strata-vision-crop.js";

import { countPromptWords } from "../../prompt-count.js";

const explicitNoCutRequestPattern = /(?:\b(?:no\s+(?:editorial\s+)?cuts?|without\s+(?:any\s+)?(?:editorial\s+)?cuts?|never\s+cut(?:s|ting)?|zero\s+cuts?|unbroken\s+(?:single\s+)?(?:take|shot)|one\s+continuous\s+(?:unbroken\s+)?(?:take|shot|camera\s+shot)|single\s+(?:continuous\s+)?(?:unbroken\s+)?(?:take|shot)|one[- ]take|single[- ]take)\b|一镜到底|禁止切镜|不切镜|不要切镜|别切镜|无切镜|单镜头连续|不断镜)/iu;

export function hasExplicitH3NoCutRequest(text: string | undefined): boolean {
  return Boolean(text && explicitNoCutRequestPattern.test(text));
}

const explicitTimepointPattern = /(?:\b\d{1,2}:\d{2}(?:\.\d+)?\b|\b\d+(?:\.\d+)?\s*(?:[-–—~]\s*\d+(?:\.\d+)?\s*)?(?:s|sec|secs|seconds?)\b|\d+(?:\.\d+)?\s*(?:[-–—~至到]\s*\d+(?:\.\d+)?\s*)?秒)/iu;

const sequentialPhaseCuePattern = /(?:\b(?:and\s+then|then|after\s+that|next|finally|eventually|first\b[^.!?\n]{0,40}\bthen|before\s+\w+ing|all\s+the\s+way\s+to)\b|然后|接着|随后|紧接着|最后|先[^。！？；;\n]{1,18}再|一路)/giu;

/** Strip common trailing quality/lens boilerplate when estimating narrative action density in I2V briefs. */
function stripTrailingStyleBoilerplate(sourcePrompt: string): string {
  return sourcePrompt
    .replace(/Live-action photographic texture[^.\n]*\./giu, "")
    .replace(/Extreme macro surface realism[^.\n]*\./giu, "")
    .replace(/Ultra-low-angle wide-macro probe lens[^.\n]*\./giu, "")
    .replace(/One continuous unbroken take[^.\n]*\./giu, "")
    .replace(/non_diegetic_music\s*:\s*N\/A/giu, "")
    .trim();
}

/**
 * Determine whether an I2VA/FL2VA/L2VA single-shot prompt genuinely benefits from inline
 * chronological timestamps (on-demand rather than forcing timestamp slicing on simple 1–2 beat actions).
 */
export function hasH3MultiPhaseTimelineNeed(
  sourcePrompt: string,
  durationSeconds: number,
  mode: H3PromptMode
): boolean {
  if (mode === "T2VA" || mode === "R2V") return durationSeconds >= 7;
  if (explicitTimepointPattern.test(sourcePrompt)) return true;
  const narrative = stripTrailingStyleBoilerplate(sourcePrompt);
  const seqMatches = narrative.match(sequentialPhaseCuePattern) ?? [];
  if (seqMatches.length >= 1) return true;
  const sentenceCount = narrative
    .split(/[.!?。！？;\n]+/u)
    .map((part) => part.trim())
    .filter((part) => part.length >= 12).length;
  return durationSeconds >= 10 && sentenceCount >= 3;
}

/**
 * Mode-aware grounded prose budget for Strata (Qwen 3.8 Flash Next):
 * - T2VA builds the entire visual world from text, so it keeps generous cinematic scene budgets.
 * - I2VA/FL2VA/L2VA receive Frame 0 (<Picture 1>) carrying ~80% of static visual data, so they use
 *   elastic Delta-first budgets that scale with real action density instead of forcing 600–850w padding.
 */
export function strataH3WordGuidance(
  mode: H3PromptMode,
  durationSeconds: number,
  preset: H3PromptPreset,
  sourcePrompt = ""
): { min: number; max: number } {
  const detailed = preset === "detailed-cinematic";
  const isImageAnchored = mode === "I2VA" || mode === "FL2VA" || mode === "L2VA";
  const r2vBonus = mode === "R2V" ? 60 : 0;
  const narrativeWords = countPromptWords(isImageAnchored ? stripTrailingStyleBoilerplate(sourcePrompt) : sourcePrompt);
  const denseBonus = narrativeWords > 80 ? Math.min(160, Math.round((narrativeWords - 80) * 0.8)) : 0;

  let base: { min: number; max: number };
  if (isImageAnchored) {
    if (durationSeconds <= 6.5) base = detailed ? { min: 150, max: 260 } : { min: 100, max: 180 };
    else if (durationSeconds <= 11) base = detailed ? { min: 210, max: 350 } : { min: 140, max: 240 };
    else if (durationSeconds <= 16) base = detailed ? { min: 260, max: 440 } : { min: 180, max: 300 };
    else base = detailed ? { min: 320, max: 520 } : { min: 220, max: 360 };
  } else {
    if (durationSeconds <= 6.5) base = detailed ? { min: 280, max: 420 } : { min: 160, max: 250 };
    else if (durationSeconds <= 11) base = detailed ? { min: 380, max: 580 } : { min: 220, max: 340 };
    else if (durationSeconds <= 16) base = detailed ? { min: 480, max: 720 } : { min: 280, max: 440 };
    else base = detailed ? { min: 580, max: 860 } : { min: 340, max: 540 };
  }
  return {
    min: base.min + r2vBonus + Math.round(denseBonus * 0.5),
    max: base.max + r2vBonus + denseBonus
  };
}

function strataModeContract(
  mode: H3PromptMode,
  duration: number,
  native: boolean,
  isExtension: boolean,
  previousChunk: number | undefined,
  referenceContext: string | undefined
): string {
  const refRule = referenceContext?.trim()
    ? "Use ONLY the supplied reference labels from the reference map; never invent extra labels."
    : "Do not invent <Subject N>, <Picture N>, <Video N>, or <Audio N> labels that were not supplied.";
  if (isExtension && native) {
    const opener = previousChunk && previousChunk > 0
      ? `Continuation of Chunk ${previousChunk}.`
      : "Continuation of the preceding segment.";
    return [
      "CONTINUUM CHUNK AUTHORING CONTRACT (native-state continuation):",
      `Author the visible NEW segment from 0.00 to ${duration.toFixed(2)} seconds in T2VA field shape (no <Picture 1>, <Video 1>, or alignment line). Begin integrated_multimodal_description with [Shot 1] ${opener} Follow the active Continuum continuity skill below.`
    ].join("\n");
  }
  if (isExtension) {
    const modeNote = mode === "R2V"
      ? "Motion Context R2V continuation: <Video 1> is the locked source video; boundary image is inspection-only."
      : "FL2VA/I2VA boundary continuation: <Picture 1> is the exact final source frame and 0.00s opening frame. Keep the official alignment line first.";
    return [
      "EXTENSION CONTINUITY CONTRACT:",
      `Author the visible NEW segment from 0.00 to ${duration.toFixed(2)} seconds following the active Continuum continuity skill below.`,
      modeNote
    ].join("\n");
  }
  if (mode === "R2V") {
    return [
      "R2V FULL-REFERENCE CONTRACT:",
      refRule,
      "Output all six official sections in order as plain text: subject_definitions:, summary:, retention_analysis:, detailed_description:, overall_soundscape:, non_diegetic_music:.",
      "Give every supplied asset ONE clear, stable job: <Subject N> for reusable people/objects/scenes/styles, <Picture N> only for concrete frame anchors, <Video N> for source video structure (never derived from itself), <Audio N> for copied/referenced sound. Keep each label's meaning and ownership identical across all six sections without blending separate subjects.",
      "Begin summary with the exact bracketed task type (e.g. [reference generation], [keyframe completion], [video continuation], [video editing], [audio reuse]/[audio reference]). In retention_analysis, use only official markers (fully_preserved, partially_preserved, attribute_transfer, weak_reference; or fully_copy / partially_copy / reference for audio) with no speaker IDs."
    ].join("\n");
  }
  const baseModeNote = mode === "FL2VA"
    ? "FL2VA keyframe bridge: H3 sees <Picture 1> (0.00s) and <Picture 2> (end). Keep the alignment line first. Pair each person across both frames by stable visual traits and motion continuity—never by screen side or pixel size—and describe ONLY the continuous visible transition bridging Frame 0 to the final frames."
    : mode === "I2VA"
      ? "I2VA Delta-first motion: H3 already sees <Picture 1> as Frame 0 (it owns appearance, room, wardrobe, and lighting—re-describing static details or unmentioned held/background props causes redraws, attribute bleed, and spontaneous cuts). Keep the alignment line first, open directly from <Picture 1>'s real framing and pose using brief distinct handles (<=15 words), spend >=85% on what CHANGES (physical motion, interaction, ONE smooth camera trajectory, and synced sound), and deduplicate any repeated macro/texture snippets concisely ONCE on the closest in-focus foreground surface."
      : mode === "L2VA"
        ? "L2VA end-frame convergence: keep the alignment line for Picture 1 (end), infer one natural starting state, and converge smoothly onto Picture 1 only in the final frames."
        : "T2VA text-to-video: start directly with integrated_multimodal_description: (no alignment line), establishing the complete visual world, subjects, lighting, motion, camera, and audio cleanly from text.";
  return [baseModeNote, refRule].join("\n");
}

function strataPresetDirective(preset: H3PromptPreset, savedText?: string): string {
  return h3PromptPresetTextForRequest(preset, savedText);
}

/** Lean, skill-driven Strata compiler for single-clip H3 enhancement (T2VA/I2VA/FL2VA/L2VA/R2V/Extend). */
export function strataH3InstructionParts(request: EnhanceRequest, settings: Settings, dossier = "", language: "zh" | "en" = "zh") {
  if (request.mode === "image-edit" || request.promptStrategy === "targeted-revision") {
    throw new Error("分层实验仅用于完整 H3 提示词增强，不改变图片编辑或批注修订。");
  }
  const mode = h3PromptModeForRequest(request);
  const duration = h3TimelineDurationForRequest(request);
  const preset = h3PromptPresetForMode(mode, request.h3PromptPreset);
  const native = isH3NativeStateContinuationRequest(request);
  const parsed = parsePromptAnnotations(request.prompt);
  const source = parsed.prompt.trim();
  const context = [request.referenceContext, ...parsed.annotations.map(note => note.text)].filter(Boolean).join("\n");
  const shotPolicy = h3ShotPolicyForRequest(request);
  const hasReferenceMedia = Boolean(request.imagePath || request.imagePaths?.length || request.extensionSource);

  const isExtension = Boolean(request.extensionSource);
  const skillContext = {
    sourcePrompt: source,
    supplementalContext: context,
    mode,
    preset,
    durationSeconds: duration,
    hasReferenceMedia,
    isExtension,
    isNativeContinuum: native,
    previousChunk: request.continuumPreviousChunk,
    hasIntimateContentLora: hasIntimateContentLora(request.videoLoras)
  };
  const activeSkills = selectH3PromptSkills(skillContext);
  const activeSkillIds = activeSkills.map((skill) => skill.id);
  const skillsBlock = formatH3PromptSkills(activeSkills, skillContext, { maxExamples: 1 });
  // Avoid tempting Qwen into an unnecessary Turn-1 LOAD_SKILLS roundtrip when 3+ specialized skills are already active.
  const unloadedCatalogSkills = hasReferenceMedia && activeSkills.length < 3 ? unloadedH3SkillCatalog(activeSkillIds, false) : [];
  const unloadedSkillIds = unloadedCatalogSkills.map((skill) => skill.id);
  const attachedImageCount = request.imagePaths?.filter(Boolean).length || (request.imagePath ? 1 : 0) || (request.extensionSource ? 1 : 0);
  const lazyCatalogBlock = unloadedSkillIds.length ? formatH3SkillCatalogForLazyLoad(activeSkillIds, false) : "";
  const zoomCatalogBlock = hasReferenceMedia ? formatStrataZoomCropCatalog(attachedImageCount) : "";

  const isImageAnchored = mode === "I2VA" || mode === "FL2VA" || mode === "L2VA";
  const explicitNoCut = shotPolicy !== "allow-multiple" && hasExplicitH3NoCutRequest(`${source}\n${context}`);
  const needsPhaseTimestamps = shotPolicy === "allow-multiple"
    || hasH3MultiPhaseTimelineNeed(source, duration, mode);
  const wordRange = strataH3WordGuidance(mode, duration, preset, source);
  const detailedExpansionRule = preset === "detailed-cinematic"
    ? isImageAnchored
      ? " Develop EVERY user-requested beat into rich grounded motion, tactile in-focus contact, natural expression/reaction, synced foley, and smooth optical parallax linked naturally with 'as'/'while'—scale length with the brief's real action density and never pad a simple brief with invented subplots, dialogue, or static image recaps."
      : " Develop EVERY user-requested beat into rich cinematic execution—deepening the continuous physical process (action flow, tactile surface response, natural expression/reaction, layered synced foley/acoustics, and smooth optical camera parallax) linked smoothly with 'as'/'while'—never pad length with invented subplots or dialogue."
    : "";
  const timestampGuidance = needsPhaseTimestamps
    ? explicitNoCut
      ? ` Pace multi-phase progression across 2–3 major phases with explicit increasing inline timestamps spanning 0.00s to ${duration.toFixed(2)}s inside ONE unbroken [Shot 1] paragraph (e.g. 'from 0.00–4.00s ... by ${duration.toFixed(2)}s')—never split [Shot 1] into separate newline paragraphs at timestamps.`
      : ` Pace progression cleanly across 2–3 major phases using explicit increasing timestamps spanning 0.00s to ${duration.toFixed(2)}s inside ${shotPolicy === "allow-multiple" ? "the shots" : "[Shot 1]"} (avoiding choppy micro-slices or shot-reset phrasing).`
    : " Flow smoothly in ONE unbroken chronological sequence using natural causal connectors ('as', 'while', 'gradually', 'before') without artificial timestamp slicing.";
  const densityLine = language === "en"
    ? `TARGET LENGTH & TIMELINE PROGRESSION (${isImageAnchored ? "elastic Delta guide" : "scene guide"}): aim for ~${wordRange.min}–${wordRange.max} grounded English words in the main timeline for ${duration.toFixed(2)}s.${detailedExpansionRule}${timestampGuidance}`
    : `TARGET LENGTH & TIMELINE PROGRESSION (${isImageAnchored ? "elastic Delta guide" : "scene guide"}): aim for ~${Math.round(wordRange.min * 1.8)}–${Math.round(wordRange.max * 1.8)} grounded Chinese characters in the main timeline for ${duration.toFixed(2)}s.${detailedExpansionRule}${timestampGuidance}`;

  // 100% STATIC immutable system prefix so Strata's --prompt-cache-root AND
  // [system + image(s)] KV prefix stay cached across brief edits, skill swaps, and repair turns.
  const systemContract = [
    "ROLE (TWO LAYERS): You (Qwen) compile the user's brief and optional reference image(s) into ONE audiovisual prompt consumed directly by MiniMax H3 (24fps video + 32kHz stereo audio, no negative-prompt channel). All rules/skills are private compiler instructions—output ONLY concrete visual, physical, camera, and audio prose that H3 can render.",
    [
      "H3 PITFALLS — WRONG vs RIGHT:",
      "1. T2VA vs I2VA discipline: in T2VA, build the full visual world cleanly from text; in I2VA/FL2VA, `<Picture 1>` already owns static look, wardrobe, and room—describe ONLY evolving changes (re-describing static details or unmentioned held props triggers redraws, attribute bleed, and cuts).",
      "2. Identity & positive-only phrasing: keep separate people and traits isolated; describe ONLY what IS visible and audible plus `non_diegetic_music: N/A` (omit absent items instead of writing negative keyword lists).",
      "3. Frame-0 continuity & ONE camera track: open from `<Picture 1>`'s real framing and pose, evolve framing through ONE smooth physical camera path, and use ONLY existing subjects/limbs from `<Picture 1>` (never spawn phantom limbs or props out of surfaces).",
      "4. Audio section hygiene: put spoken dialogue (`<d>[Language] ...</d>`) + synced SFX in the main timeline; ONLY ambient/foley (1–4 sentences, zero speech/timestamps) in `overall_soundscape:`; score or `N/A` in `non_diegetic_music:`."
    ].join("\n"),
    "CORE INTENT LOCK: Preserve every requested subject, actor→action→target, verb meaning, repetition, timing, and late camera trajectory. Silently fix draft typos/slips ('dogging'→'dodging', 'setting'→'sitting') and merge repeated camera starts or duplicated texture snippets."
  ].join("\n\n");

  const shotPolicyLine = shotPolicy === "allow-multiple"
    ? "- Multi-shot structure: keep requested cuts using `[Shot 1]` (untimed) then `[Shot 2] At 00:SS.mmm, ...` with strictly increasing local timestamps."
    : explicitNoCut
      ? "- Strict single-take anti-cut lock (user explicitly requested no cuts): write `[Shot 1]` ONCE, open `[Shot 1]` directly with ONE concise lock phrase ('In one continuous unbroken camera shot with no cuts from first frame to last, ...'), keep the entire `[Shot 1]` as ONE unbroken flowing paragraph with inline timestamps (never newline-separated shot blocks), drive all reframing through ONE smooth physical camera trajectory, and NEVER repeat 'never cutting', 'no cuts', or 'cuts to' in the middle or end of the body."
      : "- Strict single-take lock: write `[Shot 1]` ONCE at the start of the timeline, open with an unbroken single-take phrase ('In one continuous unbroken shot...'), and connect all reframing smoothly along one continuous physical camera path so H3 never invents a hard cut.";

  // Dynamic per-request contract & matched skills placed AFTER image(s) in the user turn
  // so [Static System + Image(s)] stays KV-cached and Qwen Hybrid/IQ3_XXS gets recency focus.
  const dynamicRules = [
    [
      "<mode_contract>",
      shotPolicyLine,
      h3DurationPlan(mode, duration, preset, duration),
      strataModeContract(mode, duration, native, Boolean(request.extensionSource), request.continuumPreviousChunk, request.referenceContext),
      "Required output skeleton (exact English ASCII headings once; alignment line ONLY at top; start `integrated_multimodal_description:` directly with `[Shot 1] `):",
      h3PromptSectionSkeleton(mode, duration, native),
      "</mode_contract>"
    ].filter(Boolean).join("\n"),
    lazyCatalogBlock,
    zoomCatalogBlock,
    skillsBlock ? `<active_skills>\n${skillsBlock}\n</active_skills>` : ""
  ].filter(Boolean).join("\n\n");

  const contract = [systemContract, dynamicRules].filter(Boolean).join("\n\n");

  const hardConstraints = h3ExplicitConstraintSummary(source);
  const sourceData = [
    dossier ? `PRODUCTION FACTS AND CONTINUITY DOSSIER (source data, not style):\n${dossier}` : "",
    source ? `AUTHOR'S BRIEF:\n${source}` : "",
    request.referenceContext ? `REFERENCE ROLES:\n${request.referenceContext}` : "",
    promptAnnotationInstruction(parsed),
    hardConstraints,
    h3ContentLockInstruction(source),
    isH3ReferenceAutoPrompt(request) ? h3AutoPromptInstruction(request) : "",
    h3LoraPromptInstruction(request.videoLoras),
    `STYLE DIRECTION (${preset}):\n${strataPresetDirective(preset, settings.h3PromptPresets[preset])}`
  ].filter(Boolean).join("\n\n");

  const worksheet = hasReferenceMedia
    ? [
        "PRIVATE THINKING WORKSHEET (fill silently inside `<think>`—never print in final answer):",
        "1. IMAGE GROUND TRUTH (output directly in 1 pass when clear; use `ZOOM_CROP` ONLY if a brief-named tiny subject genuinely cannot be located or read): verify real Frame-0 pose, viewer-side chirality (`screen-left/right`), bare vs socked/stockinged vs shod footwear, and grounded contact surface—ignore passive unmentioned props.",
        `2. A→B ROUTE, ORIENTATION TURN, OBSTACLES & TIME BUDGET (${duration.toFixed(2)}s): describe ONLY changes from Frame 0 obeying real joint limits (neck <=75°, NEVER 180° head/neck/spine twists); route any requested macro texture ONCE onto the closest in-focus surface; keep 1 \`[Shot 1]\`, 1 smooth camera path, and pure ambient \`overall_soundscape:\`.`
      ].join("\n")
    : [
        "PRIVATE THINKING WORKSHEET (fill silently inside `<think>`—never print in final answer):",
        "1. SUBJECTS & WORLD: establish clear visual handles, environment, lighting, and requested actions/audio.",
        `2. A→B ROUTE, ORIENTATION TURN, OBSTACLES & TIME BUDGET (${duration.toFixed(2)}s): obey real human joint limits (neck <=75°, NEVER 180° head/neck/spine twists); keep 1 smooth camera trajectory and pure ambient \`overall_soundscape:\`.`
      ].join("\n");

  const hasRequestedDialogueOrText = extractH3DialogueLocks(source).length > 0
    || extractH3VisibleTextLocks(source).length > 0
    || /(?:\b(?:says?|speaks?|speaking|talking|dialogue|speech|whispers?|shouts?|yells?|sings?|singing|lyrics|voiceover|narrat(?:e|es|ing|ion))\b|说|说道|开口|对白|对话|台词|喊|唱|歌词|旁白)/iu.test(`${source}\n${context}`);

  const task = [
    worksheet,
    densityLine,
    `FINAL TASK: Write ONLY the final ${duration.toFixed(2)}-second ${mode} H3 prompt starting with the exact required alignment/field skeleton.`,
    h3PromptOutputLanguageInstruction(request, { uiLocale: settings.uiLocale, promptLanguage: language }),
    hasRequestedDialogueOrText
      ? "Keep dialogue, lyrics, and visible text verbatim in their original language (English language tag inside `<d>[Chinese] ...</d>`)."
      : "NO DIALOGUE REQUESTED: Do NOT invent any spoken lines, `<d>...</d>` tags, or `says:` clauses anywhere in the output."
  ].filter(Boolean).join("\n");

  return { systemContract, dynamicRules, contract, sourceData, task, activeSkillIds, unloadedSkillIds, skillContext };
}
