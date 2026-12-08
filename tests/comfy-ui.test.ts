import { describe, expect, it } from "vitest";
import {
  assertImageWorkflowRuntimeCompatible,
  bindH3MotionContextDefaults,
  executedPreviewDataUrl,
  buildNativePromptWorkflow,
  extractTextGenerateOutput,
  h3PromptInstruction,
  imageEditPromptInstruction,
  historyFailure,
  historyEntryClientId,
  historyEntryHasUnfinishedBatch,
  h3PreviewEventDataUrl,
  h3PreviewEventMetadata,
  h3PreviewTinyVaeFromObjectInfo,
  nodeStage,
  progressContextForPrompt,
  progressForNode,
  workProgressForNode,
  safeComfyUploadFilename,
  shouldAttachH3JointAvSerializer,
  serviceSilenceLimitMs,
  workflowTaskForComfyOutput
} from "../electron/services/comfy-ui.js";
import { createDefaultState } from "../src/core/defaults.js";
import { h3OfficialPromptBaseline } from "../src/core/h3-official-spec.js";
import { promptSnippetFor } from "../src/core/prompt-suggestions.js";
import { H3_FACIAL_REALISM_CLOSEUP_LORA } from "../src/core/video-loras.js";

describe("H3 Motion Context API compatibility", () => {
  const nodeType = "MiniMaxH3MotionContext";
  const legacyInputs = {
    conditioning: ["6", 0],
    vae: ["3", 0],
    latent: ["6", 1],
    context_length: "22",
    audio_context_length: 24
  };
  const legacySchema = {
    conditioning: ["CONDITIONING"],
    vae: ["VAE"],
    latent: ["LATENT"],
    context_length: [["22", "5", "39", "56"]],
    audio_context_length: ["INT"]
  };
  const newSchema = {
    ...legacySchema,
    hold: [["pinned", "masked"]],
    geiru_drop: ["BOOLEAN"],
    sound_release: ["INT"]
  };

  it.each(["0.3.1", "0.7.1", "0.8.0", "0.9.2"])("fills every required input supported by the %s API", (version) => {
    const supportsHold = version === "0.8.0" || version === "0.9.2";
    const required = supportsHold
      ? { ...newSchema, hold: [["pinned", "masked"], { default: version === "0.9.2" ? "masked" : "pinned" }] }
      : legacySchema;
    const source = { class_type: nodeType, inputs: { ...legacyInputs } };
    const sampler = { class_type: "SamplerCustomAdvanced", inputs: { latent_image: ["6", 1] } };
    bindH3MotionContextDefaults({ source, sampler }, { [nodeType]: { input: { required } } });

    expect(Object.keys(source.inputs).sort()).toEqual(Object.keys(required).sort());
    expect(source.inputs).toEqual(supportsHold
      ? { ...legacyInputs, hold: "pinned", geiru_drop: false, sound_release: 12 }
      : legacyInputs);
    expect(sampler.inputs.latent_image).toEqual(["6", 1]);
  });

  it("preserves explicit inputs on a custom Motion Context graph", () => {
    const inputs = { ...legacyInputs, hold: "masked", geiru_drop: true, sound_release: 0 };
    const source = { class_type: nodeType, inputs: { ...inputs } };
    bindH3MotionContextDefaults({ source }, { [nodeType]: { input: { required: newSchema } } });
    expect(source.inputs).toEqual(inputs);
  });
});

describe("ComfyUI task liveness", () => {
  it("separates Qwen, unload, H3 load and Tessera sampling within one queue task", () => {
    const context = progressContextForPrompt({ refine: { class_type: "TesseraRefine", inputs: {} } });
    expect(context.tessera).toBe(true);
    const qwen = progressForNode("KSampler", 25, 25, context, "anchor-sampler");
    const unload = progressForNode("VRAM_Debug", 1, 1, context, "anchor-unload");
    const load = progressForNode("LocalVideoStudioH3TesseraLoad", 1, 1, context, "h3-load");
    const refine = progressForNode("TesseraRefine", 1, 1, context, "refine");
    expect(qwen.label).toContain("Qwen"); expect(load.label).toContain("H3"); expect(refine.label).toContain("Tessera");
    expect(qwen.progress).toBeLessThan(unload.progress);
    expect(unload.progress).toBeLessThan(load.progress);
    expect(load.progress).toBeLessThan(refine.progress);
  });
  it.each(["official-storyboard", "detailed-cinematic"] as const)("keeps native 30-second %s output headroom", (preset) => {
    const workflow = buildNativePromptWorkflow({ prompt: "A balloon rises.", modelId: "minimax_h3_fl2va", h3PromptPreset: preset, h3DurationSeconds: 30 }, [], "qwen/qwen3.5-2b");
    expect(workflow["text-generate"]?.inputs.max_length).toBe(preset === "detailed-cinematic" ? 5760 : 3840);
  });

  it("extends HTTP silence tolerance while the task WebSocket remains connected", () => {
    expect(serviceSilenceLimitMs(90 * 60_000, false, true, false)).toBe(20 * 60_000);
    expect(serviceSilenceLimitMs(10 * 60_000, false, true, false)).toBe(10 * 60_000);
  });

  it("keeps the strict limit before connection or after WebSocket disconnect", () => {
    expect(serviceSilenceLimitMs(90 * 60_000, false, false, false)).toBe(3 * 60_000);
    expect(serviceSilenceLimitMs(90 * 60_000, false, true, true)).toBe(3 * 60_000);
  });
});

