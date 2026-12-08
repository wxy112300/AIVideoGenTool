export const STRATA_QWEN4_MODEL_ID = "strata/qwen4-35b-a3b-ud-q4_k_xl";
export const STRATA_QWEN4_DIRECTORY = "Qwen4-35B-A3B-GGUF";
export const STRATA_QWEN4_REPOSITORY = "unsloth/Qwen4-35B-A3B-GGUF";
export const STRATA_QWEN4_REVISION = "85a51187d937d87d799be9a10fa30732ee31432c";

export function isStrataQwen4(modelId?: string): boolean {
  return modelId === STRATA_QWEN4_MODEL_ID;
}
