/** Fixed preparation baseline, not an executable ComfyUI node. */
export const STRATA_REPOSITORY = "Niko1221/Strata";
export const STRATA_VERSION = "0.2.35";
export const STRATA_REVISION = "1503ce9f3b2b175c7b1feb74c1f2dd5cf58656e2";
const STRATA_033_REVISION = "4f07a6b1821ddb9f367ed113d68341d7761b1ceb";
const STRATA_032_REVISION = "5b5df5c206da229f3b68069034b8f85d7eff482b";
const STRATA_031_REVISION = "53f58154dc32c889d34be7ccd2a0985fc4fa97c7";
const STRATA_029_REVISION = "3f72fa282604d2405e00a73c928c5076bc0c0df0";
const STRATA_028_REVISION = "e654c31512de7dce66cd767c210ffb28d8e26fb9";
const STRATA_073_ENGINE_SHA256 = "565f9ef08481ea807edc19f9ea6f9b30356758089c0eb2bf6265e84c3379b186";
const STRATA_PREVIOUS_REVISION = "4560d03793482ef367294cfbd86a4df8d5679e72";
export const STRATA_DEFAULT_PORT = 43127;
export const STRATA_SOURCE_URL = `https://github.com/Niko1221/Strata/archive/${STRATA_REVISION}.zip`;
/** The 0.2.35 feed retains the Windows NVIDIA engines published with 0.2.34. */
export const STRATA_ENGINE_RELEASE = "0.2.34";
export const STRATA_ENGINE_VERSION = "0.1.84";
export const STRATA_ENGINE_URL = `https://github.com/Niko1221/Strata/releases/download/v${STRATA_ENGINE_RELEASE}/strata-engine-${STRATA_ENGINE_VERSION}-windows-x86_64-cuda-cuda13.tar.gz`;
export const STRATA_ENGINE_SHA256 = "17ad9e29bb3670d3708f717fd2371aa0da441836ab61e0a35051c57bda917740";
export const STRATA_ENGINE_BYTES = 532961619;
export const STRATA_ENGINE_MANIFEST_SHA256 = "167503c079a83f419717d4e7fb3e199239a238132ae2a50811aa3fac472813c1";
/** Recognize older receipts until a verified update replaces and cleans their software. */
export const STRATA_RELEASES = [
  { version: STRATA_VERSION, revision: STRATA_REVISION, engineSha256: STRATA_ENGINE_SHA256, bundledLibraries: true, separateDeepSeekSource: true, standaloneQuantLibrary: false, sourceDirectory: "terminal", deviceVram: true },
  { version: "0.2.33", revision: STRATA_033_REVISION, engineSha256: "6d21f4d56f2944aa63b37768819295ef9aca3c784e96c5f0f2f9204f7996f63f", bundledLibraries: true, separateDeepSeekSource: true, standaloneQuantLibrary: false, sourceDirectory: "terminal", deviceVram: true },
  { version: "0.2.32", revision: STRATA_032_REVISION, engineSha256: "9917b4fd51d591acfa1be04a80e4ca86bd31d6f40a4879c0ea57e0a895c0f8f7", bundledLibraries: true, separateDeepSeekSource: true, standaloneQuantLibrary: false, sourceDirectory: "terminal", deviceVram: true },
  { version: "0.2.31", revision: STRATA_031_REVISION, engineSha256: STRATA_073_ENGINE_SHA256, bundledLibraries: true, separateDeepSeekSource: true, standaloneQuantLibrary: false, sourceDirectory: "terminal", deviceVram: true },
  { version: "0.2.29", revision: STRATA_029_REVISION, engineSha256: STRATA_073_ENGINE_SHA256, bundledLibraries: true, separateDeepSeekSource: true, standaloneQuantLibrary: false, sourceDirectory: "terminal", deviceVram: true },
  { version: "0.2.28", revision: STRATA_028_REVISION, engineSha256: STRATA_073_ENGINE_SHA256, bundledLibraries: true, separateDeepSeekSource: true, standaloneQuantLibrary: false, sourceDirectory: "terminal", deviceVram: true },
  { version: "0.2.23", revision: STRATA_PREVIOUS_REVISION, engineSha256: "b8a45d1c495af4ff37fe7a1db530646214ffee80a99145aefd856f2d9cfd6757", bundledLibraries: true, separateDeepSeekSource: true, standaloneQuantLibrary: false, sourceDirectory: "terminal", deviceVram: true },
  { version: "0.2.22", revision: "b28ca95e3e6847f2d5e317994f253b66716deeaa", engineSha256: "2da49e49c72fa845c33513ba674b5c6735c35a713b66d0305dd793011e0c59d3", bundledLibraries: true, separateDeepSeekSource: true, standaloneQuantLibrary: false, sourceDirectory: "terminal", deviceVram: true },
  { version: "0.2.20", revision: "a34979fc94f3d126b9bb8210f4ad311345688b52", engineSha256: "d0fa583e60aaf1d256926b6ea9889ff3ce42a98dbf56f2b556703a76b65e0a64", bundledLibraries: true, separateDeepSeekSource: true, standaloneQuantLibrary: false, sourceDirectory: "terminal", deviceVram: true, hcTensorCoreGuard: true },
  { version: "0.2.17", revision: "12d491da4a6904eb49aaa6f2f63ec4b1a17582e3", engineSha256: "fc9864851a3f76855f25ba5f5ff1eb42d46c3c6ed45c22534dc9910f20d9dc0f", bundledLibraries: true, separateDeepSeekSource: true, standaloneQuantLibrary: false, sourceDirectory: "terminal", deviceVram: true },
  { version: "0.2.15", revision: "c77572806996349b49995e4f98d41b5294d36a21", engineSha256: "a54cc75a84aa7b93839c330197bdc35395f6fcc5ee31e25008f380558da5b18c", bundledLibraries: true, separateDeepSeekSource: true, standaloneQuantLibrary: false },
  { version: "0.2.13", revision: "d2f096475817d4666c364c820b0ca830f751cfc5", engineSha256: "3f071a7ccbbf3dcdefed8bff777896d8dd0b580417a078154a7d2c2402ec4158", bundledLibraries: true },
  { version: "0.2.12", revision: "146df3c468739147f520ac3816de806f71232571", engineSha256: "3311443ba9172154adc99c48668c4187d60864e3b6cafe5d9aa39b035e4f9f34", bundledLibraries: true },
  { version: "0.2.11", revision: "c3b3f5035506f3e966f1b4b7b188aeaabae92f1d", engineSha256: "0cdf191f0fb39b90edbb902f4d096b90f2ee90a4542deb8aef24985b22407c0f", bundledLibraries: true },
  { version: "0.2.7.1", revision: "46c152a1310f77cd2f0ce2c7cd213962df14fe83", engineSha256: "bfa68c6b2e92f9c273caaf937d9ae164918e6de4cca2dc1f1d79d32470f0915a", bundledLibraries: true },
  { version: "0.1.45", revision: "477ac13cbe8e582c20484871ce459d20d82df09d", engineSha256: "a1d4cafb8319c253f3010ff118dbd5ed07c232056b939ac7735819559f3b859e", bundledLibraries: false },
  { version: "0.1.44.1", revision: "296b59d2f73c8f04a805df29c2fa97655adace78", engineSha256: "a29bda047f440e6d2ce1649306c3a7047ba35df5a032097c7509d4494fa2b448", bundledLibraries: false },
  { version: "0.1.41", revision: "fb58e0dbc8399662c0e47c76578c6e878b14f6cf", engineSha256: "3dd7715f4844c0f9d2f28eb5067af0198f386df060c93523cd17e1d65b757f13", bundledLibraries: false },
  { version: "0.2.9", revision: "c62d5e3a15b40ea51c96aae9e8d36928965f53ab", engineSha256: "34f399a0a22e4af8b434439de04dcce3734ccba7e884ef6003439ba148d667df", bundledLibraries: true },
  { version: "0.2.10", revision: "ffa80d73133ea5c548aefe57889a16e8085a938f", engineSha256: "5336671c55bc1b819d076104608522147227001d1711378f35ea5d524bc866ec", bundledLibraries: true }
] as const;
/** Audited native v3/v4 pack layout; not a blanket acceptance of arbitrary source revisions. */
export const STRATA_COMPATIBLE_PACK_REVISIONS = [STRATA_REVISION, STRATA_033_REVISION, STRATA_032_REVISION, STRATA_031_REVISION, STRATA_029_REVISION, STRATA_028_REVISION, STRATA_PREVIOUS_REVISION, "b28ca95e3e6847f2d5e317994f253b66716deeaa", "a34979fc94f3d126b9bb8210f4ad311345688b52", "12d491da4a6904eb49aaa6f2f63ec4b1a17582e3", "c77572806996349b49995e4f98d41b5294d36a21", "d2f096475817d4666c364c820b0ca830f751cfc5", "146df3c468739147f520ac3816de806f71232571", "c3b3f5035506f3e966f1b4b7b188aeaabae92f1d", "ffa80d73133ea5c548aefe57889a16e8085a938f", "c62d5e3a15b40ea51c96aae9e8d36928965f53ab", "46c152a1310f77cd2f0ce2c7cd213962df14fe83", "477ac13cbe8e582c20484871ce459d20d82df09d"] as const;
/** The dedicated Qwen4 runner retains the UD-Q4_K_XL trunk and native pack format. */
export const STRATA_COMPATIBLE_QWEN4_PACK_REVISIONS = [STRATA_033_REVISION, STRATA_032_REVISION, STRATA_031_REVISION, STRATA_029_REVISION] as const;
export const STRATA_EXPERT_PROFILE = "data/expert-profile.bin";
/** setup.py's exact parser source; MTP tools require this checkout, not a random pip gguf. */
export const STRATA_LLAMA_REVISION = "3cf03257f219afbe7334045ff7c6a06ac68c627d";
export function strataSourceSubdirectory(revision: string = STRATA_REVISION): string {
  const release = STRATA_RELEASES.find(item => item.revision === revision);
  return release && "sourceDirectory" in release ? release.sourceDirectory : "";
}
export function strataSourceFilesForRevision(revision: string = STRATA_REVISION): readonly string[] {
  const prefix = strataSourceSubdirectory(revision);
  return ["setup.py", "START-HERE.bat", "serve/server.py", STRATA_EXPERT_PROFILE].map(name => name === "START-HERE.bat" || !prefix ? name : `${prefix}/${name}`);
}
export const STRATA_SOURCE_FILES = strataSourceFilesForRevision();
export const STRATA_LEGACY_ENGINE_FILES = ["engine/strata.exe", "engine/strata-vision.exe", "engine/BUILD.json"] as const;
export const STRATA_BUNDLED_LIBRARIES = ["cublas64_13.dll", "cublasLt64_13.dll"] as const;
export const STRATA_ENGINE_FILES = [...STRATA_LEGACY_ENGINE_FILES, "engine/engine-component.json",
  ...STRATA_BUNDLED_LIBRARIES.map(name => `engine/${name}`)] as const;
