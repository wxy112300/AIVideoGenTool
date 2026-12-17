import { describe, expect, it } from "vitest";
import { modelCatalog, sortProfilesByCatalogOrder } from "../src/core/catalog";
import {
  IMAGE_LORA_DEFINITIONS,
  VIDEO_LORA_DEFINITIONS
} from "../src/core/catalog/loras/definitions";
import { BUILTIN_VIDEO_LORAS } from "../src/core/video-loras";

describe("model catalog", () => {
  it("registers H3 models from one index", () => {
    expect(modelCatalog.list("video").map((entry) => entry.definition.id).filter((id) => [
      "minimax_h3_fl2va",
      "minimax_h3_fl2va_int4",
      "minimax_h3_fl2va_q3_gguf",
      "minimax_h3_ref2va",
      "minimax_h3_ref2va_int4",
      "sulphur2"
    ].includes(id))).toEqual([
      "minimax_h3_fl2va",
      "minimax_h3_fl2va_int4",
      "minimax_h3_fl2va_q3_gguf",
      "minimax_h3_ref2va",
      "minimax_h3_ref2va_int4",
      "sulphur2"
    ]);
  });

  it("keeps family queries independent from display names", () => {
    expect(modelCatalog.isFamily("minimax_h3_ref2va", "minimax-h3")).toBe(true);
    expect(modelCatalog.isFamily("sulphur2", "minimax-h3")).toBe(false);
    expect(modelCatalog.localized("minimax_h3_fl2va", "en-US")?.name)
      .toBe("MiniMax H3 FL2VA · start / end frame");
    expect(modelCatalog.get("minimax_h3_fl2va")?.definition.promptPackId).toBe("h3");
    expect(modelCatalog.get("qwen-image-edit-2511")?.definition.promptPackId).toBe("qwen-image-edit");
    expect(modelCatalog.get("qwen-image-2-1")?.definition.promptPackId).toBe("qwen-image-2-1");
  });

  it("removes severely outdated LoRA IDs from the active catalog", () => {
    expect(modelCatalog.get("minimax_h3_fl2va_turbo")?.definition.retired).toBe(true);
    expect(modelCatalog.list("video").some((entry) => entry.definition.id === "minimax_h3_fl2va_turbo"))
      .toBe(false);
    expect(modelCatalog.get("minimax-h3-lightx2v-turbo-4step")).toBeUndefined();
    expect(modelCatalog.get("minimax-h3-lightx2v-turbo-4step-768p-v1")).toBeUndefined();
    expect(modelCatalog.get("minimax-h3-pink-fluffy-bunny-nsfw")).toBeUndefined();
    expect(modelCatalog.get("minimax-h3-turbo-ckpt850-ema")).toBeUndefined();
    expect(modelCatalog.get("dlss5-sr")?.definition.retired).toBe(true);
    expect(modelCatalog.get("aetherscale-dlss5")?.definition.retired).toBe(true);
    expect(modelCatalog.get("depth-anything-v2")?.definition.retired).toBe(true);
    expect(modelCatalog.list("lora").map((entry) => entry.definition.id)).not.toEqual(expect.arrayContaining([
      "minimax-h3-lightx2v-turbo-4step",
      "minimax-h3-lightx2v-turbo-4step-768p-v1",
      "minimax-h3-pink-fluffy-bunny-nsfw",
      "minimax-h3-turbo-ckpt850-ema"
    ]));
  });

  it("covers every model category used by environment scanning", () => {
    const promptEntries = modelCatalog.list("prompt");
    expect(promptEntries.filter((entry) => entry.definition.scan?.managedBy !== "strata")).toHaveLength(10);
    expect(promptEntries.filter((entry) => entry.definition.scan?.managedBy === "strata").map((entry) => ({ id: entry.definition.id, integrated: entry.definition.scan?.integrated }))).toEqual([
      { id: "strata/qwen3.8-flash-next-iq3_xxs", integrated: true },
      { id: "strata/qwen3.8-flash-next-iq2_xs", integrated: true },
      { id: "strata/qwen3.8-flash-next-ud-q4_k_xl", integrated: true },
      { id: "strata/deepseek-v4.1-flash-1017-uncensored-iq2_xxs", integrated: true },
      { id: "strata/qwen4-35b-a3b-ud-q4_k_xl", integrated: true }
    ]);
    expect(modelCatalog.list("image").map((entry) => entry.definition.id)).toEqual([
      "qwen-image-2-1",
      "moss-image-sft",
      "moss-image-pornmaster",
      "qwen-image-2-1-turbo",
      "minimax-h3-image-w4a8",
      "qwen-image-2-1-uncensored-gguf",
      "qwen-image-2-1-uncensored-gguf-q6",
      "hidream-o1-image",
      "z-image-turbo",
      "z-image",
      "flux2-klein-4b",
      "omnigen2",
      "qwen-image-edit-2511",
      "birefnet-background-removal",
      "lama-inpaint"
    ]);
    expect(modelCatalog.list("upscale").map((entry) => entry.definition.id)).toEqual([
      "dlss5-konohamaru",
      "seedvr2-native-int8",
      "minimax_h3_tessera",
      "minimax_h3_kijai_refiner",
      "minimax_h3_latent_upscaler",
      "seedvr2",
      "flashvsr",
      "realesrgan"
    ]);
    expect(modelCatalog.list("interpolation").map((entry) => entry.definition.id)).toEqual(["rife"]);
    expect(modelCatalog.list("lora").map((entry) => entry.definition.id)).toEqual([
      "qwen-image-2-1-bfs-head-v1-1",
      "qwen-image-2-1-fix",
      "qwen-image-2-1-anyangle",
      "qwen-image-2-1-lighting-blend",
      "h3-pdd-fl2va-8step",
      "h3-pdd-ref2va-8step",
      "minimax-h3-turbo-v4-step600-ema-pruned",
      "minimax-h3-turbo-sla-4step",
      "minimax-h3-lightx2v-turbo-4step-768p-v1.2",
      "minimax-h3-lightx2v-turbo-8step-v1",
      "minimax-h3-ref2v-turbo-8step-v1.1",
      "minimax-h3-ref2v-turbo-4step-v01",
      "minimax-h3-mmh3-realism-slider-v1",
      "minimax-h3-360-orbit",
      "minimax-h3-cinematic-realism",
      "minimax-h3-faceswap-ref2va-v1",
      "minimax-h3-better-human-motion",
      "minimax-h3-camera-motion-v1",
      "minimax-h3-equi360",
      "minimax-h3-hmnsfw-extreme-realism-v3",
      "minimax-h3-vr180-sbs",
      "minimax-h3-facial-realism-closeup",
      "minimax-h3-realism-people",
      "minimax-h3-natural-face-speech-v2",
      "minimax-h3-detail-slider-v1",
      "minimax-h3-mystic-xxx-v5-fl2va",
      "minimax-h3-mystic-xxx-v5-ref2va",
      "minimax-h3-vbvr-pro-v2",
      "minimax-h3-speed-slider-v1",
      "minimax-h3-mpov-v1",
      "minimax-h3-kissing-together-v1",
      "minimax-h3-unlocked-v3"
    ]);
    for (const lora of modelCatalog.list("lora")) {
      for (const component of lora.definition.scan?.components ?? []) {
        expect(new URL(component.installGuide.downloadUrl).hostname).toBe("huggingface.co");
      }
    }
    expect(modelCatalog.get("lama-inpaint")?.definition.scan?.requiredCustomNodeIds)
      .toEqual(["inpaint-nodes"]);
    expect(modelCatalog.get("qwen-image-edit-2511-crop-stitch")?.definition).toMatchObject({ retired: true });
    expect(modelCatalog.get("qwen-image-edit-2511-crop-stitch")?.definition.scan).toBeUndefined();
    expect(modelCatalog.get("qwen-image-edit-2511")?.definition.scan?.requiredCustomNodeIds)
      .toEqual(["local-video-studio-h3-av"]);
    expect(modelCatalog.get("qwen-image-2-1")?.definition).toMatchObject({
      adapterId: "qwen-image-2-1",
      capabilities: { maxReferenceImages: 10 }
    });
    expect(modelCatalog.get("qwen-image-2-1")?.definition.scan).toMatchObject({
      runtimeNodeTypes: expect.arrayContaining([
        "TextEncodeQwenImage21",
        "QwenImage21Cache",
        "ComfySwitchNode"
      ])
    });
    expect(modelCatalog.get("qwen-image-2-1")?.definition.scan?.requiredCustomNodeIds)
      .toBeUndefined();
    expect(modelCatalog.get("qwen-image-2-1-turbo")?.definition).toMatchObject({
      adapterId: "qwen-image-2-1-turbo",
      variant: "turbo",
      promptPackId: "qwen-image-2-1",
      order: 997,
      capabilities: { maxReferenceImages: 10 }
    });
    expect(modelCatalog.get("qwen-image-2-1-turbo")?.definition.scan?.requiredCustomNodeIds)
      .toBeUndefined();
    expect(modelCatalog.get("qwen-image-2-1-turbo")?.definition.scan).toMatchObject({
      runtimeNodeTypes: expect.arrayContaining([
        "TextEncodeQwenImage21",
        "QwenImage21Cache",
        "ComfySwitchNode",
        "ManualSigmas",
        "SamplerCustomAdvanced"
      ])
    });
    expect(IMAGE_LORA_DEFINITIONS.find((lora) => lora.id === "qwen-image-2-1-fix")).toMatchObject({
      filename: "qwen-image-2.1-fix-1.0-comfy.safetensors",
      catalogOrder: 151,
      workflowProfile: "qwen-image-2-1-fix",
      compatibleModelIds: [
        "qwen-image-2-1",
        "qwen-image-2-1-uncensored-gguf",
        "qwen-image-2-1-uncensored-gguf-q6"
      ]
    });
    expect(modelCatalog.get("qwen-image-2-1-fix")?.definition).toMatchObject({
      adapterId: "image-lora",
      order: 151,
      inputModes: ["image"]
    });
    expect(modelCatalog.get("qwen-image-2-1-fix")?.definition.scan).toMatchObject({
      runtimeNodeTypes: ["LoraLoaderModelOnly", "APG", "FreSca"],
      components: [{
        installGuide: {
          sourceLabel: "e-n-v-y / Qwen-Image-2.1-Fix",
          recommendedFilename: "qwen-image-2.1-fix-1.0-comfy.safetensors",
          bytes: 111612000,
          sha256: "e4a369158b957aee3a8316d94dbe00c98f7d648ef3d1926ccf7283915b6db60c"
        }
      }]
    });
    expect(modelCatalog.get("qwen-image-2-1-anyangle")?.definition).toMatchObject({
      adapterId: "image-lora",
      order: 150,
      inputModes: ["image"]
    });
    expect(modelCatalog.get("qwen-image-2-1-anyangle")?.definition.scan).toMatchObject({
      runtimeNodeTypes: ["LoraLoaderModelOnly"],
      components: [{
        installGuide: {
          sourceLabel: "lilylilith / QI_2.1_AnyAngle",
          recommendedFilename: "QI2.1_AnyAngle.safetensors",
          license: "Apache-2.0"
        }
      }]
    });
    expect(IMAGE_LORA_DEFINITIONS.find((lora) => lora.id === "qwen-image-2-1-lighting-blend")).toMatchObject({
      filename: "Qwenimag21_c2-st2000.safetensors",
      catalogOrder: 149,
      promptPrefixes: ["pengyu"],
      compatibleModelIds: [
        "qwen-image-2-1",
        "qwen-image-2-1-uncensored-gguf",
        "qwen-image-2-1-uncensored-gguf-q6"
      ]
    });
    expect(modelCatalog.get("qwen-image-2-1-lighting-blend")?.definition).toMatchObject({
      adapterId: "image-lora",
      order: 149,
      inputModes: ["image"]
    });
    expect(modelCatalog.get("qwen-image-2-1-lighting-blend")?.definition.scan).toMatchObject({
      runtimeNodeTypes: ["LoraLoaderModelOnly"],
      components: [{
        installGuide: {
          sourceLabel: "RunningHubAI / rh-qwen-image-2.1-lora-2104918997757157378",
          recommendedFilename: "Qwenimag21_c2-st2000.safetensors"
        }
      }]
    });
    expect(modelCatalog.get("minimax-h3-360-orbit")?.definition).toMatchObject({
      family: "minimax-h3",
      variant: "fl2va",
      inputModes: ["image"]
    });
    expect(modelCatalog.get("minimax-h3-360-orbit")?.definition.scan?.components[0]?.installGuide)
      .toMatchObject({
        sourceLabel: "pablodawson / MiniMax-H3-360-Orbit-LoRA",
        recommendedFilename: "minimax_h3_flf2v_lora_v1.safetensors",
        revision: "5ddbc2d"
      });
    expect(modelCatalog.get("qwen-image-2-1")?.definition.scan?.components.map((component) => component.expected))
      .toEqual([
        "diffusion_models/qwen_image_2.1_{bf16|int8_convrot}.safetensors",
        "text_encoders/qwen3vl_8b_{bf16|int8_convrot}.safetensors",
        "vae/qwen_image_2.1_vae_bf16.safetensors"
      ]);
    expect(modelCatalog.get("qwen-image-2-1-turbo")?.definition.scan?.components.map((component) => component.expected))
      .toEqual([
        "diffusion_models/qwen_image_2.1_turbo_{bf16|int8_convrot}.safetensors",
        "text_encoders/qwen3vl_8b_{bf16|int8_convrot}.safetensors",
        "vae/qwen_image_2.1_vae_bf16.safetensors"
      ]);
    expect(modelCatalog.get("qwen-image-2-1-uncensored-gguf")?.definition).toMatchObject({
      adapterId: "qwen-image-2-1-uncensored-gguf",
      promptPackId: "qwen-image-2-1",
      capabilities: { maxReferenceImages: 10 }
    });
    expect(modelCatalog.get("qwen-image-2-1-uncensored-gguf")?.definition.scan).toMatchObject({
      requiredCustomNodeIds: ["comfyui-gguf"],
      runtimeNodeTypes: expect.arrayContaining([
        "UnetLoaderGGUF",
        "TextEncodeQwenImage21",
        "QwenImage21Cache",
        "ComfySwitchNode"
      ])
    });
    expect(modelCatalog.get("qwen-image-2-1-uncensored-gguf")?.definition.scan?.components.map((component) => component.expected))
      .toEqual([
        "unet/qwen-image-2.1-Q8_0.gguf",
        "text_encoders/qwen3vl_8b_{bf16|int8_convrot}.safetensors",
        "vae/qwen_image_2.1_vae_bf16.safetensors"
      ]);
    expect(modelCatalog.get("qwen-image-2-1-uncensored-gguf-q6")?.definition).toMatchObject({
      adapterId: "qwen-image-2-1-uncensored-gguf-q6",
      promptPackId: "qwen-image-2-1",
      order: 994,
      capabilities: { maxReferenceImages: 10 }
    });
    expect(modelCatalog.get("qwen-image-2-1-uncensored-gguf-q6")?.definition.scan?.components[0]?.expected)
      .toBe("unet/qwen-image-2.1-Q6_K.gguf");
    expect(modelCatalog.get("birefnet-background-removal")?.definition.scan?.requiredCustomNodeIds)
      .toBeUndefined();
    expect(modelCatalog.get("z-image")?.definition.scan?.components.map((component) => component.expected))
      .toEqual([
        "diffusion_models/z_image_bf16.safetensors",
        "text_encoders/qwen_3_4b.safetensors",
        "vae/ae.safetensors"
      ]);
    expect(modelCatalog.get("z-image-turbo")?.definition.scan?.runtimeNodeTypes)
      .toEqual(expect.arrayContaining(["Canny", "ModelPatchLoader", "ZImageFunControlnet"]));
    expect(modelCatalog.get("z-image-turbo")?.definition.scan?.components.at(-1)?.optional)
      .toBe(true);
    expect(modelCatalog.get("hidream-o1-image")?.definition.scan?.components.map((component) => component.expected))
      .toEqual(["checkpoints/hidream_o1_image_{fp8_scaled|mxfp8|bf16}.safetensors"]);
    expect(modelCatalog.get("hidream-o1-image")?.definition.scan?.runtimeNodeTypes)
      .toEqual(expect.arrayContaining(["CheckpointLoaderSimple", "HiDreamO1ReferenceImages", "ImageCompositeMasked"]));
    expect(modelCatalog.get("hidream-o1-image")?.definition.scan?.components[0]?.installGuide?.downloadUrl)
      .toContain("hidream_o1_image_fp8_scaled.safetensors");
    expect(modelCatalog.get("omnigen2")?.definition.scan?.components.map((component) => component.expected))
      .toEqual([
        "diffusion_models/omnigen2_fp16.safetensors",
        "text_encoders/qwen_2.5_vl_fp16.safetensors",
        "vae/ae.safetensors"
      ]);
    expect(modelCatalog.get("omnigen2")?.definition.scan?.runtimeNodeTypes)
      .toEqual(expect.arrayContaining(["ReferenceLatent", "DualCFGGuider", "SamplerCustomAdvanced"]));
    expect(modelCatalog.get("omnigen2")?.definition.scan?.components[0]?.installGuide?.downloadUrl)
      .toContain("Omnigen2_ComfyUI_repackaged");
  });

  it("keeps the strongest image model first for catalog consumers", () => {
    expect(modelCatalog.list("image")[0]?.definition.id).toBe("qwen-image-2-1");
    expect(sortProfilesByCatalogOrder([
      { id: "qwen-image-edit-2511" },
      { id: "qwen-image-2-1-uncensored-gguf" },
      { id: "qwen-image-2-1-uncensored-gguf-q6" },
      { id: "qwen-image-2-1-turbo" },
      { id: "qwen-image-2-1" }
    ], modelCatalog, "image").map((profile) => profile.id)).toEqual([
      "qwen-image-2-1",
      "qwen-image-2-1-turbo",
      "qwen-image-2-1-uncensored-gguf",
      "qwen-image-2-1-uncensored-gguf-q6",
      "qwen-image-edit-2511"
    ]);
  });

  it("sorts scanned image profiles by catalog recommendation order", () => {
    const profiles = [
      { id: "lama-inpaint" },
      { id: "unknown-image-model" },
      { id: "omnigen2" },
      { id: "z-image" },
      { id: "flux2-klein-4b" }
    ];

    expect(sortProfilesByCatalogOrder(profiles, modelCatalog, "image").map((profile) => profile.id))
      .toEqual([
        "z-image",
        "flux2-klein-4b",
        "omnigen2",
        "lama-inpaint",
        "unknown-image-model"
      ]);
  });

  it("points native SeedVR2 downloads directly at the required files", () => {
    const components = modelCatalog.get("seedvr2-native-int8")?.definition.scan?.components ?? [];
    expect(components.map((component) => component.installGuide?.downloadUrl)).toEqual([
      "https://huggingface.co/Comfy-Org/SeedVR2/resolve/main/diffusion_models/seedvr2_3b_int8_convrot.safetensors?download=true",
      "https://huggingface.co/Comfy-Org/SeedVR2/resolve/main/vae/seedvr2_ema_vae_fp16.safetensors?download=true"
    ]);
  });

  it("keeps catalog model downloads on concrete files instead of repository pages", () => {
    const components = modelCatalog.entries.flatMap(({ definition }) => [
      ...(definition.scan?.components ?? []),
      ...Object.values(definition.scanVariants ?? {}).flatMap((scan) => scan.components)
    ]);
    const pageLinks = components
      .map((component) => component.installGuide?.downloadUrl)
      .filter((url): url is string => Boolean(url && /\/tree\/|\/releases\/tag\//u.test(url)));

    expect(pageLinks).toEqual([]);
  });

  it("derives LoRA scanning and runtime metadata from the same definitions", () => {
    expect(modelCatalog.list("lora").map((entry) => entry.definition.id))
      .toEqual([...VIDEO_LORA_DEFINITIONS, ...IMAGE_LORA_DEFINITIONS]
        .filter((lora) => lora.retired !== true)
        .sort((left, right) => right.catalogOrder - left.catalogOrder)
        .map((lora) => lora.id));
    expect(BUILTIN_VIDEO_LORAS.map((lora) => ({
      id: lora.id,
      filename: lora.filename,
      strength: lora.strength,
      promptPrefixes: lora.promptPrefixes
    })).sort((left, right) => left.id.localeCompare(right.id))).toEqual([...VIDEO_LORA_DEFINITIONS]
      .filter((lora) => lora.retired !== true)
      .map((lora) => ({
      id: lora.id,
      filename: lora.filename,
      strength: lora.strength,
      promptPrefixes: lora.promptPrefixes
      })).sort((left, right) => left.id.localeCompare(right.id)));
    for (const lora of VIDEO_LORA_DEFINITIONS) {
      expect(lora.scan.components.some((component) =>
        component.expected.replaceAll("\\", "/").endsWith(`loras/${lora.filename}`)
      ), lora.id).toBe(true);
    }
  });

  it("provides English display metadata for every catalog entry", () => {
    for (const entry of modelCatalog.entries) {
      const locale = entry.locales["en-US"];
      expect(locale?.name, entry.definition.id).toBeTruthy();
      expect(locale?.name, entry.definition.id).not.toMatch(/[\u3400-\u9fff]/u);
      expect(locale?.badge ?? "", entry.definition.id).not.toMatch(/[\u3400-\u9fff]/u);
      expect(locale?.description ?? "", entry.definition.id).not.toMatch(/[\u3400-\u9fff]/u);
      expect(locale?.limitations?.join(" ") ?? "", entry.definition.id).not.toMatch(/[\u3400-\u9fff]/u);
    }
  });

  it("provides Taiwan Traditional Chinese display metadata for every catalog entry", () => {
    for (const entry of modelCatalog.entries) {
      const locale = entry.locales["zh-TW"];
      expect(locale?.name, entry.definition.id).toBeTruthy();
      expect(locale?.badge ?? locale?.description ?? "", entry.definition.id).toBeTruthy();
    }
    expect(modelCatalog.localized("qwen-image-edit-2511", "zh-TW")).toMatchObject({
      name: "Qwen-Image-Edit-2511 · 圖片處理",
      badge: "最多 3 Picture · 原生品質"
    });
    expect(modelCatalog.localized("minimax-h3-realism-people", "zh-TW")).toMatchObject({
      badge: "H3 專屬 · 皮膚/人物寫實"
    });
    expect(modelCatalog.localized("community/gemma-4-26b-a4b-uncensored-q4", "zh-TW")).toMatchObject({
      badge: "Uncensored · MoE Q4"
    });
  });
});