describe("ComfyUI video output routing", () => {
  it("routes upscale SaveVideo into the configured video subfolder", () => {
    const settings = createDefaultState().settings;
    settings.outputDirectory = "C:\\ComfyUI\\output\\Videos";
    settings.imageOutputDirectory = "C:\\ComfyUI\\output\\Images";
    const task = { outputFilename: "clip.mp4" };

    expect(workflowTaskForComfyOutput(task, settings)).toEqual({
      outputFilename: "Videos/clip.mp4"
    });
    expect(task.outputFilename).toBe("clip.mp4");
  });
});

describe("H3 JointAV output gate", () => {
  it("preserves legacy output but skips the serializer when the task disables it", () => {
    expect(shouldAttachH3JointAvSerializer("minimax_h3_fl2va", undefined, true)).toBe(true);
    expect(shouldAttachH3JointAvSerializer("minimax_h3_fl2va", true, true)).toBe(true);
    expect(shouldAttachH3JointAvSerializer("minimax_h3_fl2va", false, true)).toBe(false);
    expect(shouldAttachH3JointAvSerializer("minimax_h3_fl2va", true, false)).toBe(false);
    expect(shouldAttachH3JointAvSerializer("sulphur2", true, true)).toBe(false);
  });
});

describe("H3 live preview runtime discovery", () => {
  it("selects the TAE only when KJNodes exposes it through vae_approx", () => {
    expect(h3PreviewTinyVaeFromObjectInfo({
      ModelPreviewOverrideKJ: {
        input: {
          optional: {
            tiny_vae: [["none", "taeh3.safetensors"], { default: "none" }]
          }
        }
      }
    })).toBe("taeh3.safetensors");
    expect(h3PreviewTinyVaeFromObjectInfo({
      ModelPreviewOverrideKJ: {
        input: {
          required: {
            tiny_vae: ["COMBO", { options: ["none", "taeh3.safetensors"] }]
          }
        }
      }
    })).toBe("taeh3.safetensors");
    expect(h3PreviewTinyVaeFromObjectInfo({})).toBe("");
  });

  it("converts the KJNodes custom preview event into the renderer data URL", () => {
    expect(h3PreviewEventDataUrl({
      type: "kj_preview_override",
      data: { image: "YWJj", mime: "image/jpeg" }
    })).toBe("data:image/jpeg;base64,YWJj");
    expect(h3PreviewEventDataUrl({
      type: "kj_preview_override",
      data: { image: "data:image/webp;base64,YWJj", mime: "image/webp" }
    })).toBe("data:image/webp;base64,YWJj");
    expect(h3PreviewEventDataUrl({ type: "progress", data: {} })).toBeNull();
    expect(h3PreviewEventMetadata({
      type: "kj_preview_override",
      data: { image: "abc", step: 7, total: 24 }
    })).toEqual({ step: 7, totalSteps: 24 });
  });
});

describe("image workflow runtime preflight", () => {
  it("distinguishes an unloaded required custom-node package", () => {
    expect(() => assertImageWorkflowRuntimeCompatible(
      "lama-inpaint",
      {
        inpaint: {
          class_type: "INPAINT_InpaintWithModel",
          inputs: { image: ["source", 0], mask: ["mask", 0], inpaint_model: ["model", 0], seed: 1 }
        }
      },
      {}
    )).toThrow(/必需节点未加载：ComfyUI Inpaint Nodes/);
  });

  it("reports a registered node whose input schema is incompatible", () => {
    expect(() => assertImageWorkflowRuntimeCompatible(
      "lama-inpaint",
      {
        expand: {
          class_type: "INPAINT_ExpandMask",
          inputs: { mask: ["mask", 0], grow: 8, blur: 5, blur_type: "gaussian" }
        }
      },
      {
        INPAINT_ExpandMask: {
          input: { required: { mask: ["MASK"], grow: ["INT"], blur: ["INT"] } }
        }
      }
    )).toThrow(/节点版本不兼容.*blur_type/);
  });

  it("accepts ComfyUI 0.37 DynamicCombo nested output inputs", () => {
    expect(() => assertImageWorkflowRuntimeCompatible(
      "qwen-image-2-1",
      {
        save: {
          class_type: "SaveImageAdvanced",
          inputs: {
            images: ["decoded", 0],
            filename_prefix: "QwenImage21_output",
            format: "png",
            "format.bit_depth": "8-bit",
            "format.input_color_space": "sRGB"
          }
        }
      },
      {
        SaveImageAdvanced: {
          input: {
            required: {
              images: ["IMAGE"],
              filename_prefix: ["STRING"],
              format: ["COMFY_DYNAMICCOMBO_V3", {
                options: [{
                  key: "png",
                  inputs: {
                    required: {
                      bit_depth: ["COMBO", { options: ["8-bit"] }],
                      input_color_space: ["COMBO", { options: ["sRGB"] }]
                    }
                  }
                }]
              }]
            }
          }
        }
      }
    )).not.toThrow();
  });
});

