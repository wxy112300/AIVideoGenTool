import type { EnhanceRequest, H3PromptMode, H3PromptPreset, Settings } from "../../../types.js";
import { extractH3DialogueLocks } from "../../h3-dialogue.js";
import { defaultH3PromptPresets, h3CorePromptPresetOrder } from "./content.js";
import { continuumAllocationInstruction, continuumDirectorContract } from "./continuum.js";
import { h3SnippetDefinitions } from "./snippets.js";
import { h3PromptSkills, resolveH3SkillsByIds, selectH3PromptSkills } from "./skills.js";
import { strataH3InstructionParts, hasExplicitH3NoCutRequest } from "./strata.js";

export interface H3LayerAuditIssue {
  layer: "layer1-qwen" | "layer2-h3";
  code: string;
  scope: string;
  message: string;
}

export interface H3Layer1AuditResult {
  passed: boolean;
  issues: H3LayerAuditIssue[];
  stats: {
    presetCount: number;
    corePresetCount: number;
    snippetCount: number;
    skillCount: number;
    maxBaseI2vaChars: number;
    maxComplexI2vaChars: number;
  };
}

export interface H3Layer2AuditOptions {
  sourcePrompt?: string;
  mode?: H3PromptMode;
  allowMultiShot?: boolean;
}

export interface H3Layer2AuditResult {
  passed: boolean;
  issues: H3LayerAuditIssue[];
}

const cjkPattern = /[\u3400-\u9FFF]/u;

/**
 * Layer-1 traps that quantized local reasoning VLMs (like Qwen3.8-Flash-Next IQ3_XXS)
 * literally copy into Layer-2 H3 output if written in prompts/skills/presets.
 */
