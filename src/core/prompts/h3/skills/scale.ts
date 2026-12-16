import { extractH3MicroFpvIntent, extractH3ScaleIntent } from "../../../h3-scale-preservation.js";
import type { H3PromptSkill, H3PromptSkillContext } from "./types.js";

const scaleDifferencePattern = /(?:\b(?:scale\s+difference|size\s+difference|size\s+comparison|giantess|gts|macro[- /]micro|(?:palm|thumb|finger|hand|pocket|inch)[- ]?(?:sized|tall)|shrink(?:ing|s)?(?:\s+(?:down|a|the))?\s+(?:human|person|woman|man|girl|boy|him|her|me|myself)?|shrunk(?:en)?\s+(?:down|human|person|woman|man|girl|boy)|tiny\s+(?:man|woman|guy|girl|boy|human|person|adult)|miniature\s+(?:man|woman|human|person|adult)|towering\s+(?:woman|girl|man|giant|giantess|figure)|giant(?:ess)?\b[^.!?\n]{0,50}\b(?:tiny|shrunk|small|mini|little|palm|hand|foot|shoe|finger|face|eye|pov))\b|尺寸差|大小差|体[型形]差|身高差|女巨人|巨娘|巨大化|微缩人|掌心小人|手心小人|小人|拇指大小|指尖大小|巴掌大|等比例缩小|正在缩小|慢慢缩小|突然缩小|变小(?:的)?(?:真人|人类|人物|女子|男子|女孩|男孩|成人)|缩小(?:的)?(?:真人|人类|人物|女子|男子|女孩|男孩|成人)|巨大(?:的)?(?:角色|人物|人类|女子|男子|女孩|男孩|巨人|手掌|手指|脚掌|鞋子)|巨手|巨脚|巨足|巨鞋)/iu;

const bodyTraversalPattern = /(?:\b(?:climb(?:s|ing|ed)?|scale(?:s|d|ing)?|scrambl(?:e|es|ing)|crawl(?:s|ing)?|run(?:s|ning)?|sprint(?:s|ing)?|jog(?:s|ging)?|walk(?:s|ing)?|trek(?:s|king)?|step(?:s|ping)?|stand(?:s|ing)?|sit(?:s|ting)?|slide(?:s|ing)?|sliding|hold(?:s|ing)?|grip(?:s|ping)?|grab(?:s|bing)?|interact(?:s|ing|ion)?)\b[^.!?\n]{0,60}\b(?:body|skin|arm|forearm|wrist|hand|palm|finger|thumb|leg|shin|calf|ankle|knee|thigh|foot|feet|shoe|boot|sock|chest|torso|shoulder|collarbone|neck|collar|clothing|shirt|sweater|jeans|denim|trouser|sleeve|skirt|hair|head|face|cheek|nose|ear|tongue|mouth|lips?|teeth|palate)\b|(?:身体|皮肤|肌肤|手臂|胳膊|手腕|手掌|掌心|手指|手背|腿|小腿|脚踝|膝盖|大腿|脚|脚背|鞋|鞋面|鞋带|袜|衣服|裤子|裙子|衣领|衣袖|肩膀|肩头|锁骨|胸口|脖子|头发|头顶|脸|鼻尖|舌头?|舌面|口腔|嘴唇|身体上)[^。！？；;\n]{0,30}(?:攀爬|爬|跑|奔跑|走|行走|跨越|翻越|滑|踩|抓|握|拉|站|坐|互动|接触)|(?:攀爬|爬上|爬向|从脚爬到头|爬到头|奔跑|跑过|走过|滑下|踩在|抓着|拉着)[^。！？；;\n]{0,30}(?:身体|皮肤|肌肤|手臂|胳膊|手掌|掌心|手指|腿|小腿|脚|鞋|袜|衣服|裤子|裙子|肩膀|胸口|脖子|头发|头顶|舌头?|舌面|巨人|巨大))/iu;