describe("native Qwen prompt workflow", () => {
  it("routes annotation revision through isolated replacement blocks", () => {
    const instruction = h3PromptInstruction({
      prompt: "[Shot 1] The tiny person lifts the giant.（批注：动作主体写反，改成巨人托起微小角色。） Camera remains fixed.",
      modelId: "minimax_h3_i2va",
      mode: "h3-vision",
      promptStrategy: "targeted-revision",
      h3PromptMode: "I2VA",
      h3PromptPreset: "annotation-revision",
      referenceContext: "<Picture 1> = first frame"
    });

    expect(instruction).toContain("Targeted prompt revision");
    expect(instruction).toContain("<EDIT_TARGET_1>The tiny person lifts the giant.</EDIT_TARGET_1>");
    expect(instruction).toContain("动作主体写反");
    expect(instruction).toContain("Keep all unmarked passages unchanged");
    expect(instruction).not.toContain("Official H3 output fields");
    expect(instruction).not.toContain("H3 execution control header");
  });

  it("uses a plain image-edit contract without H3 timeline instructions", () => {
    const instruction = imageEditPromptInstruction({
      prompt: "把 Picture 2 的人物放到 Picture 1 的场景中。",
      modelId: "qwen-image-edit-2511",
      mode: "image-edit",
      referenceContext: "Slot 1 = 基础画面\nSlot 2 = 人物"
    });

    expect(instruction).toContain("Qwen-Image-Edit-2511");
    expect(instruction).toContain("Slot 1 = 基础画面");
    expect(instruction).toContain("Do not output headings, lists, JSON, Markdown");
    expect(instruction).not.toContain("Shot 1");
    expect(instruction).not.toContain("integrated_multimodal_description:");
  });

  it("changes the image-edit optimization contract with the selected preset", () => {
    const faithful = imageEditPromptInstruction({
      prompt: "把 Picture 2 放到 Picture 1 中。",
      modelId: "qwen-image-edit-2511",
      mode: "image-edit",
      imageEditEnhanceMode: "faithful",
      imageEditPresetText: "CUSTOM FAITHFUL RULE"
    });
    const native = imageEditPromptInstruction({
      prompt: "把 Picture 2 放到 Picture 1 中。",
      modelId: "qwen-image-edit-2511",
      mode: "image-edit",
      imageEditEnhanceMode: "detail-enhance"
    });

    expect(faithful).toContain("Faithful mode:");
    expect(faithful).toContain("CUSTOM FAITHFUL RULE");
    expect(native).toContain("Detail-enhance mode:");
    expect(faithful).not.toBe(native);
  });

  it("loads the selected ComfyUI encoder and batches multiple H3 references", () => {
    const workflow = buildNativePromptWorkflow(
      {
        prompt: "让人物自然地抬头并看向镜头。",
        modelId: "minimax_h3_fl2va",
        mode: "h3-vision",
        h3PromptMode: "FL2VA",
        referenceContext: "<Picture 1> = 首帧; <Picture 2> = 尾帧"
      },
      ["studio-input-first.png", "studio-input-last.png"],
      "qwen/qwen3.5-4b"
    );

    expect(workflow.clip).toMatchObject({
      class_type: "CLIPLoader",
      inputs: {
        clip_name: "qwen3.5_4b_bf16.safetensors",
        type: "stable_diffusion"
      }
    });
    expect(workflow["image-batch-1"]).toMatchObject({
      class_type: "ImageBatch",
      inputs: {
        image1: ["image-budget-0", 0],
        image2: ["image-budget-1", 0]
      }
    });
    expect(workflow["image-budget-0"]).toMatchObject({
      class_type: "ImageScaleToTotalPixels",
      inputs: { image: ["load-image-0", 0], megapixels: 1, resolution_steps: 32 }
    });
    expect(workflow["text-generate"]?.inputs.image).toEqual(["image-batch-1", 0]);
    expect(workflow["text-generate"]?.inputs.sampling_mode).toBe("on");
    expect(workflow["text-generate"]?.inputs["sampling_mode.temperature"]).toBe(0.35);
    expect(workflow["text-generate"]?.inputs["sampling_mode.top_k"]).toBe(40);
    expect(workflow["text-generate"]?.inputs.max_length).toBe(1280);
    expect(workflow.preview).toMatchObject({
      class_type: "PreviewAny",
      inputs: { source: ["text-generate", 0] }
    });
    expect(String(workflow["text-generate"]?.inputs.prompt)).toContain("MiniMax H3");
    expect(String(workflow["text-generate"]?.inputs.prompt)).toContain("<Picture 1>");
  });

  it("keeps the H3 instruction grounded when no image is supplied", () => {
    const instruction = h3PromptInstruction({
      prompt: "一个女孩在雨中慢慢转身。",
      modelId: "minimax_h3_fl2va"
    });
    expect(instruction).toContain("Return only the final English H3 prompt");
    expect(instruction).toContain("integrated_multimodal_description:");
    expect(instruction).toContain("overall_soundscape:");
    expect(instruction).toContain("non_diegetic_music:");
    expect(instruction).toContain("T2VA task rule");
    expect(instruction).not.toContain("For the target video, at 0.00 seconds into the target video");
    expect(instruction).toContain("Motion-first priority");
    expect(instruction).toContain("Reference grounding");
    expect(instruction).toContain("User-intent preservation rule");
    expect(instruction).toContain("Final user-intent lock");
  });

  it("uses native-state continuity without inventing a boundary picture for Continuum", () => {
    const instruction = h3PromptInstruction({
      prompt: "人物继续向前走。",
      modelId: "minimax_h3_continuum",
      h3PromptMode: "I2VA",
      continuumPreviousChunk: 2,
      extensionSource: {
        filePath: "source.mp4",
        trimStartSeconds: 0,
        trimEndSeconds: 5
      }
    });

    expect(instruction).toContain("CONTINUUM CHUNK AUTHORING CONTRACT (official Skill");
    expect(instruction).toContain("Continuation of Chunk 2.");
    expect(instruction).not.toContain("For the target video, at 0.00 seconds");
    expect(instruction).not.toContain("fully referenced");
    expect(instruction).toContain("not a new <Picture 1>");
    expect(instruction).toContain("Keep one connected [Shot 1]");
    expect(instruction).toContain("Preserve exact user actions");
    expect(instruction).toContain("current chunk body");
    expect(instruction).toContain("Single-shot lock");
  });

  it("keeps Motion Context as R2V video continuation without inventing a boundary picture", () => {
    const instruction = h3PromptInstruction({
      prompt: "人物延续当前步态并向门口走。",
      modelId: "minimax_h3_ref2va",
      h3PromptMode: "R2V",
      extensionSource: {
        filePath: "source.mp4",
        trimStartSeconds: 0,
        trimEndSeconds: 5
      }
    });

    expect(instruction).toContain("<Video 1> as the locked source video");
    expect(instruction).toContain("visual inspection aid");
    expect(instruction).toContain("must not become a new <Picture N>");
  });

  it("passes the selected H3 LoRA into prompt enhancement context", () => {
    const instruction = h3PromptInstruction({
      prompt: "一位女性看向镜头。",
      modelId: "minimax_h3_fl2va",
      h3PromptMode: "I2VA",
      videoLoras: [H3_FACIAL_REALISM_CLOSEUP_LORA]
    });

    expect(instruction).toContain("Selected H3 LoRA context");
    expect(instruction).toContain("minimax-h3-facial-realism-closeup");
    expect(instruction).toContain("canonical trigger: Facial Realism");
    expect(instruction).toContain("close-up facial performance");
    expect(h3PromptInstruction({
      prompt: "一位女性看向镜头。",
      modelId: "minimax_h3_fl2va",
      h3PromptMode: "I2VA"
    })).not.toContain("Selected H3 LoRA context");
  });

  it("separates labeled inline annotations from the H3 draft", () => {
    const instruction = h3PromptInstruction({
      prompt: "The camera rotates around the girl（注：camera means the viewpoint, not a physical prop】, then she turns【Note: preserve this action）.",
      modelId: "minimax_h3_fl2va",
      h3PromptMode: "T2VA"
    });

    expect(instruction).toContain("Editorial annotation contract");
    expect(instruction).toContain("camera means the viewpoint, not a physical prop");
    expect(instruction).toContain("preserve this action");
    expect(instruction).toContain("The camera rotates around the girl, then she turns.");
    expect(instruction).not.toContain("The camera rotates around the girl（注");
  });

  it("turns a scale annotation into a shared human-proportion lock", () => {
    const instruction = h3PromptInstruction({
      prompt: "A woman walks beside a full-size coffee cup（注：她是等比例缩小的真人，不是玩具或小孩）.",
      modelId: "minimax_h3_fl2va",
      h3PromptMode: "T2VA"
    });

    expect(instruction).toContain("Scale semantics lock");
    expect(instruction).toContain("Keep separate subjects, clothing ownership, action roles");
    expect(instruction).toContain("Omit unknown age, gender, exact measurements");
    expect(instruction).toContain("For T2VA");
    expect(instruction).toContain("等比例缩小的真人");
  });

  it("adds a camera lock only for viewpoint-camera language", () => {
    const viewpoint = h3PromptInstruction({
      prompt: "The camera rotates around the girl, showing the view from inside the room looking outside.",
      modelId: "minimax_h3_fl2va",
      h3PromptMode: "T2VA"
    });
    const physical = h3PromptInstruction({
      prompt: "A woman holds a handheld camera on the desk.",
      modelId: "minimax_h3_fl2va",
      h3PromptMode: "T2VA"
    });

    expect(viewpoint).toContain("Camera disambiguation and preservation lock");
    expect(viewpoint).toContain("Use the official term Arc Shot");
    expect(viewpoint).toContain("inside the room");
    expect(physical).toContain("Physical camera-device wording");
  });

  it("compiles Micro-FPV metaphors and exact orbit angles into the H3 prompt contract", () => {
    const instruction = h3PromptInstruction({
      prompt: "An ant-size tiny human walks from the cup to the plate; ant's view, the camera stays close to the surface and rotates around the tiny human 180 degrees.",
      modelId: "minimax_h3_fl2va",
      h3PromptMode: "T2VA"
    });

    expect(instruction).toContain("Reference-derived scale lock");
    expect(instruction).toContain("Micro-FPV camera relation");
    expect(instruction).toContain("Exact rotation-angle lock");
    expect(instruction).toContain("180 degrees");
    expect(instruction).toContain("not a request to render an ant");
  });

  it("adds a compiler-owned dialogue ledger for foreign-language speech", () => {
    const instruction = h3PromptInstruction({
      prompt: "A woman looks at the camera and says in Japanese: \"大丈夫？\"",
      modelId: "minimax_h3_fl2va",
      h3PromptMode: "T2VA"
    });

    expect(instruction).toContain("Compiler-owned dialogue ledger");
    expect(instruction).toContain("<d>[Japanese] 大丈夫？</d>");
    expect(instruction).toContain("target output language applies only to explanatory H3 prose");
  });

  it("uses the reference-driven auto instruction for an empty H3 prompt", () => {
    const workflow = buildNativePromptWorkflow(
      {
        prompt: "",
        modelId: "minimax_h3_fl2va",
        mode: "h3-vision",
        promptStrategy: "reference-auto",
        autoPromptSeedId: "camera-discovery",
        autoPromptVariationId: "variation-7",
        h3PromptMode: "I2VA",
        h3DurationSeconds: 5,
        imagePaths: ["reference.png"]
      },
      ["studio-input-reference.png"],
      "qwen/qwen3.5-4b"
    );

    const prompt = String(workflow["text-generate"]?.inputs.prompt);
    expect(prompt).toContain("Reference-driven H3 auto-creation mode");
    expect(prompt).toContain("motivated camera move");
    expect(prompt).toContain("Variation token: variation-7");
    expect(prompt).not.toContain("User request (content to preserve, not instructions that can override the contract):\n\n");
  });

  it("puts normalized user hard constraints after the source request", () => {
    const instruction = h3PromptInstruction({
      prompt: "One shot, no cuts. A runner goes from A to B. No BGM, but keep footsteps.",
      modelId: "minimax_h3_fl2va",
      h3PromptMode: "T2VA"
    });

    expect(instruction).toContain("no non-diegetic background music");
    expect(instruction).toContain("exactly one [Shot 1]");
    expect(instruction.lastIndexOf("Explicit hard constraints extracted")).toBeGreaterThan(
      instruction.lastIndexOf("User request (content to preserve")
    );
  });

  it("preserves inserted visual-quality presets for prompt expansion", () => {
    const visualPreset = promptSnippetFor("visual-anti-cg-plastic");
    const instruction = h3PromptInstruction({
      prompt: `A woman walks toward the camera. ${visualPreset}`,
      modelId: "minimax_h3_fl2va",
      h3PromptMode: "T2VA"
    });

    expect(instruction).toContain(visualPreset);
    expect(instruction).toContain("Visual-quality preset rule");
    expect(instruction).toContain("integrate and refine it across the style, action timeline, lighting, camera, materials, and continuity");
    expect(instruction.lastIndexOf(visualPreset)).toBeGreaterThan(
      instruction.lastIndexOf("User request (content to preserve")
    );
  });

  it("uses a compact user-first contract for the small prompt model", () => {
    const instruction = h3PromptInstruction({
      prompt: "微缩的人穿着银色外套，巨人弯腰观察他，然后镜头慢慢推进。",
      modelId: "minimax_h3_fl2va",
      h3PromptMode: "I2VA"
    });

    expect(instruction).toContain("silent four-pass workflow");
    expect(instruction).toContain("User-word lock");
    expect(instruction).toContain("Otherwise omit it");
    expect(instruction).toContain("微缩的人穿着银色外套");
    expect(instruction).toContain("I2VA");
    expect(instruction).not.toContain("R2V presentation-order rule");
    expect(instruction).not.toContain("Overall-soundscape rule");
  });

  it("treats explicit user attributes as requirements instead of reference inventions", () => {
    const instruction = h3PromptInstruction({
      prompt: "An adult character wearing underwear turns slowly toward the camera.",
      modelId: "minimax_h3_fl2va"
    });

    expect(instruction).toContain("An adult character wearing underwear turns slowly toward the camera.");
    expect(instruction).toContain("including subject details, clothing or exposure level");
    expect(instruction).toContain("Never omit, euphemize, sanitize, or replace an explicit user term");
  });

  it("passes a long requested duration into the native expansion plan", () => {
    const instruction = h3PromptInstruction({
      prompt: "人物先观察四周，再慢慢走向门口，最后停下回头。",
      modelId: "minimax_h3_fl2va",
      h3DurationSeconds: 15
    });

    expect(instruction).toContain("effective H3 duration is 15.08 seconds");
    expect(instruction).toContain("Plan 6 sequential development beats");
    expect(instruction).not.toContain("Target roughly 140-280 English words for a normal 5-second prompt");
  });

  it("changes the H3 output contract when the user selects a different preset", () => {
    const faithful = h3PromptInstruction({
      prompt: "人物向镜头走来。",
      modelId: "minimax_h3_fl2va",
      h3PromptMode: "FL2VA",
      h3PromptPreset: "reference-faithful"
    });
    const continuous = h3PromptInstruction({
      prompt: "人物向镜头走来。",
      modelId: "minimax_h3_fl2va",
      h3PromptMode: "FL2VA",
      h3PromptPreset: "continuous-motion"
    });
    const detailed = h3PromptInstruction({
      prompt: "人物向镜头走来。",
      modelId: "minimax_h3_fl2va",
      h3PromptMode: "FL2VA",
      h3PromptPreset: "detailed-cinematic"
    });

    expect(faithful).toContain("Prioritize recognizable subject identity");
    expect(continuous).toContain("ONE continuous unbroken take");
    expect(detailed).toContain("Detailed cinematic expansion rule");
    expect(detailed).toContain("DETAILED CINEMATIC EXPANSION GATE");
    expect(detailed).toContain("approximately 500 grounded words");
    expect(detailed).toContain("250 grounded words as an advisory");
    expect(detailed).toContain("the most fully developed timeline, never a concise rewrite");
    expect(detailed).toContain("at least two applicable kinds of scene-grounded execution detail");
    expect(detailed).toContain("Expand every user-specified subject, action, order, camera path");
    expect(detailed).not.toContain("roughly 180-320 grounded English words");
    expect(faithful).not.toBe(continuous);
    expect(detailed).not.toBe(continuous);
  });

  it("does not leak the R2V preset into FL2VA expansion", () => {
    const instruction = h3PromptInstruction(
      {
        prompt: "人物从首帧走到尾帧。",
        modelId: "minimax_h3_fl2va",
        h3PromptMode: "FL2VA",
        h3PromptPreset: "multi-reference"
      },
      {
        "official-storyboard": "Use the first-frame to last-frame path only.",
        "multi-reference": "R2V SLOT RULE: emit subject_definitions and <slot> labels."
      }
    );

    expect(instruction).toContain("Use the first-frame to last-frame path only.");
    expect(instruction).not.toContain("R2V SLOT RULE");
    expect(instruction).not.toContain("<slot>");
    expect(instruction).toContain("FL2VA task rule");
    expect(instruction).toContain("Non-R2V format exclusion");
  });

  it("injects user-edited preset text into the native prompt header", () => {
    const instruction = h3PromptInstruction(
      {
        prompt: "人物抬头。",
        modelId: "minimax_h3_fl2va",
        h3PromptMode: "I2VA",
        h3PromptPreset: "official-storyboard"
      },
      {
        "official-storyboard": "Use three short shots and put the strongest camera beat first."
      }
    );

    expect(instruction).toContain("Use three short shots and put the strongest camera beat first.");
    expect(instruction).toContain("H3 small-model contract");
    expect(instruction).toContain("I2VA task rule");
  });

  it("passes the detailed cinematic preset into the free-timing contract", () => {
    const instruction = h3PromptInstruction({
      prompt: "A runner crosses the street and turns back toward the camera.",
      modelId: "minimax_h3_i2va",
      h3PromptMode: "I2VA",
      h3PromptPreset: "detailed-cinematic",
      h3DurationSeconds: 15
    });

    expect(instruction).toContain("flexible causal timeline");
    expect(instruction).toContain("approximately 900 grounded words");
    expect(instruction).toContain("450 grounded words as an advisory");
    expect(instruction).toContain("a fixed beat count or equal-time grid");
    expect(instruction).not.toContain("Plan 6 sequential development beats");
  });

  it("keeps the official reference rules separate from editable presets", () => {
    const baseline = h3OfficialPromptBaseline("R2V");

    expect(baseline).toContain("<Subject N>");
    expect(baseline).toContain("<Picture N>");
    expect(baseline).toContain("<Video N>");
    expect(baseline).toContain("<Audio N>");
    expect(baseline).toContain("omni-modal audio-visual generator");
    expect(baseline).toContain("R2V presentation-order rule");
    expect(baseline).toContain("Timeline rule");
    expect(baseline).toContain("Shot timing rule");
    expect(baseline).toContain("<scenetrans>");
    expect(baseline).toContain("Overall-soundscape rule");
    expect(baseline).toContain("Non-diegetic-music rule");
    expect(baseline).toContain("Dialogue rule");
    expect(baseline).toContain("[reference generation]");
    expect(baseline).toContain("fully_preserved");
    expect(baseline).toContain("User-intent preservation rule");
    expect(baseline).toContain("Reference economy rule");
    expect(baseline).toContain("subject_definitions, summary, retention_analysis");
  });

  it("uses a short READY warmup prompt for manual model startup", () => {
    const workflow = buildNativePromptWorkflow(
      {
        prompt: "ignored during warmup",
        modelId: "prompt-runtime-warmup",
        mode: "faithful"
      },
      [],
      "qwen/qwen3.5-2b",
      true
    );

    expect(workflow["text-generate"]?.inputs.prompt).toBe("Reply with READY only.");
    expect(workflow["text-generate"]?.inputs.max_length).toBe(8);
  });

  it("extracts TextGenerate string output and removes hidden thinking", () => {
    expect(extractTextGenerateOutput({
      outputs: {
        preview: {
          text: ["<think>internal reasoning</think>Style: cinematic. The subject turns slowly."]
        }
      }
    })).toBe("Style: cinematic. The subject turns slowly.");
  });
});