const layer1LiteralPlaceholderPatterns: ReadonlyArray<{ code: string; pattern: RegExp; reason: string }> = [
  {
    code: "l1-placeholder-named-speaker",
    pattern: /\bnamed speaker\s*\(S1\)/iu,
    reason: "Qwen copies literal 'named speaker' into dialogue lines; use a concrete real example like 'the young woman (S1) says:' instead."
  },
  {
    code: "l1-placeholder-bracket-formula",
    pattern: /\[Motion Type\]\s*\+\s*\[Amplitude\]/iu,
    reason: "Qwen copies bracketed camera formulas literally; use natural lowercase grammatical examples instead."
  },
  {
    code: "l1-titlecase-backtick-camera-verb",
    pattern: /`(?:Push In|Pull Out|Truck|Pan|Tilt|Pedestal|Arc Shot|Tracking Shot|Static Shot)`/u,
    reason: "Backticked TitleCase camera verbs cause Qwen to emit ungrammatical 'The camera Push In steadily' / 'The camera Arc Shots'; show lowercase natural prose."
  },
  {
    code: "l1-legacy-hailuo-bracket-tag",
    pattern: /(?<!(?:NEVER|never|not|like)\s+['"`]?)\[(?:Push in|Pull out|Pan left|Pan right|Tilt up|Tilt down|Truck left|Truck right|Static shot|Zoom in|Zoom out|Clockwise orbit)\]/iu,
    reason: "Legacy Hailuo-02 bracket camera tags do not belong in MiniMax H3 prose instructions (except inside an explicit negative contrast warning)."
  }
];

/**
 * Audit Layer-1 compiler instructions (presets + all skills + compiled Strata contracts)
 * from the perspective of Strata / Qwen3.8-Flash-Next so future skill/preset additions
 * automatically catch literal-copy traps, bloat, missing two-layer framing, or broken fallbacks.
 */
export function auditH3Layer1Instructions(settings: Settings): H3Layer1AuditResult {
  const issues: H3LayerAuditIssue[] = [];

  // 1. Audit all presets (single source of truth in Settings & Strata)
  const presetEntries = Object.entries(defaultH3PromptPresets) as Array<[H3PromptPreset, string]>;
  for (const [presetId, text] of presetEntries) {
    if (!text.trim()) {
      issues.push({
        layer: "layer1-qwen",
        code: "l1-empty-preset",
        scope: `preset:${presetId}`,
        message: "Preset text must not be empty."
      });
    }
    if (cjkPattern.test(text)) {
      issues.push({
        layer: "layer1-qwen",
        code: "l1-preset-cjk",
        scope: `preset:${presetId}`,
        message: "Built-in English presets must not contain CJK characters (breaks language neutrality)."
      });
    }
    for (const check of layer1LiteralPlaceholderPatterns) {
      if (check.pattern.test(text)) {
        issues.push({
          layer: "layer1-qwen",
          code: check.code,
          scope: `preset:${presetId}`,
          message: check.reason
        });
      }
    }
  }

  // 1b. Audit Quick-Insert snippets (must work both directly for Layer-2 H3 AND cleanly as Layer-1 intent anchors)
  const seenSnippetIds = new Set<string>();
  for (const snippet of h3SnippetDefinitions) {
    if (seenSnippetIds.has(snippet.id)) {
      issues.push({
        layer: "layer1-qwen",
        code: "l1-duplicate-snippet-id",
        scope: `snippet:${snippet.id}`,
        message: `Duplicate snippet ID '${snippet.id}'.`
      });
    }
    seenSnippetIds.add(snippet.id);
    if (!snippet.text.trim() || cjkPattern.test(snippet.text)) {
      issues.push({
        layer: "layer1-qwen",
        code: "l1-snippet-format",
        scope: `snippet:${snippet.id}`,
        message: "Quick-insert snippet must be non-empty English prose without CJK characters."
      });
    }
    if (/\b(?:8k|masterpiece|hyperrealistic|flawless porcelain|not a toy|not a figure|no plastic|no jitter|Preserve the requested)\b/iu.test(snippet.text)) {
      issues.push({
        layer: "layer2-h3",
        code: "l2-snippet-buzzword-or-negative",
        scope: `snippet:${snippet.id}`,
        message: "Quick-insert snippet contains empty buzzwords, negative bans, or LLM meta-directives."
      });
    }
    if (snippet.id === "visual-macro-closeup" && /\b(?:lip lines|iris fibers|waterline|100mm)\b/iu.test(snippet.text)) {
      issues.push({
        layer: "layer1-qwen",
        code: "l1-macro-snippet-overreach",
        scope: `snippet:${snippet.id}`,
        message: "General macro surface snippet must stay focal-plane adaptive and not hardcode lips, iris, or 100mm shallow blur into non-face shots."
      });
    }
    for (const check of layer1LiteralPlaceholderPatterns) {
      if (check.pattern.test(snippet.text)) {
        issues.push({
          layer: "layer1-qwen",
          code: check.code,
          scope: `snippet:${snippet.id}`,
          message: check.reason
        });
      }
    }
  }

  // 2. Audit all registered Craft Skills (unique IDs, inspectAll hygiene, keyword-free fallback)
  const seenSkillIds = new Set<string>();
  const inspectCtx = {
    sourcePrompt: "",
    supplementalContext: "",
    mode: "I2VA" as const,
    preset: "detailed-cinematic" as const,
    durationSeconds: 10,
    hasReferenceMedia: true,
    inspectAll: true
  };
  const blankCtx = {
    sourcePrompt: "She moves forward.",
    supplementalContext: "",
    mode: "I2VA" as const,
    preset: "official-storyboard" as const,
    durationSeconds: 5,
    hasReferenceMedia: true
  };

  for (const skill of h3PromptSkills) {
    if (seenSkillIds.has(skill.id)) {
      issues.push({
        layer: "layer1-qwen",
        code: "l1-duplicate-skill-id",
        scope: `skill:${skill.id}`,
        message: `Duplicate skill ID '${skill.id}'.`
      });
    }
    seenSkillIds.add(skill.id);

    const inspectedGuidance = skill.guidance(inspectCtx);
    const exampleText = typeof skill.example === "function" ? (skill.example(inspectCtx) ?? "") : (skill.example ?? "");
    const combined = `${inspectedGuidance}\n${exampleText}`;
    for (const check of layer1LiteralPlaceholderPatterns) {
      if (check.pattern.test(combined)) {
        issues.push({
          layer: "layer1-qwen",
          code: check.code,
          scope: `skill:${skill.id}`,
          message: check.reason
        });
      }
    }
    if (skill.catalogHint) {
      const resolved = resolveH3SkillsByIds([skill.id], false);
      const fallbackGuidance = resolved[0]?.guidance(blankCtx).trim() ?? "";
      if (fallbackGuidance.length < 40) {
        issues.push({
          layer: "layer1-qwen",
          code: "l1-weak-lazy-fallback",
          scope: `skill:${skill.id}`,
          message: `Lazy-loadable skill '${skill.id}' emitted <40 chars on a keyword-free brief.`
        });
      }
    }
  }

  // 3. Audit compiled Strata contracts across core modes (T2VA / I2VA / FL2VA / R2V + complex scale/camera I2VA)
  const sampleRequests: Array<{ name: string; req: EnhanceRequest; maxChars: number; expectWorksheetImage: boolean }> = [
    {
      name: "i2va-base",
      req: {
        prompt: "A woman walks across a quiet wooden room and opens the window.",
        modelId: "minimax_h3_fl2va",
        mode: "h3-vision",
        h3PromptMode: "I2VA",
        h3PromptPreset: "detailed-cinematic",
        h3DurationSeconds: 10,
        imagePaths: ["first.png"]
      },
      maxChars: 11000,
      expectWorksheetImage: true
    },
    {
      name: "i2va-complex-scale-camera",
      req: {
        prompt: "Camera fly close to the tiny girl(note: a real life scaled down human adult girl, age 18, NOT a figure, keep her size unchanged) walking on giant girl's thigh with an extremely low angle close to tiny girl's perspective and orbiting 180 degrees around her.",
        modelId: "minimax_h3_fl2va",
        mode: "h3-vision",
        h3PromptMode: "I2VA",
        h3PromptPreset: "detailed-cinematic",
        h3DurationSeconds: 10,
        imagePaths: ["first.png"]
      },
      maxChars: 19000,
      expectWorksheetImage: true
    },
    {
      name: "fl2va-bridge",
      req: {
        prompt: "The courier walks across the courtyard and hands the parcel to the shopkeeper.",
        modelId: "minimax_h3_fl2va",
        mode: "h3-vision",
        h3PromptMode: "FL2VA",
        h3PromptPreset: "official-storyboard",
        h3DurationSeconds: 10,
        imagePaths: ["first.png", "last.png"]
      },
      maxChars: 13000,
      expectWorksheetImage: true
    },
    {
      name: "r2v-multi",
      req: {
        prompt: "Keep <Subject 1> walking down the alley from <Picture 1> with sound from <Audio 1>.",
        modelId: "minimax_h3_ref2va",
        mode: "h3-vision",
        h3PromptMode: "R2V",
        h3PromptPreset: "multi-reference",
        h3DurationSeconds: 10,
        imagePaths: ["ref1.png"],
        referenceContext: "<Subject 1>: woman in red coat. <Picture 1>: wet alley. <Audio 1>: distant rain."
      },
      maxChars: 13500,
      expectWorksheetImage: true
    },
    {
      name: "t2va-base",
      req: {
        prompt: "A lone guitarist plays under a streetlamp while rain falls steadily.",
        modelId: "minimax_h3_fl2va",
        mode: "h3-vision",
        h3PromptMode: "T2VA",
        h3PromptPreset: "continuous-motion",
        h3DurationSeconds: 10
      },
      maxChars: 10500,
      expectWorksheetImage: false
    }
  ];

  let maxBaseI2vaChars = 0;
  let maxComplexI2vaChars = 0;
  let baselineSystemContract: string | null = null;

  for (const sample of sampleRequests) {
    const parts = strataH3InstructionParts(sample.req, settings, "", "en");
    if (baselineSystemContract === null) {
      baselineSystemContract = parts.systemContract;
    } else if (parts.systemContract !== baselineSystemContract) {
      issues.push({
        layer: "layer1-qwen",
        code: "l1-non-static-system-prefix",
        scope: `compiled:${sample.name}`,
        message: "systemContract changed across requests; keep systemContract 100% static so Strata's --prompt-cache-root + image KV prefix stay cached."
      });
    }
    const totalChars = parts.contract.length + parts.sourceData.length;
    if (sample.name === "i2va-base") maxBaseI2vaChars = totalChars;
    if (sample.name === "i2va-complex-scale-camera") maxComplexI2vaChars = totalChars;

    if (totalChars > sample.maxChars) {
      issues.push({
        layer: "layer1-qwen",
        code: "l1-context-bloat",
        scope: `compiled:${sample.name}`,
        message: `Compiled contract+sourceData is ${totalChars} chars (exceeds ${sample.maxChars} Qwen attention budget).`
      });
    }
    if (!parts.contract.includes("ROLE (TWO LAYERS):") || !parts.contract.includes("H3 PITFALLS — WRONG vs RIGHT")) {
      issues.push({
        layer: "layer1-qwen",
        code: "l1-missing-two-layer-framing",
        scope: `compiled:${sample.name}`,
        message: "Compiled contract is missing explicit two-layer Qwen→H3 framing or WRONG vs RIGHT pitfall contrast."
      });
    }
    if (!parts.task.includes("PRIVATE THINKING WORKSHEET") || !/A→B ROUTE(?:, ORIENTATION TURN)?, OBSTACLES & TIME BUDGET/u.test(parts.task)) {
      issues.push({
        layer: "layer1-qwen",
        code: "l1-missing-worksheet",
        scope: `compiled:${sample.name}`,
        message: "Compiled task is missing the post-image PRIVATE THINKING WORKSHEET or A→B ROUTE, OBSTACLES & TIME BUDGET step for Qwen."
      });
    }
    if (sample.expectWorksheetImage && !parts.task.includes("IMAGE GROUND TRUTH")) {
      issues.push({
        layer: "layer1-qwen",
        code: "l1-missing-ground-truth-worksheet",
        scope: `compiled:${sample.name}`,
        message: "Image-backed task is missing the IMAGE GROUND TRUTH ledger."
      });
    }
    const fullText = `${parts.contract}\n${parts.task}`;
    if (parts.activeSkillIds.includes("continuum-continuity")) {
      issues.push({
        layer: "layer1-qwen",
        code: "l1-continuum-skill-leaked-into-single-clip",
        scope: `compiled:${sample.name}`,
        message: "continuum-continuity skill must NEVER activate on non-extend single-clip prompts."
      });
    }
    for (const check of layer1LiteralPlaceholderPatterns) {
      if (check.pattern.test(fullText)) {
        issues.push({
          layer: "layer1-qwen",
          code: check.code,
          scope: `compiled:${sample.name}`,
          message: check.reason
        });
      }
    }
  }

  // 4. Audit Continuum director & allocation contracts + continuum-continuity skill scoping
  for (const [scope, text] of [
    ["continuum:director-contract", continuumDirectorContract],
    ["continuum:allocation-instruction", continuumAllocationInstruction]
  ] as const) {
    for (const check of layer1LiteralPlaceholderPatterns) {
      if (check.pattern.test(text)) {
        issues.push({
          layer: "layer1-qwen",
          code: check.code,
          scope,
          message: check.reason
        });
      }
    }
  }
  const longVideoIds = selectH3PromptSkills({
    sourcePrompt: "A courier rides across the rainy bridge.",
    supplementalContext: "",
    mode: "T2VA",
    preset: "detailed-cinematic",
    durationSeconds: 10,
    hasReferenceMedia: false,
    isLongVideo: true
  }).map((s) => s.id);
  if (!longVideoIds.includes("continuum-continuity")) {
    issues.push({
      layer: "layer1-qwen",
      code: "l1-continuum-skill-missing-long-video",
      scope: "skill:continuum-continuity",
      message: "continuum-continuity skill must activate in Long Video / multi-chunk mode."
    });
  }
  const extendIds = selectH3PromptSkills({
    sourcePrompt: "She opens the door and steps outside.",
    supplementalContext: "",
    mode: "I2VA",
    preset: "detailed-cinematic",
    durationSeconds: 10,
    hasReferenceMedia: true,
    isExtension: true
  }).map((s) => s.id);
  if (!extendIds.includes("continuum-continuity")) {
    issues.push({
      layer: "layer1-qwen",
      code: "l1-continuum-skill-missing-extend",
      scope: "skill:continuum-continuity",
      message: "continuum-continuity skill must activate in Extend mode."
    });
  }

  return {
    passed: issues.length === 0,
    issues,
    stats: {
      presetCount: presetEntries.length,
      corePresetCount: h3CorePromptPresetOrder.length,
      snippetCount: h3SnippetDefinitions.length,
      skillCount: h3PromptSkills.length,
      maxBaseI2vaChars,
      maxComplexI2vaChars
    }
  };
}

/**
 * Audit a final Layer-2 prompt consumed directly by MiniMax H3 for:
 * - Layer-1 compiler/worksheet leakage
 * - Qwen literal-copy artifacts (placeholders, ungrammatical TitleCase verbs, Hailuo-02 bracket tags)
 * - Negative-prompt / toy-word leaks
 * - Section hygiene (overall_soundscape purity, clean [Shot 1] start, single-shot lock)
 * - Cross-character age bleed in scale scenes
 */
export function auditH3Layer2Output(
  output: string,
  options: H3Layer2AuditOptions = {}
): H3Layer2AuditResult {
  const issues: H3LayerAuditIssue[] = [];
  const trimmed = output.trim();
  const mode = options.mode ?? "T2VA";
  const mainField = mode === "R2V" ? "detailed_description" : "integrated_multimodal_description";
  const mainMatch = new RegExp(`${mainField}:\\s*([\\s\\S]*?)(?:\\noverall_soundscape:|$)`, "i").exec(trimmed);
  const soundMatch = /overall_soundscape:\s*([\s\S]*?)(?:\nnon_diegetic_music:|$)/i.exec(trimmed);
  const mainText = (mainMatch?.[1] ?? trimmed).trim();
  const soundText = (soundMatch?.[1] ?? "").trim();

  // 1. Layer-1 meta/worksheet leakage into Layer-2 H3 output
  const layer1LeakChecks: Array<{ code: string; pattern: RegExp; label: string }> = [
    { code: "l2-leak-worksheet", pattern: /\b(?:PRIVATE THINKING WORKSHEET|IMAGE GROUND TRUTH|SELF-CHECK before outputting|ROLE \(TWO LAYERS\)|H3 PITFALLS)\b/iu, label: "Layer-1 worksheet or compiler heading" },
    { code: "l2-leak-skill-heading", pattern: /(?:^|\n)\s*###\s*Skill:|^\s*(?:LOAD_SKILLS|ZOOM_CROP)\s*:/imu, label: "Layer-1 skill header, LOAD_SKILLS, or ZOOM_CROP directive" },
    { code: "l2-leak-wrong-right", pattern: /\bWRONG:\s+[\s\S]{0,80}\|\s*RIGHT:/u, label: "Layer-1 WRONG/RIGHT teaching syntax" },
    { code: "l2-leak-meta-boilerplate", pattern: /(?:\b(?:Preserve the requested action, camera, lighting|enlarging or shrinking at identical rate|enlarge together at (?:the )?(?:identical|exact same) rate|temporally locked|Viewport-only|as a high-level presence(?:\s+only)?|tiny viewpoint)\b|外部感官词|感官词|不出现在画面(?:或声音)?描述中|声音描述中)/iu, label: "pasted draft/compiler meta-instruction or technical leakage" }
  ];
  for (const check of layer1LeakChecks) {
    if (check.pattern.test(trimmed)) {
      issues.push({
        layer: "layer2-h3",
        code: check.code,
        scope: "output",
        message: `Layer-1 artifact leaked into MiniMax H3 prompt: ${check.label}.`
      });
    }
  }

  // 2. Qwen literal-copy artifacts
  if (/\bnamed speaker\s*\(?S\d+\)?\s+says:/iu.test(mainText)) {
    issues.push({
      layer: "layer2-h3",
      code: "l2-literal-named-speaker",
      scope: mainField,
      message: "Literal placeholder 'named speaker (S1) says:' leaked instead of the character's actual handle."
    });
  }
  if (/\bThe camera\s+(?:Push In|Pull Out|Arc Shots?)\b/u.test(mainText)) {
    issues.push({
      layer: "layer2-h3",
      code: "l2-ungrammatical-camera-token",
      scope: mainField,
      message: "Ungrammatical copied TitleCase camera verb (e.g. 'The camera Push In' / 'The camera Arc Shots')."
    });
  }
  if (/\[(?:Push in|Pull out|Pan left|Pan right|Tilt up|Tilt down|Truck left|Truck right|Static shot|Zoom in|Zoom out|Clockwise orbit)\]/iu.test(mainText)) {
    issues.push({
      layer: "layer2-h3",
      code: "l2-legacy-hailuo-bracket-tag",
      scope: mainField,
      message: "Legacy Hailuo-02 bracket camera tag found in MiniMax H3 timeline prose."
    });
  }

  // 3. Negative-channel & toy-word leaks (MiniMax H3 has NO negative-prompt channel—writing "no X" still activates X)
  const negMatch = /\b(?:not a figure|not a toy|not a baby|no music|no score|no talking|no jitter|no glitches|no artifacts|no extra limbs|no distortion|no teeth|no lips|no eyes|no mouth|no face|no outside|no outer air|no opening|no second opening|without teeth|without lips|without eyes)\b/iu.exec(trimmed);
  if (negMatch) {
    issues.push({
      layer: "layer2-h3",
      code: "l2-negative-channel-leak",
      scope: "output",
      message: `Negative phrase '${negMatch[0]}' leaked into positive-only MiniMax H3 prompt (H3 has no negative channel—writing 'no X' still renders X!). Delete the negation and describe ONLY what IS visibly present in frame.`
    });
  }
  const toyMatch = /\b(?:tiny figure|small(?:er)? figure|little figure|miniature figure|figurine|doll-sized|tiny doll|tilt-shift|diorama)\b/iu.exec(mainText);
  if (toyMatch) {
    issues.push({
      layer: "layer2-h3",
      code: "l2-toy-prior-leak",
      scope: mainField,
      message: `Toy/diorama trigger word '${toyMatch[0]}' leaked into MiniMax H3 prompt.`
    });
  }
  // Enclosed cavity / garment interior guard: once deep inside an enclosed mouth/throat/garment/shoe/body-space,
  // off-screen giant ocular/facial verbs cause H3 to sprout eyeballs onto interior walls/organs.
  if (options.sourcePrompt && /(?:\b(?:mouth|throat|esophagus|gullet|underwear|panties|bra|lingerie|socks?|shoe|boot|pocket|clothing|clothes|waistband|cleavage|breasts?|bosom|thighs?|groin|crotch|cavity|crevice)\b|口腔|喉咙|咽喉|食道|内衣|内裤|文胸|胸罩|袜子|鞋里|鞋内|衣服|口袋|乳沟|胸部|腿缝|裆|体腔|私密)/iu.test(options.sourcePrompt)) {
    const deepEntryMatch = /\b(?:deep(?:er)?\s+into\s+(?:the\s+)?(?:throat|pharyngeal|esophagus|gullet|passage|garment|clothing|pocket|sock|shoe|bra|underwear|crevice|cavity|cleavage|channel)|enclosed\s+(?:pharyngeal|throat|garment|clothing|shoe|sock|pocket|body|skin)\s+(?:passage|interior|space|cavity|channel)|past\s+the\s+(?:posterior|uvula|waistband|collar|opening))\b/iu.exec(mainText);
    if (deepEntryMatch) {
      const afterEntry = mainText.slice(deepEntryMatch.index + deepEntryMatch[0].length);
      const offscreenEyeMatch = /\b(?:giant(?:ess)?(?:'s|\s+woman(?:'s)?|\s+girl(?:'s)?)?\s+(?:eyes?|gaze|smiling\s+face|face|looks?\s+down|watches?)|looks?\s+down\s+(?:at|toward|into)\s+(?:her|him|the))\b/iu.exec(afterEntry);
      if (offscreenEyeMatch) {
        issues.push({
          layer: "layer2-h3",
          code: "l2-enclosed-offscreen-eyes",
          scope: mainField,
          message: `Off-screen giant ocular/facial phrase '${offscreenEyeMatch[0]}' appears AFTER entering an enclosed interior (causes H3 to sprout eyeballs on organs/walls); convey giant presence via muffled sound or wall motion only.`
        });
      }
    }
  }
  const clipMatch = /\b(?:squeez(?:e|es|ing)\s+through\s+(?:the\s+)?closed\s+(?:fabric|cloth|waistband|door)|pass(?:es|ing)?\s+(?:straight\s+)?through\s+(?:the\s+)?solid|clips?\s+through|teleports?\s+(?:to|onto|into))\b/iu.exec(mainText);
  if (clipMatch) {
    issues.push({
      layer: "layer2-h3",
      code: "l2-impossible-shortcut-clipping",
      scope: mainField,
      message: `Physically impossible barrier-clipping or teleport phrase '${clipMatch[0]}' found in MiniMax H3 prompt.`
    });
  }
  const distantFaceMacroMatch = /(?:(?:deep\s+(?:upper\s+)?background|distant\s+(?:smiling\s+|laughing\s+)?(?:giant\s+)?face|far\s+background)[^.!?\n]{0,160}\b(?:vertical\s+lip\s+lines|iris\s+fibers|wet\s+waterline|nostril\s+and\s+lip|vellus\s+hairs?|peach\s+fuzz|subsurface\s+scattering)\b|\b(?:vertical\s+lip\s+lines|iris\s+fibers|wet\s+waterline|nostril\s+and\s+lip|vellus\s+hairs?)\b[^.!?\n]{0,160}(?:deep\s+(?:upper\s+)?background|distant\s+(?:smiling\s+|laughing\s+)?(?:giant\s+)?face|far\s+background))/iu.exec(mainText);
  const isLowerExtremityMacroBrief = Boolean(
    options.sourcePrompt
    && /(?:\b(?:foot|feet|shoe|sock|sole|toes?|ankle|shin|calf|thigh|knee|floor|ground|plank)\b|脚|鞋|袜|小腿|大腿|地面|地板)/iu.test(options.sourcePrompt)
    && !/\b(?:close[- ]?up\s+(?:of|on)\s+(?:her|his|giant(?:ess)?['’]?s?)\s+face|giant(?:ess)?['’]?s?\s+face\s+close[- ]?up)\b/iu.test(options.sourcePrompt)
  );
  const upperFrameGiantFaceMicroMatch = isLowerExtremityMacroBrief
    ? /(?:(?:giant(?:ess)?(?:'s|\s+woman(?:'s)?|\s+girl(?:'s)?)?\s+(?:smiling\s+|laughing\s+)?face|lit\s+cheek(?:\s+edge)?)[^.!?;:\n]{0,110}\b(?:peach\s+fuzz|vellus\s+hairs?|subsurface\s+scattering|skin\s+pores|vertical\s+lip\s+lines|iris\s+fibers|wet\s+waterline)\b|\b(?:peach\s+fuzz|vellus\s+hairs?|subsurface\s+scattering|skin\s+pores)\b[^.!?;:\n]{0,110}(?:lit\s+cheek(?:\s+edge)?|giant(?:ess)?(?:'s|\s+woman(?:'s)?|\s+girl(?:'s)?)?\s+(?:smiling\s+|laughing\s+)?face))/iu.exec(mainText)
    : null;
  if (distantFaceMacroMatch || upperFrameGiantFaceMicroMatch) {
    issues.push({
      layer: "layer2-h3",
      code: "l2-distant-face-macro-hallucination",
      scope: mainField,
      message: "Micro facial detail (peach fuzz / cheek subsurface scattering / pores / lip lines / iris) was applied to a distant upper-background face outside the foreground focal plane—which forces MiniMax H3 to collapse the giant's head down beside her foot. Keep macro skin/fabric detail strictly on huge foreground surfaces beside the lens and keep any distant giant face brief and soft-focus."
    });
  }
  if (options.sourcePrompt) {
    const wantsScaleLowerExtremity = /(?:\b(?:giant(?:ess)?|tiny|shrunk(?:en)?|miniature)\b|巨人|女巨人|巨娘|小人|缩小|微缩)/iu.test(options.sourcePrompt)
      && /(?:\b(?:foot|feet|shoe|sock|sole|toes?|ankle|shin|calf|floor|ground|plank)\b|脚|鞋|袜|小腿|地面|地板)/iu.test(options.sourcePrompt);
    const giantAskedToBendOrBreathe = /(?:\b(?:lean(?:s|ing)?\s+(?:in|down|close|closer|forward)|bend(?:s|ing)?\s+(?:down|over|low|close)|stoop(?:s|ing)?|crouch(?:es|ing)?|kneel(?:s|ing)?|lower(?:s|ing)?\s+(?:her|his)\s+(?:head|face)|face\s+(?:close\s+to|near|beside)\s+(?:her|his)?\s*(?:foot|shoe|floor|ground)|blow(?:s|ing)?|breath(?:ing|e|es)?)\b|弯腰|俯身|蹲下|跪下|凑近|把脸凑|脸贴近|吹气|呼气|呼吸)/iu.test(options.sourcePrompt);
    if (wantsScaleLowerExtremity && !giantAskedToBendOrBreathe) {
      const contortionMatch = /(?:\bgiant(?:ess)?(?:\s+woman|\s+girl)?\s+(?:leans?\s+(?:in|down|closer|close|forward)|bends?\s+(?:down|low|closer|forward)|lowers?\s+(?:her|his)\s+(?:head|face)\s+(?:down|close|closer|toward))|\b(?:warm|hot|humid)\s+breath\s+(?:rolling|washing|sweeping|drifting|blowing|fogging)\s+(?:across|over|onto)\s+(?:the\s+)?(?:lens|camera|plank|floor|ground|her|him)\b)/iu.exec(mainText);
      if (contortionMatch) {
        issues.push({
          layer: "layer2-h3",
          code: "l2-giant-face-foot-contortion",
          scope: mainField,
          message: `Unrequested giant leaning/bending or warm-breath-across-lens phrase ('${contortionMatch[0]}') in a low foot/floor macro shot causes MiniMax H3 to fold the giant's head impossibly next to her foot. Remove it and preserve her upright seated/standing skeletal distance with her head high and far back in the distant upper background.`
        });
      }
    }
    const briefHasSpeechIntent = extractH3DialogueLocks(options.sourcePrompt).length > 0
      || /(?:\b(?:says?|speaks?|speaking|talking|dialogue|speech|whispers?|shouts?|yells?|sings?|singing|lyrics|voiceover|narrat(?:e|es|ing|ion))\b|说|说道|开口|对白|对话|台词|喊|唱|歌词|旁白)/iu.test(options.sourcePrompt);
    if (!briefHasSpeechIntent && /<d>\s*\[[^\]]+\]/iu.test(mainText)) {
      issues.push({
        layer: "layer2-h3",
        code: "l2-invented-unrequested-dialogue",
        scope: mainField,
        message: "Spoken dialogue (<d>...</d>) was invented even though the user brief contained zero dialogue. Remove all invented spoken lines, <d> tags, and 'says:'/'voice' clauses."
      });
    }
  }
  const sockedContextPattern = /(?:\b(?:socks?|socked|stockings?|tights|pantyhose|knee[- ]?highs?|thigh[- ]?highs?)\b|袜子?|棉袜|白袜|黑袜|丝袜|裤袜)/iu;
  const heldSockOrShoePattern = /\b(?:hold(?:s|ing)?|grip(?:s|ping)?|clutch(?:es|ing)?|carry(?:ing)?|dangling|wav(?:e|es|ing))\s+(?:a|an|the|her|his)?\s*(?:[a-z'-]+\s+){0,2}(?:socks?|stockings?|shoes?|loafers?|sneakers?)\b/iu;
  const wornSockInOutputPattern = /(?:\b(?:wear(?:s|ing)?|clad\s+in|in)\s+(?:[a-z0-9'-]+\s+){0,3}(?:socks?|stockings?|tights|pantyhose)\b|\bsocked\s+(?:foot|feet|sole|heel|arch|toes?)\b|\b(?:sock|stocking)\s+(?:knit|weave|seam|toe[- ]?cap|heel|arch)\b)/iu;
  const sockRemovalOrBareBriefPattern = /(?:\b(?:barefoot|bare\s+(?:foot|feet|sole|soles|toes?)|(?:take|taking|takes|pull|pulling|pulls|peel|peeling|peels|slip|slipping|slips|strip|stripping|remove|removing|removes)\s+(?:off\s+)?(?:her|his|their|the\s+)?(?:socks?|stockings?|tights|pantyhose)|(?:socks?|stockings?|tights|pantyhose)\s+(?:off|removed|pulled\s+off|peeled\s+off))\b|赤脚|光脚|裸足|(?:脱|脱下|脱掉|褪下|拉下|扯下)[^。！？；;\n]{0,8}(?:袜子?|丝袜|裤袜|棉袜))/iu;
  const sourceHasWornSock = Boolean(options.sourcePrompt)
    && sockedContextPattern.test(options.sourcePrompt!)
    && !heldSockOrShoePattern.test(options.sourcePrompt!);
  const sockActive = sourceHasWornSock || wornSockInOutputPattern.test(mainText);
  const sockRemovalRequested = Boolean(options.sourcePrompt && sockRemovalOrBareBriefPattern.test(options.sourcePrompt))
    || /\b(?:pull(?:s|ing)?|peel(?:s|ing)?|slip(?:s|ping)?|strip(?:s|ping)?|tak(?:e|es|ing)|remov(?:e|es|ing))\s+(?:off\s+)?(?:her|his|their|the\s+)?(?:socks?|stockings?|tights|pantyhose)\b/iu.test(mainText);
  if (sockActive && !sockRemovalRequested) {
    const bareFootLeakMatch = /\b(?:bare\s+(?:foot|feet|sole|soles|toes?)|barefoot|dermal\s+ridges?|toenails?|releasing\s+warm\s+skin|exposing\s+bare\s+(?:skin|foot|feet|toes?)|five\s+(?:natural\s+|bare\s+)?toes|toes?\s+(?:in\s+slow\s+deliberate\s+)?(?:spread(?:ing)?|splay(?:ing)?))\b/iu.exec(mainText);
    if (bareFootLeakMatch) {
      issues.push({
        layer: "layer2-h3",
        code: "l2-sock-erasure-bare-foot-leak",
        scope: mainField,
        message: `Bare-foot/exposed-skin token ('${bareFootLeakMatch[0]}') appeared in a socked/stockinged foot scene without any sock removal requested—this causes MiniMax H3 to erase/dissolve the socks mid-clip. Replace with intact sock/stocking fabric wording ('socked foot', 'taut ribbed knit', 'toes flexing gently inside the fabric toe-cap').`
      });
    }
  }
  if ((mode === "I2VA" || mode === "FL2VA") && options.sourcePrompt) {
    const briefMentionsFoot = /(?:\b(?:foot|feet|toes?|sole|heel|arch)\b|脚|趾|足)/iu.test(options.sourcePrompt);
    const briefMentionsFootwear = /(?:\b(?:socks?|stockings?|tights|pantyhose|shoes?|loafers?|sneakers?|boots?|sandals?)\b|袜|丝袜|裤袜|鞋|靴)/iu.test(options.sourcePrompt);
    if (briefMentionsFoot && !briefMentionsFootwear) {
      const heldFootwearBleedMatch = heldSockOrShoePattern.exec(mainText);
      if (heldFootwearBleedMatch && /\b(?:foot|feet|toes?|sole|barefoot)\b/iu.test(mainText)) {
        issues.push({
          layer: "layer2-h3",
          code: "l2-unmentioned-prop-bleed",
          scope: mainField,
          message: `Unmentioned held garment ('${heldFootwearBleedMatch[0]}') from <Picture 1> was recapped alongside feet even though the brief never mentioned it—in MiniMax H3 this causes the sock/shoe token to bleed and morph onto bare feet. Omit passive unmentioned props from <Picture 1>.`
        });
      }
    }
  }
  const motionText = mainText.replace(/<d>[\s\S]*?<\/d>/giu, "");
  const impossibleBodyTwistMatch = /(?:头部|脑袋|脖子|颈部|颈椎|(?<!镜|镜头|摄像|石|木|指|舌)头)(?:向后|向左|向右|直接|独自|单独|猛地|缓慢|地)*(?:旋转|扭转|转动|转过|转了|回转|转)(?:了|整整|近)?\s*(?:180|360|一百八十|三百六十)\s*(?:度|°)/u.exec(motionText)
    ?? /(?:\b(?:turn(?:s|ing)?|twist(?:s|ing)?|rotat(?:e|es|ing)|swivel(?:s|ing)?|spin(?:s|ning)?)\s+(?:her|his|their|the)?\s*(?:(?:body\s+and\s+)?head|head\s+and\s+(?:body|torso|shoulders)|neck|torso|waist|spine|upper\s+body|shoulders)\s+(?:by\s+|through\s+|a\s+full\s+)?(?:180|360)\s*(?:°|[- ]?degrees?)|\b(?:180|360)[- ]?(?:°|degree)\s+(?:head|neck|torso|waist|spine|upper[- ]?body)\s+(?:turn|twist|rotation|spin)|\b(?:head|neck)\s+(?:twists?|spins?|rotates?|swivels?)\s+(?:completely\s+|all\s+the\s+way\s+)?(?:180\s*(?:°|degrees?)|backward\s+over|around\s+to\s+face\s+(?:directly\s+)?backward))(?!\w)/iu.exec(motionText);
  const nonStandingBriefOrOutput = /(?:\b(?:lying|prone|face[- ]?down|on\s+(?:her|his|their)\s+(?:stomach|belly|back|side)|seated|sitting|kneeling)\b|趴着|趴在|俯卧|躺着|躺在|仰卧|侧卧|坐着|坐在|跪着)/iu.test(`${options.sourcePrompt ?? ""}\n${mainText}`);
  const risesToStand = /(?:\b(?:stands?\s+up|gets?\s+up|rises?\s+(?:up|to\s+(?:her|his|their)\s+feet)|standing\s+upright)\b|站起来|起身|站起)/iu.test(`${options.sourcePrompt ?? ""}\n${mainText}`);
  const lyingFootPivotMatch = nonStandingBriefOrOutput && !risesToStand
    ? /\b(?:pivots?\s+on\s+one\s+(?:planted\s+)?foot|foot[- ]pivot)\b/iu.exec(mainText)
    : null;
  if (impossibleBodyTwistMatch || lyingFootPivotMatch) {
    issues.push({
      layer: "layer2-h3",
      code: "l2-impossible-anatomy-twist",
      scope: mainField,
      message: `Impossible turn or unsupported pivot ('${(impossibleBodyTwistMatch ?? lyingFootPivotMatch)![0]}'). Preserve the actual support and target. Coordinate the turn with the torso, showing only the reachable profile for a glance.`
    });
  }
  const phantomBodyOrMonsterTongueMatch = /舌(?:头|体)?(?:完全|直接|突然|从)?(?:脱离|离开|脱出|分离出)(?:了)?(?:她的|他的)?(?:嘴巴|口腔|嘴部|嘴里|嘴唇|嘴)|舌头(?:独自|单独)?(?:悬浮|漂浮|飘浮)在空中|(?:地板|地面|桌面|床面)(?:上|中)?(?:突然|直接)?(?:长出|冒出|生出)(?:了)?(?:一张|一条)?(?:嘴巴|嘴|舌头)/u.exec(motionText)
    ?? /(?:\ba\s+(?:colossal|giant|massive|huge|towering)\s+(?:open\s+)?(?:mouth|tongue|face|lips?|finger|thumb|hand|palm|foot|toe)\s+(?:appears?|opens?|emerges?|grows?|sprouts?|forms?|rises?|materializes?)(?:\s+(?:on|from|out\s+of|in)\s+(?:the\s+)?(?:floor|ground|plank|wood|surface|bed|tatami|carpet|table|desk|foreground|frame))?|\b(?:mouth|tongue|lips?|finger|hand)\s+(?:opens?|emerges?|grows?|sprouts?|appears?)\s+(?:directly\s+)?(?:from|out\s+of|in)\s+(?:the\s+)?(?:floor|ground|plank|surface|wood|carpet|tatami|bed|table|desk)|\b(?:detached|disembodied|floating|severed)\s+(?:giant\s+|colossal\s+|massive\s+)?(?:mouth|tongue|lips?|hand|finger|thumb|palm|foot|face|head)|\btongue\s+(?:detaches?|separates?|leaves?|exits?|comes?\s+(?:all\s+the\s+way\s+|completely\s+)?out\s+of\s+(?:her|his|the)\s+mouth|stretches?\s+(?:all\s+the\s+way\s+)?(?:down\s+to\s+the\s+(?:floor|ground)|across\s+the\s+(?:room|floor|ground|table|bed)|like\s+a\s+(?:snake|tentacle|rope|bridge)))|\b(?:snake[- ]like|tentacle[- ]like|serpentine|unnaturally\s+long)\s+tongue)\b/iu.exec(motionText);
  const isI2vaExistingLimbClimb = Boolean(
    (mode === "I2VA" || mode === "FL2VA")
    && options.sourcePrompt
    && /(?:\b(?:climb(?:s|ing)?|crawl(?:s|ing)?|walk(?:s|ing)?|stand(?:s|ing)?|run(?:s|ning)?|sit(?:s|ting)?)\b[^.!?\n]{0,45}\b(?:finger|thumb|hand|palm|foot|toe|leg|arm)\b|(?:爬|站|走|跑|坐)[^。！？；;\n]{0,15}(?:手指|指尖|手掌|手|脚|脚趾|腿|手臂))/iu.test(options.sourcePrompt)
    && !/(?:\b(?:enter(?:s|ing)?|reach(?:es|ing)?|descend(?:s|ing)?|lower(?:s|ing)?|pick(?:s|ing)?\s+up|scoop(?:s|ing)?|grab(?:s|bing)?|lift(?:s|ing)?|put(?:s|ting)?\s+(?:her|his)?\s*(?:foot|hand|finger)|plac(?:e|es|ing)?)\b|伸进|伸过来|伸下|放下|举起|抓起|捏起|踩下|落下)/iu.test(options.sourcePrompt)
  );
  const phantomEnteringLimbMatch = isI2vaExistingLimbClimb
    ? /\ba\s+(?:colossal|giant|massive|huge|towering)\s+(?:finger|thumb|hand|palm|foot|toe)\s+(?:enters?|slides?|glides?|descends?|reaches?|looms?)\s+(?:into\s+frame|from\s+(?:above|the\s+side|off[- ]?screen)|in\s+the\s+foreground|beside)\b/iu.exec(mainText)
    : null;
  if (phantomBodyOrMonsterTongueMatch || phantomEnteringLimbMatch) {
    issues.push({
      layer: "layer2-h3",
      code: "l2-phantom-body-spawn-or-monster-tongue",
      scope: mainField,
      message: `Detached or ungrounded body part ('${(phantomBodyOrMonsterTongueMatch ?? phantomEnteringLimbMatch)![0]}'). Keep the part attached to its existing owner, with natural reach and a visible path into frame. Preserve the requested camera.`
    });
  }

  const wantsGarmentRemoval = Boolean(
    options.sourcePrompt
    && /(?:\b(?:(?:take|taking|takes|pull|pulling|pulls|slip|slipping|slips|strip|stripping|strips|remove|removing|removes)\s+(?:off\s+)?(?:her|his|their|the\s+)?(?:underwear|panties|bra|lingerie|skirt)|(?:underwear|panties|bra|lingerie)\s+(?:off|removed|discarded|on\s+the\s+(?:floor|ground))|undress(?:es|ing)?)\b|脱下|脱掉|脱衣|褪下|(?:地上|地面)[^。！？；;\n]{0,10}(?:内衣|内裤|文胸))/iu.test(options.sourcePrompt)
  );
  if ((mode === "I2VA" || mode === "FL2VA") && !wantsGarmentRemoval) {
    const detachedGarmentMatch = /(?:\b(?:a\s+(?:pair\s+of\s+)?(?:discarded|removed|loose|crumpled|shed|fallen)?\s*(?:underwear|panties|bra|lingerie)|(?:discarded|removed|loose|crumpled|shed)\s+(?:underwear|panties|bra|lingerie))\s+(?:lying|resting|spread|tossed|dropped|sitting|left|on)\s+(?:on\s+)?(?:the\s+)?(?:floor|ground|plank|wood|mat|tatami|carpet|bed|rug)|\b(?:underwear|panties|bra|lingerie)\s+(?:lies?|lying|rests?|resting|sits?|sitting|tossed|discarded)\s+(?:loosely\s+|crumpled\s+)?(?:on|across)\s+(?:the\s+)?(?:floor|ground|plank|wood|mat|tatami|carpet|bed|rug)|(?:地上|地面|地板上|床上)(?:散落|丢着|放着|躺着|出现|多出)[^。！？；;\n]{0,10}(?:内衣|内裤|文胸))/iu.exec(motionText);
    if (detachedGarmentMatch) {
      issues.push({
        layer: "layer2-h3",
        code: "l2-detached-garment-prop-spawn",
        scope: mainField,
        message: `Unrequested detached/discarded garment on the floor ('${detachedGarmentMatch[0]}'). Keep visible underwear/panties/bra worn snug on the giant person's actual hips/body from <Picture 1> rather than spawning a loose copy on the floor.`
      });
    }
  }
  // 4. Section hygiene
  if (mainMatch && !/^\[Shot\s+1\]/iu.test(mainText)) {
    issues.push({
      layer: "layer2-h3",
      code: "l2-main-missing-shot1-start",
      scope: mainField,
      message: `${mainField}: must begin directly with '[Shot 1] ' (never repeat the alignment line inside it).`
    });
  }
  if (!options.allowMultiShot && mainMatch) {
    const shotCount = (mainText.match(/\[Shot\s+\d+\]/giu) ?? []).length;
    if (shotCount > 1) {
      issues.push({
        layer: "layer2-h3",
        code: "l2-unexpected-multi-shot",
        scope: mainField,
        message: `Single-take request produced ${shotCount} [Shot N] markers inside ${mainField}.`
      });
    }
    if (hasExplicitH3NoCutRequest(options.sourcePrompt)) {
      const hiddenCutMatch = /\b(?:the\s+camera\s+cuts?\s+to|cuts?\s+to\s+(?:a|an|the)\s+(?:close[- ]?up|medium|wide|reverse|overhead|low[- ]?angle)|hard\s+cut\s+to|jump\s+cut\s+to)\b/iu.exec(mainText);
      const afterOpener = mainText.slice(Math.min(mainText.length, 200));
      const midBodyCutMention = /\b(?:never\s+cutting|no\s+(?:editorial\s+)?cuts?|without\s+(?:any\s+)?cuts?)\b/iu.exec(afterOpener);
      if (hiddenCutMatch || midBodyCutMention) {
        issues.push({
          layer: "layer2-h3",
          code: "l2-anti-cut-midbody-trigger",
          scope: mainField,
          message: `Mid-body cut phrasing ('${(hiddenCutMatch ?? midBodyCutMention)![0]}') appeared inside an explicit no-cut single take (re-triggers H3's cut attention). Keep 'with no cuts' ONCE at the opening of [Shot 1] and express all mid-shot transitions strictly via continuous physical camera movement.`
        });
      }
    }
  }
  if (soundMatch) {
    if (/\[Shot\s+\d+\]|<d>|\b\d{2}:\d{2}\.\d{2,3}\b|\b(?:at|from|past|by|around)\s+\d+(?:\.\d+)?\s*s\b|\b\d+(?:\.\d+)?\s*[-–—]\s*\d+(?:\.\d+)?\s*s\b|\d+(?:\.\d+)?\s*至\s*\d+(?:\.\d+)?\s*秒|\bno music\b/iu.test(soundText)) {
      issues.push({
        layer: "layer2-h3",
        code: "l2-soundscape-format-leak",
        scope: "overall_soundscape",
        message: "overall_soundscape must contain ONLY ambient/foley (zero shot labels, timestamps, <d> tags, or 'no music')."
      });
    }
    if (/\b(?:spoken line|dialogue|says:|voice carries)\b/iu.test(soundText)) {
      issues.push({
        layer: "layer2-h3",
        code: "l2-soundscape-speech-leak",
        scope: "overall_soundscape",
        message: "overall_soundscape mentions spoken dialogue/voice; keep dialogue strictly in the main timeline."
      });
    }
  }

  // 5. Cross-character age bleed & child/chibi-triggering 'tiny/small' token spam on shrunk adults
  if (options.sourcePrompt) {
    const tinyAgeMatch = /\b(?:tiny|shrunk(?:en)?|miniature)\s+(?:girl|woman|man|boy|person|adult)[^.!?\n]{0,90}\b(?:age\s*(\d{2})|(\d{2})[- ]?(?:year[- ]?old|years?\s+old))\b/iu.exec(options.sourcePrompt);
    const tinyAge = tinyAgeMatch?.[1] ?? tinyAgeMatch?.[2];
    const giantExplicitAge = /\bgiant(?:ess)?\b[^.!?\n]{0,60}\b(?:age\s*\d{2}|\d{2}[- ]?(?:year[- ]?old|years?\s+old))\b/iu.test(options.sourcePrompt);
    if (tinyAge && !giantExplicitAge) {
      const giantBleedPattern = new RegExp(`\\bgiant(?:ess)?\\s+(?:${tinyAge}[- ]year[- ]old|girl\\s+aged\\s+${tinyAge}|woman\\s+aged\\s+${tinyAge})\\b`, "iu");
      if (giantBleedPattern.test(mainText)) {
        issues.push({
          layer: "layer2-h3",
          code: "l2-cross-character-age-bleed",
          scope: mainField,
          message: `Tiny character's age (${tinyAge}) bled onto the giant character.`
        });
      }
    }
    const wantsShrunkAdult = /\b(?:tiny|shrunk(?:en)?|miniature)\s+(?:girl|woman|man|person|adult)\b/iu.test(options.sourcePrompt)
      && !/\b(?:child|kid|toddler|baby|chibi)\b/iu.test(options.sourcePrompt);
    if (wantsShrunkAdult) {
      const chibiSpamMatches = mainText.match(/\b(?:tiny\s+girl|(?:tiny|small|little)\s+(?:legs?|feet|foot|arms?|hands?|body|soles?|head|steps?|stance))\b/giu) ?? [];
      if (/\btiny\s+girl\b/iu.test(mainText) || chibiSpamMatches.length >= 8) {
        issues.push({
          layer: "layer2-h3",
          code: "l2-tiny-token-chibi-spam",
          scope: mainField,
          message: `Found ${chibiSpamMatches.length} child/chibi-biasing 'tiny/small' body modifiers ('${chibiSpamMatches.slice(0, 3).join("', '")}'); use Inverse Scale Framing ('colossal/towering' on the giant/surface + 7.5-to-8-head adult anatomy on the woman).`
        });
      }
      const wantsAirborne = /(?:\b(?:(?:tiny|shrunk(?:en)?|miniature|small)\s+(?:girl|woman|man|person|adult)[^.!?\n]{0,30}\b(?:fly|flies|flying|float(?:s|ing)?|hover(?:s|ing)?)|float(?:s|ing)?|hover(?:s|ing)?|fall(?:s|ing)?|drop(?:s|ping|ped)?|jump(?:s|ing)?|leap(?:s|ing)?|land(?:s|ing)?\s+from)\b|悬空|漂浮|坠落|掉落|落下|跳下|降落)/iu.test(options.sourcePrompt);
      if (!wantsAirborne) {
        const floatingMatch = /\b(?:hover(?:s|ing)?\s+(?:in\s+mid[- ]?air|above\s+the)|float(?:s|ing)?\s+(?:in\s+mid[- ]?air|above\s+the)|suspended\s+in\s+(?:mid[- ]?)?air|(?:drops?|falls?|descends?)\s+(?:down\s+)?from\s+(?:mid[- ]?)?air\s+(?:onto|to\s+land)|(?:she|he|the\s+scaled[- ]down\s+(?:adult(?:\s+woman|\s+man)?|woman|man))\s+(?:flies?|flying|soars?|soaring|levitates?|levitating)\s+(?:up|along|onto|over|toward))\b/iu.exec(mainText);
        if (floatingMatch) {
          issues.push({
            layer: "layer2-h3",
            code: "l2-unrequested-floating-drop",
            scope: mainField,
            message: `Unrequested floating/dropping phrase '${floatingMatch[0]}' invented for a grounded scale subject; anchor her in solid contact on the Frame-0 support surface at 0.00s.`
          });
        }
      }
    }
  }

  return { passed: issues.length === 0, issues };
}

/**
 * Zero-millisecond deterministic local sanitizer for purely mechanical surface slips
 * (copied 'Viewport-only.' header, 'small/smaller/tiny figure' noun slip, or stray
 * shorthand timestamps / 'No music.' inside overall_soundscape). Fixing these locally
 * avoids burning an extra 40-80s LLM repair roundtrip and prevents repair-pass brevity loss.
 */
export function sanitizeH3Layer2MechanicalSlips(
  output: string,
  options: H3Layer2AuditOptions = {}
): string {
  const mode = options.mode ?? "T2VA";
  const mainField = mode === "R2V" ? "detailed_description" : "integrated_multimodal_description";
  const mainHeaderPattern = new RegExp(`(${mainField}:\\s*)([\\s\\S]*?)(?=\\noverall_soundscape:|$)`, "i");
  const soundHeaderPattern = /(overall_soundscape:\s*)([\s\S]*?)(?=\nnon_diegetic_music:|$)/i;

  const explicitNoCut = !options.allowMultiShot && hasExplicitH3NoCutRequest(options.sourcePrompt);

  const wantsShrunkAdult = Boolean(
    options.sourcePrompt
    && /\b(?:tiny|shrunk(?:en)?|miniature)\s+(?:girl|woman|man|person|adult)\b/iu.test(options.sourcePrompt)
    && !/\b(?:child|kid|toddler|baby|chibi)\b/iu.test(options.sourcePrompt)
  );

  let next = output;
  next = next.replace(mainHeaderPattern, (_full, head: string, body: string) => {
    let cleaned = body
      .replace(/(?:^|(?<=[\s:]))Viewport-only[.:;,\s-]+/giu, "")
      .replace(/\bas a high-level presence(?:\s+only)?\b/giu, "in soft out-of-focus background")
      .replace(/\bthe tiny viewpoint\b/giu, "the low close-up lens")
      .replace(/\bstands already planted\b/giu, "stands firmly planted")
      .replace(/\bbare socked foot\b/giu, "socked foot")
      .replace(/\s*\(\s*(?:NOT|not)\s+(?:a\s+)?(?:figure|toy)(?:\s*,\s*(?:NOT|not)\s+(?:a\s+)?(?:figure|toy))*\s*\)/gu, "")
      .replace(/,?\s*\b(?:with\s+)?no\s+(?:jitter|glitches|artifacts|distortion)\b(?=[,.;:\s]|$)/giu, "");
    if (wantsShrunkAdult) {
      cleaned = cleaned.replace(/<d>[\s\S]*?<\/d>|“[^”]*”|"[^"]*"|\b(?:a\s+)?(?:(?:tiny|small(?:er)?|little|miniature)\s+figure|tiny\s+girl)\b/giu, match => {
        if (/^[<“"]/u.test(match)) return match;
        const article = /^a\s+/iu.test(match) ? "a " : "";
        return article + (/girl$/iu.test(match) ? "scaled-down adult woman" : "scaled-down adult");
      });
    }
    if (!options.allowMultiShot && !/\[Shot\s+[2-9]\]/iu.test(cleaned)) {
      // Convert stray [Shot 2]-style 'At 00:SS.mmm' cut-timecodes inside single-shot [Shot 1]
      // into natural inline seconds ('at S.SSs') so H3 and checkH3Prompt never misread them as cuts.
      cleaned = cleaned.replace(/\b(At)\s+(\d{2}):(\d{2})(?:\.(\d{1,3}))?\b/gu, (_m, prefix: string, mm: string, ss: string, ms?: string) => {
        const total = Number(mm) * 60 + Number(ss) + (ms ? Number(ms.padEnd(3, "0")) / 1000 : 0);
        return `${prefix === "At" ? "At" : "at"} ${total.toFixed(2)}s`;
      });
    }
    if (explicitNoCut) {
      // Strip mid-body cut-reminder slips ('never cutting', 'with no cuts', 'without cutting') after the opening
      // lock (which re-trigger H3's cut attention) and flatten hard newline breaks before inline timestamps.
      const splitIdx = Math.min(cleaned.length, 160);
      const openerPart = cleaned.slice(0, splitIdx);
      const tailPart = cleaned
        .slice(splitIdx)
        .replace(/,?\s*\b(?:never\s+cutting|without\s+(?:ever\s+|any\s+)?(?:editorial\s+)?cuts?|without\s+(?:ever\s+)?cutting|with\s+no\s+(?:editorial\s+)?cuts?)\b(?=[,.;:\s]|$)/giu, "");
      cleaned = `${openerPart}${tailPart}`
        .replace(/\r?\n+(?=(?:At\s+)?\d+(?:\.\d+)?(?:\s*[-–—]\s*\d+(?:\.\d+)?)?\s*s\b)/giu, " ");
    }
    // Clean any double spaces left behind without touching intentional newlines.
    cleaned = cleaned.replace(/[ \t]{2,}/gu, " ");
    return `${head}${cleaned}`;
  });

  next = next.replace(soundHeaderPattern, (_full, head: string, body: string) => {
    let cleaned = body
      .replace(/\b(?:At|From|Past|By|Around)\s+\d+(?:\.\d+)?\s*s\s*,?\s*/giu, "")
      .replace(/\b\d+(?:\.\d+)?\s*[-–—]\s*\d+(?:\.\d+)?\s*s\s*[:：,，]?\s*/giu, "")
      .replace(/\d+(?:\.\d+)?\s*至\s*\d+(?:\.\d+)?\s*秒\s*[:：,，]?\s*/gu, "")
      .replace(/(?:^|\s)No\s+(?:music|score)\.?(?=\s|$)/giu, "")
      .replace(/[ \t]{2,}/gu, " ")
      .trim();
    if (!cleaned) cleaned = body.trim();
    return `${head}${cleaned}`;
  });

  return next;
}

const severeH3Layer2RepairCodes = new Set<string>([
  "l2-leak-worksheet",
  "l2-leak-skill-heading",
  "l2-leak-wrong-right",
  "l2-leak-meta-boilerplate",
  "l2-literal-named-speaker",
  "l2-ungrammatical-camera-token",
  "l2-legacy-hailuo-bracket-tag",
  "l2-negative-channel-leak",
  "l2-impossible-shortcut-clipping",
  "l2-distant-face-macro-hallucination",
  "l2-giant-face-foot-contortion",
  "l2-invented-unrequested-dialogue",
  "l2-sock-erasure-bare-foot-leak",
  "l2-unmentioned-prop-bleed",
  "l2-impossible-anatomy-twist",
  "l2-phantom-body-spawn-or-monster-tongue",
  "l2-detached-garment-prop-spawn",
  "l2-enclosed-offscreen-eyes",
  "l2-main-missing-shot1-start",
  "l2-unexpected-multi-shot",
  "l2-anti-cut-midbody-trigger",
  "l2-cross-character-age-bleed",
  "l2-tiny-token-chibi-spam",
  "l2-unrequested-floating-drop"
]);

/** Only trigger a 2nd LLM turn for genuine semantic/structural H3 defects that local cleanup cannot fix. */
export function filterSevereH3Layer2RepairIssues(
  issues: readonly H3LayerAuditIssue[]
): H3LayerAuditIssue[] {
  return issues.filter((issue) => severeH3Layer2RepairCodes.has(issue.code));
}

/**
 * Build a concise, single-turn silent repair prompt for Strata when the live
 * Layer-2 audit catches severe MiniMax H3 contract violations (chibi spam,
 * distant-face macro hallucinations, enclosed off-screen eyes, negative/worksheet leaks, etc.).
 */
export function strataH3Layer2RepairInstruction(
  issues: readonly H3LayerAuditIssue[]
): string {
  if (!issues.length) return "";
  const bullets = issues.slice(0, 6).map((issue) => `- [${issue.code}] ${issue.message}`);
  return [
    "SILENT QUALITY REPAIR: The candidate H3 prompt triggered these severe MiniMax H3 defects:",
    ...bullets,
    "Fix ONLY the listed defects cleanly while keeping all requested beats, chronological anchors, and natural pacing—do NOT pad length or rewrite unaffected sentences.",
    "Output the COMPLETE corrected H3 prompt directly starting with the exact required alignment/field skeleton (zero commentary, zero markdown fences, zero negative phrases)."
  ].join("\n");
}
