import { extractH3MicroFpvIntent, extractH3ScaleIntent } from "../../../h3-scale-preservation.js";
import type { H3PromptSkill, H3PromptSkillContext } from "./types.js";

const scaleDifferencePattern = /(?:\b(?:scale\s+difference|size\s+difference|size\s+comparison|giantess|gts|macro[- /]micro|(?:palm|thumb|finger|hand|pocket|inch)[- ]?(?:sized|tall)|shrink(?:ing|s)?(?:\s+(?:down|a|the))?\s+(?:human|person|woman|man|girl|boy|him|her|me|myself)?|shrunk(?:en)?\s+(?:down|human|person|woman|man|girl|boy)|tiny\s+(?:man|woman|guy|girl|boy|human|person|adult)|miniature\s+(?:man|woman|human|person|adult)|towering\s+(?:woman|girl|man|giant|giantess|figure)|giant(?:ess)?\b[^.!?\n]{0,50}\b(?:tiny|shrunk|small|mini|little|palm|hand|foot|shoe|finger|face|eye|pov))\b|尺寸差|大小差|体[型形]差|女巨人|巨娘|巨大化|微缩人|掌心小人|手心小人|小人|拇指大小|指尖大小|巴掌大|等比例缩小|正在缩小|慢慢缩小|突然缩小|变小(?:的)?(?:真人|人类|人物|女子|男子|女孩|男孩|成人)|缩小(?:的)?(?:真人|人类|人物|女子|男子|女孩|男孩|成人)|巨大(?:的)?(?:角色|人物|人类|女子|男子|女孩|男孩|巨人|手掌|手指|脚掌|鞋子)|巨手|巨脚|巨足|巨鞋)/iu;

const bodyTraversalPattern = /(?:\b(?:climb(?:s|ing|ed)?|scale(?:s|d|ing)?|scrambl(?:e|es|ing)|crawl(?:s|ing)?|run(?:s|ning)?|sprint(?:s|ing)?|jog(?:s|ging)?|walk(?:s|ing)?|trek(?:s|king)?|step(?:s|ping)?|stand(?:s|ing)?|sit(?:s|ting)?|slide(?:s|ing)?|sliding|hold(?:s|ing)?|grip(?:s|ping)?|grab(?:s|bing)?|interact(?:s|ing|ion)?)\b[^.!?\n]{0,60}\b(?:body|skin|arm|forearm|wrist|hand|palm|finger|thumb|leg|shin|calf|ankle|knee|thigh|foot|feet|shoe|boot|sock|chest|torso|shoulder|collarbone|neck|collar|clothing|shirt|sweater|jeans|denim|trouser|sleeve|skirt|hair|head|face|cheek|nose|ear|tongue|mouth|lips?|teeth|palate)\b|(?:身体|皮肤|肌肤|手臂|胳膊|手腕|手掌|掌心|手指|手背|腿|小腿|脚踝|膝盖|大腿|脚|脚背|鞋|鞋面|鞋带|袜|衣服|裤子|裙子|衣领|衣袖|肩膀|肩头|锁骨|胸口|脖子|头发|头顶|脸|鼻尖|舌头?|舌面|口腔|嘴唇|身体上)[^。！？；;\n]{0,30}(?:攀爬|爬|跑|奔跑|走|行走|跨越|翻越|滑|踩|抓|握|拉|站|坐|互动|接触)|(?:攀爬|爬上|爬向|从脚爬到头|爬到头|奔跑|跑过|走过|滑下|踩在|抓着|拉着)[^。！？；;\n]{0,30}(?:身体|皮肤|肌肤|手臂|胳膊|手掌|掌心|手指|腿|小腿|脚|鞋|袜|衣服|裤子|裙子|肩膀|胸口|脖子|头发|头顶|舌头?|舌面|巨人|巨大))/iu;

const giantHandActionPattern = /(?:\b(?:pick(?:s|ing|ed)?\s+up|pinch(?:es|ing|ed)?|scoop(?:s|ing|ed)?|cradl(?:e|es|ing|ed)|lift(?:s|ing|ed)?|grab(?:s|bing|bed)?|grasp(?:s|ing|ed)?|set(?:s|ting)?\s+down|plac(?:e|es|ing|ed)|drop(?:s|ping|ped)?|pok(?:e|es|ing|ed)|nudg(?:e|es|ing|ed)|press(?:es|ing|ed)?|strok(?:e|es|ing|ed)|pet(?:s|ting|ted)?|reach(?:es|ing)?\s+(?:in|down|out)|cupped\s+hand)\b|捏起|捏住|抓起|拎起|托起|捧起|捧在手心|放在掌心|戳|拨弄|轻点|轻按|按住|抚摸|举起|放下|伸过来|伸进)/iu;


const giantFootPattern = /(?:\b(?:foot|feet|footstep(?:s)?|stomp(?:s|ing|ed)?|step(?:s|ping|ped)?\s+(?:over|down|forward|near|beside)|sole|heel|arch|toes?|barefoot|sock(?:s)?|stocking(?:s)?|tights|pantyhose|sandal(?:s)?|shoe(?:s)?|boot(?:s)?|sneaker(?:s)?|high\s+heel|insole|toe\s+box|ankle|shadow\s+looms?|looming\s+shadow|towering\s+(?:over|above))\b|巨脚|巨足|巨鞋|脚步|踩|踏|跨过|迈过|脚掌|脚底|脚心|足弓|脚跟|脚背|脚趾|赤脚|光脚|袜子|丝袜|裤袜|鞋底|鞋垫|鞋内|鞋尖|高跟鞋|运动鞋|靴子|脚下|脚边|鞋边|阴影笼罩|巨影|脚)/iu;

