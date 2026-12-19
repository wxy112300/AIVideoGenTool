import { extractH3ScaleIntent } from "../../../h3-scale-preservation.js";
import type { H3PromptSkill, H3PromptSkillContext } from "./types.js";

const intimateCuePattern = /(?:\b(?:kiss(?:es|ing|ed)?|make\s+out|making\s+out|embrac(?:e|es|ing)|cuddl(?:e|es|ing)|caress(?:es|ing)?|fondl(?:e|es|ing)|strok(?:e|es|ing)\s+(?:her|his|their|bare)?\s*(?:skin|body|thigh|waist|neck|chest|back|hip|breast)|intimat(?:e|ely|acy)|sensual(?:ly)?|erotic|nsfw|undress(?:es|ing)?|unbutton(?:s|ing)?|strip(?:s|ping)?|lingerie|cleavage|bosom|breasts?|nipples?|naked|nude|bare\s+(?:chest|breasts?|torso|body|back|thighs?|hips?|skin)|skin[- ]to[- ]skin|passionate(?:ly)?|arous(?:ed|al)|pant(?:s|ing)|breathless|moan(?:s|ing)?|lick(?:s|ing|ed)?|suck(?:s|ing|ed)?|grind(?:s|ing)?|thrust(?:s|ing)?|straddl(?:e|es|ing)|body\s+pressing|pressed\s+against\s+(?:her|his)\s+(?:chest|breasts?|thighs?|hips?|body)|between\s+(?:her|his)\s+(?:breasts?|thighs?|chest|cleavage))\b|亲密|亲热|亲吻|接吻|热吻|拥抱|相拥|爱抚|抚摸|脱衣|宽衣|裸|赤裸|全裸|半裸|情色|色情|成人|性感|诱惑|妩媚|喘息|轻喘|娇喘|呻吟|舔|舔舐|吮|吮吸|摩擦|贴身|肌肤相贴|贴合|乳沟|胸口|胸部|乳房|大腿间|腿缝|内衣|文胸|胸罩|内裤|情趣|挑逗|缠绵|欢爱|做爱|体腔|私密)/iu;

const kissFacePattern = /(?:\b(?:kiss(?:es|ing|ed)?|make\s+out|making\s+out|lips?\s+(?:meet|touch|press|part)|neck\s+kiss|nuzzl(?:e|es|ing))\b|亲吻|接吻|热吻|吻|嘴唇相贴|轻吻|贴唇)/iu;