const giantHandActionPattern = /(?:\b(?:pick(?:s|ing|ed)?\s+up|pinch(?:es|ing|ed)?|scoop(?:s|ing|ed)?|cradl(?:e|es|ing|ed)|lift(?:s|ing|ed)?|grab(?:s|bing|bed)?|grasp(?:s|ing|ed)?|set(?:s|ting)?\s+down|plac(?:e|es|ing|ed)|drop(?:s|ping|ped)?|pok(?:e|es|ing|ed)|nudg(?:e|es|ing|ed)|press(?:es|ing|ed)?|strok(?:e|es|ing|ed)|pet(?:s|ting|ted)?|reach(?:es|ing)?\s+(?:in|down|out)|cupped\s+hand)\b|捏起|捏住|抓起|拎起|托起|捧起|捧在手心|放在掌心|戳|拨弄|轻点|轻按|按住|抚摸|举起|放下|伸过来|伸进)/iu;

const giantHandPattern = /(?:\b(?:pick(?:s|ing|ed)?\s+up|pinch(?:es|ing|ed)?|scoop(?:s|ing|ed)?|cradl(?:e|es|ing|ed)|lift(?:s|ing|ed)?|hold(?:s|ing)?|held|grab(?:s|bing|bed)?|grasp(?:s|ing|ed)?|set(?:s|ting)?\s+down|plac(?:e|es|ing|ed)|drop(?:s|ping|ped)?|pok(?:e|es|ing|ed)|nudg(?:e|es|ing|ed)|press(?:es|ing|ed)?|strok(?:e|es|ing|ed)|pet(?:s|ting|ted)?|palm|fingertip|finger(?:s)?|thumb|cupped\s+hand)\b|捏起|捏住|抓起|拎起|托起|捧起|捧在手心|放在掌心|手心|掌心|手掌|巨手|手指|指尖|拇指|食指|戳|拨弄|轻点|轻按|按住|抚摸|举起|放下)/iu;

const giantFootPattern = /(?:\b(?:footstep(?:s)?|stomp(?:s|ing|ed)?|step(?:s|ping|ped)?\s+(?:over|down|forward|near|beside)|sole|heel|arch|toes?|barefoot|sock(?:s)?|stocking(?:s)?|tights|pantyhose|sandal(?:s)?|shoe(?:s)?|boot(?:s)?|sneaker(?:s)?|high\s+heel|insole|toe\s+box|ankle|shadow\s+looms?|looming\s+shadow|towering\s+(?:over|above))\b|巨脚|巨足|巨鞋|脚步|踩|踏|跨过|迈过|脚掌|脚底|脚心|足弓|脚跟|脚背|脚趾|赤脚|光脚|袜子|丝袜|裤袜|鞋底|鞋垫|鞋内|鞋尖|高跟鞋|运动鞋|靴子|脚下|鞋边|阴影笼罩|巨影)/iu;

const footwearInteriorPattern = /(?:\b(?:sock(?:s)?|stocking(?:s)?|tights|pantyhose|nylon|shoe(?:s)?|boot(?:s)?|sneaker(?:s)?|sandal(?:s)?|high\s+heel|insole|toe\s+box|inside\s+(?:her|his|the|a)\s+(?:shoe|boot|sneaker|sock))\b|袜子|棉袜|丝袜|裤袜|鞋内|鞋里|鞋垫|鞋尖|靴子|高跟鞋|运动鞋|凉鞋)/iu;

const sockedFootwearPattern = /(?:\b(?:sock(?:s|ed)?|stocking(?:s|ed)?|tights|pantyhose|knee[- ]?highs?|thigh[- ]?highs?|ankle\s+socks?)\b|袜子?|棉袜|白袜|黑袜|短袜|长筒袜|过膝袜|丝袜|裤袜|连裤袜)/iu;

const sockRemovalOrBarefootPattern = /(?:\b(?:barefoot|bare\s+(?:foot|feet|sole|soles|toes?)|(?:take|taking|takes|pull|pulling|pulls|peel|peeling|peels|slip|slipping|slips|strip|stripping|remove|removing|removes)\s+(?:off\s+)?(?:her|his|their|the\s+)?(?:socks?|stockings?|tights|pantyhose)|(?:socks?|stockings?|tights|pantyhose)\s+(?:off|removed|pulled\s+off|peeled\s+off))\b|赤脚|光脚|裸足|(?:脱|脱下|脱掉|褪下|拉下|扯下)[^。！？；;\n]{0,8}(?:袜子?|丝袜|裤袜|棉袜))/iu;

