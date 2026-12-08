import type { H3PromptSkill } from "./types.js";

const stylizedOverridePattern = /(?:\b(?:anime|cel[- ]shaded|cartoon|2d\s+animation|3d\s+animation|pixar|claymation|stop[- ]motion|oil\s+painting|watercolor|ink\s+wash|sketch|comic|manga|chibi|pixel\s+art|low[- ]poly|cgi|unreal\s+engine|stylized)\b|动漫|动画|二次元|卡通|水彩|油画|素描|水墨|漫画|Q版|像素风|黏土|定格动画|风格化)/iu;

const realismCuePattern = /(?:\b(?:photorealistic|photo[- ]?real|live[- ]action|real(?:istic)?\s+(?:person|human|footage|skin|video|film|camera)|natural\s+skin|real[- ]world|documentary|cinematic\s+realism|no\s+plastic|unretouched|skin\s+pores|peach\s+fuzz|vellus\s+hair|subsurface\s+scattering|lip\s+lines|iris\s+fibers|corneal\s+catchlights|fabric\s+weave|textile\s+weave|micro[- ]?topography|surface\s+realism|35mm|85mm|100mm\s+macro)\b|写实|真实(?:感|画质|渲染|拍摄|皮肤|的人)?|真人(?:实拍)?|去塑料感|实拍|电影质感|自然皮肤|毛孔|绒毛|次表面散射|唇纹|水润|虹膜|泪膜|布料纹理|织物纹理|经纬纹理|微距画质|微距材质|35mm|85mm|100mm)/iu;

const macroSkinCuePattern = /(?:\b(?:skin|pores?|peach\s+fuzz|vellus|subsurface|face|cheek|jawline|portrait|close[- ]?up|macro|thigh|belly|hand|palm|finger|foot|sole|tiny|giant(?:ess)?|body)\b|皮肤|肌肤|毛孔|绒毛|次表面|脸|脸颊|特写|近景|微距|大腿|腹部|手掌|手指|脚|小人|巨人)/iu;

// Split lip vs eye macro cues so oral/tongue/throat interior scenes NEVER inject eyeball/iris/waterline tokens!
const macroLipsCuePattern = /(?:\blips?\b|嘴唇|唇纹)/iu;
const macroEyesCuePattern = /(?:\b(?:eye(?:s|lash|lid)?|iris|pupil|tear\s+film|waterline)\b|眼|瞳孔|虹膜|睫毛|泪膜)/iu;
const oralInteriorSuppressionPattern = /(?:\b(?:throat|gullet|esophagus|oral\s+cavity|inside\s+(?:the\s+|her\s+|his\s+)?mouth|tongue)\b|口腔|喉咙|咽喉|食道|舌头?|舌面)/iu;

const tactileFabricCuePattern = /(?:\b(?:fabric|textile|cloth(?:ing|es)?|weave|denim|jeans|cotton|linen|wool|knit|sweater|shirt|skirt|dress|coat|jacket|sock|shoe|pocket|waistband|seam|fiber|thread)\b|布料|织物|衣料|衣服|牛仔|棉|麻|毛衣|针织|裙|外套|袜|鞋|口袋|裤腰|缝线|纤维|毛羽)/iu;

const opticalLensCuePattern = /(?:\b(?:35mm|50mm|85mm|100mm|105mm|macro\s+lens|prime\s+lens|probe\s+lens|bokeh|shallow\s+depth|anamorphic|35mm\s+film|smartphone\s+1x|documentary)\b|35mm|50mm|85mm|100mm|微距镜头|定焦|探针镜头|散景|浅景深|纪实)/iu;

export const stylizedAnimationCraftSkill: H3PromptSkill = {
  id: "stylized-animation-craft",
  title: "Stylized Medium & Animation Consistency Lock",
  catalogHint: "2D anime, cel-shaded illustration, cartoon, watercolor, oil painting, claymation, or non-photorealistic stylized art visible in the reference",
  priority: 80,
  sharedWithLongVideo: true,
  matches: (ctx) => {
    const text = `${ctx.sourcePrompt}\n${ctx.supplementalContext}`;
    return stylizedOverridePattern.test(text) || ctx.preset === "narrative-animation";
  },
  guidance: () => [
    "- Medium lock (prevents drifting into greasy 3D photoreal skin): explicitly sustain the requested medium's surface grammar across every frame—e.g. crisp uniform 2D cel-shaded linework with clean flat shadow planes, tactile handcrafted stop-motion clay with subtle thumbprint texture, or flowing ink-wash brushwork on textured paper.",
    "- Expressive animation timing: use readable silhouettes, clear anticipation before major moves, crisp smear/follow-through on hair and garments, and clean uniform linework and flat or painterly shading across every frame."
  ].join("\n")
};