const scaleIntimateCrevicePattern = /(?:\b(?:cleavage|cavity|crevice|channel|enclosed|buried\s+(?:in|between)|tucked\s+(?:in|into|between)|(?:between|inside|into|under|within)\s+(?:(?:the|a|an|her|his|their|giant(?:ess)?(?:'s)?|bare|warm|tight)\s+){0,3}(?:breasts?|bosom|chest|thighs?|hips?|waistband|underwear|panties|bra|lingerie|groin|crotch|armpit|clothes?|clothing|shirt|dress|mouth|throat))\b|乳沟|腿缝|体腔|缝隙|夹在|钻进|埋进|进入(?:身体|内部|衣服|内衣|内裤|文胸|胸罩|口腔|喉咙))/iu;

const scaleWordPattern = /(?:\b(?:giant(?:ess)?|tiny|shrunk(?:en)?|miniature|macro[- /]micro|palm[- ]?sized|scale\s+difference|size\s+difference)\b|巨人|女巨人|巨娘|小人|微缩|缩小|尺寸差|体型差|巨大)/iu;

export function hasIntimateContentLora(loras: readonly { id: string; name?: string }[] | undefined): boolean {
  if (!loras?.length) return false;
  return loras.some((lora) =>
    /nsfw|after[-_ ]?midnight|hmnsfw|mystic|xxx|unlocked|hmbreasts|breast|sexy|intimat|kiss|erotic|sensual/iu.test(`${lora.id} ${lora.name ?? ""}`)
  );
}

/**
 * Technical Video-DiT cinematography & physics skill for adult intimate, close-body-contact,
 * soft-tissue compression, and scale-paired tight/enclosed anatomical scenes (also optimizes
 * prompt synergy with adult/content LoRAs like Unlocked V3 and HMNSFW without prompt fighting).
 */
export const intimateContactCraftSkill: H3PromptSkill = {
  id: "intimate-contact-craft",
  title: "Intimate Contact Physics, Soft-Tissue Dynamics & LoRA Synergy",
  catalogHint: "adult intimate/romantic close body contact, kissing, soft-tissue compression, undressing, or scale-paired intimate/enclosed body interaction",
  priority: 88,
  sharedWithLongVideo: true,
  matches: (ctx) => {
    const text = `${ctx.sourcePrompt}\n${ctx.supplementalContext}`;
    return Boolean(ctx.hasIntimateContentLora) || intimateCuePattern.test(text);
  },
  guidance: (ctx) => {
    const text = `${ctx.sourcePrompt}\n${ctx.supplementalContext}`;
    const isScalePaired = ctx.inspectAll
      || extractH3ScaleIntent(ctx.sourcePrompt, ctx.supplementalContext).detected
      || scaleWordPattern.test(text);
    const hasKiss = ctx.inspectAll || kissFacePattern.test(text);
    const hasCreviceOrEnclosed = ctx.inspectAll || scaleIntimateCrevicePattern.test(text);

    const lines: string[] = [
      "- Literal physical mechanics over euphemisms & LoRA anti-fighting: replace vague mood labels ('passionate', 'intimate chemistry') with direct, concrete adult physical action, contact surfaces, and steady rhythmic cadence. Follow the user's requested camera trajectory along ONE smooth, stabilized continuous path (defaulting to a calm locked-off or slow push-in ONLY when no camera motion is requested—never fight requested tracking/gliding motion or stack conflicting cuts/orbits) so content LoRAs and H3 motion weights stay aligned.",
      "- Dual-body boundary separation (beats limb/torso fusion): separate each distinct adult by their real 3D spatial zone and contact boundary (left/right, fore/background, above/below) with clear anatomical edges and distinct fingers at contact points. NEVER write fusion metaphors ('bodies intertwined', 'tangled limbs', 'melting together', 'seamless body contact') which cause Video DiTs to merge anatomy.",
      "- Viscoelastic soft-tissue compression, rhythm & H3 native breath audio: render realistic flesh yielding and skin indentation under weight/grip, volume conservation (zero shrinking/melting), subtle dermal creases, warm subsurface scattering and contour sheen tracking shadow depth, synchronized chest/collarbone breathing rise-and-fall, and natural hair/sheet inertia. Pair motion with close-mic breathing, soft exhales, and subtle skin/fabric friction in the timeline (pure ambient/foley in `overall_soundscape`)."
    ];

    if (hasKiss) {
      lines.push(
        "- Close kissing anatomy (beats fused faces & stretched lips): stage both heads tilting slightly in opposite directions for clear nose clearance, distinct separate noses and jawlines, eyelids softening or closing naturally, gentle clean lip contact with restrained micro-motion and soft shared breath."
      );
    }

    if (isScalePaired && hasCreviceOrEnclosed) {
      lines.push(
        "- Scale-paired intimate terrain & enclosed body-space physics: keep balanced 7.5-head adult proportions on the scaled-down adult while treating giant soft anatomy (cleavage, thighs, hips, torso, under-garment channels, or enclosed body spaces) as yielding viscoelastic terrain—deep skin indentation under full-body weight, heavy dermal folds, shadowed crease depth, and warm humid subsurface light. Once inside a tight crevice or enclosed body/garment space, hold ONE slow stabilized camera vector, keep dim warm directional light entering ONLY from the single original opening behind the lens fading into dark closed depth, and convey giant presence strictly via muffled heartbeat/breathing, subtle rhythmic wall compression, and enclosed warm acoustics (zero off-screen giant eyes/looks/face)."
      );
    }

    return lines.join("\n");
  },
  example: (ctx) => {
    const text = `${ctx.sourcePrompt}\n${ctx.supplementalContext}`;
    const isScalePaired = extractH3ScaleIntent(ctx.sourcePrompt, ctx.supplementalContext).detected
      || scaleWordPattern.test(text);
    if (isScalePaired) {
      return "Example (scale-paired soft-tissue compression): Stabilized low wide-macro inside the warm shaded cleavage valley of a giant woman's bare chest: a scaled-down adult woman (7.5-head tall proportions) braces both palms against the yielding skin wall, flesh indenting softly beneath her weight as slow rhythmic giant breathing expands and compresses the contoured skin walls in dim warm bounce light, accompanied by deep muffled chest resonance and soft skin friction.";
    }
    return "Example (clean close-contact anatomy): Locked-off medium close-up in warm bedside lamp light: on frame-left the man in a dark shirt cups the jawline of the woman on frame-right, fingers distinct against warm fine-pored skin. Both heads tilt slightly in opposite directions for nose clearance as their eyelids lower and lips meet gently, shoulders rising with slow synchronized breath and soft fabric rustle.";
  }
};

export const intimateCraftSkills: readonly H3PromptSkill[] = [
  intimateContactCraftSkill
];