const footwearInteriorPattern = /(?:\b(?:sock(?:s)?|stocking(?:s)?|tights|pantyhose|nylon|shoe(?:s)?|boot(?:s)?|sneaker(?:s)?|sandal(?:s)?|high\s+heel|insole|toe\s+box|inside\s+(?:her|his|the|a)\s+(?:shoe|boot|sneaker|sock))\b|袜子|棉袜|丝袜|裤袜|鞋内|鞋里|鞋垫|鞋尖|靴子|高跟鞋|运动鞋|凉鞋)/iu;

const sockedFootwearPattern = /(?:\b(?:sock(?:s|ed)?|stocking(?:s|ed)?|tights|pantyhose|knee[- ]?highs?|thigh[- ]?highs?|ankle\s+socks?)\b|袜子?|棉袜|白袜|黑袜|短袜|长筒袜|过膝袜|丝袜|裤袜|连裤袜)/iu;

const sockRemovalOrBarefootPattern = /(?:\b(?:barefoot|bare\s+(?:foot|feet|sole|soles|toes?)|(?:take|taking|takes|pull|pulling|pulls|peel|peeling|peels|slip|slipping|slips|strip|stripping|remove|removing|removes)\s+(?:off\s+)?(?:her|his|their|the\s+)?(?:socks?|stockings?|tights|pantyhose)|(?:socks?|stockings?|tights|pantyhose)\s+(?:off|removed|pulled\s+off|peeled\s+off))\b|赤脚|光脚|裸足|(?:脱|脱下|脱掉|褪下|拉下|扯下)[^。！？；;\n]{0,8}(?:袜子?|丝袜|裤袜|棉袜))/iu;

const giantFaceBreathPattern = /(?:\b(?:lean(?:s|ing|ed)?\s+(?:in|down|close)|look(?:s|ing|ed)?\s+(?:down|up)|peer(?:s|ing|ed)?\s+(?:down|closely)|stare(?:s|d)?\s+down|giant(?:['’]?s)?\s+(?:girl['’]?s\s+)?(?:eye|eyes|eyebrow|face|cheek|nose|lips?|mouth|tongue|teeth)|exhal(?:e|es|ing)|blow(?:s|ing)?\s+(?:air|breath|gently)|warm\s+breath|whisper(?:s|ing)?|giantess\s+pov|tiny\s+pov|looking\s+straight\s+up)\b|凑近|俯视|低头看|低头凝视|仰视|抬头看|巨眼|巨脸|巨大的脸|巨大的眼睛|眉骨|眉毛|鼻梁|鼻尖|嘴唇|吹气|呼气|呼吸声|热气|气浪)/iu;

const clothingGapPattern = /(?:\b(?:waistband|elastic(?:\s+band)?|fabric\s+wall|skin\s+wall|squeez(?:e|es|ing)\s+(?:in|into|inside|under)|pull(?:s|ed|ing)?\s+back\s+(?:the\s+)?(?:elastic|waistband|collar|bra|underwear|panties|pocket|sock|fabric)|(?:climb(?:s|ing)?|crawl(?:s|ing)?|slip(?:s|ping)?|enter(?:s|ing)?|tuck(?:s|ing)?|hide|hiding|inside|into|under)\s+(?:(?:the|a|an|her|his|their)\s+)?(?:clothing|clothes|garment|shirt|blouse|sweater|hoodie|jacket|skirt|shorts|pants|trousers|jeans|leggings|dress|bra|underwear|panties|lingerie|briefs|boxers|pocket|collar|sleeve|cleavage|socks?|stockings?|tights|pantyhose))\b|腰带|裤腰|松紧带|钻进(?:衣服|衣物|上衣|内衣|内裤|文胸|胸罩|裤腰|口袋|袜子|丝袜|裤袜|裙底)|拉开(?:腰带|松紧|衣领|领口|内衣|内裤|文胸|袜口))/iu;

const wornGarmentAttachmentPattern = /(?:\b(?:underwear|panties|bra|lingerie|briefs|boxers|skirt|shorts|dress|bikini|swimsuit)\b|内衣|内裤|文胸|胸罩|裙子|短裤|裙底)/iu;

const garmentRemovalPattern = /(?:\b(?:(?:take|taking|takes|pull|pulling|pulls|slip|slipping|slips|strip|stripping|strips|remove|removing|removes)\s+(?:off\s+)?(?:her|his|their|the\s+)?(?:underwear|panties|bra|lingerie|skirt|clothes?|clothing)|(?:underwear|panties|bra|lingerie)\s+(?:off|removed|discarded|on\s+the\s+(?:floor|ground))|undress(?:es|ing)?)\b|脱下|脱掉|脱衣|褪下|(?:地上|地面)[^。！？；;\n]{0,10}(?:内衣|内裤|文胸))/iu;

