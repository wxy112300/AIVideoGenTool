import { extractH3DialogueLocks } from "../../../h3-dialogue.js";
import type { H3PromptSkill } from "./types.js";

const fluidWeatherPattern = /(?:\b(?:water|rain(?:ing|drops?)?|splash(?:es|ing)?|pour(?:s|ing)?|spill(?:s|ing)?|wave(?:s)?|ocean|river|puddle|fire|flame(?:s)?|smoke|steam|mist|fog|snow(?:ing|flakes?)?|wind(?:y)?|breeze|gust|hair\s+blowing|dress\s+billowing)\b|雨水|下雨|泼水|倒水|倒茶|倒咖啡|溅起|水花|海浪|波浪|水流|火苗|火焰|燃烧|烟雾|蒸汽|大风|强风|微风吹|吹起头发|裙摆飘动|飘雪)/iu;

const reflectionOpticsPattern = /(?:\b(?:mirror|reflection|reflected|glass\s+window|shop\s+window|transparent|refraction|flashlight|torch|switch(?:es|ing)?\s+(?:on|off)\s+the\s+light|turn(?:s|ing)?\s+(?:on|off)\s+the\s+light|neon\s+reflection|glasses\s+reflection)\b|镜子|镜中|倒影|反光|橱窗|玻璃杯|透明|折射|手电筒|开灯|关灯|点亮|霓虹倒影|屏幕照亮)/iu;

const fastSlowActionPattern = /(?:\b(?:slow[- ]?motion|slow[- ]?mo|high[- ]?speed\s+chase|sprint(?:s|ing)?|fight(?:s|ing)?|punch(?:es|ing)?|kick(?:s|ing)?|dodge(?:s|ing)?|parkour|leap(?:s|ing)?|car\s+chase|skateboard|sword\s+fight|martial\s+arts)\b|慢动作|升格|高速追逐|追逐|打斗|格斗|出拳|踢腿|闪避|跑酷|飞跃|飙车|滑板|剑斗|武打)/iu;

/**
 * Subtype-selective physical dynamics & optical causality skill.
 * Fires ONLY on fluids/weather, mirrors/refraction/dynamic lights, or fast/slow-mo action,
 * injecting ONLY the 1-2 matching sub-rules.
 */
export const scenePhysicsOpticsSkill: H3PromptSkill = {
  id: "scene-physics-optics",
  title: "Fluid/Weather Dynamics, Reflections & Action Tempo Physics",
  catalogHint: "water/rain/fire/smoke/wind physics, mirrors/glass reflections/dynamic light sweep, or fast action / slow-motion choreography",
  priority: 78,
  sharedWithLongVideo: true,
  matches: (ctx) => {
    const text = `${ctx.sourcePrompt}\n${ctx.supplementalContext}`;
    return fluidWeatherPattern.test(text)
      || reflectionOpticsPattern.test(text)
      || fastSlowActionPattern.test(text);
  },
  guidance: (ctx) => {
    const text = `${ctx.sourcePrompt}\n${ctx.supplementalContext}`;
    const fluidLine = "- Fluid, fire & wind coherence: trace liquid pours/splashes continuously from spout/impact through parabolic arc to ripples and rising liquid level, with realistic darkened wet patches and specular sheen on damp skin/fabric/ground. Keep one unified wind vector driving hair strands, loose cloth, smoke, and drifting particles in the same direction with matching audio.";
    const opticsLine = "- Mirror reflections, glass refraction & dynamic light causality: keep mirror/water/window reflections strictly synchronized with the real subject's pose, gaze, and timing; for glass/liquid containers preserve subtle background refraction and specular rim highlights; whenever a local light source turns on or sweeps (flashlight, flame, screen, lamp), illuminate nearby surfaces and cast corresponding moving shadows.";
    const actionLine = "- Action choreography & slow-motion physics: stage clear anticipation → directional strike/stride path → solid contact impact with garment/hair follow-through → grounded recovery without limb tangling or clipping. For slow-motion, describe silky high-frame-rate physical detail (suspended droplets, slow-unfurling cloth/hair, taut muscle tension) with smooth steady tracking rather than choppy slowed playback.";
    const lines: string[] = [];
    if (fluidWeatherPattern.test(text)) lines.push(fluidLine);
    if (reflectionOpticsPattern.test(text)) lines.push(opticsLine);
    if (fastSlowActionPattern.test(text)) lines.push(actionLine);
    return (lines.length ? lines : [fluidLine, opticsLine, actionLine]).join("\n");
  }
};