const giantFaceBreathPattern = /(?:\b(?:lean(?:s|ing|ed)?\s+(?:in|down|close)|look(?:s|ing|ed)?\s+(?:down|up)|peer(?:s|ing|ed)?\s+(?:down|closely)|stare(?:s|d)?\s+down|giant(?:['’]?s)?\s+(?:girl['’]?s\s+)?(?:eye|eyes|eyebrow|face|cheek|nose|lips?|mouth|tongue|teeth)|exhal(?:e|es|ing)|blow(?:s|ing)?\s+(?:air|breath|gently)|warm\s+breath|whisper(?:s|ing)?|giantess\s+pov|tiny\s+pov|looking\s+straight\s+up)\b|凑近|俯视|低头看|低头凝视|仰视|抬头看|巨眼|巨脸|巨大的脸|巨大的眼睛|眉骨|眉毛|鼻梁|鼻尖|嘴唇|吹气|呼气|呼吸声|热气|气浪)/iu;

const clothingGapPattern = /(?:\b(?:underwear|panties|bra|lingerie|briefs|boxers|waistband|elastic(?:\s+band)?|cleavage|pocket|collar|sleeve|fabric\s+wall|skin\s+wall|squeez(?:e|es|ing)\s+(?:in|into|inside|under)|pull(?:s|ed|ing)?\s+back\s+(?:the\s+)?(?:elastic|waistband|collar|bra|underwear|panties|pocket|sock|fabric)|(?:inside|into|under)\s+(?:(?:the|a|an|her|his|their)\s+)?(?:clothing|clothes|garment|shirt|blouse|sweater|hoodie|jacket|skirt|shorts|pants|trousers|jeans|leggings|dress|bra|underwear|panties|socks?|stockings?|tights|pantyhose))\b|内衣|内裤|文胸|胸罩|腰带|裤腰|松紧带|口袋|衣领|领口|袖口|裙底|钻进(?:衣服|衣物|上衣|内衣|内裤|文胸|胸罩|裤腰|口袋|袜子|丝袜|裤袜|裙底)|拉开(?:腰带|松紧|衣领|领口|内衣|文胸|袜口))/iu;

const bilateralPressPattern = /(?:\b(?:sandwich(?:ed|ing)?|sole\s+to\s+sole|between\s+(?:her|his|their|the|two)\s+(?:feet|soles|hands|palms)|two\s+(?:feet|foot|soles|hands|palms)\b[^.!?\n]{0,35}\b(?:press|rub|wiggle|hold|trap|pin|squeeze|sandwich)|clap(?:ping|ped)?\s+(?:her|him|them)|pin(?:ned|ning)?\s+between)\b|双脚夹|脚底相对|脚掌相对|两脚夹|夹住|夹在(?:两脚|双脚|双手|掌心)之间|双手合拢|夹扁)/iu;