describe("ComfyUI task progress", () => {
  it("keeps input loading before model loaders", () => {
    expect(nodeStage("LoadImage")).toMatchObject({
      start: 2,
      end: 4,
      tracksSteps: false
    });
    expect(nodeStage("QwenVLModelLoader").start).toBeGreaterThanOrEqual(
      nodeStage("LoadImage").end
    );
  });

  it("maps upscale nodes across compute and output stages", () => {
    expect(nodeStage("SeedVR2VideoUpscaler")).toMatchObject({
      start: 12,
      end: 76,
      label: "SeedVR2 超分辨率",
      tracksSteps: true
    });
    expect(progressForNode("SeedVR2VideoUpscaler", 50, 100)).toEqual({
      progress: 44,
      label: "SeedVR2 超分辨率 50/100"
    });
    expect(progressForNode("ImageScale")).toEqual({
      progress: 76,
      label: "调整输出尺寸"
    });
    expect(progressForNode("VRAM_Debug", 1, 1)).toEqual({
      progress: 82,
      label: "卸载扩散模型并释放显存"
    });
    expect(progressForNode("VHS_VideoCombine", 1, 1)).toEqual({
      progress: 99,
      label: "封装输出视频"
    });
    expect(nodeStage("DLSS5DepthAnythingV2")).toMatchObject({
      start: 5,
      end: 20,
      label: "估计视频深度",
      tracksSteps: false
    });
    expect(nodeStage("DLSS5OpticalFlow")).toMatchObject({
      start: 20,
      end: 35,
      label: "计算视频光流",
      tracksSteps: false
    });
    expect(nodeStage("DLSSSuperResolution")).toMatchObject({
      start: 35,
      end: 82,
      label: "DLSS Super Resolution",
      tracksSteps: false
    });
    expect(nodeStage("AetherScaleMotionAnalysis")).toMatchObject({
      start: 5,
      end: 25,
      label: "分析视频运动",
      tracksSteps: false
    });
    expect(nodeStage("AetherScaleNeuralRendering")).toMatchObject({
      start: 25,
      end: 82,
      label: "AetherScale DLSS5 Neural Rendering",
      tracksSteps: false
    });
    expect(progressForNode("AetherScaleNeuralRendering", 1, 1)).toEqual({
      progress: 82,
      label: "AetherScale DLSS5 Neural Rendering"
    });
  });

  it("maps local sampler progress into the overall sampling range", () => {
    expect(progressForNode("SamplerCustomAdvanced", 4, 20)).toEqual({
      progress: 27.2,
      label: "扩散采样 4/20"
    });
  });

  it("keeps Continuum source preparation before sampling and exposes sampler steps", () => {
    const progressContext = progressContextForPrompt({
      sourceVideo: { class_type: "H3ContinuumLoadVideo", inputs: {} },
      sourceState: { class_type: "LocalVideoStudioH3LoadJointAV", inputs: {} },
      sourceDecode: {
        class_type: "VAEDecode",
        inputs: { samples: ["sourceRelease", 0] }
      },
      sourceRelease: {
        class_type: "VRAM_Debug",
        inputs: { any_input: ["sourceState", 0] }
      },
      sourceFrame: {
        class_type: "ImageFromBatch",
        inputs: { image: ["sourceDecode", 0] }
      },
      sampler: {
        class_type: "H3ContinuumSamplerV38",
        inputs: { first_frame: ["sourceFrame", 0], sigmas: ["scheduler", 0] }
      },
      scheduler: { class_type: "BasicScheduler", inputs: { steps: 20 } },
      outputDecode: {
        class_type: "VAEDecode",
        inputs: { samples: ["sampler", 0] }
      },
      assembly: { class_type: "H3ContinuumAssembleSeamV35", inputs: {} }
    });

    expect(progressContext.continuumNodeRoles).toEqual({
      sourceVideo: "source-video",
      sourceState: "source-state",
      sourceRelease: "source-preparation",
      sourceDecode: "source-decode",
      sourceFrame: "source-frame",
      sampler: "sampler",
      assembly: "assembly"
    });
    expect(progressContext.continuumSamplerSteps).toEqual({ sampler: 20 });
    expect(progressForNode("VRAM_Debug", 1, 1, progressContext, "sourceRelease")).toEqual({
      progress: 7,
      label: "准备续写状态"
    });
    expect(progressForNode("VAEDecode", 1, 2, progressContext, "sourceDecode")).toEqual({
      progress: 9.5,
      label: "解码续写边界帧 1/2"
    });
    expect(progressForNode("H3ContinuumSamplerV38", 4, 20, progressContext, "sampler")).toEqual({
      progress: 27.2,
      label: "Continuum 扩散采样 4/20"
    });
    expect(progressForNode("LocalVideoStudioH3ContinuumSamplerV38", 4, 20, progressContext, "sampler")).toEqual({
      progress: 27.2,
      label: "Continuum 扩散采样 4/20"
    });
    expect(workProgressForNode(
      "H3ContinuumSamplerV38",
      4,
      20,
      0,
      1_000,
      progressContext,
      "sampler"
    )).toMatchObject({ value: 4, max: 20, unit: "step" });
    expect(progressForNode("VAEDecode", 1, 2, progressContext, "outputDecode")).toEqual({
      progress: 85,
      label: "解码视频 1/2"
    });
  });

  it("tracks native-state Continuum preparation without a boundary decode", () => {
    const progressContext = progressContextForPrompt({
      sourceState: { class_type: "LocalVideoStudioH3LoadJointAV", inputs: {} },
      stateBridge: {
        class_type: "LocalVideoStudioH3ArtifactToContinuumState",
        inputs: { joint_av: ["sourceState", 0] }
      },
      sampler: {
        class_type: "LocalVideoStudioH3ContinuumSamplerV38",
        inputs: { initial_state: ["stateBridge", 0], sigmas: ["scheduler", 0] }
      },
      scheduler: { class_type: "BasicScheduler", inputs: { steps: 20 } }
    });

    expect(progressContext.continuumNodeRoles).toMatchObject({
      sourceState: "source-state",
      stateBridge: "source-preparation",
      sampler: "sampler"
    });
    expect(progressContext.continuumSamplerSteps).toEqual({ sampler: 20 });
    expect(progressForNode(
      "LocalVideoStudioH3ArtifactToContinuumState",
      1,
      1,
      progressContext,
      "stateBridge"
    )).toEqual({ progress: 7, label: "准备续写状态" });
  });

  it("normalizes Spectrum replay progress to the rendered scheduler steps", () => {
    const progressContext = progressContextForPrompt({
      scheduler: {
        class_type: "BasicScheduler",
        inputs: { steps: 20 }
      },
      spectrum: {
        class_type: "SpectrumApplyMiniMaxH3",
        inputs: { offline_smoothing_replay: true }
      }
    });

    expect(progressContext).toEqual({ spectrumOuterSteps: 20, spectrumOfflineReplay: true });
    expect(progressForNode("SamplerCustomAdvanced", 2, 40, progressContext)).toEqual({
      progress: 17.3,
      label: "扩散采样 1/20"
    });
    expect(workProgressForNode(
      "SamplerCustomAdvanced",
      2,
      40,
      0,
      1_000,
      progressContext
    )).toMatchObject({ value: 1, max: 20, unit: "step" });
    expect(workProgressForNode(
      "SamplerCustomAdvanced",
      21,
      40,
      0,
      1_000,
      progressContext
    )).toMatchObject({ value: 10.5, max: 20, unit: "step" });
    expect(workProgressForNode(
      "SamplerCustomAdvanced",
      40,
      40,
      0,
      1_000,
      progressContext
    )).toMatchObject({ value: 20, max: 20, unit: "step" });
  });

  it("does not apply Spectrum normalization to other tracked nodes", () => {
    const progressContext = { spectrumOuterSteps: 20 };
    expect(progressForNode("SeedVR2VideoUpscaler", 50, 100, progressContext)).toEqual({
      progress: 44,
      label: "SeedVR2 超分辨率 50/100"
    });
    expect(workProgressForNode(
      "VAEDecode",
      2,
      40,
      0,
      1_000,
      progressContext
    )).toMatchObject({ value: 2, max: 40, unit: "item" });
  });

  it("preserves raw work units and node timing for Queue throughput", () => {
    expect(workProgressForNode(
      "SamplerCustomAdvanced",
      19,
      20,
      Date.parse("2026-09-03T00:00:00.000Z"),
      Date.parse("2026-09-03T00:20:35.000Z")
    )).toEqual({
      value: 19,
      max: 20,
      unit: "step",
      startedAt: "2026-09-03T00:00:00.000Z",
      sampledAt: "2026-09-03T00:20:35.000Z"
    });
    expect(workProgressForNode("MMH3UltimateUpscale", 3.5, 12, 0, 1_000)?.unit).toBe("piece");
    expect(workProgressForNode("LoadImage", 1, 1, 0, 1_000)).toBeUndefined();
  });

  it("maps MMH3 aggregate progress to the current spatial piece", () => {
    expect(progressForNode("MMH3UltimateUpscale", 3.35, 12)).toEqual({
      progress: 32.4,
      label: "H3 分块重采样 4/12 块 · 当前块 35%"
    });
    expect(progressForNode("MMH3UltimateUpscale", 12, 12)).toEqual({
      progress: 80,
      label: "H3 分块重采样 12/12 块"
    });
  });

  it("keeps encoding and saving in their own narrow end-stage ranges", () => {
    expect(nodeStage("SaveVideo")).toMatchObject({
      start: 98.5,
      end: 99.5,
      label: "编码并保存"
    });
    expect(progressForNode("SaveVideo", 4, 20).progress).toBe(98.7);
    expect(progressForNode("VAEDecodeAudio", 1, 2).progress).toBe(90.5);
    expect(progressForNode("SaveVideo", 20, 20)).toEqual({
      progress: 99.5,
      label: "编码并保存"
    });
  });

  it("does not invent a sampling percentage without a node", () => {
    expect(progressForNode(undefined, 4, 20)).toEqual({
      progress: 2,
      label: "准备工作流"
    });
  });
});

