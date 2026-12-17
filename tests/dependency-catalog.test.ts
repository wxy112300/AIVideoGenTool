import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  compareDependencyIds,
  customNodeCatalog,
  customNodeDefinition,
  H3_ACCELERATION_DEPENDENCY_ID,
  H3_AV_SERIALIZER_REVISION,
  H3_CONTINUUM_REVISION,
  H3_LATENT_UPSCALER_REVISION,
  H3_ULTIMATE_UPSCALE_REVISION,
  DLSS5_NODE_REPOSITORY,
  DLSS5_NODE_REVISION,
  DLSS5_RUNTIME_BUNDLE_ID,
  DLSS5_RUNTIME_ARTIFACTS
} from "../src/core/catalog";

describe("dependency catalog", () => {
  it("keeps the bundled H3 node VERSION aligned with its install revision", () => {
    const version = readFileSync(new URL("../comfy_nodes/LocalVideoStudio-H3/VERSION", import.meta.url), "utf8").trim();
    expect(version).toBe(H3_AV_SERIALIZER_REVISION);
  });

  it("keeps node package identities and install targets unique", () => {
    expect(new Set(customNodeCatalog.map((item) => item.id)).size)
      .toBe(customNodeCatalog.length);
    expect(new Set(customNodeCatalog.map((item) => item.directoryName.toLowerCase())).size)
      .toBe(customNodeCatalog.length);
    for (const definition of customNodeCatalog) {
      expect(definition.repositoryUrl).toMatch(
        definition.source === "bundled"
          ? /^builtin:\/\//
          : /^https:\/\/github\.com\//
      );
      expect(definition.aliases.length).toBeGreaterThan(0);
    }
  });

  it("gives every active node one complete user-facing version policy", () => {
    for (const definition of customNodeCatalog) {
      expect(["release", "rolling", "pinned"]).toContain(definition.versionMode);
      if (definition.versionMode === "release") {
        expect(definition.recommendedVersion).toBeTruthy();
        expect(definition.latestVersion).toBeTruthy();
      }
    }
    expect(customNodeDefinition("ltx-video")).toMatchObject({
      versionMode: "release",
      recommendedVersion: "1.1.1",
      latestVersion: "1.1.1"
    });
    expect(customNodeDefinition("comfyui-dlss-frame-interpolation")).toMatchObject({
      versionMode: "pinned",
      recommendedVersion: "",
      latestVersion: ""
    });
    expect(customNodeDefinition("mmh3-ultimate-upscale")).toMatchObject({
      versionMode: "pinned",
      recommendedVersion: "",
      latestVersion: ""
    });
  });

  it("orders dependencies by stable product priority and keeps unknown entries last", () => {
    expect(customNodeCatalog.map((item) => item.id)).toEqual([
      "video-helper-suite",
      "comfyui-gguf",
      "kjnodes",
      "ltx-video",
      "minimax-h3-prompt-writer",
      "comfyui-multimodal-prompt-nodes",
      "comfyui-qwenvl-lora",
      "inpaint-nodes",
      "tessera",
      "seedvr2",
      "flashvsr",
      "frame-interpolation",
      "comfyui-dlss-frame-interpolation",
      "h3-motion-context",
      "h3-continuum",
      "h3-latent-upscaler",
      "minimax-h3-learned-upscaler",
      "local-video-studio-h3-av",
      "mmh3-ultimate-upscale",
      "comfyui-piflow",
      "spectrum-minimax-h3",
      "plaguekind-h3-sla",
      "comfyui-gguf-h3"
    ]);
    expect(customNodeCatalog.every((item) => Number.isFinite(item.priority))).toBe(true);
    expect(compareDependencyIds("llama-cpp-python", "comfyui-multimodal-prompt-nodes")).toBeLessThan(0);
    expect(compareDependencyIds("kjnodes", H3_ACCELERATION_DEPENDENCY_ID)).toBeLessThan(0);
    expect(compareDependencyIds(H3_ACCELERATION_DEPENDENCY_ID, "ltx-video")).toBeLessThan(0);
    expect(compareDependencyIds("unknown-dependency", "video-helper-suite")).toBeGreaterThan(0);
  });

  it("retains runtime and compatibility metadata needed by scanners", () => {
    expect(customNodeDefinition("seedvr2")).toMatchObject({
      minimumVersion: "2.5.24",
      required: true
    });
    expect(customNodeDefinition("comfyui-dlss5")).toMatchObject({
      retired: true,
      repositoryUrl: DLSS5_NODE_REPOSITORY,
      directoryName: "ComfyUI-DLSS5",
      installRevision: DLSS5_NODE_REVISION,
      minimumVersion: "0.2.2",
      recommendedVersion: "0.2.2",
      nodeTypes: ["DLSSSuperResolution", "DLSS5DepthAnythingV2", "DLSS5OpticalFlow"],
      required: false
    });
    expect(customNodeDefinition("comfyui-aetherscale")).toMatchObject({
      retired: true,
      required: false
    });
    expect(customNodeCatalog.some((item) => item.id === "comfyui-dlss5")).toBe(false);
    expect(customNodeCatalog.some((item) => item.id === "comfyui-aetherscale")).toBe(false);
    expect(customNodeDefinition("minimax-h3-prompt-writer")).toMatchObject({
      runtimeEndpoint: "/h3studio/status",
      minimumVersion: "0.3.1",
      recommendedVersion: "0.5.1",
      installRevision: "13ecd9bc393668363935d3e243806230f6539884",
      compatibilityEvidence: expect.arrayContaining([expect.objectContaining({
        commit: "13ecd9bc393668363935d3e243806230f6539884",
        checks: ["static"]
      })]),
      required: false
    });
    expect(customNodeDefinition("comfyui-multimodal-prompt-nodes")).toMatchObject({
      nodeTypes: ["VisionLLMNode"],
      minimumVersion: "1.0.15",
      recommendedVersion: "1.0.17",
      installRevision: "ec98dd78fd3a3eeeda893a98fcc4d3ff441ca19f",
      installRevisionPolicy: "recommended",
      runtimeRequirement: expect.stringContaining("Python 3.10–3.14"),
      required: false
    });
    expect(customNodeDefinition("comfyui-qwenvl-lora")).toMatchObject({
      repositoryUrl: "https://github.com/Dangocan/comfyui_qwenvl_lora.git",
      nodeTypes: ["QwenVLModelLoader", "QwenVLLoRALoader", "QwenVLCaption"],
      required: false
    });
    expect(customNodeDefinition("comfyui-gguf")).toMatchObject({
      repositoryUrl: "https://github.com/leejet/ComfyUI-GGUF.git",
      installRevision: "ff8d48666758866bcc9e93b22e1e07cb636e084f",
      directoryName: "ComfyUI-GGUF",
      releaseSource: "github-release",
      nodeTypes: ["UnetLoaderGGUF", "UnetLoaderGGUFAdvanced", "CLIPLoaderGGUF"],
      required: true
    });
    expect(customNodeDefinition("comfyui-gguf-h3")).toMatchObject({
      repositoryUrl: "https://github.com/molbal/ComfyUI-GGUF.git",
      directoryName: "ComfyUI-GGUF-H3",
      recommendedVersion: "26.12.09",
      latestVersion: "26.12.09",
      installRevision: "81f36548bbe866dbf30053ff8fac6f8a49ccaa2c",
      installRevisionPolicy: "recommended",
      nodeTypes: ["H3UnetLoaderGGUFAdvanced", "H3CLIPLoaderGGUF"],
      required: false
    });
    expect(customNodeDefinition("h3-motion-context")).toMatchObject({
      minimumVersion: "0.3.1",
      recommendedVersion: "0.9.3",
      latestVersion: "0.9.3",
      installRevision: "96cc4d768499cec1228a932e88690c6b155ba4f7",
      installRevisionPolicy: "recommended",
      runtimeRequirement: expect.stringContaining("ComfyUI 0.34.0+"),
      compatibilityEvidence: expect.arrayContaining([expect.objectContaining({
        comfyUi: "0.34.0",
        commit: "5335715",
        checks: ["static"]
      })])
    });
    expect(customNodeDefinition("h3-motion-context")?.nodeTypes).toEqual(expect.arrayContaining([
      "MiniMaxH3MotionContext",
      "MiniMaxH3MotionContextTrim",
      "MiniMaxH3MotionContextSaveLatent",
      "MiniMaxH3MotionContextLoadLatent"
    ]));
    expect(customNodeDefinition("h3-motion-context")?.nodeTypes).not.toContain(
      "MiniMaxH3MotionContextChain"
    );
    expect(customNodeDefinition("plaguekind-h3-sla")).toMatchObject({
      nodeTypes: ["H3SLAAttention"],
      minimumVersion: "1.3.8",
      recommendedVersion: "1.7.4",
      installRevision: "6f143cb7b87cb3e93f4c6006134272cdbbdd5c4a",
      compatibilityEvidence: expect.arrayContaining([
        expect.objectContaining({
          commit: "6f143cb7b87cb3e93f4c6006134272cdbbdd5c4a",
          sourceUrl: "https://github.com/PlagueKind/ComfyUI-PlagueKind-Nodes/tree/6f143cb7b87cb3e93f4c6006134272cdbbdd5c4a"
        })
      ]),
      required: false
    });
    expect(customNodeDefinition("kjnodes")).toMatchObject({
      recommendedVersion: "1.5.6",
      latestVersion: "1.5.6",
      installRevision: "01cec8f4519e35fdbd4f3e40c8e72bcf3fe692db",
      nodeTypes: ["VRAM_Debug", "PathchSageAttentionKJ"]
    });
    expect(customNodeDefinition("ltx-video")).toMatchObject({
      versionMode: "release",
      recommendedVersion: "1.1.1",
      latestVersion: "1.1.1",
      installRevision: "ced6bad92b82f90028e1e1fd5a37527302550fc5"
    });
    expect(customNodeDefinition("inpaint-nodes")).toMatchObject({
      recommendedVersion: "1.5.0",
      latestVersion: "1.5.0",
      installRevision: "c0801942cf3c1ccdd5d56cf338d8b2b479572999"
    });
    expect(customNodeDefinition("frame-interpolation")).toMatchObject({
      recommendedVersion: "1.0.11",
      installRevision: "1dc610da0a3785753c8746eea1ffda77db1b2665"
    });
    expect(customNodeDefinition("tessera")).toMatchObject({
      recommendedVersion: "1.0.0",
      installRevision: "1e35ce7726e79298384f494d32e4ae3902bc0fab"
    });
    expect(customNodeDefinition("inpaint-cropandstitch")).toMatchObject({
      directoryName: "ComfyUI-Inpaint-CropAndStitch",
      retired: true,
      nodeTypes: [],
      repositoryUrl: "https://github.com/lquesada/ComfyUI-Inpaint-CropAndStitch.git",
      required: false
    });
    expect(customNodeDefinition("video-helper-suite")).toMatchObject({
      recommendedVersion: "1.7.11",
      latestVersion: "1.7.11",
      installRevision: "079c7abc852394afeec2f516696b13372e23fb35",
      installRevisionPolicy: "recommended"
    });
    expect(customNodeDefinition("video-helper-suite")?.nodeTypes).toEqual(expect.arrayContaining([
      "VHS_LoadVideoFFmpeg",
      "VHS_VideoInfoSource"
    ]));
    expect(customNodeDefinition("spectrum-minimax-h3")).toMatchObject({
      minimumVersion: "0.2.1",
      recommendedVersion: "0.2.30"
    });
    expect(customNodeDefinition("spectrum-minimax-h3")?.compatibilityEvidence).toEqual(expect.arrayContaining([expect.objectContaining({
      comfyUi: "0.35.0",
      commit: "120d72e",
      checks: ["static"]
    })]));
    expect(customNodeDefinition("h3-optimizations")).toMatchObject({
      retired: true,
      repositoryUrl: "https://github.com/Zironic/H3-Optimizations.git",
      nodeTypes: ["H3MemoryOptimization"],
      minimumVersion: "0.2.16",
      recommendedVersion: "0.2.20",
      latestVersion: "0.2.20",
      bulkInstall: false,
      appInstallable: false,
      compatibilityEvidence: [{
        commit: "e15f6534bb5841ff4e6a92ea5f9b42fca0e32746",
        checks: ["static"]
      }],
      required: false
    });
    expect(customNodeDefinition("h3-continuum")).toMatchObject({
      repositoryUrl: "https://github.com/ukr8b3g-cmyk/ComfyUI-H3-Continuum.git",
      directoryName: "ComfyUI-H3-Continuum",
      installRevision: "4ceec35e617b6f8b386ff27c3b326df6b39b61ce",
      license: "MIT",
      nodeTypes: [
        "H3ContinuumSamplerV38",
        "H3ContinuumLoadVideo",
        "H3ContinuumAssembleSeamV35"
      ],
      minimumVersion: "3.8.0",
      recommendedVersion: "3.10.4",
      latestVersion: "3.10.4",
      bulkInstall: false,
      appInstallable: true,
      compatibilityEvidence: [{
        commit: H3_CONTINUUM_REVISION,
        checks: ["static"]
      }],
      required: false
    });
    expect(customNodeDefinition("h3-latent-upscaler")).toMatchObject({
      repositoryUrl: "https://github.com/rockerBOO/h3-latent-upscaler.git",
      directoryName: "h3-latent-upscaler",
      installRevision: H3_LATENT_UPSCALER_REVISION,
      license: "GPL-3.0",
      nodeTypes: [
        "MiniMaxH3LatentUpscale",
        "MiniMaxH3ConditioningUpscale",
        "MiniMaxH3AddNoise",
        "MiniMaxH3ShiftSigmas"
      ],
      required: false
    });
    expect(customNodeDefinition("minimax-h3-learned-upscaler")).toMatchObject({
      repositoryUrl: "https://github.com/LBH-123-AI/Comfyui_Minimax_h3_latent_Upscaler",
      directoryName: "Comfyui_Minimax_h3_latent_Upscaler",
      installRevision: "d7c01b9011f2e8439493f6c02c29995a27df276f",
      nodeTypes: ["MinimaxH3LatentUpscaler3D"],
      bulkInstall: false,
      appInstallable: true,
      runtimeRequirement: expect.stringContaining("用户可从设置页主动"),
      required: false
    });
    expect(customNodeDefinition("mmh3-ultimate-upscale")).toMatchObject({
      repositoryUrl: "https://github.com/bbaudio-2025/Comfyui-MMH3-UltimateUpscale.git",
      directoryName: "Comfyui-MMH3-UltimateUpscale",
      installRevision: H3_ULTIMATE_UPSCALE_REVISION,
      license: "MIT",
      nodeTypes: [
        "MMH3UltimateUpscale",
        "MMH3LatentUpscaleWithModelParams",
        "MMH3TemporalSplitParams",
        "MMH3SpatialSplitParams"
      ],
      bulkInstall: false,
      appInstallable: true,
      compatibilityEvidence: expect.arrayContaining([expect.objectContaining({
        commit: H3_ULTIMATE_UPSCALE_REVISION,
        checks: ["static"]
      })]),
      required: false
    });
    expect(customNodeDefinition("local-video-studio-h3-av")).toMatchObject({
      repositoryUrl: "builtin://LocalVideoStudio-H3",
      source: "bundled",
      directoryName: "LocalVideoStudio-H3",
      installRevision: H3_AV_SERIALIZER_REVISION,
      installRevisionPolicy: "recommended",
      minimumVersion: "0.3.6",
      license: "MIT",
      nodeTypes: [
        "LocalVideoStudioH3SaveJointAV",
        "LocalVideoStudioH3LoadJointAV",
        "LocalVideoStudioH3ArtifactToContinuumState",
        "LocalVideoStudioH3ContinuumSamplerV38",
        "LocalVideoStudioH3ContinuumDiagnostics",
        "LocalVideoStudioH3ContinuumManagedReceipt",
        "LocalVideoStudioH3ManagedSageAttention",
        "LocalVideoStudioRequireGpuVAE",
        "LocalVideoStudioH3RequireGpuVAE",
        "LocalVideoStudioH3AnchorConditioning"
      ],
      features: [
        { id: "h3-continuum-groups", nodeTypes: ["LocalVideoStudioH3ContinuumGroupReceipt"] },
        { id: "h3-tessera", nodeTypes: ["LocalVideoStudioH3TesseraSigmas", "LocalVideoStudioH3TesseraLoad"] },
        { id: "h3-refiner", nodeTypes: ["LocalVideoStudioH3RefinerPrepare", "LocalVideoStudioH3RefinerOutput", "LocalVideoStudioH3RefinerLoraGuard"] }
      ],
      required: false
    });
  });

  it("pins the verified HECer basic NR runtime", () => {
    expect(DLSS5_RUNTIME_BUNDLE_ID).toBe("hecer-nr-310.8-r79-py313");
    expect(DLSS5_RUNTIME_ARTIFACTS).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: "vapourkit",
        capability: "nr-required",
        repository: "https://github.com/Kim2091/vapourkit",
        releaseTag: "9898804f76c792ba865aa930bd07badf4e1d7d24",
        assetName: "vsdlssnr.7z",
        bytes: 70_076,
        sha256: "0a4894464badc6588d707bb5ee41506a38e1f749884864ed3846a961ffd4d0cb",
        expectedFiles: ["vsdlssnr.dll"]
      }),
      expect.objectContaining({
        id: "dlss-nr",
        releaseTag: "dlssnr-310.8.SF-v2",
        expectedFiles: ["nvngx_dlssnr.dll"]
      })
    ]));
  });

});