const interdigitalCleftPattern = /(?:\b(?:between\s+(?:the\s+)?(?:gap\s+of\s+)?(?:[a-z'’-]+\s+){0,4}(?:big\s+toe|second\s+toe|toes?|fingers?|thumb)|big\s+toe\s+and\s+(?:the\s+)?second\s+toe|toe\s+(?:gap|cleft|crack|crevice)|finger\s+(?:gap|cleft|crevice)|squeez(?:e|es|ing)\s+between\s+[^.!?\n]{0,45}\b(?:toe|toes|finger|fingers))\b|脚趾缝|趾缝|指缝|大脚趾[^。！？；;\n]{0,12}二脚趾|两(?:根)?(?:脚趾|手指)之间|脚趾(?:间|之间)|手指(?:间|之间))/iu;

const oralHazardPattern = /(?:\b(?:teeth|tooth|molar|chew(?:s|ing)?|bit(?:e|es|ing)|jaw|tongue|lips?|mouth|palate|oral\s+cavity|uvula|saliva|drool|lick(?:s|ing|ed)?|throat|gullet|esophagus|swallow(?:s|ing|ed)?|vore)\b|牙齿|门牙|臼齿|咀嚼|咬|舌头?|舌面|舔|舔舐|口腔|嘴里|口中|嘴唇|上颚|悬雍垂|小舌|唾液|口水|喉咙|咽喉|食道|吞|吞咽|咽下)/iu;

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
    const scaleTierLine = millimeterScalePattern.test(text)
      ? "- Millimeter-scale world (~1–5mm): carpet loops act like cables, cotton weave like coarse rope, skin pores/ridges like rolling hills, water droplets like boulders, dust like drifting snowballs, gentle drafts like stiff wind."
      : centimeterScalePattern.test(text)
        ? "- Centimeter-scale world (never mix 1mm and 10cm): ~1–4cm = shoelaces as climbing ropes, sneaker rims as two-story walls; ~8–15cm = mug as silo, keys as stepping tiles; ~20–40cm = floorboards as flagstones."
        : "- Scale-tier world calibration (1mm vs 2cm vs 10cm are distinct): match texture scale, droplet/dust physics, wind sensitivity, and landmarks strictly to the visual scale in the reference or brief.";

    const lines = [
      "- Two-person identity isolation & Inverse Scale Framing: put scale adjectives on the GIANT/surfaces ('colossal', 'towering') and call the shrunk adult `the scaled-down adult woman` (NEVER 'tiny girl' or 'figure'). Keep each person's wardrobe strictly disjoint from `<Picture 1>` and never invent numeric heights not in the brief.",
      "- Front-loaded 7.5-head adult anatomy lock: anchor balanced 7.5-head tall adult proportions, mature face, slender build, living skin in wide-angle close-focus macro optics (zero toy/doll/tilt-shift or negative bans).",
      ...(ctx.hasReferenceMedia ? [
        "- Reference localization, grounded Frame-0 contact & anti-cloning: let `<Picture 1>` own Frame-0 placement beside the named landmark (skip corner guesses and room recaps); keep soles grounded with dark contact shadows from 0.00s, use ONE definite handle per person, and in cropped limb macro name ONLY visible limbs. Bind EVERY giant body part ('the giant woman's existing finger/hand/foot/mouth' connected to her real arm/body in `<Picture 1>`, NEVER indefinite 'a colossal finger/hand/mouth appears/enters') to the SINGLE existing giant person in `<Picture 1>`—when climbing/interacting on a limb already visible in `<Picture 1>`, glide the camera smoothly in toward THAT exact existing limb rather than spawning a new one."
      ] : []),
      scaleTierLine,
      "- Every-beat tight ratio against high-contrast landmarks: anchor scale cleanly against a nearby high-contrast landmark (toe edge, nail, knuckle crease, seam) using scale-true contact, and keep the brief's exact chronological beat order.",
      "- Gravity, solid contact & co-scaling anchor: planted footsteps, crisp contact shadows, and ONE distinct giant landmark kept in frame during push-ins.",
      "- Giant cropped-body skeletal integrity, steady living anchor & anti-contortion lock: lock Frame-0 posture (two legs → two five-toed feet, resting arms calm) and keep her `<Picture 1>` seated/standing/lying pose and emotion faithful. During close macro interaction, keep the giant body a steady living anchor with subtle natural micro-motion (gentle breathing, calm gaze/smile, subtle toe/finger flex—never frozen/static, and avoiding huge unrequested body-wide moves) so primary motion stays on the scaled-down adult and ONE smooth slow camera path. When the camera is at a low extremity while her face is also visible, preserve the full human skeletal chain between her foreground foot and her distant head (upright torso, face high and far back in soft upper background)—NEVER invent 'leans closer' or close-range breath across the lens; omit out-of-frame limbs.",
      "- Psychoacoustic scale sound: crisp dry high-mid tiny footsteps/rustles vs colossal giant sub-bass thuds, low-pass whooshes, fabric friction, and distant room-reverb acoustics (voice ONLY when dialogue is requested; warm breath ONLY inches from her face)."
    ];

    const isPassiveLimbClimbOnly = bodyTraversalPattern.test(text) && !giantHandActionPattern.test(text);
    if (ctx.inspectAll || (giantHandPattern.test(text) && !isPassiveLimbClimbOnly)) {
      lines.push(
        "- Giant hand pickup, pinch, palm scoop & finger nudge (3-stage contact): (1) expanding shadow dims light; (2) the giant woman's existing hand/finger pads press cloth or slide beside feet with pad flattening (zero clipping); (3) gravity-true lift/tilt with legs dangling or knees bent bracing palms into lifelines."
      );
    }
    const isSockedWithoutRemoval = sockedFootwearPattern.test(text) && !sockRemovalOrBarefootPattern.test(text);
    if (ctx.inspectAll || giantFootPattern.test(text)) {
      lines.push(
        isSockedWithoutRemoval && !ctx.inspectAll
          ? "- Giant foot, sole weight-bearing physics & lower-body stability (socked/stockinged anti-erasure lock): keep the exact sock/stocking fabric intact across every beat from 0.00s to end—ALWAYS pair foot/toe/sole/arch mentions with its fabric cover ('socked foot', 'ribbed cotton sock', 'fabric toe-cap', 'toes flexing subtly inside the taut knit', 'stitched toe seam', 'compressed sock heel/arch creases'). NEVER write bare-foot tokens ('bare foot', 'warm skin' on the foot, 'dermal ridges', 'sole pores', 'toenails', 'five bare toes', 'toes spreading apart'), which cause H3 to dissolve the socks into bare skin mid-clip; keep strictly two distinct legs/ankles/socked feet and calm posture."
          : "- Giant foot, sole weight-bearing physics & lower-body stability (check what is WORN on her feet in `<Picture 1>` FIRST): (1) low ground anchor with expanding shadow, dust drift, low-pass air whoosh + sub-bass thud; (2) IF her feet are WORN inside socks/stockings/tights in `<Picture 1>` (unless removing them): NEVER write bare-foot tokens ('bare foot', 'warm skin' on foot, 'dermal ridges', 'sole pores', 'toenails', 'toes spreading apart')—keep the sock/stocking named on EVERY foot/toe/sole beat so H3 never erases them! IF her feet are genuinely BARE in `<Picture 1>`: keep them bare with soft sole-pad flattening, dermal ridges, arch crease compression, and slow deliberate toe curl/spread—and NEVER mention an unrequested sock/shoe merely held in her hand or sitting nearby in `<Picture 1>` (recapping an unmentioned held sock bleeds/grows a sock onto her bare feet!); (3) strictly two distinct legs/ankles/feet (five natural toes only when bare) and steady resting arms."
      );
    }
    if (ctx.inspectAll || footwearInteriorPattern.test(text)) {
      lines.push(
        "- Sock tension & enclosed shoe-interior physics: on socks, ribbed knit/sheer nylon stretches taut over flexing toes/arch with heel creases (zero toe clipping). Inside a shoe/boot, ground insole as floor, stitched lining as curved walls, and the ankle collar as the sole directional light opening spilling into a dark closed toe-box with muffled leather/fabric acoustics."
      );
    }
    if (ctx.inspectAll || bilateralPressPattern.test(text)) {
      lines.push(
        "- Bilateral sole-to-sole / palm-to-palm sandwich (chirality-safe 90°-inward rotation): name by viewer side ('the giant foot on screen-left' & 'on screen-right', strictly two five-toed feet, clear ankles, steady arms). Both ankles rotate smoothly 90° inward so curved outer edges, arches, heels, and toe profiles close calmly toward each other while keeping her head/upper body visible in the channel."
      );
    }
    if (ctx.inspectAll || interdigitalCleftPattern.test(text)) {
      lines.push(
        "- Single-limb interdigital cleft ('between big toe and second toe', chirality-safe): pick ONE single foot by viewer side ('ONLY the giant foot on screen-left' or 'screen-right', keeping the other foot apart); check `<Picture 1>` for that foot's real big-toe side (facing camera, big toe is on the INNER edge toward center frame) and flank her between those two adjacent toes with five natural toes intact."
      );
    }
    if (ctx.inspectAll || clothingGapPattern.test(text)) {
      lines.push(
        "- Tight clothing, waistband & pocket entry (3D held-open V-gap): never 'squeeze through closed fabric'. Giant fingers pull the elastic waistband/garment/bra/sock rim clearly outward away from skin into a visible shaded V-gap; show her climbing OVER the top elastic rim between woven fabric wall and warm skin wall. Inside, keep single-opening top light fading to a dark closed bottom (zero off-screen giant eyes/looks)."
      );
    }
    if (ctx.inspectAll || bodyTraversalPattern.test(text)) {
      lines.push(
        `- Giant-body climbing/walking & shifting biological surface physics (${ctx.durationSeconds.toFixed(1)}s): traverse 1–2 adjacent landmarks sequentially; warm skin and shifting moist surfaces (like a moving tongue or breathing torso) dimple under soles/palms, motivating micro-slips or knee-bends into crawling; cloth seams compress naturally.`
      );
    }
    if (ctx.inspectAll || giantFaceBreathPattern.test(text)) {
      lines.push(
        "- Local-horizon macro framing on giant face/body (anti-face-deformation) & distant-face separation: at close facial macro, frame ONLY the local horizon (one eye, nose bridge, lip ridge). When the lens is near her foot/floor/lower body, keep her torso upright and her distant upper-background face brief and soft-focus (overall gaze/smile only, at most 1–2 short mentions), routing all macro surface detail strictly onto huge foreground surfaces beside the lens."
      );
    }
    if (ctx.inspectAll || oralHazardPattern.test(text)) {
      lines.push(
        "- Oral & tongue anatomy lock (anti-phantom-mouth & anti-monster-tongue): bind mouth, lips, and tongue strictly to the ONE existing giant woman's real head/jaw from `<Picture 1>` (NEVER sprout a mouth or tongue out of the floor/surface). When she sticks out her tongue, keep it naturally human-proportioned and short—protruding only a normal few centimeters past her parted lips while staying thickly rooted inside her open mouth and lower jaw (NEVER stretching impossibly long across space or detaching out of her mouth!). Bring her real face/chin close to the shrunk adult (or lift the shrunk adult to her lips) FIRST before tongue contact.",
        "- Oral interior teeth & chewing spatial layering, wet mucosal lighting & anti-hallucination: at entrance/looking out, keep teeth ONLY along the outer front perimeter rim while she balances on the central wet pink tongue (glossy papillae, SSS, thin saliva strands); as lips close, narrow frontal daylight smoothly into dim warm translucent glow with resonant wet acoustics. Once deep inside facing inward, follow viewport-only dead-end rules (stop teeth/lips/outside and off-screen giant eyes/looks)."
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
    if (bodyTraversalPattern.test(text)) {
      return "Example (body climb + tactile contact): Close wide-angle macro track following a proportioned adult woman climbing a seated giant woman's massive indigo denim leg—fingers hooking thick twill seams, sneakers pressing folds with tight contact shadows, palms dimpling warm knee skin as the giant torso breathes gently above.";
    }
    if (giantHandPattern.test(text)) {
      return "Example (giant palm scoop): Low macro on sunlit oak grain as an expanding shadow dims the wood over a proportioned adult man (7.5-head tall). The giant woman's open palm glides flat beside him, ridges looming like terrain; he steps onto her palm with crisp shadows and braces one hand against lifelines as her fingers curl loosely and lift.";
    }
    if (oralHazardPattern.test(text)) {
      return "Example (oral interior + wet lighting + tongue balance): Unbroken low wide-macro inside a parted giant mouth: a proportioned adult woman (7.5-head tall) balances across the central wet pink tongue ridge, knees bent on glossy papillae as thin saliva strands catch frontal daylight. Towering teeth stay along the outer perimeter rim while the wet palate curves into shadowed throat depth; as lips close, daylight narrows into warm translucent glow with hollow breathing.";
    }
    if (giantFootPattern.test(text)) {
      if (sockedFootwearPattern.test(text) && !sockRemovalOrBarefootPattern.test(text)) {
        return "Example (socked giant foot descent): Unbroken ground-level wide-macro as an expanding shadow sweeps oak planks under a descending giant white-socked foot—two distinct legs, intact ribbed cotton knit, calm posture. The socked sole and heel press down with compressed knit creases, stray cotton fibers, and a sub-bass thud beside a proportioned adult woman bracing with crisp contact shadows as the giant's toes flex gently inside the taut fabric toe-cap.";
      }
      return "Example (giant foot descent): Unbroken ground-level wide-macro as an expanding shadow sweeps oak planks under a descending giant bare foot—two distinct legs, five natural toes, calm posture. The ball and arch press down with soft-pad flattening, dermal ridges, and a sub-bass thud beside a proportioned adult woman bracing with crisp contact shadows as giant toes curl slowly.";
    }
    return "Example (scale anchor + co-scaling): Unbroken low macro in lower-left foreground on sunlit oak planks beside a towering giant sneaker sole: a proportioned adult woman (7.5-head tall, dark sweater/jeans) stands below the white rubber rim, planting sneakers with dark contact shadows for three steps as the camera glides closer keeping her and the sole rim co-framed.";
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
        "- True surface-eye-level low angle & smooth push-in (3D physical support lock): open at `<Picture 1>`'s real framing, co-start the requested action at 0.00s while pushing smoothly down to surface eye level, keep soles grounded on their support surface beside an adjacent giant landmark throughout, route macro texture onto huge foreground giant/floor surfaces (never tiny limbs), and preserve `<Picture 1>`'s resting posture."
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