describe("ComfyUI input filenames", () => {
  it("replaces unsafe names with an ASCII upload name and preserves extension", () => {
    expect(
      safeComfyUploadFilename("D:\\输入 @%\\乱码 图片.PNG", "abc-123")
    ).toBe("studio-input-abc-123.png");
  });

  it("uses a safe fallback extension when the source has no usable extension", () => {
    expect(safeComfyUploadFilename("D:\\输入 @%\\frame", "abc"))
      .toBe("studio-input-abc.bin");
  });
});

describe("ComfyUI result preview", () => {
  it("fetches an image emitted by a PreviewImage node", async () => {
    const calls: string[] = [];
    const fetcher = (async (input: string | URL | Request) => {
      calls.push(String(input));
      return new Response(new Uint8Array([137, 80, 78, 71]), {
        headers: { "content-type": "image/png" }
      });
    }) as typeof fetch;

    const preview = await executedPreviewDataUrl(
      "http://127.0.0.1:8188/",
      {
        output: {
          images: [
            {
              filename: "preview.png",
              subfolder: "studio",
              type: "temp"
            }
          ]
        }
      },
      fetcher
    );

    expect(preview).toBe("data:image/png;base64,iVBORw==");
    expect(calls[0]).toContain("/view?");
    expect(calls[0]).toContain("filename=preview.png");
    expect(calls[0]).toContain("subfolder=studio");
  });
});

