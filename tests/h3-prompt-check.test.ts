import { describe, expect, it } from "vitest";
import { checkH3DraftPrompt, checkH3Prompt } from "../src/core/h3-prompt-check.js";
import {
  BUILTIN_VIDEO_LORAS,
  H3_FACIAL_REALISM_CLOSEUP_LORA,
  H3_TURBO_LORA
} from "../src/core/video-loras.js";

const i2vaPrompt = [
  "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
  "",
  "integrated_multimodal_description: [Shot 1] Live-action. The camera pushes in.",
  "overall_soundscape: Quiet room tone.",
  "non_diegetic_music: N/A"
].join("\n");

describe("MiniMax H3 prompt checks", () => {
  it("previews automatic triggers without hiding genuine structure issues", () => {
    const options = { mode: "I2VA" as const, videoLoras: [H3_FACIAL_REALISM_CLOSEUP_LORA] };
    expect(checkH3DraftPrompt(i2vaPrompt, options).valid).toBe(true);
    const swapped = i2vaPrompt.replace("overall_soundscape: Quiet room tone.\nnon_diegetic_music: N/A",
      "non_diegetic_music: N/A\noverall_soundscape: Quiet room tone.");
    expect(checkH3DraftPrompt(swapped, options).items).toHaveLength(1);
  });

  it("accepts T2VA without an image-alignment instruction", () => {
    const result = checkH3Prompt([
      "integrated_multimodal_description: [Shot 1] Live-action, a baker opens the shop.",
      "overall_soundscape: Wooden shutters scrape open.",
      "non_diegetic_music: N/A"
    ].join("\n"), { mode: "T2VA" });

    expect(result).toMatchObject({ mode: "T2VA", valid: true, items: [] });
  });

  it("infers T2VA when no image reference is present", () => {
    const result = checkH3Prompt([
      "integrated_multimodal_description: [Shot 1] Live-action, a girl turns in the rain.",
      "overall_soundscape: Rain falls around her.",
      "non_diegetic_music: N/A"
    ].join("\n"), { hasImageReference: false });

    expect(result).toMatchObject({ mode: "T2VA", valid: true, items: [] });
  });

  it("warns when a selected LoRA trigger is missing from the prompt", () => {
    const result = checkH3Prompt([
      "integrated_multimodal_description: [Shot 1] Live-action, a woman looks toward the camera.",
      "overall_soundscape: Quiet room tone.",
      "non_diegetic_music: N/A"
    ].join("\n"), {
      mode: "T2VA",
      videoLoras: [H3_FACIAL_REALISM_CLOSEUP_LORA]
    });

    expect(result.valid).toBe(false);
    expect(result.items.map((item) => item.message).join("\n")).toContain(
      "LoRA「MiniMax H3 Facial Realism CloseUp」缺少触发词：Facial Realism"
    );
  });

  it("does not warn when the trigger is present or the LoRA has no trigger", () => {
    const prompt = [
      "integrated_multimodal_description: [Shot 1] Facial Realism, a woman looks toward the camera.",
      "overall_soundscape: Quiet room tone.",
      "non_diegetic_music: N/A"
    ].join("\n");

    expect(checkH3Prompt(prompt, {
      mode: "T2VA",
      videoLoras: [H3_FACIAL_REALISM_CLOSEUP_LORA]
    }).items.some((item) => item.message.includes("缺少触发词"))).toBe(false);
    expect(checkH3Prompt(prompt, {
      mode: "T2VA",
      videoLoras: [H3_TURBO_LORA]
    })).toMatchObject({ valid: true, items: [] });
  });

  it("checks every trigger configured by the LoRA catalog", () => {
    const triggerLoras = BUILTIN_VIDEO_LORAS.filter((lora) =>
      (lora.promptPrefixes ?? []).length > 0
    );
    expect(triggerLoras.length).toBeGreaterThan(1);

    const missing = checkH3Prompt([
      "integrated_multimodal_description: [Shot 1] A woman looks toward the camera.",
      "overall_soundscape: Quiet room tone.",
      "non_diegetic_music: N/A"
    ].join("\n"), {
      mode: "T2VA",
      videoLoras: triggerLoras
    });
    const missingTriggerMessages = missing.items.filter((item) =>
      item.message.includes("缺少触发词")
    );
    expect(missingTriggerMessages).toHaveLength(triggerLoras.length);
    for (const lora of triggerLoras) {
      expect(missingTriggerMessages.map((item) => item.message).join("\n"))
        .toContain(lora.promptPrefixes![0]!);
    }

    const complete = checkH3Prompt([
      `integrated_multimodal_description: [Shot 1] ${(triggerLoras.flatMap((lora) => lora.promptPrefixes ?? [])).join(", ")}, a woman looks toward the camera.`,
      "overall_soundscape: Quiet room tone.",
      "non_diegetic_music: N/A"
    ].join("\n"), {
      mode: "T2VA",
      videoLoras: triggerLoras
    });
    expect(complete.items.some((item) => item.message.includes("缺少触发词"))).toBe(false);
  });

  it("accepts L2VA when the final-frame instruction is first", () => {
    const result = checkH3Prompt([
      "How the reference pictures align with the target video — <Picture 1> (from [Shot 1]) aligns with the 5.17-second mark of the target video.",
      "",
      "integrated_multimodal_description: [Shot 1] The glass falls and settles into the exact final arrangement in <Picture 1>.",
      "overall_soundscape: Glass scrapes and breaks on the floor.",
      "non_diegetic_music: N/A"
    ].join("\n"), { mode: "L2VA" });

    expect(result).toMatchObject({ mode: "L2VA", valid: true, items: [] });
  });

  it("warns when official timing and audio sentence limits are violated", () => {
    const result = checkH3Prompt([
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "integrated_multimodal_description: [Shot 1] At 00:01.000, the subject moves. [Shot 2] At 00:02.000, the camera cuts.",
      "overall_soundscape: One. Two. Three. Four. Five.",
      "non_diegetic_music: One. Two. Three. Four."
    ].join("\n"));

    const messages = result.items.map((item) => item.message).join("\n");
    expect(messages).toContain("Shot 1");
    expect(messages).toContain("overall_soundscape");
    expect(messages).toContain("non_diegetic_music");
  });

  it("accepts a complete I2VA structure", () => {
    expect(checkH3Prompt(i2vaPrompt)).toMatchObject({
      mode: "I2VA",
      valid: true,
      items: []
    });
  });

  it("reports FL2VA alignment and dialogue issues without blocking", () => {
    const result = checkH3Prompt(
      "integrated_multimodal_description: [Shot 1] A person says <d>[Chinese] 你好。</d>\noverall_soundscape: dialogue continues\nnon_diegetic_music: N/A",
      { hasEndImage: true }
    );

    expect(result.valid).toBe(false);
    expect(result.items.map((item) => item.message).join("\n")).toContain("FL2VA");
    expect(result.items.map((item) => item.message).join("\n")).toContain("说话人 ID");
    expect(result.items.map((item) => item.message).join("\n")).toContain("overall_soundscape");
  });

  it("checks exact multilingual dialogue against the source prompt", () => {
    const result = checkH3Prompt(
      "integrated_multimodal_description: [Shot 1] A woman says <d>[English] Hello.</d>\noverall_soundscape: Room tone.\nnon_diegetic_music: N/A",
      {
        mode: "T2VA",
        sourcePrompt: "A woman says in Chinese: \"你好。\""
      }
    );

    expect(result.items.map((item) => item.message).join("\n")).toContain("逐字保留");
  });

  it("requires timestamps for later shots", () => {
    const result = checkH3Prompt(`${i2vaPrompt}\n[Shot 2] The camera cuts to a close-up.`);

    expect(result.items.map((item) => item.message).join("\n")).toContain("时间戳");
  });

  it("rejects non-increasing timestamps for later shots", () => {
    const result = checkH3Prompt([
      "For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.",
      "integrated_multimodal_description: [Shot 1] The action begins. [Shot 2] At 00:05.000, the camera cuts. [Shot 3] At 00:03.000, the camera cuts again.",
      "overall_soundscape: Quiet room tone.",
      "non_diegetic_music: N/A"
    ].join("\n"));

    expect(result.items.map((item) => item.message).join("\n")).toContain("递增");
  });

  it("warns when the main timeline has no first shot declaration", () => {
    const result = checkH3Prompt([
      "For the target video, at 0.00 seconds into the target video, <Picture 1> is fully referenced.",
      "integrated_multimodal_description: The subject moves naturally.",
      "overall_soundscape: Quiet room tone.",
      "non_diegetic_music: N/A"
    ].join("\n"));

    expect(result.items.map((item) => item.message).join("\n")).toContain("[Shot 1]");
  });

  it("accepts the R2V six-section structure", () => {
    const result = checkH3Prompt([
      "subject_definitions:",
      "<Picture 1> is the subject reference.",
      "summary:",
      "[reference generation] The target video uses <Picture 1>.",
      "retention_analysis:",
      "<Picture 1>: fully_preserved - preserve the subject.",
      "detailed_description:",
      "[Shot 1] The subject moves naturally.",
      "overall_soundscape: Quiet room tone.",
      "non_diegetic_music: N/A"
    ].join("\n"), { mode: "R2V" });

    expect(result).toMatchObject({ mode: "R2V", valid: true, items: [] });
  });

  it("warns when a video reference is not named in the R2V prompt", () => {
    const result = checkH3Prompt([
      "subject_definitions:",
      "<Picture 1> is the subject reference.",
      "summary:",
      "The reference image guides the subject.",
      "retention_analysis:",
      "Preserve the subject.",
      "detailed_description:",
      "[Shot 1] The subject moves.",
      "overall_soundscape: Quiet room tone.",
      "non_diegetic_music: N/A"
    ].join("\n"), { mode: "R2V", hasVideoReference: true });

    expect(result.items.map((item) => item.message).join("\n")).toContain("<Video 1>");
  });

  it("accepts a video-only R2V reference set without requiring Picture 1", () => {
    const result = checkH3Prompt([
      "subject_definitions:",
      "<Subject 1> is reusable motion content derived from <Video 1>.",
      "summary:",
      "[reference generation] Use the reference video for movement.",
      "retention_analysis:",
      "<Subject 1>: attribute_transfer - transfer the motion from <Video 1>.",
      "detailed_description:",
      "[Shot 1] The subject follows the reference motion.",
      "overall_soundscape: Natural ambient sound.",
      "non_diegetic_music: N/A"
    ].join("\n"), { mode: "R2V", hasImageReference: false, hasVideoReference: true });

    expect(result.valid).toBe(true);
  });

  it("warns about leaked contact-sheet language and timestamps beyond duration", () => {
    const result = checkH3Prompt([
      "subject_definitions:",
      "<Subject 1> comes from <Video 1>.",
      "summary:",
      "[reference generation] Transfer motion from <Video 1>.",
      "retention_analysis:",
      "<Video 1>: attribute_transfer.",
      "detailed_description:",
      "[Shot 1] Recreate each contact sheet cell. [Shot 2] At 00:12.000, the motion ends.",
      "overall_soundscape: Natural room tone.",
      "non_diegetic_music: N/A"
    ].join("\n"), {
      mode: "R2V",
      hasImageReference: false,
      hasVideoReference: true,
      durationSeconds: 5
    });

    const messages = result.items.map((item) => item.message).join("\n");
    expect(messages).toContain("接触表");
    expect(messages).toContain("00:12.000");
  });

  it.each(["00:30.002", "00:31", "00:60.000"])("rejects out-of-range or invalid official timecodes: %s", (timecode) => {
    const result = checkH3Prompt(`integrated_multimodal_description: [Shot 1] The subject moves. [Shot 2] At ${timecode}, the action stops.\noverall_soundscape: Room tone.\nnon_diegetic_music: N/A`, { mode: "T2VA", durationSeconds: 30 });
    expect(result.items.some((item) => item.message.includes(timecode))).toBe(true);
  });
});
