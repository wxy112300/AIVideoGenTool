export const STRATA_QWEN4_MODEL_ID = "strata/qwen4-35b-a3b-ud-q4_k_xl";
export const STRATA_QWEN4_DIRECTORY = "Qwen4-35B-A3B-GGUF";
export const STRATA_QWEN4_REPOSITORY = "unsloth/Qwen4-35B-A3B-GGUF";
export const STRATA_QWEN4_REVISION = "85a51187d937d87d799be9a10fa30732ee31432c";

export const qwen4DraftingModes = ["off", "dflash2", "mtp"] as const;
export type Qwen4DraftingMode = typeof qwen4DraftingModes[number];
export type Qwen4DraftKind = Exclude<Qwen4DraftingMode, "off">;
export const DEFAULT_QWEN4_DRAFTING: Qwen4DraftingMode = "dflash2";

export function normalizeQwen4Drafting(value: unknown): Qwen4DraftingMode {
  return value === "off" || value === "mtp" || value === "dflash2" ? value : DEFAULT_QWEN4_DRAFTING;
}

export function qwen4DraftingOrder(preference?: Qwen4DraftingMode): readonly Qwen4DraftKind[] {
  if (preference === "off") return [];
  return preference === "mtp" ? ["mtp", "dflash2"] : ["dflash2", "mtp"];
}

export const STRATA_QWEN4_DRAFTERS = {
  dflash2: {
    label: "DFlash2 · Q4_0",
    repository: "SuperLogic/Qwen4-35B-A3B-Dflash2-GGUF", revision: "2fd6dc3541d7c673ece1be452d4decac9208bd55",
    directory: "dflash2", filename: "dflash2-q4_0-sel4.pack", magic: "DF2P",
    bytes: 222655488, sha256: "5998c27230a728413d0011a3f9522ea9f856b1ccd8d7f078c4a3335b62ff008b"
  },
  mtp: {
    label: "MTP · Q8_0",
    repository: STRATA_QWEN4_REPOSITORY, revision: "3260a77d6f04ad2a5b227b1915b6a1d148140fad",
    directory: "MTP", filename: "mtp-Qwen4-35B-A3B-Q8_0.gguf", magic: "GGUF",
    bytes: 2006805984, sha256: "09ee7bbed8eb6e8108c4d5eadbfb34f24e899a74ebae65a6675e7b0d660d7cf6"
  }
} as const;

export function qwen4DrafterFile(asset: typeof STRATA_QWEN4_DRAFTERS[keyof typeof STRATA_QWEN4_DRAFTERS]) {
  return `${asset.directory}/${asset.filename}`;
}

export function isStrataQwen4(modelId?: string): boolean {
  return modelId === STRATA_QWEN4_MODEL_ID;
}