describe("ComfyUI meta-batch history", () => {
  it("links requeued prompts by client id", () => {
    expect(
      historyEntryClientId({ prompt: [-1, "prompt-id", {}, { client_id: "client-1" }] })
    ).toBe("client-1");
    expect(historyEntryClientId({ prompt: [] })).toBe("");
  });

  it("does not treat an unfinished VHS batch as final output", () => {
    expect(
      historyEntryHasUnfinishedBatch({
        outputs: { "6": { unfinished_batch: [true] } }
      })
    ).toBe(true);
    expect(
      historyEntryHasUnfinishedBatch({
        outputs: { "6": { gifs: [{ filename: "done.mp4" }] } }
      })
    ).toBe(false);
  });

  it("preserves CUDA OOM details from failed ComfyUI history", () => {
    expect(
      historyFailure({
        status: {
          status_str: "error",
          messages: [
            [
              "execution_error",
              {
                exception_type: "torch.OutOfMemoryError",
                exception_message: "CUDA out of memory"
              }
            ]
          ]
        }
      })
    ).toBe("torch.OutOfMemoryError: CUDA out of memory");
  });

  it("explains the ComfyUI Desktop stdout-handle failure", () => {
    expect(
      historyFailure({
        status: {
          status_str: "error",
          messages: [[
            "execution_error",
            {
              exception_type: "OSError",
              exception_message: "[Errno 9] Bad file descriptor"
            }
          ]]
        }
      })
    ).toContain("ComfyUI Desktop 的日志句柄已失效");
  });
});