/** 0.1.60 no longer ships strata_kq.dll; older bundled engines still need it. */
export function strataBundledLibrariesForRevision(revision: string = STRATA_REVISION): readonly string[] {
  const release = STRATA_RELEASES.find(item => item.revision === revision);
  return release && "standaloneQuantLibrary" in release && release.standaloneQuantLibrary === false
    ? STRATA_BUNDLED_LIBRARIES : [...STRATA_BUNDLED_LIBRARIES, "strata_kq.dll"];
}
export function strataEngineFilesForRevision(revision: string = STRATA_REVISION): readonly string[] {
  const release = STRATA_RELEASES.find(item => item.revision === revision);
  return release?.bundledLibraries === false ? STRATA_LEGACY_ENGINE_FILES
    : [...STRATA_LEGACY_ENGINE_FILES, "engine/engine-component.json", ...strataBundledLibrariesForRevision(revision).map(name => `engine/${name}`)];
}
/** Official 0.1.66 (0.2.20) binaries contain the shared-memory HC load regression (#6713/#6714),
 * fixed upstream in 0.1.67+ (audited in 0.2.22 / 0.1.69). Keep the guard scoped to affected releases. */
export function strataCompatibilityEnvironment(revision: string = STRATA_REVISION): Record<string, string> {
  const release = STRATA_RELEASES.find(item => item.revision === revision);
  return release && "hcTensorCoreGuard" in release && release.hcTensorCoreGuard
    ? { STRATA_HC_Q8_TC: "0", STRATA_HC_Q8_BF16TC: "0" } : {};
}
export const STRATA_MODEL_REPOSITORY = "ISTA-DASLab/Qwen3.8-Flash-Next-GSQ-RCO-GGUF";
export const STRATA_MODEL_REVISION = "ed59f92082b1e93c0e96d60a8b11aab089b52f09";
