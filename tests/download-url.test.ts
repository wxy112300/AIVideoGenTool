import { describe, expect, it } from "vitest";
import { VIDEO_LORA_DEFINITIONS } from "../src/core/catalog/loras/definitions";
import { modelDownloadOrigin, modelDownloadSource, modelInstallDownloadUrl, rewriteHuggingFaceDownloadUrl } from "../src/core/download-url";

describe("model download URL mirror", () => {
  it("preserves legacy preferences and lets the explicit official source override an old enabled flag", () => {
    expect(modelDownloadSource({ hfMirrorEnabled: true })).toBe("hf-mirror");
    expect(modelDownloadSource({ hfMirrorEnabled: false })).toBe("huggingface");
    const official = { hfMirrorEnabled: true, modelDownloadSource: "huggingface" as const };
    const url = "https://huggingface.co/org/model/resolve/abc/file.gguf?download=true#file";
    expect(rewriteHuggingFaceDownloadUrl(url, official)).toBe(url);
    for (const [modelDownloadSource, host] of [["hf-mirror-net", "hf-mirror.net"], ["gitee", "hf-api.gitee.com"]] as const) {
      const settings = { modelDownloadSource, hfMirrorEnabled: false };
      expect(rewriteHuggingFaceDownloadUrl(url, settings)).toBe(url.replace("huggingface.co", host));
      expect(rewriteHuggingFaceDownloadUrl("https://huggingface.co/org/model/tree/abc", settings)).toBe("https://huggingface.co/org/model/tree/abc");
    }
  });
  it("accepts custom HTTPS origins without leaking credentials or losing the pinned file path", () => {
    expect(modelDownloadOrigin("https://mirror.example:8443/")).toBe("https://mirror.example:8443");
    for (const value of ["http://mirror.example", "https://user:secret@mirror.example", "https://mirror.example/path", "https://mirror.example?token=x", "invalid"]) expect(modelDownloadOrigin(value)).toBeNull();
    const url = "https://huggingface.co/org/model/resolve/abc/file.gguf?download=true";
    expect(rewriteHuggingFaceDownloadUrl(url, { modelDownloadSource: "custom", modelDownloadCustomUrl: "https://mirror.example:8443", hfMirrorEnabled: true })).toBe(url.replace("huggingface.co", "mirror.example:8443"));
    expect(rewriteHuggingFaceDownloadUrl(url, { modelDownloadSource: "custom", modelDownloadCustomUrl: "invalid", hfMirrorEnabled: true })).toBe(url);
  });
  it("rewrites Hugging Face host while preserving the rest of the URL", () => {
    expect(rewriteHuggingFaceDownloadUrl(
      "https://huggingface.co/Comfy-Org/MiniMax-H3/resolve/main/model.safetensors?download=true#file",
      true
    )).toBe("https://hf-mirror.com/Comfy-Org/MiniMax-H3/resolve/main/model.safetensors?download=true#file");
  });

  it("leaves other hosts and disabled settings unchanged", () => {
    const huggingFaceUrl = "https://huggingface.co/org/model/tree/main";
    const githubUrl = "https://github.com/org/model/releases/latest";
    expect(rewriteHuggingFaceDownloadUrl(huggingFaceUrl, false)).toBe(huggingFaceUrl);
    expect(rewriteHuggingFaceDownloadUrl(githubUrl, true)).toBe(githubUrl);
    expect(rewriteHuggingFaceDownloadUrl("not a URL", true)).toBe("not a URL");
  });

  it.each([
    "MMH3-RealismSlider-V1.safetensors",
    "MysticXXX_MMH3-V5.safetensors",
    "MysticXXX_MMH3-V5-ref2va.safetensors",
    "H3_VBVR_Pro-V2.safetensors",
    "H3_speed_slider_1.1.safetensors",
    "MMH3-MPOV.safetensors",
    "kissing_together_v1.safetensors",
    "Minimax_H3_Unlocked_V3.safetensors",
    "电影感loraV1.0正式版_剪枝与非剪枝通用.safetensors",
    "HMNSFW-Extreme-Realism.safetensors"
  ])("hosts %s directly on pinned Hugging Face commits managed by mirror settings", filename => {
    const installGuide = VIDEO_LORA_DEFINITIONS.find(lora => lora.filename === filename)?.scan.components[0]?.installGuide;
    if (!installGuide) throw new Error(`Missing installGuide for ${filename}`);
    expect(installGuide.huggingFaceDownloadUrl).toBeUndefined();
    const official = new URL(installGuide.downloadUrl);
    const component = { found: false, installGuide };
    expect(official.hostname).toBe("huggingface.co");
    expect(official.pathname).toMatch(/\/resolve\/[a-f0-9]{40}\//);
    expect(decodeURIComponent(official.pathname.split("/").at(-1) ?? "")).toBe(filename);
    expect(modelInstallDownloadUrl(component, { hfMirrorEnabled: false })).toBe(official.href);
    expect(modelInstallDownloadUrl(component, { hfMirrorEnabled: true })).toBe(`https://hf-mirror.com${official.pathname}${official.search}`);
    expect(modelInstallDownloadUrl(component, { modelDownloadSource: "hf-mirror-net", hfMirrorEnabled: false })).toBe(`https://hf-mirror.net${official.pathname}${official.search}`);
    expect(modelInstallDownloadUrl(component, { modelDownloadSource: "gitee", hfMirrorEnabled: true })).toBe(`https://hf-api.gitee.com${official.pathname}${official.search}`);
    expect(modelInstallDownloadUrl(component, { modelDownloadSource: "custom", modelDownloadCustomUrl: "https://mirror.example:8443", hfMirrorEnabled: true })).toBe(`https://mirror.example:8443${official.pathname}${official.search}`);
    expect(modelInstallDownloadUrl({ ...component, found: true }, { hfMirrorEnabled: true })).toBe(`https://hf-mirror.com${official.pathname}${official.search}`);
  });

  it("prefers huggingFaceDownloadUrl fallback only when downloadUrl is non-HF and mirror is enabled", () => {
    const component = {
      found: false,
      installGuide: {
        sourceLabel: "Publisher",
        downloadUrl: "https://example.com/model/123",
        huggingFaceDownloadUrl: "https://huggingface.co/org/repo/resolve/0123456789abcdef0123456789abcdef01234567/model.safetensors?download=true",
        targetSubdirectory: "loras" as const,
        recommendedFilename: "model.safetensors",
        notes: ""
      }
    };
    expect(modelInstallDownloadUrl(component, { hfMirrorEnabled: false })).toBe(component.installGuide.downloadUrl);
    expect(modelInstallDownloadUrl(component, { hfMirrorEnabled: true })).toBe(
      "https://hf-mirror.com/org/repo/resolve/0123456789abcdef0123456789abcdef01234567/model.safetensors?download=true"
    );
    expect(modelInstallDownloadUrl({ ...component, found: true }, { hfMirrorEnabled: true })).toBe(component.installGuide.downloadUrl);
  });
});