const spatialTightTurnPattern = /(?:\b(?:between|squeez(?:e|es|ing)\s+between|wedg(?:e|es|ed|ing)\s+between|pressed\s+between|facing\s+each\s+other|turn(?:s|ing)?\s+inward|in\s+profile|side\s+profile)\b|之间|夹在|挤进|钻进[^。！？；;\n]{0,12}缝|面对面|相对|向内转|侧身)/iu;

const postureTransitionPattern = /(?:\b(?:sit(?:s|ting)?\s+(?:down|up|back|on)|seat(?:s|ed|ing)\s+(?:down|on)|stand(?:s|ing)?\s+up|get(?:s|ting)?\s+up|ris(?:e|es|ing)\s+(?:from|up)|kneel(?:s|ing)?|crouch(?:es|ing)?|squat(?:s|ting)?|lie(?:s)?\s+down|lying\s+down)\b|坐下|坐上|坐回|起身|站起来|站起|起立|蹲下|下蹲|跪下|下跪|躺下|趴下)/iu;

const occlusionPermanencePattern = /(?:\b(?:behind\s+(?:the\s+|a\s+|an\s+|her\s+|his\s+)?(?:pillar|column|wall|corner|door|tree|car|person|woman|man|furniture|desk|table|chair|curtain|leg|foot|hand|body)|pass(?:es|ing)?\s+behind|walk(?:s|ing)?\s+behind|step(?:s|ping)?\s+behind|disappear(?:s|ing)?\s+behind|emerg(?:e|es|ing)\s+from\s+behind|reappear(?:s|ing)?|occlud(?:ed|ing))\b|走到[^。！？；;\n]{0,12}(?:后面|背后|身后)|走过[^。！？；;\n]{0,12}(?:后面|背后|身后)|穿过[^。！？；;\n]{0,10}后面|被[^。！？；;\n]{0,10}遮挡|从[^。！？；;\n]{0,10}(?:后面|背后)走出|绕到[^。！？；;\n]{0,10}后面)/iu;

const gripContactPattern = /(?:\b(?:hold(?:s|ing)?\s+(?:hands?|onto|the\s+|a\s+|her\s+|his\s+)|holding\s+hand|interlock(?:ed|ing)?\s+fingers|grip(?:s|ping)?|grasp(?:s|ing)?|grab(?:s|bing)?|pick(?:s|ing)?\s+up|put(?:s|ting)?\s+down|set(?:s|ting)?\s+down|carry(?:ing)?|slide(?:s|ing)?\s+(?:the\s+|a\s+)?(?:cup|mug|glass|plate|key|phone|book)|mug|cup|glass|bottle|phone|key|bag|pen|handle|knob|rail|rope)\b|牵手|拉手|握手|十指相扣|拿着|握着|握住|抓着|抓住|拿起|端起|放下|提着|拎着|扶着|推着)/iu;

const quietFaceGazePattern = /(?:\b(?:close[- ]?up|portrait|face|eyes?|gaze|gaz(?:e|es|ing)|look(?:s|ing)?\s+(?:at|out|away|down|up|toward|sideways)|stare(?:s|ing)?|glanc(?:e|es|ing)|smile(?:s|ing)?|thinking|contemplat(?:e|es|ing))\b|脸|特写|近景|肖像|眼神|目光|看向|望着|看着|注视|凝视|微笑|沉默对视|发呆|思考)/iu;