/**
 * Community- & DP-grounded MiniMax H3 photorealistic & focal-plane-gated macro surface craft skill.
 * Injects ONLY the matching physical micro-phenomena and strictly gates micro-detail to what is
 * physically close to the lens—never hallucinating lip lines, pores, or iris detail on distant faces.
 */
export const visualRealismSkill: H3PromptSkill = {
  id: "visual-realism",
  title: "Live-Action Visual Craft",
  priority: 55,
  sharedWithLongVideo: false,
  matches: (ctx) => {
    const text = `${ctx.sourcePrompt}\n${ctx.supplementalContext}`;
    if (stylizedOverridePattern.test(text) || ctx.preset === "narrative-animation") return false;
    if (/(?:\bnot\s+photorealistic\b|不要写实|非写实)/iu.test(text)) return false;
    return realismCuePattern.test(text) || (ctx.preset === "detailed-cinematic" && ctx.hasReferenceMedia);
  },
  guidance: (ctx) => {
    const text = `${ctx.sourcePrompt}\n${ctx.supplementalContext}`;
    const lines: string[] = [
      "- Camera-distance & focal-plane gating (WRONG → RIGHT): WRONG: lens is at a foot/sole/sock/floor/thigh/hand while the giant's face sits far away in upper background -> putting 'peach fuzz', 'cheek subsurface scattering', 'skin pores', 'bright eyes', 'lip lines', 'iris detail', or 'warm breath' on that distant face (forces H3 to fold the giant's head down next to her foot!). | RIGHT: route ALL macro micro-texture strictly onto the huge foreground surfaces inches from the lens (floor grain, shoe leather, sock knit, close giant limb/skin); keep any distant upper-frame face brief, soft-focus, and expression/gaze only with zero close-up facial micro-detail."
    ];
    lines.push(
      "- Real light & anti-flicker exposure: replace slogans ('8K, masterpiece, flawless skin') or vague 'dramatic shifting light' with a steady physical light source (window daylight, fixed lamp), consistent exposure, gradual specular roll-off, bounce fill, and grounded contact shadows."
    );

    if (ctx.inspectAll || macroSkinCuePattern.test(text)) {
      lines.push(
        "- Unretouched skin micro-topography & subsurface scattering (ONLY on full-scale or close-up EXPOSED GIANT skin inches from the lens—NEVER on a scaled-down tiny subject's miniature limbs, and NEVER on a sock/stocking-covered foot): match ONLY truly exposed close skin (creases/ridges on bare soles/palms, fine pores on exposed close limbs); if the foot/leg wears socks or stockings in `<Picture 1>`, route macro texture strictly to the intact knit/nylon weave so H3 never melts the garment into bare skin."
      );
    }
    if (ctx.inspectAll || macroLipsCuePattern.test(text) || (macroEyesCuePattern.test(text) && !oralInteriorSuppressionPattern.test(text))) {
      const wantLips = ctx.inspectAll || macroLipsCuePattern.test(text);
      const wantEyes = ctx.inspectAll || (macroEyesCuePattern.test(text) && !oralInteriorSuppressionPattern.test(text));
      const detailParts = [
        wantLips ? "for close-up lips: fine vertical lip lines, organic pinkish-red undertones, subtle lower-lip moist sheen" : "",
        wantEyes ? "for close-up eyes: multi-toned iris detail, moist lower-eyelid waterline, thin tear film, individual eyelashes, scene-matched catchlights" : ""
      ].filter(Boolean).join("; ");
      lines.push(
        `- Close-up lips, moisture & eye realism (ONLY inches from a visible face—NEVER on a distant face or inside cavities): ${detailParts}. Keep extreme close-up facial movement subtle so surface detail stays crisp.`
      );
    }
    if (ctx.inspectAll || tactileFabricCuePattern.test(text)) {
      lines.push(
        "- Tactile fabric weave & physical materiality (ONLY on visible in-focus garments/surfaces): render close fabric as real woven threads—interlocking cotton/denim/linen/knit weave, stray micro-fibers catching edge light, stitched seams, realistic cloth weight, joint creases, and clean physical separation from skin during limb motion."
      );
    }
    if (ctx.inspectAll || opticalLensCuePattern.test(text)) {
      lines.push(
        "- Optical lens discipline (never override scale depth with forced shallow 100mm blur): match lens choice to what must stay sharp—35mm for environmental context, 85mm for single-subject portrait separation, 100mm macro ONLY for tight single-plane close-ups, and wide-angle close-focus macro when a tiny foreground subject needs deep readable background context behind them."
      );
    }
    return lines.join("\n");
  }
};

export const styleCraftSkills: readonly H3PromptSkill[] = [
  stylizedAnimationCraftSkill,
  visualRealismSkill
];
