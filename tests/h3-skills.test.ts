import { describe, expect, it } from "vitest";
import { createDefaultState } from "../src/core/defaults.js";
import {
  describeH3PromptSkillsForInspection,
  formatH3PromptSkills,
  h3PromptSkills,
  parseLazySkillLoadRequest,
  resolveH3SkillsByIds,
  selectH3PromptSkills
} from "../src/core/prompts/h3/skills.js";
import { defaultH3PromptPresets, h3CorePromptPresetOrder, isLegacyDefaultH3PromptPreset } from "../src/core/prompts/h3/content.js";
import { strataH3InstructionParts, strataH3WordGuidance } from "../src/core/prompts/h3/strata.js";
import type { EnhanceRequest } from "../src/types.js";

describe("Consolidated H3 Craft Skills registry & priority cap", () => {
  it("keeps adult proportions without adding unrelated motion or body parts", () => {
    const settings = createDefaultState().settings;
    const compile = (prompt: string, h3PromptMode: "I2VA" | "L2VA" | "R2V" = "I2VA") => {
      const parts = strataH3InstructionParts({
        prompt, modelId: "minimax_h3_fl2va", mode: "h3-vision", h3PromptMode,
        h3PromptPreset: "detailed-cinematic", h3DurationSeconds: 6, imagePaths: ["frame.png"]
      }, settings, "", "en");
      return parts.contract + "\n" + parts.task;
    };
    expect(compile("两个人有身高差，并肩行走。")).not.toContain("Inverse Scale Framing");
    expect(compile("5厘米高的微缩人走过宽2毫米的线。")).toContain("Mixed scales");
    const prone = compile("固定机位，成年女子趴在床上，回头看向脚边的微缩人。");
    expect(prone).toContain("7.5-head tall adult proportions");
    expect(prone).not.toMatch(/upright torso|planted foot|pivot turn|foot descent|optical parallax/i);
    expect(compile("微缩人走过桌面，远处的成年女子微笑，嘴唇微微张开。")).not.toMatch(/tongue|oral interior|softly closed lips/i);
    expect(compile("微缩人沿成年女子的手臂爬到手腕。")).not.toMatch(/tongue|knee-bends|palm scoop|denim leg/i);
    const gesture = compile("成年女子看着桌上的微缩人，吐了一下舌头。");
    expect(gesture).toContain("tongue anatomy lock");
    expect(gesture).not.toMatch(/oral interior|tongue balance|tongue contact/i);
    const hands = compile("2厘米高的成年男子站在桌上，双手合拢。");
    expect(hands).toContain("Paired hands");
    expect(hands).not.toMatch(/ankles|sole-to-sole|palm scoop/i);
    for (const mode of ["L2VA", "R2V"] as const) {
      expect(compile("最后坐下。", mode)).not.toMatch(/verify real Frame-0|actual pose in Frame 0/);
    }
  });

  it("flags Chinese anatomy failures while preserving camera turns, quoted speech and real miniatures", async () => {
    const { auditH3Layer2Output, sanitizeH3Layer2MechanicalSlips } = await import("../src/core/prompts/h3/layer-audit.js");
    const wrap = (text: string) => "integrated_multimodal_description: [Shot 1] " + text +
      "\noverall_soundscape: Room tone.\nnon_diegetic_music: N/A";
    const codes = (text: string) => auditH3Layer2Output(wrap(text)).issues.map(i => i.code);
    expect(codes("她俯卧不动，头部旋转180度正对身后的镜头。")).toContain("l2-impossible-anatomy-twist");
    expect(codes("舌头脱离嘴巴，单独漂浮在空中。")).toContain("l2-phantom-body-spawn-or-monster-tongue");
    expect(codes("她稍稍回头，镜头旋转180度。")).not.toContain("l2-impossible-anatomy-twist");
    expect(codes("<d>[Chinese] 头部旋转180度。</d>")).not.toContain("l2-impossible-anatomy-twist");
    const toy = wrap("A toy maker paints a miniature figure.");
    expect(sanitizeH3Layer2MechanicalSlips(toy)).toBe(toy);
    const line = wrap("<d>[English] I made a tiny figure.</d>");
    expect(sanitizeH3Layer2MechanicalSlips(line, { sourcePrompt: "A tiny woman speaks." })).toBe(line);
  });

  it("consolidates scale-world-craft cleanly with reference localization, PS seam-healing, gravity, co-scaling & audio", () => {
    const ctx = {
      sourcePrompt: "把画面中的成年女性等比例缩小到5厘米高，让她沿着木桌上的咖啡杯旁走过，镜头慢慢推近。",
      supplementalContext: "",
      mode: "I2VA" as const,
      preset: "detailed-cinematic" as const,
      durationSeconds: 10,
      hasReferenceMedia: true
    };
    const skills = selectH3PromptSkills(ctx);
    const ids = skills.map((s) => s.id);
    expect(ids).toContain("scale-world-craft");
    expect(ids).toContain("physical-action-continuity");
    expect(ids).not.toContain("camera-threshold-entry");

    const rendered = formatH3PromptSkills(skills, ctx);
    expect(rendered).toContain("Two-person identity isolation & Inverse Scale Framing");
    expect(rendered).toContain("7.5-head tall adult proportions");
    expect(rendered).toContain("Reference localization, grounded Frame-0 contact & anti-cloning");
    expect(rendered).toContain("Centimeter-scale world");
    expect(rendered).toContain("Gravity, solid contact & co-scaling anchor");
    expect(rendered).toContain("Psychoacoustic scale sound");
    expect(rendered).toContain("tilt-shift");
    // Only ONE example from scale-world-craft
    expect(rendered.match(/Example \(/g)?.length ?? 0).toBe(1);

    // Reference localization stays out of text-only T2VA prompts
    const textOnly = formatH3PromptSkills(skills, { ...ctx, hasReferenceMedia: false });
    expect(textOnly).not.toContain("Reference localization");
  });

  it("injects only matching interaction sub-rules inside scale-world-craft without duplicating scale skills", () => {
    const handCtx = {
      sourcePrompt: "女巨人伸出巨手从木桌上轻轻捏起巴掌大小的成年男子，放进掌心凑近观察并轻吹一口气。",
      supplementalContext: "",
      mode: "I2VA" as const,
      preset: "detailed-cinematic" as const,
      durationSeconds: 10,
      hasReferenceMedia: true
    };
    const handSkills = selectH3PromptSkills(handCtx);
    expect(handSkills.filter((s) => s.id.startsWith("scale-"))).toHaveLength(1);
    const handText = formatH3PromptSkills(handSkills, handCtx);
    expect(handText).toContain("Giant hand pickup, pinch, palm scoop & finger nudge");
    expect(handText).toContain("Local-horizon macro framing on giant face/body");
    expect(handText).not.toContain("Dynamic shrinking/growing transformation");
    expect(handText).not.toContain("Giant-body climbing/walking");

    const climbCtx = {
      sourcePrompt: "等比例缩小的成年男子抓着牛仔裤缝线从巨大女性的脚踝一路爬上肩膀，皮肤微凹且巨大女性低头看他。",
      supplementalContext: "",
      mode: "T2VA" as const,
      preset: "detailed-cinematic" as const,
      durationSeconds: 15,
      hasReferenceMedia: false,
      isLongVideo: true
    };
    const climbSkills = selectH3PromptSkills(climbCtx);
    expect(climbSkills.map((s) => s.id)).toContain("scale-world-craft");
    const climbText = formatH3PromptSkills(climbSkills, climbCtx);
    expect(climbText).toContain("Giant-body climbing/walking & shifting biological surface physics");
    expect(climbText).toContain("Example (body climb + tactile contact)");

    const shrinkCtx = {
      sourcePrompt: "A full-grown woman sitting on a sofa gradually shrinks down to thumb-sized while her oversized clothes collapse around her.",
      supplementalContext: "",
      mode: "I2VA" as const,
      preset: "detailed-cinematic" as const,
      durationSeconds: 10,
      hasReferenceMedia: true
    };
    const shrinkText = formatH3PromptSkills(selectH3PromptSkills(shrinkCtx), shrinkCtx);
    expect(shrinkText).toContain("Dynamic shrinking/growing transformation");
    expect(shrinkText).toContain("100% rigid and unchanged");

    const ordinaryHand = selectH3PromptSkills({
      sourcePrompt: "A woman picks up a ceramic coffee cup from the wooden table and smiles.",
      supplementalContext: "",
      mode: "I2VA",
      preset: "detailed-cinematic",
      durationSeconds: 5,
      hasReferenceMedia: true
    }).map((s) => s.id);
    expect(ordinaryHand).not.toContain("scale-world-craft");
    expect(ordinaryHand).not.toContain("micro-camera-transitions");
  });

  it("distinguishes 1mm vs 10cm physics and consolidates micro-FPV, tiny third-person low-angle & continuous Wide<->Micro transitions", () => {
    const mmCtx = {
      sourcePrompt: "等比例缩小到2毫米高的人站在地毯纤维和皮肤纹路间，蚂蚁视角贴近小人背后第三人称低机位仰拍，再一镜到底从脚边拉远展示全景房间。",
      supplementalContext: "",
      mode: "I2VA" as const,
      preset: "detailed-cinematic" as const,
      durationSeconds: 10,
      hasReferenceMedia: true
    };
    const mmSkills = selectH3PromptSkills(mmCtx);
    expect(mmSkills.map((s) => s.id)).toEqual(expect.arrayContaining(["scale-world-craft", "micro-camera-transitions"]));
    const mmText = formatH3PromptSkills(mmSkills, mmCtx);
    expect(mmText).toContain("Millimeter-scale world");
    expect(mmText).toContain("Translate micro-view shorthand");
    expect(mmText).toContain("True surface-eye-level low angle & smooth push-in");
    expect(mmText).toContain("Continuous unbroken perspective transitions");

    const literalAnt = selectH3PromptSkills({
      sourcePrompt: "A black ant crawls across a green leaf in morning sunlight.",
      supplementalContext: "",
      mode: "T2VA",
      preset: "official-storyboard",
      durationSeconds: 5,
      hasReferenceMedia: false
    }).map((s) => s.id);
    expect(literalAnt).not.toContain("micro-camera-transitions");
    expect(literalAnt).not.toContain("scale-world-craft");

    const natureTransition = selectH3PromptSkills({
      sourcePrompt: "One-take seamless macro-to-wide pullback from a trembling dewdrop on a fern leaf out to a misty morning forest.",
      supplementalContext: "",
      mode: "T2VA",
      preset: "continuous-motion",
      durationSeconds: 10,
      hasReferenceMedia: false
    }).map((s) => s.id);
    expect(natureTransition).toContain("micro-camera-transitions");
    expect(natureTransition).not.toContain("scale-world-craft");
  });

  it("activates multi-subject-blocking, acting-micro-expressions, scene-physics-optics, and stylized-animation-craft selectively", () => {
    const twoPersonDramatic = {
      sourcePrompt: "两人在桌边对视，左侧女子震惊愣住后把钥匙递给右侧男子。",
      supplementalContext: "",
      mode: "I2VA" as const,
      preset: "detailed-cinematic" as const,
      durationSeconds: 8,
      hasReferenceMedia: true
    };
    const bothSkills = selectH3PromptSkills(twoPersonDramatic);
    expect(bothSkills.map((s) => s.id)).toEqual(expect.arrayContaining([
      "multi-subject-blocking",
      "acting-micro-expressions"
    ]));
    const blockText = formatH3PromptSkills(bothSkills, twoPersonDramatic);
    expect(blockText).toContain("Spatial blocking, identity binding & 180° axis lock");
    expect(blockText).toContain("Eye-line coupling & turn-taking");
    expect(blockText).toContain("Single-object prop handoff");
    expect(blockText).toContain("Observable physiological beats");
    expect(blockText).toContain("Natural reaction latency, gaze lock & gradual arc");

    // Solo emotional scene triggers acting-micro-expressions without multi-subject-blocking
    const soloActing = selectH3PromptSkills({
      sourcePrompt: "女子独自坐在窗边读信，眼中含泪、欲言又止地深呼吸。",
      supplementalContext: "",
      mode: "I2VA",
      preset: "detailed-cinematic",
      durationSeconds: 6,
      hasReferenceMedia: true
    }).map((s) => s.id);
    expect(soloActing).toContain("acting-micro-expressions");
    expect(soloActing).not.toContain("multi-subject-blocking");

    // Neutral two-person handoff triggers multi-subject-blocking without acting-micro-expressions
    const neutralHandoff = selectH3PromptSkills({
      sourcePrompt: "Two workers stand side by side at the bench and pass a wrench from frame-left to frame-right.",
      supplementalContext: "",
      mode: "T2VA",
      preset: "official-storyboard",
      durationSeconds: 5,
      hasReferenceMedia: false
    }).map((s) => s.id);
    expect(neutralHandoff).toContain("multi-subject-blocking");
    expect(neutralHandoff).not.toContain("acting-micro-expressions");

    const physicsCtx = {
      sourcePrompt: "Rain pours down the glass window with neon reflections as the runner sprints in slow-motion.",
      supplementalContext: "",
      mode: "T2VA" as const,
      preset: "continuous-motion" as const,
      durationSeconds: 8,
      hasReferenceMedia: false
    };
    const physicsText = formatH3PromptSkills(selectH3PromptSkills(physicsCtx), physicsCtx);
    expect(physicsText).toContain("Fluid, fire & wind coherence");
    expect(physicsText).toContain("Mirror reflections, glass refraction");
    expect(physicsText).toContain("Action choreography & slow-motion physics");

    const anime = selectH3PromptSkills({
      sourcePrompt: "2D anime style girl running through cherry blossoms.",
      supplementalContext: "",
      mode: "I2VA",
      preset: "detailed-cinematic",
      durationSeconds: 5,
      hasReferenceMedia: true
    }).map((s) => s.id);
    expect(anime).toContain("stylized-animation-craft");
    expect(anime).not.toContain("visual-realism");
  });

  it("orders all matched orthogonal skills by priority, caps examples at 2, and supports optional maxSkills for small models", () => {
    expect(h3PromptSkills).toHaveLength(13);
    const overloadedCtx = {
      sourcePrompt: "2D anime style: Ant view third-person low-angle 180 degree orbit as a tiny 3mm man climbs a giantess's hand in pouring rain with mirror reflections, then camera flies into an open doorway while two shocked characters speak dialogue.",
      supplementalContext: "",
      mode: "I2VA" as const,
      preset: "detailed-cinematic" as const,
      durationSeconds: 10,
      hasReferenceMedia: true
    };
    const allMatched = selectH3PromptSkills(overloadedCtx);
    expect(allMatched.length).toBeGreaterThan(4);
    expect(allMatched[0]!.id).toBe("scale-world-craft");
    expect(allMatched[1]!.id).toBe("camera-threshold-entry");
    expect(allMatched[2]!.id).toBe("micro-camera-transitions");
    expect(allMatched.map((s) => s.id)).toContain("dialogue-audio");
    const rendered = formatH3PromptSkills(allMatched, overloadedCtx);
    expect(rendered.match(/Example \(/g)?.length ?? 0).toBeLessThanOrEqual(2);

    // Smaller models can still opt into a tighter skill budget
    const cappedForSmallModel = selectH3PromptSkills(overloadedCtx, 2);
    expect(cappedForSmallModel.map((s) => s.id)).toEqual(["scale-world-craft", "camera-threshold-entry"]);
  });

  it("activates camera-threshold-entry for mouth/throat/tunnel entry with anti-recursion rules", () => {
    for (const brief of [
      "镜头平滑飞进她张开的嘴里，穿过口腔深入幽暗的喉咙内部。",
      "The camera glides smoothly into the open mouth and travels deeper inside the throat.",
      "The lens pushes through the doorway into a dim stone tunnel.",
      "The camera slides inside her socks and underwear waistband.",
      "The tiny woman slips into the giantess's bra while the camera glides inside."
    ]) {
      const ctx = {
        sourcePrompt: brief,
        supplementalContext: "",
        mode: "I2VA" as const,
        preset: "detailed-cinematic" as const,
        durationSeconds: 8,
        hasReferenceMedia: true
      };
      const skills = selectH3PromptSkills(ctx);
      expect(skills.map((s) => s.id)).toContain("camera-threshold-entry");
      const text = formatH3PromptSkills(skills, ctx);
      expect(text).toContain("Pre-entry & crossing");
      expect(text).toContain("One-way deeper entry");
      expect(text).toContain("Inside-looking-out 180° reverse orbit");
      expect(text).toContain("NEVER reveal outside light or an opening in front of the camera while still facing inward");
    }
  });

  it("handles real mouth/tongue reverse-orbit + tiny adult girl + pasted meta-boilerplate brief cleanly", () => {
    const settings = createDefaultState().settings;
    const req: EnhanceRequest = {
      prompt: [
        "Camera fly close to the tiny girl(note: a real life scaled down human adult girl, age 18, NOT a figure, keep her size unchanged) walking on giant girl's tongue inside mouth.",
        "Camera fly close to the tiny girl to an extremely low angle close to the tiny girl and following tiny girl's movement.",
        "Camera fly into the mouth and rotate around the tiny girl to another angle and we can see outside from inside mouth. The tiny girl is keep walking on the moving tongue, and then crawling on it. We can hear the sound of giant girl's breathing all the time.",
        "Use photorealistic live-action image quality with natural skin and material texture. Preserve the requested action, camera, lighting, and reference anchors."
      ].join("\n"),
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: ["mouth.png"]
    };
    const parts = strataH3InstructionParts(req, settings, "", "en");
    expect(parts.activeSkillIds).toEqual(expect.arrayContaining([
      "scale-world-craft",
      "camera-threshold-entry",
      "micro-camera-transitions",
      "multi-subject-blocking",
      "dialogue-audio"
    ]));
    expect(parts.contract).toContain("Inside-looking-out 180° reverse orbit");
    expect(parts.contract).toContain("the scaled-down adult");
    expect(parts.contract).toContain("7.5-head tall adult proportions");
    expect(parts.contract).toContain("moving tongue");
    expect(parts.contract).toContain("ROLE (TWO LAYERS):");
    expect(parts.contract).toContain("H3 PITFALLS — WRONG vs RIGHT");
    expect(parts.contract).toContain("Duration contract:");
    expect(parts.contract).toContain("actor → action → patient/object → contact surface");
    expect(parts.task).toContain("PRIVATE THINKING WORKSHEET");
    // Already-loaded skills are excluded from unloadedSkillIds so they can never be injected twice.
    expect(parts.unloadedSkillIds).not.toContain("scale-world-craft");
    expect(parts.unloadedSkillIds).not.toContain("camera-threshold-entry");
    expect(parts.unloadedSkillIds).not.toContain("multi-subject-blocking");
  });

  it("parses LOAD_SKILLS requests strictly against the unloaded whitelist and falls back cleanly on direct H3 output", () => {
    const allowed = ["scale-world-craft", "stylized-animation-craft", "scene-physics-optics"];
    expect(parseLazySkillLoadRequest("LOAD_SKILLS: scale-world-craft, stylized-animation-craft", allowed))
      .toEqual(["scale-world-craft", "stylized-animation-craft"]);
    expect(parseLazySkillLoadRequest("<think>Inspecting image...</think>\n```text\nLOAD_SKILLS: scene-physics-optics, unknown-id, scale-world-craft\n```", allowed))
      .toEqual(["scene-physics-optics", "scale-world-craft"]);
    expect(parseLazySkillLoadRequest("integrated_multimodal_description: [Shot 1] LOAD_SKILLS: scale-world-craft", allowed))
      .toBeNull();
    expect(parseLazySkillLoadRequest("LOAD_SKILLS: not-in-whitelist", allowed)).toBeNull();

    // Text-only T2VA does not attach the visual lazy-load catalog, while image-backed requests do.
    const settings = createDefaultState().settings;
    const baseReq: EnhanceRequest = {
      prompt: "A woman walks steadily forward.",
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "T2VA",
      h3PromptPreset: "official-storyboard",
      h3DurationSeconds: 5
    };
    const textOnly = strataH3InstructionParts(baseReq, settings, "", "en");
    expect(textOnly.unloadedSkillIds).toEqual([]);
    expect(textOnly.contract).not.toContain("OPTIONAL CRAFT SKILLS NOT YET LOADED");

    const withImage = strataH3InstructionParts({ ...baseReq, h3PromptMode: "I2VA", imagePaths: ["ref.png"] }, settings, "", "en");
    expect(withImage.unloadedSkillIds).toContain("scale-world-craft");
    expect(withImage.contract).toContain("OPTIONAL CRAFT SKILLS NOT YET LOADED");

    // Lazy-loaded skills always emit non-empty fallback guidance even when the text brief lacks keywords.
    const blankCtx = {
      sourcePrompt: "She moves forward.",
      supplementalContext: "",
      mode: "I2VA" as const,
      preset: "official-storyboard" as const,
      durationSeconds: 5,
      hasReferenceMedia: true
    };
    for (const id of ["scene-physics-optics", "camera-precision", "micro-camera-transitions"]) {
      const resolved = resolveH3SkillsByIds([id], false);
      expect(resolved).toHaveLength(1);
      expect(resolved[0]!.guidance(blankCtx).trim().length).toBeGreaterThan(40);
    }
  });

  it("shares only long-video-compatible craft skills when isLongVideo is true", () => {
    const shared = selectH3PromptSkills({
      sourcePrompt: "Ant view following a shrunk adult woman as the camera flies into a doorway pocket, orbiting 180 degrees.",
      supplementalContext: "",
      mode: "T2VA",
      preset: "detailed-cinematic",
      durationSeconds: 5,
      hasReferenceMedia: true,
      isLongVideo: true
    }).map((s) => s.id);
    expect(shared).toEqual([
      "scale-world-craft",
      "continuum-continuity",
      "camera-threshold-entry",
      "micro-camera-transitions",
      "camera-precision"
    ]);
    expect(shared).not.toContain("physical-action-continuity");
    expect(shared).not.toContain("dialogue-audio");
  });

  it("activates continuum-continuity strictly in Long Video, multi-chunk Continuum, and Extend modes—never on ordinary single-clip prompts", () => {
    const settings = createDefaultState().settings;
    // Ordinary single-clip T2VA / I2VA / FL2VA / R2V must NOT load continuum-continuity (nor list it in lazy-load catalog)
    for (const mode of ["T2VA", "I2VA", "FL2VA", "R2V"] as const) {
      const normalParts = strataH3InstructionParts({
        prompt: "A woman walks across a quiet room.",
        modelId: mode === "R2V" ? "minimax_h3_ref2va" : "minimax_h3_fl2va",
        mode: "h3-vision",
        h3PromptMode: mode,
        h3PromptPreset: "detailed-cinematic",
        h3DurationSeconds: 10,
        imagePaths: mode === "T2VA" ? undefined : ["frame.png"]
      }, settings, "", "en");
      expect(normalParts.activeSkillIds).not.toContain("continuum-continuity");
      expect(normalParts.unloadedSkillIds).not.toContain("continuum-continuity");
    }

    // Native Continuum Extend triggers continuum-continuity with exact Chunk opener
    const nativeExtend = strataH3InstructionParts({
      prompt: "She finishes opening the drawer and lifts out the key.",
      modelId: "minimax_h3_continuum",
      mode: "h3-vision",
      h3PromptMode: "T2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      extensionSource: "source-task-1",
      continuumPreviousChunk: 2
    }, settings, "", "en");
    expect(nativeExtend.activeSkillIds).toContain("continuum-continuity");
    expect(nativeExtend.contract).toContain("Continuum 22-frame latent tail & boundary physics");
    expect(nativeExtend.contract).toContain("Continuation of Chunk 2.");

    // Non-native FL2VA/I2VA Extend triggers continuum-continuity with boundary routing guidance
    const boundaryExtend = strataH3InstructionParts({
      prompt: "She turns toward the doorway and steps out.",
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      extensionSource: "source-task-1",
      imagePaths: ["boundary.png"]
    }, settings, "", "en");
    expect(boundaryExtend.activeSkillIds).toContain("continuum-continuity");
    expect(boundaryExtend.contract).toContain("Extend boundary routing:");
  });

  it("keeps Strata single-clip system prompt lean and honors custom presets without legacy 26B bloat", () => {
    const settings = createDefaultState().settings;
    const req: EnhanceRequest = {
      prompt: "A woman walks across a quiet wooden room and opens the window.",
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: ["first.png"]
    };
    const defaultParts = strataH3InstructionParts(req, settings, "", "en");
    expect(defaultParts.contract.length + defaultParts.sourceData.length).toBeLessThan(9500);
    expect(defaultParts.contract).toContain("OPTIONAL FALLBACK VISUAL ZOOM");
    expect(defaultParts.contract).toContain("default to writing the final H3 prompt directly in ONE pass");
    expect(defaultParts.task).toContain("output directly in 1 pass when clear; use `ZOOM_CROP` ONLY");
    const t2vaParts = strataH3InstructionParts({ ...req, h3PromptMode: "T2VA", imagePaths: undefined }, settings, "", "en");
    expect(t2vaParts.contract).not.toContain("OPTIONAL FALLBACK VISUAL ZOOM");
    expect(defaultParts.contract).toContain("ROLE (TWO LAYERS):");
    expect(defaultParts.contract).toContain("H3 PITFALLS — WRONG vs RIGHT");
    expect(defaultParts.contract).toContain("T2VA vs I2VA discipline");
    expect(defaultParts.contract).toContain("Passable A→B route, obstacle clearing & speed allocation");
    expect(defaultParts.contract).not.toContain("Facing-to-travel pivot turn");
    expect(strataH3InstructionParts({ ...req, prompt: "She turns around and walks away." }, settings).contract)
      .toContain("Facing-to-travel pivot turn");
    expect(defaultParts.contract).toContain("Identity & positive-only phrasing");
    expect(defaultParts.contract).toContain("Duration contract:");
    expect(defaultParts.contract).toContain("Strict single-take lock:");
    expect(defaultParts.contract).toContain("I2VA Delta-first motion:");
    expect(defaultParts.contract).toContain("Audio section hygiene");
    expect(defaultParts.task).toContain("PRIVATE THINKING WORKSHEET");
    expect(defaultParts.task).toContain("IMAGE GROUND TRUTH");
    expect(defaultParts.task).toContain("A→B ROUTE, ORIENTATION TURN, OBSTACLES & TIME BUDGET");
    expect(defaultParts.contract).not.toContain("DETAILED CINEMATIC EXPANSION GATE");
    // I2VA uses elastic Delta-first budgets (Frame 0 already carries static look); T2VA keeps generous world-building budgets
    expect(strataH3WordGuidance("I2VA", 5, "detailed-cinematic")).toEqual({ min: 150, max: 360 });
    expect(strataH3WordGuidance("I2VA", 10, "detailed-cinematic")).toEqual({ min: 300, max: 580 });
    expect(strataH3WordGuidance("I2VA", 15, "detailed-cinematic")).toEqual({ min: 420, max: 820 });
    expect(strataH3WordGuidance("T2VA", 5, "detailed-cinematic")).toEqual({ min: 280, max: 420 });
    expect(strataH3WordGuidance("T2VA", 10, "detailed-cinematic")).toEqual({ min: 380, max: 580 });
    expect(strataH3WordGuidance("T2VA", 15, "detailed-cinematic")).toEqual({ min: 480, max: 720 });

    const fl2vaParts = strataH3InstructionParts({
      ...req,
      h3PromptMode: "FL2VA",
      imagePaths: ["first.png", "last.png"]
    }, settings, "", "en");
    expect(fl2vaParts.contract).toContain("Pair each person across both frames by stable visual traits");
    expect(fl2vaParts.contract).toContain("never by screen side or pixel size");

    const r2vParts = strataH3InstructionParts({
      ...req,
      h3PromptMode: "R2V",
      imagePaths: ["ref1.png", "ref2.png"]
    }, settings, "", "en");
    expect(r2vParts.contract).toContain("Give every supplied asset ONE clear, stable job");

    const customSettings = {
      ...settings,
      h3PromptPresets: { ...settings.h3PromptPresets, "detailed-cinematic": "CUSTOM DIRECTOR STYLE: crisp handheld documentary pacing." }
    };
    const customParts = strataH3InstructionParts(req, customSettings, "", "en");
    expect(customParts.sourceData).toContain("CUSTOM DIRECTOR STYLE: crisp handheld documentary pacing.");
    // Single source of truth: default Settings text is sent verbatim to Strata without hidden overrides.
    expect(defaultParts.sourceData).toContain(defaultH3PromptPresets["detailed-cinematic"]);
  });

  it("migrates untouched legacy 26B default presets while preserving user-edited text and exposes all 11 skills for Settings inspection", () => {
    const legacyDetailed = "Create the most fully developed, production-ready H3 prompt among the available presets.\n...\nReturn only the final H3 prompt.";
    expect(isLegacyDefaultH3PromptPreset("detailed-cinematic", legacyDetailed)).toBe(true);
    expect(isLegacyDefaultH3PromptPreset("detailed-cinematic", "My custom style rule.")).toBe(false);
    expect(isLegacyDefaultH3PromptPreset("detailed-cinematic", defaultH3PromptPresets["detailed-cinematic"])).toBe(false);
    expect(h3CorePromptPresetOrder).toEqual([
      "detailed-cinematic",
      "official-storyboard",
      "continuous-motion",
      "beat-storyboard",
      "annotation-revision",
      "multi-reference"
    ]);

    const inspected = describeH3PromptSkillsForInspection();
    expect(inspected).toHaveLength(13);
    for (const skill of inspected) {
      expect(skill.triggerSummary.trim().length).toBeGreaterThan(10);
      expect(skill.rulesText.trim().length).toBeGreaterThan(40);
    }
    const scaleInspected = inspected.find((s) => s.id === "scale-world-craft")!;
    expect(scaleInspected.rulesText).toContain("Two-person identity isolation & Inverse Scale Framing");
    expect(scaleInspected.rulesText).toContain("Front-loaded 7.5-head adult anatomy lock");
    expect(scaleInspected.rulesText).toContain("Giant hand pickup");
    expect(scaleInspected.rulesText).toContain("moving tongue");
    expect(scaleInspected.rulesText).toContain("Every-beat tight ratio against high-contrast landmarks");
    expect(scaleInspected.rulesText).toContain("Giant cropped-body skeletal integrity");
    expect(scaleInspected.rulesText).toContain("Bilateral sole-to-sole contact");
    expect(scaleInspected.rulesText).toContain("Single-limb interdigital cleft");
    expect(scaleInspected.rulesText).toContain("Tight clothing, waistband & pocket entry");
    expect(scaleInspected.rulesText).toContain("Oral interior teeth & chewing spatial layering");
  });

  it("handles real scale failure cases: waistband V-gap, sole-to-sole sandwich, surface-eye-level anti-overhead, local-horizon face & oral teeth layering", () => {
    const settings = createDefaultState().settings;
    const makeParts = (prompt: string) => strataH3InstructionParts({
      prompt,
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: ["ref.png"]
    }, settings, "", "en");

    // Case 1: Waistband / clothing gap (anti cloth clipping)
    const waistband = makeParts(
      "The tiny girl (18 years old real scaled down adult) grabs the giant girl's underwear elastic waistband and tries squeezing inside while the giant pulls back the elastic waistband."
    );
    expect(waistband.contract).toContain("Tight clothing, waistband & pocket entry (3D held-open V-gap");
    expect(waistband.contract).toContain("climbing OVER the top elastic rim");

    // Case 3: Sole-to-sole bilateral sandwich (posture-aware contact + anti-fusion) + inverted subject typo self-correction
    const soles = makeParts(
      "Camera fly close to the tiny girl climbing on giant girl's toes with an extremely low angle. Then the giant girl get sandwiched by the giant soles and toes (sole to sole, two foot sandwiched the tiny girl)."
    );
    expect(soles.contract).toContain("Bilateral sole-to-sole contact");
    expect(soles.contract).toContain("the giant foot on screen-left");
    expect(soles.contract).toContain("curved outer edges, arches, heels, and toe profiles");
    expect(soles.contract).toContain("Silently fix draft typos/slips");

    // Case 3b: Single-limb interdigital cleft ('between big toe and second toe' — chirality-safe anti symmetry & anti extra-toe)
    const toeGap = makeParts(
      "The tiny girl is climbing and squeezing between the gap of giant girl's big toe and second toe."
    );
    expect(toeGap.contract).toContain("Single-limb interdigital cleft");
    expect(toeGap.contract).toContain("ONLY the giant foot on screen-left");
    expect(toeGap.contract).toContain("big toe is on the INNER edge toward center frame");
    expect(toeGap.contract).toContain("Screen-space 'between', chirality & 3D inward-profile deconstruction");

    // Case 4: Near eyebrow low-angle (anti-overhead, Frame-0 smooth push-in, anti-face-deformation & character isolation)
    const eyebrow = makeParts(
      "Camera fly close to the tiny girl(note: a real life scaled down human adult girl, age 18, NOT a figure, keep her size unchanged) near giant girl's eyebrow with an extremely low angle close to tiny girl's perspective. The tiny girl climbs on giant girl's nose and hugs her tongue."
    );
    expect(eyebrow.contract).toContain("True surface-eye-level low angle & smooth push-in");
    expect(eyebrow.contract).toContain("open at `<Picture 1>`'s real framing");
    expect(eyebrow.contract).toContain("NEVER 'tiny girl' or 'figure'");
    expect(eyebrow.contract).toContain("Local-horizon macro framing on giant face/body (anti-face-deformation)");
    expect(eyebrow.contract).toContain("Every-beat tight ratio against high-contrast landmarks");

    // Case 6: 5 mm ice cream + mouth entry + teeth chewing + reverse orbit retention + action semantics
    const oralChew = makeParts(
      "The tiny girl (only 5 mm tall) climbs on chocolate ice cream, dogging the giant girl's tongue; camera flies into giant girl's mouth and arcs 180 degrees around so we can see outside while giant teeth chew the food."
    );
    expect(oralChew.activeSkillIds).toEqual(expect.arrayContaining([
      "scale-world-craft",
      "camera-threshold-entry",
      "camera-precision",
      "multi-subject-blocking",
      "physical-action-continuity"
    ]));
    expect(oralChew.contract).toContain("Oral interior teeth & chewing spatial layering");
    expect(oralChew.contract).toContain("Inside-looking-out 180° reverse orbit");
    expect(oralChew.contract).toContain("late camera trajectory");
    expect(oralChew.contract).toContain("Exact arc shot / orbit");
    expect(oralChew.contract).toContain("Preserve exact actor, target, verb meaning, direction, and repetition");

    // Case 7: Sock / enclosed shoe-interior physics & bare-foot weight-bearing craft
    const shoeInterior = makeParts(
      "Inside the giant woman's sneaker, the tiny adult woman stands on the insole as a white cotton socked foot slides in and curls its toes slowly."
    );
    expect(shoeInterior.contract).toContain("Giant foot, sole weight-bearing physics & lower-body stability");
    expect(shoeInterior.contract).toContain("Sock tension & enclosed shoe-interior physics");
    expect(shoeInterior.contract).toContain("ankle collar as the sole directional light opening");

    // Case 8: Throat entry & swallowing 3-stage peristaltic physics + closing-mouth lighting causality + anti-eye-bleed + camera-threshold-entry adverb trigger
    const swallowScene = makeParts(
      "The tiny adult woman balances on the giant woman's wet tongue as the camera flies deep into her mouth and throat while the mouth slowly closes and the giant looks down during a slow swallow."
    );
    expect(swallowScene.activeSkillIds).toContain("camera-threshold-entry");
    expect(swallowScene.contract).toContain("Viewport-only rule (beats eyeballs sprouting inside cavities/clothes)");
    expect(swallowScene.contract).toContain("Oral interior teeth & chewing spatial layering, wet mucosal lighting & anti-hallucination");
    expect(swallowScene.contract).toContain("NEVER write off-screen giant sensory words ('looks', 'watches', 'gaze', 'eyes', 'face')");
    expect(swallowScene.contract).toContain("Throat entry & swallowing mechanics");
    expect(swallowScene.contract).toContain("narrow frontal daylight smoothly into dim warm translucent glow");
    expect(swallowScene.contract).toContain("Example (oral interior + wet lighting + tongue balance)");

    // Case 9: Universal DiT failure-mode guards (posture sit/stand, occlusion permanence, grip contact, silent lip/gaze lock & anti-flicker exposure)
    const ditGuardScene = makeParts(
      "Close-up as a woman rises from the wooden chair, walks behind a concrete pillar and emerges on the right, holding a ceramic mug while gazing quietly out the window."
    );
    expect(ditGuardScene.contract).toContain("Posture transitions (sit/stand/kneel/crouch");
    expect(ditGuardScene.contract).toContain("Object permanence across occlusion");
    expect(ditGuardScene.contract).toContain("Grip, hand-holding & held-object permanence");
    expect(ditGuardScene.contract).toContain("Silent lip stillness & gaze-target lock");
    // Plain I2VA brief without explicit realism cues skips unsolicited visual-realism micro-texture rules
    expect(ditGuardScene.activeSkillIds).not.toContain("visual-realism");
    // Explicit realism cue activates Real light & anti-flicker exposure
    const realismScene = makeParts("Live-action close-up as a woman rises from the wooden chair near the sunlit window.");
    expect(realismScene.contract).toContain("Real light & anti-flicker exposure");

    // Silent lip stillness must NOT fire when the brief contains spoken dialogue
    const speakingScene = makeParts(
      'Close-up as the woman looks out the window and says: "I will be right back."'
    );
    expect(speakingScene.contract).not.toContain("Silent lip stillness & gaze-target lock");

    // Case 10: Intimate contact skill + scale-paired enclosed crevice + NSFW LoRA synergy (and suppresses closed-lip stillness)
    const kissScene = makeParts(
      "Close-up of two adults facing each other, gently kissing in warm bedside lamp light."
    );
    expect(kissScene.activeSkillIds).toContain("intimate-contact-craft");
    expect(kissScene.contract).toContain("Close kissing anatomy");
    expect(kissScene.contract).toContain("Dual-body boundary separation");
    expect(kissScene.contract).not.toContain("Silent lip stillness & gaze-target lock");

    const scaleIntimateScene = strataH3InstructionParts({
      prompt: "The tiny adult woman slides between the giantess's bare breasts into the warm cleavage while the camera glides inside as the giantess breathes deeply.",
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: ["ref.png"],
      videoLoras: [{
        id: "minimax-h3-hmnsfw-extreme-realism-v3",
        name: "HMNSFW Extreme Realism v3",
        filename: "HMNSFW-Extreme-Realism.safetensors",
        strength: 0.8,
        purpose: "content"
      }]
    }, settings, "", "en");
    expect(scaleIntimateScene.activeSkillIds).toEqual(expect.arrayContaining([
      "scale-world-craft",
      "camera-threshold-entry",
      "intimate-contact-craft"
    ]));
    expect(scaleIntimateScene.contract).toContain("Scale-paired intimate terrain & enclosed body-space physics");
    expect(scaleIntimateScene.contract).toContain("Viscoelastic soft-tissue compression");
    expect(scaleIntimateScene.sourceData).toContain("FL2VA/Ref2VA adult realism adapter");
    expect(scaleIntimateScene.contract).not.toContain("Silent lip stillness & gaze-target lock");

    // Adult/intimate LoRAs (HMNSFW Extreme Realism v3, Mystic XXX v5, Unlocked V3, Kissing Together)
    // auto-activate intimate-contact-craft and suppress Silent lip stillness even when the text brief is brief/neutral.
    for (const lora of [
      { id: "minimax-h3-hmnsfw-extreme-realism-v3", name: "HMNSFW Extreme Realism v3", filename: "HMNSFW-Extreme-Realism.safetensors" },
      { id: "minimax-h3-mystic-xxx-v5-fl2va", name: "Mystic XXX v5 · FL2VA", filename: "MysticXXX_MMH3-V5.safetensors" },
      { id: "minimax-h3-mystic-xxx-v5-ref2va", name: "Mystic XXX v5 · Ref2VA", filename: "MysticXXX_MMH3-V5-ref2va.safetensors" },
      { id: "minimax-h3-unlocked-v3", name: "MiniMax H3 NSFW Unlocked V3", filename: "Minimax_H3_Unlocked_V3.safetensors" },
      { id: "minimax-h3-kissing-together-v1", name: "Kissing Together v1 · H3", filename: "kissing_together_v1.safetensors" }
    ]) {
      const autoParts = strataH3InstructionParts({
        prompt: "She leans closer on the bed in warm evening light.",
        modelId: "minimax_h3_fl2va",
        mode: "h3-vision",
        h3PromptMode: "I2VA",
        h3PromptPreset: "detailed-cinematic",
        h3DurationSeconds: 10,
        imagePaths: ["ref.png"],
        videoLoras: [{ ...lora, strength: 0.8, purpose: "content" }]
      }, settings, "", "en");
      expect(autoParts.activeSkillIds, lora.id).toContain("intimate-contact-craft");
      expect(autoParts.contract, lora.id).not.toContain("Silent lip stillness & gaze-target lock");
    }

    // Non-adult utility LoRAs (VBVR Pro V2, Speed Slider, MPOV) must NOT falsely trigger intimate-contact-craft.
    const utilityParts = strataH3InstructionParts({
      prompt: "A woman walks steadily across a sunlit wooden room.",
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: ["ref.png"],
      videoLoras: [
        { id: "minimax-h3-vbvr-pro-v2", name: "H3 VBVR Pro V2", filename: "H3_VBVR_Pro-V2.safetensors", strength: 1, purpose: "motion" },
        { id: "minimax-h3-speed-slider-v1", name: "H3 Motion Speed Slider v1.1", filename: "H3_speed_slider_1.1.safetensors", strength: -2, purpose: "motion" },
        { id: "minimax-h3-mpov-v1", name: "MMH3 First-Person POV (MPOV)", filename: "MMH3-MPOV.safetensors", strength: 0.8, purpose: "motion" }
      ]
    }, settings, "", "en");
    expect(utilityParts.activeSkillIds).not.toContain("intimate-contact-craft");
  });

  it("injects community-proven camera sub-rules selectively (dolly vs zoom, static, tracking, crane, handheld, rack focus, whip pan, POV)", () => {
    const base = {
      supplementalContext: "",
      mode: "I2VA" as const,
      preset: "detailed-cinematic" as const,
      durationSeconds: 10,
      hasReferenceMedia: true
    };
    const cases: Array<[string, string]> = [
      ["Slow dolly-in toward the doorway with noticeable background parallax.", "Physical dolly (push-in / pull-out) vs optical zoom"],
      ["Static tripod shot of the cyclist crossing the bridge.", "Locked-off static camera (beats I2VA/T2VA floating drift)"],
      ["Tracking shot moving laterally alongside the runner along the pier.", "Tracking / follow / truck shot"],
      ["Crane up from the alley to reveal the sunlit rooftops.", "Bounded crane / jib / pedestal elevation"],
      ["Subtle documentary handheld camera following the chef.", "Restrained handheld / documentary feel"],
      ["Rack focus from the foreground coffee cup to her eyes.", "Rack focus / depth-of-field handoff"],
      ["Fast whip pan from the ringing phone to the open door.", "Anchored whip pan (beats ghosting and face morphing)"],
      ["First-person POV hands opening the wooden toolbox on a bench.", "True first-person POV (beats accidental third-person)"]
    ];
    for (const [prompt, expectedPhrase] of cases) {
      const ctx = { ...base, sourcePrompt: prompt };
      const skills = selectH3PromptSkills(ctx);
      expect(skills.map((s) => s.id)).toContain("camera-precision");
      const rendered = formatH3PromptSkills(skills, ctx);
      expect(rendered).toContain("Single-trajectory discipline & anti-treadmill rule");
      expect(rendered).toContain(expectedPhrase);
    }

    // Ordinary action brief with no camera terms must NOT trigger camera-precision
    const plainSkills = selectH3PromptSkills({
      ...base,
      sourcePrompt: "A woman walks across a quiet wooden room and opens the window."
    }).map((s) => s.id);
    expect(plainSkills).not.toContain("camera-precision");

    // Macro visual realism triggers subtype-selective skin, lips/eyes, fabric & lens craft (skipped for anime)
    const macroCtx = {
      ...base,
      sourcePrompt: "100mm macro close-up of her lips and eyes with visible skin pores, peach fuzz, and woven denim jacket collar."
    };
    const macroSkills = selectH3PromptSkills(macroCtx);
    expect(macroSkills.map((s) => s.id)).toContain("visual-realism");
    const macroRendered = formatH3PromptSkills(macroSkills, macroCtx);
    expect(macroRendered).toContain("Camera-distance & focal-plane gating");
    expect(macroRendered).toContain("Unretouched skin micro-topography & subsurface scattering");
    expect(macroRendered).toContain("Close-up lips, moisture & eye realism");
    expect(macroRendered).toContain("Tactile fabric weave & physical materiality");
    expect(macroRendered).toContain("Optical lens discipline");

    // Sole/foot macro with distant background face MUST NOT trigger lip/eye macro sub-rule
    const soleMacroCtx = {
      ...base,
      sourcePrompt: "Extreme macro surface realism on the giant woman's bare sole where the tiny woman walks, while the giant's face looms far in the background."
    };
    const soleRendered = formatH3PromptSkills(selectH3PromptSkills(soleMacroCtx), soleMacroCtx);
    expect(soleRendered).toContain("Camera-distance & focal-plane gating");
    expect(soleRendered).toContain("Unretouched skin micro-topography & subsurface scattering");
    expect(soleRendered).not.toContain("Close-up lips, moisture & eye realism");

    // Oral/throat interior must NEVER inject eyeball/iris/waterline realism tokens
    const oralMacroCtx = {
      ...base,
      sourcePrompt: "Extreme macro realism on the giant woman's wet tongue as the camera glides deep into her throat while she looks down."
    };
    const oralRendered = formatH3PromptSkills(selectH3PromptSkills(oralMacroCtx), oralMacroCtx);
    expect(oralRendered).not.toContain("Close-up lips, moisture & eye realism");
    expect(oralRendered).not.toContain("eyelashes");
  });

  it("passes the Two-Layer H3 Harness Audit (Layer 1 Qwen teacher hygiene + Layer 2 MiniMax H3 output contract)", async () => {
    const { auditH3Layer1Instructions, auditH3Layer2Output } = await import("../src/core/prompts/h3/layer-audit.js");
    const settings = createDefaultState().settings;

    // Layer 1: every built-in preset, every skill, and every compiled mode passes cleanly
    const layer1 = auditH3Layer1Instructions(settings);
    expect(layer1.issues).toEqual([]);
    expect(layer1.passed).toBe(true);
    expect(layer1.stats.skillCount).toBe(13);
    expect(layer1.stats.corePresetCount).toBe(6);

    // Layer 2: catches all real Qwen→H3 boundary failures
    const badOutput = [
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "integrated_multimodal_description:",
      "At 0.00 seconds, <Picture 1> (from [Shot 1]) is fully referenced. The camera Push In steadily on a giant 18-year-old woman and a tiny girl (tiny figure) with small legs and tiny feet hovering in mid-air before she drops down from mid-air onto the surface and squeezes through closed fabric as they enlarge together at the identical rate. The giant face with fine vertical lip lines looms in the deep upper background and pores remain temporally locked. [Push in] named speaker (S1) says: <d>[English] Hello</d>. NOT a toy, no jitter.",
      "overall_soundscape:",
      "Rain taps on glass. Her spoken line carries clear voice intimacy. No music.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const badReport = auditH3Layer2Output(badOutput, {
      mode: "I2VA",
      sourcePrompt: "tiny girl(note: age 18, NOT a figure) walking on giant girl's thigh"
    });
    expect(badReport.passed).toBe(false);
    const codes = badReport.issues.map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining([
      "l2-leak-meta-boilerplate",
      "l2-literal-named-speaker",
      "l2-ungrammatical-camera-token",
      "l2-legacy-hailuo-bracket-tag",
      "l2-negative-channel-leak",
      "l2-toy-prior-leak",
      "l2-impossible-shortcut-clipping",
      "l2-distant-face-macro-hallucination",
      "l2-main-missing-shot1-start",
      "l2-soundscape-format-leak",
      "l2-soundscape-speech-leak",
      "l2-cross-character-age-bleed",
      "l2-tiny-token-chibi-spam",
      "l2-unrequested-floating-drop"
    ]));

    // Layer 2: clean MiniMax H3 prompt passes with zero issues
    const goodOutput = [
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "integrated_multimodal_description:",
      "[Shot 1] In one continuous unbroken shot, the lens opens at <Picture 1>'s framing and glides smoothly forward and downward to the eye level of the slender adult woman in the dark skirt—realistic 7.5-to-8-head tall adult proportions, long slender limbs—as she steps forward across the colossal expanse of the giant woman's bare thigh with crisp contact shadows.",
      "overall_soundscape:",
      "Delicate dry footsteps tapping against smooth skin beneath slow warm breathing.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const goodReport = auditH3Layer2Output(goodOutput, {
      mode: "I2VA",
      sourcePrompt: "tiny girl(note: age 18, NOT a figure) walking on giant girl's thigh"
    });
    expect(goodReport.issues).toEqual([]);
    expect(goodReport.passed).toBe(true);

    // Layer 2: catches 'small figure' toy slip, 'No teeth, no lips' positive-only leak, and post-entry off-screen giant eyes inside enclosed throat
    const enclosedEyeOutput = [
      "integrated_multimodal_description:",
      "[Shot 1] The camera glides deeper into the throat. No teeth, no lips, no outer air remain in frame as the giant woman's eyes look down at her small figure.",
      "overall_soundscape:",
      "Warm hollow breath.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const enclosedReport = auditH3Layer2Output(enclosedEyeOutput, {
      mode: "T2VA",
      sourcePrompt: "tiny girl stands on tongue, camera flies deep into giant girl mouth and throat while giant girl is looking down"
    });
    expect(enclosedReport.passed).toBe(false);
    expect(enclosedReport.issues.map((i) => i.code)).toEqual(expect.arrayContaining([
      "l2-negative-channel-leak",
      "l2-toy-prior-leak",
      "l2-enclosed-offscreen-eyes"
    ]));

    // Layer 2: catches 'smaller figure', literal 'Viewport-only.' / Chinese meta-rule leak, and shorthand timestamps in overall_soundscape
    const realLiveSlips = [
      "integrated_multimodal_description:",
      "[Shot 1] 6.08–8.10s: Viewport-only. She becomes a smaller figure near the far edge. 巨人的面部与任何外部感官词完全不出现在画面或声音描述中。",
      "overall_soundscape:",
      "At 0s muffled breathing rises. From 2s soft footsteps echo.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const slipReport = auditH3Layer2Output(realLiveSlips, {
      mode: "T2VA",
      sourcePrompt: "tiny girl climbs inside clothing"
    });
    expect(slipReport.passed).toBe(false);
    expect(slipReport.issues.map((i) => i.code)).toEqual(expect.arrayContaining([
      "l2-leak-meta-boilerplate",
      "l2-toy-prior-leak",
      "l2-soundscape-format-leak"
    ]));
  });

  it("parses ZOOM_CROP coordinates cleanly and pads full-resolution crop rects safely", async () => {
    const { computePaddedCropRect, parseStrataZoomCropRequest } = await import("../src/core/strata-vision-crop.js");

    expect(parseStrataZoomCropRequest("ZOOM_CROP: [420, 610, 470, 690]", 1)).toEqual({
      imageIndex: 0,
      box: { x1: 420, y1: 610, x2: 470, y2: 690 }
    });
    expect(parseStrataZoomCropRequest("Let me zoom in on the tiny subject.\n`ZOOM_CROP: [420, 610, 470, 690].`", 1)).toEqual({
      imageIndex: 0,
      box: { x1: 420, y1: 610, x2: 470, y2: 690 }
    });
    expect(parseLazySkillLoadRequest("Loading needed skill.\n`LOAD_SKILLS: scale-world-craft`", ["scale-world-craft"])).toEqual(["scale-world-craft"]);
    expect(parseStrataZoomCropRequest("<think>Tiny person on thigh is too small.</think>\n```text\nZOOM_CROP: Picture 2 [0.1, 0.2, 0.25, 0.35]\n```", 2)).toEqual({
      imageIndex: 1,
      box: { x1: 100, y1: 200, x2: 250, y2: 350 }
    });
    // Reject out-of-range attachment, degenerate/full-frame box, or real H3 output
    expect(parseStrataZoomCropRequest("ZOOM_CROP: 3 [100, 100, 200, 200]", 2)).toBeNull();
    expect(parseStrataZoomCropRequest("ZOOM_CROP: [0, 0, 980, 980]", 1)).toBeNull();
    expect(parseStrataZoomCropRequest("ZOOM_CROP: [500, 500, 502, 502]", 1)).toBeNull();
    expect(parseStrataZoomCropRequest("integrated_multimodal_description: [Shot 1] ZOOM_CROP: [100, 100, 200, 200]", 1)).toBeNull();

    // Small 5% target on a 2048x1152 frame gets generous context padding and stays inside bounds
    const rect = computePaddedCropRect({ x1: 450, y1: 880, x2: 490, y2: 960 }, 2048, 1152);
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.y).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.width).toBeLessThanOrEqual(2048);
    expect(rect.y + rect.height).toBeLessThanOrEqual(1152);
    expect(rect.width).toBeGreaterThanOrEqual(192);
    expect(rect.height).toBeGreaterThanOrEqual(192);
  });

  it("does not let an opening output-language directive override Chinese dialogue language lock", async () => {
    const { extractH3DialogueLocks } = await import("../src/core/h3-dialogue.js");
    const locks = extractH3DialogueLocks("用英文。靠近镜头的男子把球杆靠在桌边，转头问花衬衣男子“你拿走了吗？”");
    expect(locks).toHaveLength(1);
    expect(locks[0]?.language).toBe("Chinese");
    expect(locks[0]?.text).toBe("你拿走了吗？");
  });

  it("highlights unbracketed timestamps, unnumbered continuations, R2V tags and dialogue in Rich Prompt HTML", async () => {
    const { renderRichPromptHtml } = await import("../src/renderer/pages/create/rich-prompt.js");
    const sample = [
      "subject_definitions:",
      "<Subject 1>: adult woman in blue coat. <Audio 1>: soft coastal wind.",
      "integrated_multimodal_description:",
      "[Shot 1] Continuation of the preceding segment. 0–2.5s: she glances over her shoulder as 00:02.50 – 00:05.00. passes smoothly, saying (S1) <d>[Chinese] 走吧</d>.",
      "overall_soundscape:",
      "Gentle surf.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const html = renderRichPromptHtml(sample);
    expect(html).toContain('<span class="create-rich-section">subject_definitions:</span>');
    expect(html).toContain('<span class="create-rich-ref">&lt;Subject 1&gt;</span>');
    expect(html).toContain('<span class="create-rich-ref">&lt;Audio 1&gt;</span>');
    expect(html).toContain('<span class="create-rich-continuity">Continuation of the preceding segment.</span>');
    expect(html).toContain('<span class="create-rich-time">[Shot 1]</span>');
    expect(html).toContain('<span class="create-rich-time">00:02.50 – 00:05.00.</span>');
    expect(html).toContain('<span class="create-rich-say">(S1)</span>');
    expect(html).toContain('<span class="create-rich-say">&lt;d&gt;[Chinese] 走吧&lt;/d&gt;</span>');
  }, 15000);

  it("prevents giant face-to-foot contortion, distant cheek macro, laughing closed-lip leak, and unrequested dialogue on scale foot briefs", async () => {
    const {
      auditH3Layer2Output,
      filterSevereH3Layer2RepairIssues,
      sanitizeH3Layer2MechanicalSlips
    } = await import("../src/core/prompts/h3/layer-audit.js");
    const settings = createDefaultState().settings;
    const realBrief = [
      "Camera fly close to the tiny girl(note: a real life scaled down human adult girl, age 18, NOT figure, NOT toy, keep her size unchanged), Camera fly close to an extremely low angle close to the tiny girl meanwhile we can see giant girl's face and foot. The giant girl is taking off her shoes and putting her foot on the ground near tiny girl and almost stepping on the tiny girl. The giant girl is laughing and looking at the tiny girl. The tiny girl is climbing up on giant girl's foot(sock). The giant girl is laughing and looking at the tiny girl.",
      "Live-action photographic texture with unretouched natural skin pores, delicate peach fuzz, subtle subsurface scattering, visible interlocking fabric weave with fine stray fibers, grounded contact shadows, and soft directional light with gradual highlight roll-off.",
      "Extreme macro surface realism focused strictly on what sits closest to the lens: crisp natural skin topography (visible fine pores, organic creases, delicate peach fuzz, subtle subsurface scattering along lit edges) and tactile foreground fabric weave or moisture detail strictly on in-focus surfaces, with soft directional light and gradual specular roll-off.",
      "Ultra-low-angle wide-macro probe lens skimming close to the surface, keeping the foreground subject sharp with deep readable environmental depth behind.",
      "non_diegetic_music: N/A"
    ].join("\n");

    const parts = strataH3InstructionParts({
      prompt: realBrief,
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 15,
      imagePaths: ["porch.png"]
    }, settings, "", "en");

    // Layer 1: non_diegetic_music: N/A must NOT falsely trigger dialogue-audio or bait Chinese <d> dialogue
    expect(parts.activeSkillIds).not.toContain("dialogue-audio");
    expect(parts.task).toContain("NO DIALOGUE REQUESTED");
    expect(parts.task).not.toContain("<d>[Chinese]");
    // Layer 1: laughing brief must NOT trigger Silent lip stillness
    expect(parts.contract).not.toContain("Silent lip stillness & gaze-target lock");
    // Layer 1: skeletal column separation & anti-contortion rules must be present
    expect(parts.contract).toContain("Preserve each person's actual posture and distance");
    expect(parts.contract).toContain("distant faces soft");

    // Layer 2: catches all 3 severe defects from the real broken output
    const brokenOutput = [
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "integrated_multimodal_description:",
      "[Shot 1] In one continuous unbroken shot, at 1.80–4.20s the camera stays low beside her bare socked foot while keeping the giant woman's face visible in the upper frame, smiling broadly with warm subsurface scattering along the lit cheek edge and peach fuzz catching the sidelight. The giant woman says: <d>[Chinese] 哎呀，别怕。</d> At 4.20–8.60s the giant woman leans closer, looking down while warm breath rolling across the lens surrounds the climb.",
      "overall_soundscape:",
      "Soft wooden porch ambience and gentle distant laughter.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");

    const sanitized = sanitizeH3Layer2MechanicalSlips(brokenOutput, { mode: "I2VA", sourcePrompt: realBrief });
    expect(sanitized).toContain("socked foot");
    expect(sanitized).not.toContain("bare socked foot");

    const brokenAudit = auditH3Layer2Output(sanitized, { mode: "I2VA", sourcePrompt: realBrief });
    expect(brokenAudit.passed).toBe(false);
    const severeCodes = filterSevereH3Layer2RepairIssues(brokenAudit.issues).map((i) => i.code);
    expect(severeCodes).toEqual(expect.arrayContaining([
      "l2-distant-face-macro-hallucination",
      "l2-giant-face-foot-contortion",
      "l2-invented-unrequested-dialogue"
    ]));

    // Clean anatomically sound version passes with zero issues
    const cleanOutput = [
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "integrated_multimodal_description:",
      "[Shot 1] In one continuous unbroken shot opening from <Picture 1>'s real framing, at 0.00–2.40s the wide-macro lens glides smoothly forward and downward along the sunlit wooden porch plank toward the scaled-down adult woman (realistic 7.5-to-8-head adult proportions, grounded contact shadows on the weathered grain) while the giant woman's hand reaches down from her upright seated posture to slip off her black loafer, setting it aside and revealing her white ribbed sock. At 2.40–7.50s the giant woman lowers her colossal white-socked foot onto the plank beside the scaled-down adult woman—interlocking ribbed knit weave, stray cotton fibers, and deep shadow looming inches from the lens in a close near-step—while far above her upright seated knees and torso in the soft upper background, the giant woman gazes downward laughing softly. At 7.50–15.08s the scaled-down adult woman braces her palms into the warm ribbed knit weave and climbs steadily up onto the giant instep as the lens tracks smoothly along the climb, keeping the foreground sock fibers and timber grain sharp with deep readable porch depth behind.",
      "overall_soundscape:",
      "Crisp micro footsteps on wood grain, leather creaks, deep low-frequency foot placement thud, soft cotton knit rustle, and distant warm laughter in quiet daylight room ambience.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const cleanAudit = auditH3Layer2Output(cleanOutput, { mode: "I2VA", sourcePrompt: realBrief });
    expect(cleanAudit.issues).toEqual([]);
    expect(cleanAudit.passed).toBe(true);

    // Explicit user request to bend down and speak must NOT trigger false positives
    const explicitBendAndSpeak = "Tiny woman stands near giant woman's foot; giant woman bends down close to look at her and says \"Watch out!\".";
    const explicitOutput = [
      "integrated_multimodal_description:",
      "[Shot 1] The giant woman bends down closer toward the floor and says (S1): <d>[English] Watch out!</d>.",
      "overall_soundscape:",
      "Quiet wooden room tone.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const explicitAudit = auditH3Layer2Output(explicitOutput, { mode: "T2VA", sourcePrompt: explicitBendAndSpeak });
    expect(explicitAudit.issues.map((i) => i.code)).not.toEqual(expect.arrayContaining([
      "l2-giant-face-foot-contortion",
      "l2-invented-unrequested-dialogue"
    ]));
  });

  it("prevents sock erasure in both Layer-1 rules and Layer-2 audit when foot/toes appear on a socked character", async () => {
    const {
      auditH3Layer2Output,
      filterSevereH3Layer2RepairIssues
    } = await import("../src/core/prompts/h3/layer-audit.js");
    const settings = createDefaultState().settings;

    // Case A: brief explicitly mentions sock + foot/toes -> sock-locked rule & socked example (never bare foot example)
    const sockedBrief = "Giant girl lowers her white-socked foot down beside the tiny woman and wiggles her toes.";
    const sockedParts = strataH3InstructionParts({
      prompt: sockedBrief,
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: ["socked.png"]
    }, settings, "", "en");
    expect(sockedParts.contract).toContain("socked/stockinged anti-erasure lock");
    expect(sockedParts.contract).toContain("Example (socked giant foot descent)");
    expect(sockedParts.contract).not.toContain("Example (giant foot descent): Unbroken ground-level wide-macro as an expanding shadow sweeps oak planks under a descending giant bare foot");

    // Case B: brief only mentions foot/toes (sock only visible in <Picture 1>) -> Layer-1 checks <Picture 1> footwear first
    const implicitSockBrief = "Camera moves low near tiny woman beside giant girl's foot and toes.";
    const implicitParts = strataH3InstructionParts({
      prompt: implicitSockBrief,
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: ["socked.png"]
    }, settings, "", "en");
    expect(implicitParts.contract).toContain("bare vs socked/stockinged vs shod on the actual foot");
    expect(implicitParts.contract).toContain("Preserve worn fabric");
    expect(implicitParts.contract).toContain("Ignore footwear merely held or nearby");
    expect(implicitParts.contract).not.toContain("foot descent");

    // Layer-2 catches bare-foot/skin drift EVEN when brief never wrote 'sock' (only <Picture 1> -> prompt mentioned white ribbed socks first)
    const driftedOutput = [
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "integrated_multimodal_description:",
      "[Shot 1] Opening from <Picture 1>, the giant woman wears white ribbed socks beside the scaled-down adult woman. At 3.00–6.00s she slips off her shoe, releasing warm skin into the daylight as dermal ridges press the plank and her toes spread wide.",
      "overall_soundscape:",
      "Soft wooden porch ambience.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const driftedAudit = auditH3Layer2Output(driftedOutput, { mode: "I2VA", sourcePrompt: implicitSockBrief });
    expect(driftedAudit.passed).toBe(false);
    expect(filterSevereH3Layer2RepairIssues(driftedAudit.issues).map((i) => i.code)).toContain("l2-sock-erasure-bare-foot-leak");

    // Explicit sock removal must NOT be flagged
    const removalBrief = "Giant girl pulls off her white sock to show her bare foot beside the tiny woman.";
    const removalOutput = [
      "integrated_multimodal_description:",
      "[Shot 1] The giant woman pulls off her white sock, revealing her bare foot and natural dermal ridges.",
      "overall_soundscape:",
      "Soft fabric rustle.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const removalAudit = auditH3Layer2Output(removalOutput, { mode: "T2VA", sourcePrompt: removalBrief });
    expect(removalAudit.issues.map((i) => i.code)).not.toContain("l2-sock-erasure-bare-foot-leak");

    // Held sock in hand while barefoot (unmentioned in brief): must flag l2-unmentioned-prop-bleed
    // and must NOT falsely trigger l2-sock-erasure-bare-foot-leak (which would force socks onto bare feet!)
    const heldSockOutput = [
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "integrated_multimodal_description:",
      "[Shot 1] Opening from <Picture 1>, the giant woman sits holding a white sock in her hand while her bare foot rests beside the scaled-down adult woman.",
      "overall_soundscape:",
      "Quiet wooden room tone.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const heldSockAudit = auditH3Layer2Output(heldSockOutput, { mode: "I2VA", sourcePrompt: implicitSockBrief });
    expect(heldSockAudit.passed).toBe(false);
    const heldCodes = filterSevereH3Layer2RepairIssues(heldSockAudit.issues).map((i) => i.code);
    expect(heldCodes).toContain("l2-unmentioned-prop-bleed");
    expect(heldCodes).not.toContain("l2-sock-erasure-bare-foot-leak");
  });

  it("activates the single-take anti-cut lock only on explicit anti-cut requests while keeping timestamps, physical camera motion, and paced action rules", async () => {
    const {
      auditH3Layer2Output,
      filterSevereH3Layer2RepairIssues,
      sanitizeH3Layer2MechanicalSlips
    } = await import("../src/core/prompts/h3/layer-audit.js");
    const { h3SnippetDefinitions } = await import("../src/core/prompts/h3/snippets.js");
    const settings = createDefaultState().settings;
    const antiCutSnippet = h3SnippetDefinitions.find((s) => s.id === "camera-continuous-take")!;
    expect(antiCutSnippet.text).toContain("One continuous unbroken take");
    expect(antiCutSnippet.text).toContain("no editorial cut");

    // Without anti-cut command on a simple 1–2 beat I2VA brief: flows smoothly with causal connectors (no forced timestamp slicing)
    const normalParts = strataH3InstructionParts({
      prompt: "A woman walks across the wooden floor and picks up the kettle.",
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: ["room.png"]
    }, settings, "", "en");
    expect(normalParts.contract).not.toContain("Strict single-take anti-cut lock");
    expect(normalParts.contract).toContain("ONE smooth camera trajectory");
    expect(normalParts.task).toContain("rich grounded motion, tactile in-focus contact");
    expect(normalParts.task).toContain("natural causal connectors");
    expect(normalParts.task).not.toContain("explicit increasing timestamps");
    // Plain I2VA brief without explicit realism/macro cues trusts <Picture 1> instead of auto-injecting visual-realism
    expect(normalParts.activeSkillIds).not.toContain("visual-realism");

    // Multi-phase I2VA brief (with 'then') + anti-cut quick-insert snippet: activates conditional lock + inline timestamps in one unbroken paragraph
    const lockedBrief = `A woman walks across the wooden floor, picks up the kettle, and then pours tea into the cup.\n${antiCutSnippet.text}`;
    const lockedParts = strataH3InstructionParts({
      prompt: lockedBrief,
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: ["room.png"]
    }, settings, "", "en");
    expect(lockedParts.contract).toContain("Strict single-take anti-cut lock");
    expect(lockedParts.contract).toContain("with no cuts from first frame to last");
    expect(lockedParts.task).toContain("explicit increasing inline timestamps");
    expect(lockedParts.task).toContain("never split [Shot 1] into separate newline paragraphs");

    // Zero-ms sanitizer strips mid-body ', never cutting,' / 'with no cuts' (even without comma) and flattens newline timestamp paragraph breaks
    const messySingleTake = [
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "integrated_multimodal_description:",
      "[Shot 1] In one continuous unbroken camera shot with no cuts from first frame to last, from 0.00–3.50s the woman steps smoothly across the sunlit wooden floor.",
      "At 3.50–7.00s, the camera glides steadily alongside her, never cutting, as she reaches for the kettle handle with no cuts.",
      "At 7.00–10.00s, she lifts the kettle cleanly with no jitter as the lens settles.",
      "overall_soundscape:",
      "Soft wooden footsteps and quiet kitchen ambience. No score.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const cleaned = sanitizeH3Layer2MechanicalSlips(messySingleTake, { mode: "I2VA", sourcePrompt: lockedBrief });
    expect(cleaned).not.toContain("never cutting");
    expect(cleaned).not.toContain("no jitter");
    expect(cleaned).not.toContain("No score");
    expect(cleaned).toContain("0.00–3.50s");
    expect(cleaned).toContain("At 3.50–7.00s");
    expect(cleaned).toContain("At 7.00–10.00s");
    expect(cleaned).not.toMatch(/\nAt 3\.50–7\.00s/);
    expect(auditH3Layer2Output(cleaned, { mode: "I2VA", sourcePrompt: lockedBrief }).passed).toBe(true);

    // Hidden editorial cut inside explicit anti-cut single take is flagged as severe
    const hiddenCutOutput = [
      "integrated_multimodal_description:",
      "[Shot 1] In one continuous unbroken camera shot with no cuts, she walks forward and at 4.00s the camera cuts to a close-up of the kettle.",
      "overall_soundscape:",
      "Quiet room tone.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const hiddenAudit = auditH3Layer2Output(hiddenCutOutput, { mode: "T2VA", sourcePrompt: lockedBrief });
    expect(hiddenAudit.passed).toBe(false);
    expect(filterSevereH3Layer2RepairIssues(hiddenAudit.issues).map((i) => i.code)).toContain("l2-anti-cut-midbody-trigger");
  });

  it("prevents standing 180-degree foot-pivot leakage on prone/lying look-back prompts and audits impossible anatomy twists", async () => {
    const {
      auditH3Layer2Output,
      filterSevereH3Layer2RepairIssues
    } = await import("../src/core/prompts/h3/layer-audit.js");
    const settings = createDefaultState().settings;

    const proneBrief = "角色趴在床上，轻轻回头看向身后的方向。";
    const proneParts = strataH3InstructionParts({
      prompt: proneBrief,
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: ["prone.png"]
    }, settings, "", "en");

    // Layer 1: prone look-back must NOT receive the standing foot-pivot 90°/180° walk-away formula
    expect(proneParts.contract).not.toContain("Facing-to-travel pivot turn");
    expect(proneParts.contract).toContain("Human biomechanics & posture-locked kinematics");
    expect(proneParts.contract).toContain("A prone subject can lift the chin");
    expect(proneParts.task).toContain("what stays supported");

    // Layer 2: catches exorcist 180° head/body twists and lying foot-pivot
    const exorcistOutput = [
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "integrated_multimodal_description:",
      "[Shot 1] Lying face-down on the bed, she turns her body and head 180 degrees to face backward directly toward the camera.",
      "overall_soundscape:",
      "Soft fabric rustle.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const exorcistAudit = auditH3Layer2Output(exorcistOutput, { mode: "I2VA", sourcePrompt: proneBrief });
    expect(exorcistAudit.passed).toBe(false);
    expect(filterSevereH3Layer2RepairIssues(exorcistAudit.issues).map((i) => i.code)).toContain("l2-impossible-anatomy-twist");

    const lyingPivotOutput = [
      "integrated_multimodal_description:",
      "[Shot 1] Lying prone on the blanket, she pivots on one planted foot to turn around.",
      "overall_soundscape:",
      "Quiet room tone.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    expect(auditH3Layer2Output(lyingPivotOutput, { mode: "I2VA", sourcePrompt: proneBrief }).issues.map((i) => i.code))
      .toContain("l2-impossible-anatomy-twist");

    // Clean prone over-the-shoulder glance + camera 180° orbit must NOT false-positive
    const naturalProneOutput = [
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "integrated_multimodal_description:",
      "[Shot 1] In one continuous unbroken shot, lying comfortably on her stomach on the bed, she props slightly on her forearms, lifts her chin, rolls her right shoulder gently back, and glances comfortably over her shoulder while her hips and legs remain resting naturally on the blanket as the camera glides in a smooth 180-degree horizontal arc shot.",
      "overall_soundscape:",
      "Soft cotton sheet rustle and quiet room ambience.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const naturalAudit = auditH3Layer2Output(naturalProneOutput, { mode: "I2VA", sourcePrompt: proneBrief });
    expect(naturalAudit.issues).toEqual([]);
    expect(naturalAudit.passed).toBe(true);
  });

  it("prevents phantom mouth spawning out of surfaces and impossibly stretched/detached tongues on stick-out briefs", async () => {
    const {
      auditH3Layer2Output,
      filterSevereH3Layer2RepairIssues,
      sanitizeH3Layer2MechanicalSlips
    } = await import("../src/core/prompts/h3/layer-audit.js");
    const settings = createDefaultState().settings;

    const mouthBrief = "The giant girl leans down toward the tiny woman on the floor, opens her mouth, and sticks out her tongue so the tiny woman can interact with her mouth.";
    const parts = strataH3InstructionParts({
      prompt: mouthBrief,
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: ["room.png"]
    }, settings, "", "en");

    expect(parts.contract).toContain("Bind EVERY giant body part");
    expect(parts.contract).toContain("Oral & tongue anatomy lock (anti-phantom-mouth & anti-monster-tongue)");
    expect(parts.contract).toContain("naturally human-proportioned and short");
    expect(parts.contract).toContain("rooted inside");

    const phantomFloorMouth = [
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "integrated_multimodal_description:",
      "[Shot 1] Beside the scaled-down adult woman, a colossal open mouth opens on the floor as a detached tongue emerges from the wooden plank.",
      "overall_soundscape:",
      "Quiet wooden room tone.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const phantomAudit = auditH3Layer2Output(phantomFloorMouth, { mode: "I2VA", sourcePrompt: mouthBrief });
    expect(phantomAudit.passed).toBe(false);
    expect(filterSevereH3Layer2RepairIssues(phantomAudit.issues).map((i) => i.code)).toContain("l2-phantom-body-spawn-or-monster-tongue");

    const monsterTongue = [
      "integrated_multimodal_description:",
      "[Shot 1] The giant woman opens her mouth high above and her tongue stretches all the way down to the floor beside the scaled-down adult woman.",
      "overall_soundscape:",
      "Quiet room tone.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const monsterAudit = auditH3Layer2Output(monsterTongue, { mode: "I2VA", sourcePrompt: mouthBrief });
    expect(monsterAudit.passed).toBe(false);
    expect(filterSevereH3Layer2RepairIssues(monsterAudit.issues).map((i) => i.code)).toContain("l2-phantom-body-spawn-or-monster-tongue");

    const groundedOral = [
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "integrated_multimodal_description:",
      "[Shot 1] In one continuous unbroken shot, the giant woman from <Picture 1> lowers her actual head and chin down to rest near the sunlit wooden floor beside the scaled-down adult woman (7.5-to-8-head tall adult proportions, grounded contact shadows). She parts her lips and sticks out her naturally short wet pink tongue a few centimeters past her lower teeth while remaining thickly rooted inside her open mouth.",
      "overall_soundscape:",
      "Soft wooden floor creaks and gentle warm breathing.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const groundedAudit = auditH3Layer2Output(groundedOral, { mode: "I2VA", sourcePrompt: mouthBrief });
    expect(groundedAudit.issues).toEqual([]);
    expect(groundedAudit.passed).toBe(true);

    // Passive climb on existing finger in <Picture 1>: must NOT fire pickup/scoop rule, and must catch phantom new finger entering/appearing
    const fingerClimbBrief = "Camera moves close to the tiny girl climbing on giant girl's finger.";
    const fingerParts = strataH3InstructionParts({
      prompt: fingerClimbBrief,
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: ["hand.png"]
    }, settings, "", "en");
    expect(fingerParts.contract).not.toContain("Giant hand pickup, pinch, palm scoop & finger nudge");
    expect(fingerParts.contract).toContain("track the same visible limb");

    const phantomFingerOutput = [
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "integrated_multimodal_description:",
      "[Shot 1] Opening from <Picture 1>, a colossal finger enters from the side beside the scaled-down adult woman as she climbs onto it.",
      "overall_soundscape:",
      "Quiet room tone.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const phantomFingerAudit = auditH3Layer2Output(phantomFingerOutput, { mode: "I2VA", sourcePrompt: fingerClimbBrief });
    expect(phantomFingerAudit.passed).toBe(false);
    expect(filterSevereH3Layer2RepairIssues(phantomFingerAudit.issues).map((i) => i.code))
      .toContain("l2-phantom-body-spawn-or-monster-tongue");

    const existingFingerPushIn = [
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "integrated_multimodal_description:",
      "[Shot 1] In one continuous unbroken shot opening at <Picture 1>'s framing, the camera glides smoothly forward and downward toward the giant woman's existing resting hand and index finger already visible in <Picture 1> as the scaled-down adult woman (7.5-to-8-head tall proportions) climbs steadily upward along the knuckle crease with grounded contact shadows.",
      "overall_soundscape:",
      "Soft skin friction and quiet room ambience.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    expect(auditH3Layer2Output(existingFingerPushIn, { mode: "I2VA", sourcePrompt: fingerClimbBrief }).passed).toBe(true);

    // Fallback ZOOM_CROP is strictly opt-in when tiny subjects genuinely cannot be located or read,
    // and 0ms sanitizer cleans parenthetical '(NOT figure, NOT toy)' & stray 'tiny girl' slips without needing Turn 2
    expect(fingerParts.contract).toContain("default to writing the final H3 prompt directly in ONE pass");
    expect(fingerParts.contract).toContain("ONLY if a tiny subject/object explicitly named in the brief cannot be located");
    const slipBrief = "Camera moves close to tiny girl(note: NOT figure, NOT toy) near giant girl's foot.";
    const slipOutput = [
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "integrated_multimodal_description:",
      "[Shot 1] In one continuous unbroken shot, the tiny girl (NOT figure, NOT toy) steps across the sunlit plank beside the giant ankle, while far in the upper frame the giant woman watches calmly; delicate peach fuzz catches light on the foreground ankle.",
      "overall_soundscape:",
      "Quiet wooden room tone.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const cleanedSlip = sanitizeH3Layer2MechanicalSlips(slipOutput, { mode: "I2VA", sourcePrompt: slipBrief });
    expect(cleanedSlip).not.toContain("tiny girl");
    expect(cleanedSlip).not.toContain("NOT figure");
    expect(auditH3Layer2Output(cleanedSlip, { mode: "I2VA", sourcePrompt: slipBrief }).passed).toBe(true);
  });

  it("guards against unrequested prone look-back, sole-up/instep-up foot flip, detached floor underwear, flying climb, scale inflation, and 0s freeze-then-cut", async () => {
    const {
      auditH3Layer2Output,
      filterSevereH3Layer2RepairIssues
    } = await import("../src/core/prompts/h3/layer-audit.js");
    const settings = createDefaultState().settings;
    const compileI2va = (prompt: string) => strataH3InstructionParts({
      prompt,
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: ["scene.png"]
    }, settings, "", "en");

    // 1. Prone giant WITHOUT any look-back request must NOT receive look-back cues
    const proneNoTurn = compileI2va("Camera glides close to the tiny adult woman walking beside the prone giant woman's leg.");
    expect(proneNoTurn.contract).toContain("with NO head turn requested");
    expect(proneNoTurn.contract).not.toContain("A prone subject can lift the chin");

    // 2. Faithfulness, living base posture, solid opaque limbs & viewer-vs-anatomical left/right mirror law + immediate 0.00s motion + destination probe-lens rule
    const stationaryFoot = compileI2va("Camera fly close to the tiny adult woman climbing up on the kneeling giant woman's upturned bare foot.\nUltra-low-angle wide-macro probe lens skimming close to the surface.");
    expect(stationaryFoot.contract).toContain("Faithfulness, living posture, solid limbs & left/right accuracy");
    expect(stationaryFoot.contract).toContain("`screen-left` = person's RIGHT, `screen-right` = person's LEFT");
    expect(stationaryFoot.contract).toContain("SOLID, OPAQUE, and CRISP-EDGED");
    expect(stationaryFoot.contract).toContain("wide-angle close-focus macro optics with deep readable focus");
    expect(stationaryFoot.contract).toContain("never invent unrequested posture resets like sitting up, extending legs, flattening opposing feet");
    expect(stationaryFoot.contract).toContain("keeping her naturally alive with organic breathing, subtle weight shifts, gentle toe flexing/curling");
    expect(stationaryFoot.contract).not.toContain("COMPLETELY STILL");
    expect(stationaryFoot.contract).toContain("never weaken 'climb' into walking");
    expect(stationaryFoot.task).toContain("1. USER INTENT LEDGER");
    expect(stationaryFoot.task).toContain("2. IMAGE GROUND TRUTH & 3D PHYSICAL SUPPORT GRAPH");
    expect(stationaryFoot.task).toContain("4. CHECKLIST:");
    expect(stationaryFoot.contract).toContain("IMMEDIATELY at 0.00s");
    expect(stationaryFoot.contract).toContain("DESTINATION reached along ONE unbroken descending glide");

    // 2b. 15s I2VA ALWAYS gets 2–3 inline chronological phase anchors to prevent mid-clip drift/cuts
    const fifteenSecParts = strataH3InstructionParts({
      prompt: "Camera glides close to the tiny adult woman walking beside the giant woman's foot.",
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 15,
      imagePaths: ["scene.png"]
    }, settings, "", "en");
    expect(fifteenSecParts.task).toContain("explicit increasing timestamps");

    // 2c. Tiny hug/lick toe keeps tiny as actor and does NOT fire giant oral/mouth rule
    const tinyTouchFoot = compileI2va("The giant woman curls her toes gently while the tiny adult woman hugs her big toe and licks the toe skin.");
    expect(tinyTouchFoot.contract).toContain("Tiny-on-giant direct contact (hug/kiss/lick/lean)");
    expect(tinyTouchFoot.contract).not.toContain("Oral & tongue anatomy lock");

    // 3. Seated giant showing worn underwear (NOT climbing inside): fires worn-garment lock, NOT waistband V-gap entry, and Layer-2 catches detached floor underwear
    const seatedUnderwearBrief = "Camera glides low toward the tiny adult woman on the floor in front of the seated giant woman showing her white underwear.";
    const seatedUnderwear = compileI2va(seatedUnderwearBrief);
    expect(seatedUnderwear.contract).toContain("Worn garment body-attachment lock");
    expect(seatedUnderwear.contract).not.toContain("Tight clothing, waistband & pocket entry");
    const detachedFloorUnderwear = [
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "integrated_multimodal_description:",
      "[Shot 1] Opening from <Picture 1>, a pair of loose white underwear lies on the floor beside the scaled-down adult woman.",
      "overall_soundscape:",
      "Quiet room ambience.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const detachedAudit = auditH3Layer2Output(detachedFloorUnderwear, { mode: "I2VA", sourcePrompt: seatedUnderwearBrief });
    expect(detachedAudit.passed).toBe(false);
    expect(filterSevereH3Layer2RepairIssues(detachedAudit.issues).map((i) => i.code)).toContain("l2-detached-garment-prop-spawn");

    // 4 & 5. Climbing with 'Camera fly close': climbing preservation (not walking), adult anti-child anatomy, anti-scale-inflation ratio, and 'Camera fly' no longer disables flying-climber audit
    const climbBrief = "Camera fly close to the tiny adult woman climbing up giant woman's leg.";
    const climbParts = compileI2va(climbBrief);
    expect(climbParts.contract).toContain("honor the brief's exact movement verb");
    expect(climbParts.contract).toContain("anti-child / anti-toy / anti-figurine across push-ins");
    expect(climbParts.contract).toContain("anti-1cm→10cm scale inflation");
    // Multi-subject blocking must NOT leak closed-lip stillness or force unrequested gaze on non-dialogue / non-gaze scale scenes
    expect(climbParts.contract).not.toContain("closed lips");
    expect(climbParts.contract).toContain("unless a gaze shift or turn is explicitly requested");

    // 6. First-principles cross-skill checks:
    // (a) NSFW LoRA on open-air thigh walk must NOT misfire enclosed dark-cavity lighting or force locked-off camera
    const openAirIntimate = strataH3InstructionParts({
      prompt: "Camera glides low following the tiny adult woman walking along the giant woman's bare thigh.",
      modelId: "minimax_h3_fl2va",
      mode: "h3-vision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 10,
      imagePaths: ["scene.png"],
      videoLoras: [{
        id: "minimax-h3-hmnsfw-extreme-realism-v3",
        name: "HMNSFW Extreme Realism v3",
        filename: "HMNSFW-Extreme-Realism.safetensors",
        strength: 0.8,
        purpose: "content"
      }]
    }, settings, "", "en");
    expect(openAirIntimate.contract).not.toContain("Scale-paired intimate terrain & enclosed body-space physics");
    expect(openAirIntimate.contract).toContain("Follow the user's requested camera trajectory");
    // (b) I2VA look-back without typing 'prone' in text still gets posture-bounded kinematics from <Picture 1>
    const implicitPostureTurn = compileI2va("She turns her head to look back over her shoulder.");
    expect(implicitPostureTurn.contract).toContain("Posture-bounded glance & look-back kinematics");
    // (c) Giant hand interaction preserves Picture 1 hand angle and moves only requested hand/fingers
    const handInteraction = compileI2va("Giant woman gently picks up the tiny adult woman with her hand.");
    expect(handInteraction.contract).toContain("preserve the hand's exact `<Picture 1>` angle and wrist attachment");

    const flyingClimberOutput = [
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "integrated_multimodal_description:",
      "[Shot 1] Opening from <Picture 1>, the scaled-down adult woman flies up along the giant leg.",
      "overall_soundscape:",
      "Quiet room tone.",
      "non_diegetic_music:",
      "N/A"
    ].join("\n");
    const flyingAudit = auditH3Layer2Output(flyingClimberOutput, { mode: "I2VA", sourcePrompt: climbBrief });
    expect(flyingAudit.passed).toBe(false);
    expect(filterSevereH3Layer2RepairIssues(flyingAudit.issues).map((i) => i.code)).toContain("l2-unrequested-floating-drop");
  });
});