const bilateralPressPattern = /(?:\b(?:sandwich(?:ed|ing)?|sole\s+to\s+sole|between\s+(?:her|his|their|the|two)\s+(?:feet|soles|hands|palms)|two\s+(?:feet|foot|soles|hands|palms)\b[^.!?\n]{0,35}\b(?:press|rub|wiggle|hold|trap|pin|squeeze|sandwich)|clap(?:ping|ped)?\s+(?:her|him|them)|pin(?:ned|ning)?\s+between)\b|双脚夹|脚底相对|脚掌相对|两脚夹|夹住|夹在(?:两脚|双脚|双手|掌心)之间|双手合拢|双掌合拢|palm[- ]to[- ]palm|sole-to-sole|夹扁)/iu;

const interdigitalCleftPattern = /(?:\b(?:between\s+(?:the\s+)?(?:gap\s+of\s+)?(?:[a-z'’-]+\s+){0,4}(?:big\s+toe|second\s+toe|toes?|fingers?|thumb)|big\s+toe\s+and\s+(?:the\s+)?second\s+toe|toe\s+(?:gap|cleft|crack|crevice)|finger\s+(?:gap|cleft|crevice)|squeez(?:e|es|ing)\s+between\s+[^.!?\n]{0,45}\b(?:toe|toes|finger|fingers))\b|脚趾缝|趾缝|指缝|大脚趾[^。！？；;\n]{0,12}二脚趾|两(?:根)?(?:脚趾|手指)之间|脚趾(?:间|之间)|手指(?:间|之间))/iu;

const explicitClimbPattern = /(?:\b(?:climb(?:s|ing|ed)?|scale(?:s|d|ing)?|scrambl(?:e|es|ing)|crawl(?:s|ing)?)\b|攀爬|爬上|爬向|往上爬|爬到|爬)/iu;

const tinyBodyContactVerbPattern = /(?:\b(?:hug(?:s|ging|ged)?|embrac(?:e|es|ing|ed)|clung|cling(?:s|ing)?|kiss(?:es|ing|ed)?|lick(?:s|ing|ed)?|nuzzl(?:e|es|ing)|rub(?:s|bing)?\s+(?:her|his)?\s*(?:face|cheek|body)|press(?:es|ing)?\s+(?:her|his)?\s*(?:face|cheek|body|lips?)\s+(?:against|onto))\b|抱住|抱着|拥抱|紧抱|贴着|蹭|亲吻|亲|吻|舔)/iu;

const giantTongueOrMouthPattern = /(?:\b(?:tongue|oral\s+cavity|inside\s+(?:her|his|the|a|giant)?\s*mouth|giant(?:ess)?(?:'s)?\s+(?:girl(?:'s)?\s+)?(?:mouth|lips|tongue)|(?:giant(?:ess)?|she)\s+(?:sticks?\s+out|extends?|opens?|licks?)\b[^.!?\n]{0,30}\b(?:tongue|mouth|tiny|shrunk|small))\b|巨嘴|张开嘴|伸出舌|吐舌|舌头?|舌面|口腔)/iu;

const tonguePattern = /\b(?:tongue|lick(?:s|ing|ed)?)\b|舌|舔/iu;
const oralInteriorPattern = /\b(?:inside|into|within|enter(?:s|ing|ed)?|exit(?:s|ing|ed)?|out of)\s+(?:(?:the|her|his|their|a|giant|open|woman's|giantess's)\s+){0,5}mouth\b|\b(?:oral cavity|palate|molar[s]?|chew(?:s|ing|ed)?|between (?:her |his |the )?teeth)\b|口腔|嘴(?:里|内|中)|口中|牙齿之间|臼齿|咀嚼|上颚/iu;
const footPairPattern = /\b(?:sole[- ]to[- ]sole|(?:both|two|between (?:her|his|the|their)) (?:feet|soles))\b|双脚|两脚|两只脚|脚底相对|脚掌相对/iu;
const handPairPattern = /\b(?:palm[- ]to[- ]palm|(?:both|two|between (?:her|his|the|their)) (?:hands|palms))\b|双手|两手|双掌|掌心之间/iu;
const footDescentPattern = /\b(?:stomp\w*|descend\w*|steps? (?:down|on|over)|lowers? (?:her|his|the) (?:[a-z-]+ ){0,3}(?:foot|heel|sole))\b|踩|踏|落脚|脚.{0,5}落下/iu;

const oralSwallowThroatPattern = /(?:\b(?:throat|gullet|esophagus|swallow(?:s|ing|ed)?|uvula|peristalsis|pharynx|vore)\b|喉咙|咽喉|食道|吞|吞咽|咽下|小舌|悬雍垂|蠕动)/iu;

const shrinkingTransformPattern = /(?:\b(?:shrink(?:s|ing)?\s+(?:down|smaller|in\s+real\s+time|gradually|suddenly)|grow(?:s|ing)?\s+(?:bigger|taller|giant|huge|enormous)|oversized\s+cloth(?:es|ing)|clothes?\s+(?:collaps|pool|slip|droop)|shrinking\s+process|growth\s+sequence)\b|正在缩小|慢慢缩小|逐渐缩小|突然缩小|变小过程|缩小过程|正在变大|慢慢变大|巨大化过程|衣服变大|衣服滑落|宽大衣物)/iu;

const millimeterScalePattern = /(?:\b(?:[1-9](?:\.\d+)?\s*mm|millimeter(?:s)?|sub[- ]?centimeter|ant[- ]?size(?:d)?|grain[- ]?of[- ]?sand|microscopic)\b|[1-9](?:\.\d+)?\s*毫米|几毫米|毫米级|蚂蚁大小|尘埃大小|微米)/iu;

const centimeterScalePattern = /(?:\b(?:\d+(?:\.\d+)?\s*(?:cm|centimeter(?:s)?|inch(?:es)?)|(?:finger|thumb|palm|hand|shoe|ankle)[- ]?(?:sized|tall|high))\b|\d+(?:\.\d+)?\s*(?:厘米|公分|英寸)|几厘米|拇指大小|指尖大小|巴掌大|掌心大小|手掌大)/iu;

const microFpvPattern = /(?:\b(?:ant[- ]?(?:view|eye|pov|perspective|scale|size)|ant['’]s[- ]?(?:view|eye|perspective|pov)|(?:insect|bug)[- ]?(?:view|eye|pov|perspective)|micro[- ]?(?:fpv|fov|first[- ]person))\b|蚂蚁(?:视角|视线|大小|尺寸)|虫眼(?:视角)?|微型\s*(?:FPV|FOV|第一人称)|微距第一人称)/iu;

const microThirdPersonLowAnglePattern = /(?:\b(?:third[- ]?person|over[- ]?the[- ]?shoulder|\bots\b|behind\s+(?:the\s+)?(?:tiny|shrunk(?:en)?|small|miniature)\s+(?:person|human|woman|man|character|climber)|low[- ]?angle|worm['’]?s[- ]?eye|ground[- ]?level|probe\s+lens|wide[- ]?angle\s+macro|bug[- ]?eye)\b|第三人称|过肩|背后跟拍|贴近(?:小人|微缩|缩小)|贴地(?:视角|低机位|跟拍)|极低(?:机位|角度)|低角度|低机位|仰拍|仰视|微观视角|微距广角|探针镜头)/iu;

const continuousPerspectiveTransitionPattern = /(?:\b(?:macro[- ]?to[- ]?wide|wide[- ]?to[- ]?macro|seamless\s+(?:zoom|transition|pull[- ]?back|push[- ]?in|dive)|continuous\s+(?:zoom|transition|pull[- ]?back|push[- ]?in|camera\s+(?:move|shift|transition)|perspective\s+(?:shift|transition))|pull(?:s|ing)?\s+back\s+to\s+reveal|zoom(?:s|ing)?\s+(?:in|out)\s+(?:from|to|into)|tilts?\s+(?:smoothly\s+)?(?:up|down)\s+(?:from|along|past)|perspective\s+(?:shift|transition))\b|视角转换|视角切换|连续(?:转换|切换|推近|拉远|上摇|下摇|俯仰)|一镜到底[^。！？；;\n]{0,20}(?:推|拉|摇|切|转|钻|俯|仰)|从(?:宏观|全景|远景|正常视角|高处|桌面|脚底)[^。！？；;\n]{0,18}(?:推入|推进|切入|滑入|俯冲|拉远|拉升|摇到|过渡到)[^。！？；;\n]{0,18}(?:微观|微距|特写|小人|全景|远景|头顶|脸)|从(?:微观|微距|小人|脚边|掌心)[^。！？；;\n]{0,18}(?:拉远|拉出|推升|上摇|过渡到)[^。！？；;\n]{0,18}(?:宏观|全景|房间|全身|巨人|脸))/iu;

function hasScaleIntent(ctx: H3PromptSkillContext): boolean {
  const text = `${ctx.sourcePrompt}\n${ctx.supplementalContext}`;
  return extractH3ScaleIntent(ctx.sourcePrompt, ctx.supplementalContext).detected
    || scaleDifferencePattern.test(text);
}

/**
 * Consolidated scale-difference, world-physics & giant/body-interaction skill.
 * Injects ONLY the matching scale tier, reference seam-healing, and interaction sub-rules
 * plus at most ONE best-matching example to stay crisp and avoid duplicated rules.
 */
export const scaleWorldCraftSkill: H3PromptSkill = {
  id: "scale-world-craft",
  title: "Scale Difference, World Physics & Giant Interaction",
  catalogHint: "shrunk/tiny human, giant/giantess, dramatic size difference, or scale-locked interaction visible in the reference image or brief",
  priority: 100,
  sharedWithLongVideo: true,
  matches: (ctx) => hasScaleIntent(ctx),
  guidance: (ctx) => {
    const text = `${ctx.sourcePrompt}\n${ctx.supplementalContext}`;
    const intent = extractH3ScaleIntent(ctx.sourcePrompt, ctx.supplementalContext);
    const hasMillimeters = millimeterScalePattern.test(text);
    const hasCentimeters = centimeterScalePattern.test(text);
    const scaleTierLine = hasMillimeters && hasCentimeters
      ? "- Mixed scales: bind each measurement to its own subject or object. Compare them against the same visible landmark and preserve any explicit size transition."
      : hasMillimeters
      ? "- Millimeter-scale world (~1–5mm): carpet loops act like cables, cotton weave like coarse rope, skin pores/ridges like rolling hills, water droplets like boulders, dust like drifting snowballs, gentle drafts like stiff wind."
      : hasCentimeters
        ? "- Centimeter-scale world (never mix 1mm and 10cm): ~1–4cm = shoelaces as climbing ropes, sneaker rims as two-story walls; ~8–15cm = mug as silo, keys as stepping tiles; ~20–40cm = floorboards as flagstones."
        : "- Scale-tier world calibration (1mm vs 2cm vs 10cm are distinct): match texture scale, droplet/dust physics, wind sensitivity, and landmarks strictly to the visual scale in the reference or brief.";

    const lines = [
      "- Two-person identity isolation & Inverse Scale Framing: apply scale adjectives strictly to GIANT surfaces ('colossal', 'towering') and NEVER 'tiny girl' or 'figure' (nor 'girl', 'little', 'small', 'doll', 'toy', 'miniature' on her)—call her 'the scaled-down adult woman' / 'the scaled-down adult' with established identity, keeping wardrobes disjoint and never inventing unrequested numeric heights.",
      "- Front-loaded 7.5-head adult anatomy lock (anti-child / anti-toy / anti-figurine across push-ins): anchor concrete flesh-and-blood adult anatomy from opening AND reinforce on close push-ins—living young adult woman in her twenties, mature defined jawline and adult facial bone structure, narrow waist, adult shoulders/collarbone, long slender limbs, balanced 7.5-head tall adult proportions, natural blinking/breathing, organic living skin filmed in wide-angle close-focus macro optics with deep readable focus (zero tilt-shift miniature blur, zero toy/doll/plastic/figurine/child cues).",
      ...(ctx.hasReferenceMedia && (ctx.mode === "I2VA" || ctx.mode === "FL2VA" || ctx.inspectAll) ? [
        "- Reference localization, grounded Frame-0 contact & anti-cloning (viewer-safe left/right): preserve the real placement and support beside the named landmark in `<Picture 1>`. Give each person one distinct handle, track the same visible limb, and anchor paired limbs by viewer side ('on screen-right' / 'screen-left') unless anatomical side is verified from facing direction.",
      ] : []),
      scaleTierLine,
      "- Every-beat tight ratio against high-contrast landmarks (anti-1cm→10cm scale inflation): on EVERY beat and push-in, keep ONE immediately adjacent giant feature co-framed right beside her and anchor her fixed visual height ratio (e.g. shorter than one adjacent toe, nail plate, heel pad, knuckle crease, or knit ridge) while foreground surface detail and her body enlarge TOGETHER in screen pixels. Preserve exact chronological beat order.",
      "- Gravity, solid contact & co-scaling anchor: grounded footsteps and palm contact, crisp dark contact shadows, and ONE distinct solid giant landmark co-framed during every push-in.",
      "- Giant cropped-body skeletal integrity & solid-opacity lock: Bind EVERY giant body part and worn garment to its original owner and full skeletal chain (`two distinct legs → two five-toed feet`, keeping distant faces soft and separated from foreground extremities). Keep every foreground giant limb SOLID, OPAQUE, and CRISP-EDGED continuously across camera motion. Preserve each person's actual posture and distance with natural living micro-reactions.",
      "- Psychoacoustic scale sound: crisp dry high-mid tiny footsteps/rustles vs colossal giant sub-bass thuds, low-pass whooshes, fabric friction, and distant room-reverb acoustics (voice ONLY when dialogue is requested; warm breath ONLY inches from her face)."
    ];

    if (ctx.inspectAll || giantHandActionPattern.test(text)) {
      lines.push(
        "- Giant hand pickup, pinch, palm scoop & finger nudge: preserve the hand's exact `<Picture 1>` angle and wrist attachment; move ONLY the requested hand/fingers smoothly into contact and weight transfer without flipping palm/back orientation or moving unrequested body parts."
      );
    }
    const isSockedWithoutRemoval = sockedFootwearPattern.test(text) && !sockRemovalOrBarefootPattern.test(text);
    if (ctx.inspectAll || giantFootPattern.test(text)) {
      lines.push(
        isSockedWithoutRemoval && !ctx.inspectAll
          ? "- Giant foot, sole weight-bearing physics & lower-body stability (socked/stockinged anti-erasure lock): preserve `<Picture 1>`'s base posture and actual foot angle (flat, sideways, diagonal, upturned, crossed, or opposing—never invent unrequested posture resets like sitting up, extending legs, flattening opposing feet, or flipping an upturned sole) with natural living breathing and gentle toe micro-motion, naming ONLY visible socked surfaces. Keep the exact sock/stocking fabric intact across every beat ('socked foot', 'ribbed cotton sock', 'fabric toe-cap', 'stitched toe seam') with zero bare-foot tokens ('bare foot', 'dermal ridges', 'toenails', 'bare toes')."
          : "- Giant foot, sole weight-bearing physics & lower-body stability: check bare vs socked/stockinged vs shod on the actual foot in `<Picture 1>` and preserve her base posture and real foot angle (flat, sideways, diagonal, upturned, crossed, or opposing—never invent unrequested posture resets like sitting up, extending legs, flattening opposing feet, or flipping an upturned sole) while keeping her naturally alive with organic breathing, subtle weight shifts, gentle toe flexing/curling, or requested foot motion smoothly from Frame 0's pose. Name ONLY surfaces facing the lens or contacted. Preserve worn fabric until explicitly removed. Ignore footwear merely held or nearby."
      );
    }
    if (ctx.inspectAll || footwearInteriorPattern.test(text)) {
      lines.push(
        "- Sock tension & enclosed shoe-interior physics: on socks, ribbed knit/sheer nylon stretches taut over flexing toes/arch with heel creases (zero toe clipping). Inside a shoe/boot, ground insole as floor, stitched lining as curved walls, and the ankle collar as the sole directional light opening spilling into a dark closed toe-box with muffled leather/fabric acoustics."
      );
    }
    if (ctx.inspectAll || (bilateralPressPattern.test(text) && handPairPattern.test(text))) {
      lines.push("- Paired hands: trace each hand from its own wrist/forearm along its continuous 3D approach trajectory, keeping both palms and fingers distinct with realistic surface compression at contact and clear final separation or hold.");
    }
    if (ctx.inspectAll || (bilateralPressPattern.test(text) && footPairPattern.test(text))) {
      lines.push(
        "- Bilateral sole-to-sole contact: identify the giant foot on screen-left and its counterpart only when visible, tracing both legs and ankles from their real `<Picture 1>` posture along continuous opposing 3D trajectories while keeping curved outer edges, arches, heels, and toe profiles distinct without fusing."
      );
    }
    if (ctx.inspectAll || (interdigitalCleftPattern.test(text) && /toes?|脚趾|趾缝/iu.test(text))) {
      lines.push(
        "- Single-limb interdigital cleft ('between big toe and second toe', chirality-safe): pick ONE single foot by viewer side ('ONLY the giant foot on screen-left' or 'screen-right', keeping the other foot apart); read that foot's real big-toe side directly from its 3D orientation in `<Picture 1>` (e.g. facing camera upright, big toe is on the INNER edge toward center frame; if inverted, sideways, or crossed, follow the actual visible big toe) and flank her between those two adjacent toes with five natural toes intact."
      );
    }
    if (ctx.inspectAll || (wornGarmentAttachmentPattern.test(text) && !garmentRemovalPattern.test(text))) {
      lines.push(
        "- Worn garment body-attachment lock: keep visible worn garments (underwear, panties, bra, skirt, shorts) anchored snug to the exact body region they cover in `<Picture 1>`, moving and creasing only with that body—never detach or spawn a loose copy on the floor unless explicit removal is requested."
      );
    }
    if (ctx.inspectAll || clothingGapPattern.test(text)) {
      lines.push(
        "- Tight clothing, waistband & pocket entry (3D held-open V-gap / real opening geometry): never clip or phase through closed fabric. Read the ACTUAL opening from `<Picture 1>` and the brief—when a tight elastic waistband/collar/bra/sock rim is pulled open, giant fingers pull the rim clearly outward away from skin into a visible shaded V-gap while she moves cleanly over the boundary (climbing OVER the top elastic rim between woven fabric wall and warm skin wall); when entering an already loose hem, sleeve, or pocket opening, trace her real 3D path through that existing opening without inventing unrequested giant hands. Inside, keep single-opening directional light fading to a dark closed bottom (zero off-screen giant eyes/looks)."
      );
    }
    if (ctx.inspectAll || bodyTraversalPattern.test(text)) {
      lines.push(
        "- Giant-body climbing/walking & shifting biological surface physics: honor the brief's exact movement verb—when climbing/crawling is requested, show concrete hand-and-foot climbing gripping skin creases, seams, or knit ridges against gravity (never weaken 'climb' into walking); when walking/running/standing/sitting/sliding is requested, show grounded contact in that exact gait—never float, translate 'camera fly' into 'the camera glides smoothly', and keep tight dark contact shadows beneath contacting palms and soles."
      );
    }
    if (ctx.inspectAll || tinyBodyContactVerbPattern.test(text)) {
      lines.push(
        "- Tiny-on-giant direct contact (hug/kiss/lick/lean): keep the scaled-down adult as the SOLE actor and explicitly name the colossal target part in the same clause (e.g. 'the scaled-down adult wraps both arms around the colossal big toe', 'leans forward to press her lips/tongue directly onto the colossal toe skin')—never drop the target limb (which causes self-hugging) and NEVER summon or mention the giant's mouth or giant tongue unless explicitly requested."
      );
    }
    if (ctx.inspectAll || giantFaceBreathPattern.test(text)) {
      lines.push(
        "- Local-horizon macro framing on giant face/body (anti-face-deformation): describe only the visible patch in close focus. At a distance preserve actual posture, keep the face soft and let gaze follow the target without bringing the face toward the lens."
      );
    }
    const isTinyOnlyLick = !ctx.inspectAll && /\blick(?:s|ing|ed)?\b|舔/iu.test(text) && !giantTongueOrMouthPattern.test(text);
    if (ctx.inspectAll || (tonguePattern.test(text) && !isTinyOnlyLick)) {
      lines.push("- Oral & tongue anatomy lock (anti-phantom-mouth & anti-monster-tongue): keep the moving tongue anatomically continuous, naturally human-proportioned and short, thickly rooted inside the same person's mouth—never detached, impossibly elastic, or sprouting from external surfaces. Trace its natural oral/contact trajectory only after establishing real spatial reach.");
    }
    if (ctx.inspectAll || oralInteriorPattern.test(text)) {
      lines.push(
        "- Oral interior teeth & chewing spatial layering, wet mucosal lighting & anti-hallucination: preserve viewpoint and depth. At the entrance keep teeth around the perimeter. Only if the mouth closes, narrow frontal daylight smoothly into dim warm translucent glow. Deeper inside show only locally visible surfaces."
      );
    }
    if (ctx.inspectAll || oralSwallowThroatPattern.test(text)) {
      lines.push(
        "- Throat entry & swallowing mechanics (3 stages): (1) tongue arches upward like a slick ramp toward the dark closed throat past the uvula; (2) wet pink walls contract in ONE slow smooth peristaltic wave (viewport-only, no teeth/lips/eyes); (3) ONE clean camera vector in dim warm SSS light + deep hollow gulp audio."
      );
    }
    if (ctx.inspectAll || shrinkingTransformPattern.test(text)) {
      lines.push(
        "- Dynamic shrinking/growing transformation: keep room/furniture/floor grain 100% rigid and unchanged while ONLY the subject scales smoothly; state clothing response explicitly (pooling oversized folds or scaling together)."
      );
    }
    if (intent.morphologyChangeRequested) {
      lines.push("- Preserve requested proportion/stylized change while locking relative world scale to visible anchors.");
    }
    return lines.join("\n");
  },
  example: (ctx) => {
    const text = `${ctx.sourcePrompt}\n${ctx.supplementalContext}`;
    if (oralInteriorPattern.test(text) && /balanc\w*[^.!?]{0,45}tongue|舌(?:面|头)上保持平衡/iu.test(text)) {
      return "Example (oral interior + wet lighting + tongue balance): Unbroken low wide-angle close-focus macro inside a parted giant mouth: a living proportioned adult woman (7.5-head tall) balances across the central wet pink tongue ridge, knees bent on glossy papillae as thin saliva strands catch frontal daylight. Towering teeth stay along the outer perimeter rim while the wet palate curves into shadowed throat depth; as lips close, daylight narrows into warm translucent glow with hollow breathing.";
    }
    if (bodyTraversalPattern.test(text)) {
      return explicitClimbPattern.test(text)
        ? "Example (body climb + tactile contact): Smooth wide-angle close-focus macro track following a living proportioned adult woman (7.5-head tall, mature jawline, natural skin) climbing the giant woman's solid opaque contour—her full height shorter than a single adjacent skin crease or stitched seam, fingers gripping surface ridges, soles pressing yielding texture with tight dark contact shadows as the giant breathes naturally."
        : "Example (body traversal + grounded contact): Smooth wide-angle close-focus macro track following a living proportioned adult woman (7.5-head tall, mature features) moving steadily across the giant woman's solid opaque contour—her height anchored below a single adjacent crease or seam with tight dark contact shadows under each step as foreground texture and her body enlarge together.";
    }
    if (giantHandActionPattern.test(text)) {
      return "Example (giant palm scoop): Low wide-angle close-focus macro on sunlit oak grain beside a living proportioned adult woman (7.5-head tall). A solid opaque giant open palm glides steadily beside her, dermal ridges looming like terrain; she steps onto the warm palm with crisp dark contact shadows and braces against lifelines as giant fingers curl gently and lift.";
    }
    if (giantFootPattern.test(text) && footDescentPattern.test(text)) {
      if (sockedFootwearPattern.test(text) && !sockRemovalOrBarefootPattern.test(text)) {
        return "Example (socked giant foot descent): Unbroken ground-level wide-angle close-focus macro under a descending solid opaque giant white-socked foot—two distinct legs, intact ribbed cotton knit, grounded posture. The socked sole presses down with compressed knit creases, stray cotton fibers, and a sub-bass thud beside a living proportioned adult woman (7.5-head tall) with crisp contact shadows as giant toes flex gently inside the taut fabric.";
      }
      return "Example (giant foot descent): Unbroken ground-level wide-angle close-focus macro under a descending solid opaque giant bare foot—two distinct legs, five natural toes, grounded posture. The ball and arch press down with soft-pad flattening, dermal ridges, and a sub-bass thud beside a living proportioned adult woman (7.5-head tall) with crisp contact shadows as giant toes curl softly.";
    }
    return "Example (scale anchor + co-scaling): Unbroken low wide-angle close-focus macro beside a solid opaque colossal sneaker sole on screen-right: a living proportioned adult woman (7.5-head tall, mature adult features) stays strictly shorter than the rubber rim height, planting feet with dark contact shadows as the camera glides smoothly closer keeping her and the sole rim co-framed so both enlarge together.";
  }
};

/**
 * Universal micro-perspective, ant-view translation, tiny third-person low-angle &
 * continuous Wide <-> Micro one-take perspective transition skill.
 */
export const microCameraTransitionsSkill: H3PromptSkill = {
  id: "micro-camera-transitions",
  title: "Micro-World Camera, Tiny Third-Person Low-Angle & Continuous Perspective Transitions",
  catalogHint: "micro-scale/ant-view perspective, tiny low-angle third-person over-the-shoulder follow, or continuous wide-to-macro / macro-to-wide perspective shift",
  priority: 92,
  sharedWithLongVideo: true,
  matches: (ctx) => {
    const text = `${ctx.sourcePrompt}\n${ctx.supplementalContext}`;
    const fpv = extractH3MicroFpvIntent(ctx.sourcePrompt, ctx.supplementalContext);
    const hasFpv = !fpv.literalAnimalSubject && (fpv.detected || microFpvPattern.test(text));
    const hasTransition = continuousPerspectiveTransitionPattern.test(text);
    const hasMicroThirdPerson = microThirdPersonLowAnglePattern.test(text);
    const explicitProbe = /(?:\b(?:probe\s+lens|wide[- ]?angle\s+macro)\b|微观视角|微距广角|探针镜头)/iu.test(text);
    return hasFpv || hasTransition || explicitProbe || (hasScaleIntent(ctx) && hasMicroThirdPerson);
  },
  guidance: (ctx) => {
    const text = `${ctx.sourcePrompt}\n${ctx.supplementalContext}`;
    const fpv = extractH3MicroFpvIntent(ctx.sourcePrompt, ctx.supplementalContext);
    const hasFpv = !fpv.literalAnimalSubject && (fpv.detected || microFpvPattern.test(text));
    const hasTransition = continuousPerspectiveTransitionPattern.test(text);
    const lines: string[] = [];

    if (hasFpv) {
      lines.push(
        "- Translate micro-view shorthand ('ant view', 'ant-size', 'insect-eye', 'micro-FPV', 'micro-FOV', '虫眼视角') into an invisible ultra-low-clearance wide-angle lens skimming millimeters above the real support surface along one continuous passable route—NEVER write the literal words 'ant', 'insect', 'bug', 'drone', or 'micro-FPV' into the final H3 prompt unless that animal or device belongs on screen."
      );
    }
    if (microThirdPersonLowAnglePattern.test(text) || hasScaleIntent(ctx)) {
      lines.push(
        "- True surface-eye-level low angle & smooth push-in (immediate 0.00s motion): open at `<Picture 1>`'s real framing and start subject motion AND ONE smooth, low-to-moderate velocity camera glide immediately at 0.00s (translate 'camera fly' into 'the camera glides smoothly forward and downward'). If `<Picture 1>` starts wider while the brief appends 'ultra-low-angle wide-macro probe lens', treat that lens framing strictly as the DESTINATION reached along ONE unbroken descending glide—keeping her grounded beside one co-framed solid opaque giant landmark."
      );
    }
    if (hasTransition) {
      lines.push(
        "- Continuous unbroken perspective transitions (Wide ↔ Micro / Ground ↔ Giant without cuts or scale drift): use ONE clean continuous camera vector (smooth descending dive-in, seamless pullback reveal, or unbroken upward tilt—never stack conflicting orbit + pan + zoom). Bridge scale leaps through concrete intermediate spatial landmarks along the single path (e.g., wide room → gliding down past a desk edge → skimming wood grain → settling behind the tiny subject's shoulder; or tilting steadily up shoe sole → calf → torso → face), shifting optical depth-of-field and audio perspective smoothly together (room ambience ↔ intimate dry micro-foley)."
      );
    }
    if (!lines.length) {
      lines.push(
        "- Tiny third-person low-angle follow & probe-lens depth: ride the invisible camera millimeters/centimeters off the surface right behind and slightly beside the tiny subject's shoulder or back, keeping their foreground silhouette sharp while a wide-angle close-focus lens looks steeply up past them with deep environmental context.",
        "- Continuous unbroken perspective transitions (Wide ↔ Micro without cuts): use ONE clean continuous camera vector bridged by concrete intermediate spatial landmarks along the single path, shifting depth-of-field and audio perspective smoothly together."
      );
    }
    return lines.join("\n");
  },
  example: (ctx) => {
    const text = `${ctx.sourcePrompt}\n${ctx.supplementalContext}`;
    if (continuousPerspectiveTransitionPattern.test(text)) {
      return "Example (continuous Wide → tiny third-person glide): In one continuous unbroken take, the camera starts at normal room height overlooking sunlit floorboards beside a sneaker, then swoops smoothly downward along a single steady track past the towering rubber sole until the lens skims millimeters above the oak grain right behind a tiny adult man's shoulder. Locked in grounded third-person low-angle wide-macro depth, his sharp silhouette and the colossal sneaker laces ahead remain spatially legible as audio shifts smoothly from quiet room ambience into crisp close sneaker taps under the deep low-frequency hum of the giant figure above.";
    }
    return "Example (micro-level wide glide): Invisible ultra-low-angle wide-macro camera skimming millimeters above textured wooden floorboards at fingertip height, gliding smoothly forward between towering table legs and the massive rubber edge of a sneaker while oversized dust motes drift through a low shaft of window light.";
  }
};

export const scaleCraftSkills: readonly H3PromptSkill[] = [
  scaleWorldCraftSkill,
  microCameraTransitionsSkill
];