const intimateMouthActivityPattern = /(?:\b(?:kiss(?:es|ing|ed)?|make\s+out|making\s+out|embrac(?:e|es|ing)|intimat(?:e|ely|acy)|sensual(?:ly)?|passionate(?:ly)?|erotic|nsfw|pant(?:s|ing)|breathless|sigh(?:s|ing)?|moan(?:s|ing)?|lick(?:s|ing|ed)?|suck(?:s|ing|ed)?|oral|tongue)\b|亲吻|接吻|热吻|拥抱|亲密|亲热|喘息|轻喘|娇喘|呻吟|舔|吮|口腔|舌|情色|缠绵)/iu;

const activeMouthExpressionPattern = /(?:\b(?:laugh(?:s|ing|ed)?|giggl(?:e|es|ing)|chuckl(?:e|es|ing)|grin(?:s|ning)?|yawn(?:s|ing)?|chew(?:s|ing)?|cry(?:ing)?|sob(?:s|bing)?|gasp(?:s|ing)?|cheer(?:s|ing)?)\b|tongue|part(?:s|ed|ing)? (?:her |his |their )?lips|舌|张开|微张|浅笑|大笑|笑声|笑着|哈哈|咯咯笑|张嘴|打哈欠|哭|啜泣|欢呼)/iu;

const nonStandingPosturePattern = /(?:\b(?:lying|lie(?:s)?\s+(?:down|flat|on|prone|supine)|prone|face[- ]?down|on\s+(?:her|his|their)\s+(?:stomach|belly|back|side)|seated|sitting|sit(?:s)?\s+on|kneeling|crouching)\b|趴着|趴在|俯卧|躺着|躺在|仰卧|侧卧|卧着|坐着|坐在|跪着|跪在)/iu;

const lookBackOrTurnPattern = /(?:\b(?:look(?:s|ing)?\s+(?:back|over\s+(?:her|his|their)\s+shoulder|behind|around|toward|at)|glanc(?:e|es|ing)\s+(?:back|over|around|toward|at)|turn(?:s|ing)?\s+(?:her|his|their)?\s*(?:head|around|back|over)|pivot\w*|reverse\s+direction|face\s+(?:the\s+)?camera)\b|回头|转头|向后看|往后看|看身后|看脚边|看向|转过头|转身|转过身|掉头|转向)/iu;

const standingRisePattern = /(?:\b(?:stand(?:s|ing)?\s+up|get(?:s|ting)?\s+up|ris(?:e|es|ing)\s+(?:up|to\s+(?:her|his|their)\s+feet))\b|站起来|起身|站起|起立)/iu;

const locomotionTurnPattern = /(?:\b(?:walk(?:s|ing)?|step(?:s|ping)?|run(?:s|ning)?|sprint(?:s|ing)?|jog(?:s|ging)?|stroll(?:s|ing)?|strid(?:e|es|ing)|retreat(?:s|ing)?|turn(?:s|ing)?\s+around\s+(?:and\s+)?(?:walk|step|leave|head))\b|转身离开|转身走|转过身走|背向走|走路|行走|迈步|跑|步)/iu;

