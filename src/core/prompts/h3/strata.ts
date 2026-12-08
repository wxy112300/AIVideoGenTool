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

/** Grounded cinematic prose range for Strata (Qwen 3.8 Flash Next): rich execution detail without filler. */
export function strataH3WordGuidance(
  mode: H3PromptMode,
  durationSeconds: number,
  preset: H3PromptPreset,
  sourcePrompt = ""
): { min: number; max: number } {
  const detailed = preset === "detailed-cinematic";
  const r2vBonus = mode === "R2V" ? 60 : 0;
  const sourceWords = countPromptWords(sourcePrompt);
  const denseBonus = sourceWords > 100 ? Math.min(180, Math.round((sourceWords - 100) * 0.8)) : 0;
  let base: { min: number; max: number };
  if (durationSeconds <= 6.5) base = detailed ? { min: 320, max: 480 } : { min: 180, max: 280 };
  else if (durationSeconds <= 11) base = detailed ? { min: 450, max: 680 } : { min: 260, max: 400 };
  else if (durationSeconds <= 16) base = detailed ? { min: 580, max: 850 } : { min: 340, max: 520 };
  else base = detailed ? { min: 700, max: 1020 } : { min: 420, max: 640 };
  return {
    min: base.min + r2vBonus + Math.round(denseBonus * 0.6),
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
    ? "FL2VA keyframe bridge: H3 sees <Picture 1> (0.00s) and <Picture 2> (end). Keep the alignment line first. Pair each person across Picture 1 and Picture 2 by stable visual traits and motion continuity—NEVER by screen side or pixel size. Resolve Picture 1-only objects cleanly, keep both anchors in-shot (no early morph/cut), and converge onto Picture 2 only in the final frames."
    : mode === "I2VA"
      ? "I2VA first-frame motion: H3 sees <Picture 1> as Frame 0. Keep the alignment line first. Open from <Picture 1>'s real framing and pose (never teleport at 0.00s; resolve any held object before hands take another action), use <=15 words to anchor distinct subjects, and spend >=80% on evolving motion, interaction, camera travel, and sound."
      : mode === "L2VA"
        ? "L2VA end-frame convergence: keep the alignment line for Picture 1 (end), infer one natural starting state, and converge smoothly onto Picture 1 only in the final frames."
        : "T2VA text-to-video: start directly with integrated_multimodal_description: (no alignment line).";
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
  // Avoid tempting Qwen into an unnecessary Turn-1 LOAD_SKILLS roundtrip when 4+ specialized skills are already active.
  const unloadedCatalogSkills = hasReferenceMedia && activeSkills.length < 4 ? unloadedH3SkillCatalog(activeSkillIds, false) : [];
  const unloadedSkillIds = unloadedCatalogSkills.map((skill) => skill.id);
  const attachedImageCount = request.imagePaths?.filter(Boolean).length || (request.imagePath ? 1 : 0) || (request.extensionSource ? 1 : 0);
  const lazyCatalogBlock = unloadedSkillIds.length ? formatH3SkillCatalogForLazyLoad(activeSkillIds, false) : "";
  const zoomCatalogBlock = hasReferenceMedia ? formatStrataZoomCropCatalog(attachedImageCount) : "";

  const explicitNoCut = shotPolicy !== "allow-multiple" && hasExplicitH3NoCutRequest(`${source}\n${context}`);
  const wordRange = strataH3WordGuidance(mode, duration, preset, source);
  const detailedExpansionRule = preset === "detailed-cinematic"
    ? " Develop EVERY user-requested beat into rich, full-bodied cinematic execution—anticipation, balance and weight transfer, limb/footwork mechanics, surface/skin/fabric response, subtle reaction, smooth continuous physical camera travel, and causally synced sound—NEVER compress into a short summary. Spend word budget deepening the continuous physical process of the user's core actions (linking beats smoothly with 'as'/'while' instead of jump words like 'then'/'suddenly') rather than cramming extra invented sub-events that overload the pace or leave dead air."
    : "";
  const timestampGuidance = preset === "detailed-cinematic" || duration >= 7
    ? explicitNoCut
      ? ` Mark chronological phase progression clearly with explicit increasing inline timestamps spanning 0.00s through key action transitions to ${duration.toFixed(2)}s inside ONE unbroken [Shot 1] paragraph (e.g. 'from 0.00–2.50s ... as at 2.50–6.00s ... settling by ${duration.toFixed(2)}s')—never split [Shot 1] into separate newline paragraphs at timestamps.`
      : ` Mark chronological phase progression clearly with explicit increasing timestamps spanning 0.00s through key action transitions to ${duration.toFixed(2)}s inside ${shotPolicy === "allow-multiple" ? "the shots" : "[Shot 1]"} (e.g. 0.00–2.50s / 2.50–6.00s / 6.00–${duration.toFixed(2)}s or 'At 2.5s ...'), while keeping motion continuous.`
    : "";
  const densityLine = language === "en"
    ? `TARGET LENGTH & TIMELINE PROGRESSION (must follow): write ~${wordRange.min}–${wordRange.max} rich grounded English words in the main timeline for ${duration.toFixed(2)}s.${detailedExpansionRule}${timestampGuidance} Spend >=80% on active motion, contact, camera, and sound.`
    : `TARGET LENGTH & TIMELINE PROGRESSION (must follow): write ~${Math.round(wordRange.min * 1.8)}–${Math.round(wordRange.max * 1.8)} rich grounded Chinese characters in the main timeline for ${duration.toFixed(2)}s.${detailedExpansionRule}${timestampGuidance} Spend >=80% on active motion, contact, camera, and sound.`;

  // 100% STATIC immutable system prefix so Strata's --prompt-cache-root AND
  // [system + image(s)] KV prefix stay cached across brief edits, skill swaps, and repair turns.
  const systemContract = [
    "ROLE (TWO LAYERS): You (Qwen) compile the user's brief and reference image(s) into ONE audiovisual prompt consumed directly by MiniMax H3 (24fps video + 32kHz stereo audio, no negative-prompt channel). All rules/skills are private compiler instructions—output ONLY concrete visual, physical, camera, and audio prose that H3 can render.",
    [
      "H3 PITFALLS — WRONG vs RIGHT:",
      "1. Identity & age bleed — WRONG: brief says 'tiny girl (age 18)' -> 'a giant 18-year-old woman'. | RIGHT: separate individuals; keep traits ONLY on the intended person (e.g. 'the slender adult woman' vs 'the giant woman'), omit unknown age/details, never guess unseen traits.",
      "2. Static image recap (I2VA/FL2VA) — WRONG: writing a 50–120 word intro listing room decor, futons, curtains, cushions, outfits, or guessed screen corners ('at the bottom-left corner') before 0.00s, OR freezing the subject for 2s during a solo camera dive (rips subjects off the floor and floats them!). | RIGHT: 1 short identifying tag (<=15 words) trusting <Picture 1>'s placement, then start the requested action IMMEDIATELY at 0.00s alongside any camera push-in.",
      "3. Negative / meta / toy leaks (H3 has NO negative channel—writing 'no X' still renders X!) — WRONG: 'NOT a figure, no teeth, no lips, no eyes, no talking, no music, no jitter'. | RIGHT: omit absent items completely and describe ONLY visible positive state ('curved wet pink walls', 'slender adult woman with 7.5-to-8-head tall proportions', 'lips stay softly closed') and `non_diegetic_music: N/A`.",
      "4. Frame-0 teleport & hard cuts — WRONG: <Picture 1> is wide yet 0.00s starts in macro, or jumping 'wide shot' -> 'close-up'/'overhead'. | RIGHT: open at <Picture 1>'s real framing and glide along ONE smooth track.",
      "5. Audio section mixing — WRONG: dialogue, voice quality, shot labels, timestamps, or 'no music' inside `overall_soundscape:`. | RIGHT: dialogue (`the young woman (S1) says: <d>[English] ...</d>`) + synced SFX in main timeline; ONLY ambient/foley (1–4 sentences, ZERO speech/voice/music) in `overall_soundscape:`; score or `N/A` in `non_diegetic_music:`.",
      "6. Blocked A→B shortcuts & casual brief wording — WRONG: 'crawls into waistband/pocket' -> clipping closed cloth/door, teleporting across height gaps, or rushing a long climb. | RIGHT: decode physical intent, stage real clearing steps (open gap, climb rim, step around) at believable pace."
    ].join("\n"),
    [
      "CORE H3 RULES:",
      "- Casual intent & action semantics: preserve every requested subject, actor→action→target, verb meaning, repetition, timing, and late camera trajectory (e.g. entry + orbit). Silently fix draft typos/slips ('dogging'→'dodging', 'setting'→'sitting', inverted role slips) and merge repeated camera starts. Never generalize named body parts, weaken repeated motion into one hold, cover bare skin with invented clothes, or replace subject travel with camera-only motion.",
      "- Framing & physical camera continuity: keep every framing evolution in continuous physical camera movement along ONE primary trajectory (never stack 3–4 switching camera verbs or jump between conflicting shot-size labels like 'wide shot' → 'close-up'); write lowercase natural prose (motion + amplitude + speed, e.g. 'the camera pushes in slowly', 'glides in a smooth 180-degree horizontal arc shot', 'tracks steadily alongside', 'tilts gently upward')."
    ].join("\n")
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
        "PRIVATE THINKING WORKSHEET (fill silently inside `<think>`—NEVER print in the final answer):",
        "1. INTENT: subjects, verbs, camera path, dialogue/sound, ending.",
        "2. IMAGE GROUND TRUTH & 3D PHYSICAL SUPPORT GRAPH: framing, style & chirality (facing camera: anatomical RIGHT = screen-left, LEFT = screen-right; check big-toe inner edge; prefer 'on screen-left/right'); map WHO rests on WHAT and exact garment/footwear coverage (Subject A exact Frame-0 lying/seated/standing pose, 2-leg/2-arm map, and bare vs socked/stockinged vs shod state—if wearing socks/stockings in `<Picture 1>`, keep that fabric explicitly attached to every foot/toe beat with zero bare-foot/dermal-ridge tokens; Subject B: use any starting location/landmark stated in the brief as your #1 visual search anchor, `ZOOM_CROP` there if tiny, lock grounded contact at 0.00s + exact physical height ratio vs nearest small landmark; route trailing macro-texture snippets strictly to huge exposed foreground surfaces, never tiny limbs or covered socks).",
        `3. A→B ROUTE, ORIENTATION TURN, OBSTACLES & TIME BUDGET (${duration.toFixed(2)}s): if facing opposes travel, foot-pivot → 90° profile → 180° turn BEFORE stepping; clear barriers physically; pace Beat 1 → Beat 2 → Beat 3.`,
        "4. CHECKLIST: 1 `[Shot 1]`? 1 definite handle/person (zero clones)? grounded Frame 0? enclosed cavities viewport-only (zero off-screen eyes/looks/face or post-entry teeth/second opening)? zero negative/toy/'figure'/meta leaks? pure ambient `overall_soundscape:`?"
      ].join("\n")
    : [
        "PRIVATE THINKING WORKSHEET (fill silently inside `<think>`—NEVER print in the final answer):",
        "1. INTENT & SUBJECT LEDGER: verbs, camera path, dialogue/sound, separate definite handles (zero age/trait bleed).",
        `2. A→B ROUTE, ORIENTATION TURN, OBSTACLES & TIME BUDGET (${duration.toFixed(2)}s): if facing opposes travel, pivot through 90° profile first; clear barriers physically; keep camera vector consistent with subject travel across Beat 1 → Beat 2 → Beat 3.`,
        "3. CHECKLIST: 1 `[Shot 1]`? passable route? enclosed cavities viewport-only (zero off-screen eyes/looks/face or post-entry teeth)? zero toy/'figure'/negative/meta leaks? pure ambient `overall_soundscape:`?"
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