export const physicalActionContinuitySkill: H3PromptSkill = {
  id: "physical-action-continuity",
  title: "Physical Causality & Motion Continuity",
  priority: 60,
  sharedWithLongVideo: false,
  matches: (ctx) => !ctx.isLongVideo,
  guidance: (ctx) => {
    const text = `${ctx.sourcePrompt}\n${ctx.supplementalContext}`;
    const beats = ctx.durationSeconds <= 6.5 ? "1–2" : ctx.durationSeconds <= 11 ? "2–3" : "3–4";
    const hasDialogue = extractH3DialogueLocks(ctx.sourcePrompt).length > 0
      || /(?:\b(?:says?|speaks?|speaking|talking|dialogue|whispers?|shouts?|sings?)\b|说|开口|对白|对话|喊|唱)/iu.test(text);
    const lines = [
      "- Human biomechanics & posture-locked kinematics: Preserve exact actor, target, verb meaning, direction, and repetition. Ground every limb, torso, and object in its real 3D posture, resting support, and joint chain from `<Picture 1>`: trace every requested motion along a continuous anatomically valid 3D trajectory from its driving joint or contact force, and keep unmentioned limbs, supports, and resting head/torso in their Frame-0 3D orientation with natural breathing only (never invent unrequested head turns, glances, or torso twists).",
      `- Passable A→B route, obstacle clearing & speed allocation (${ctx.durationSeconds.toFixed(1)}s, ${beats} beats): preserve requested order and pace, trace a continuous unobstructed 3D path along real surfaces/contours, and finish in the intended pose. Keep a fixed camera fixed.`
    ];
    const isNonStandingWithoutRise = nonStandingPosturePattern.test(text) && !standingRisePattern.test(text);
    const wantsLookOrTurn = ctx.inspectAll || lookBackOrTurnPattern.test(text);
    if (ctx.inspectAll || nonStandingPosturePattern.test(text) || (ctx.hasReferenceMedia && wantsLookOrTurn)) {
      lines.push(
        wantsLookOrTurn
          ? "- Posture-bounded glance & look-back kinematics (read real `<Picture 1>` posture—standing, seated, kneeling, reclining, or prone): keep existing resting supports in place through a glance. A prone subject can lift the chin and shift one shoulder slightly on existing supports, showing only the reachable profile within real neck/spine limits—never force an impossible 180° twist, frontal snap, or unrequested roll."
          : "- For a reclining, prone, or seated subject with NO head turn requested: keep her head, neck, and shoulders facing their exact `<Picture 1>` resting direction with gentle natural breathing only—never invent looking back, turning toward the camera, or twisting her torso."
      );
    }
    if (ctx.inspectAll || (locomotionTurnPattern.test(text) && !isNonStandingWithoutRise && /\b(?:turn\w*|pivot\w*|reverse direction)\b|转身|转过身|掉头|转向/iu.test(text))) {
      lines.push(
        "- Facing-to-travel pivot turn: only for the person explicitly turning to walk. Transfer weight and let feet, hips and shoulders turn together before stepping in the new direction."
      );
    }
    if (ctx.inspectAll || postureTransitionPattern.test(text)) {
      lines.push(
        "- Posture transitions (sit/stand/kneel/crouch/lie): stage center-of-mass and weight transfer sequentially through real intermediate balance states—shift load onto supporting feet, knees, or hands → articulate hips, knees, and spine continuously along the 3D path → settle full weight solidly onto the new support without pose-snapping."
      );
    }
    if (ctx.inspectAll || occlusionPermanencePattern.test(text)) {
      lines.push(
        "- Object permanence across occlusion: enter behind occluder from one side → stay hidden briefly → re-emerge from opposite side in identical outfit, build, and stride."
      );
    }
    if (ctx.inspectAll || gripContactPattern.test(text)) {
      lines.push(
        "- Grip, hand-holding & held-object permanence: fingers wrap visibly around handle/rim with pad contact; keep interlocked fingers distinct; resolve Frame-0 held items before switching hands; keep sliding props flush to surface."
      );
    }
    if (ctx.inspectAll || (!hasDialogue && !ctx.hasIntimateContentLora && !intimateMouthActivityPattern.test(text) && !activeMouthExpressionPattern.test(text) && quietFaceGazePattern.test(text))) {
      lines.push(
        "- Silent lip stillness & gaze-target lock: preserve the requested expression and eye-line. Add no speech articulation."
      );
    }
    if (ctx.inspectAll || spatialTightTurnPattern.test(text)) {
      lines.push(
        "- Screen-space 'between', chirality & 3D inward-profile deconstruction: name flanking sides by verified viewer side ('screen-left' vs 'screen-right' matching `<Picture 1>`), lock single-limb ownership, and keep turns anatomically natural within real joint limits without twisting neck or spine."
      );
    }
    return lines.join("\n");
  }
};

export const physicsCraftSkills: readonly H3PromptSkill[] = [
  scenePhysicsOpticsSkill,
  physicalActionContinuitySkill
];
