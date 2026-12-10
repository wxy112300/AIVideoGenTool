import { isStrataDeepSeek } from "./catalog/models/strata-deepseek.js";
import { isStrataQwen4 } from "./catalog/models/strata-qwen4.js";

export const strataReasoningEfforts = ["off", "low", "medium", "high"] as const;
export type StrataReasoningEffort = typeof strataReasoningEfforts[number];
export const strataQwen4ReasoningEfforts = ["off", "low", "high", "xhigh"] as const;
export type StrataQwen4ReasoningEffort = typeof strataQwen4ReasoningEfforts[number];
type ModelReasoningEffort = StrataReasoningEffort | StrataQwen4ReasoningEffort;
export type StrataRequestReasoningEffort = Exclude<ModelReasoningEffort, "off">;
export const STRATA_DEFAULT_REASONING_EFFORT: StrataReasoningEffort = "medium";

export function strataReasoningEffortsForModel(modelId: string): readonly ModelReasoningEffort[] {
  return isStrataQwen4(modelId) ? strataQwen4ReasoningEfforts : strataReasoningEfforts;
}

export function strataReasoningEffortForModel(modelId: string, effort: StrataRequestReasoningEffort) {
  if (isStrataDeepSeek(modelId)) return effort === "medium" ? "high" : effort === "high" ? "max" : effort;
  return effort;
}

export function normalizeStrataQwen4ReasoningEffort(value: unknown, legacy: unknown): StrataQwen4ReasoningEffort {
  if (strataQwen4ReasoningEfforts.includes(value as StrataQwen4ReasoningEffort)) return value as StrataQwen4ReasoningEffort;
  // Carry forward what Qwen4 actually received before it had a separate setting.
  return ({ off: "off", low: "low", medium: "high", high: "xhigh" } as const)[normalizeStrataReasoningEffort(legacy)];
}

export function selectedStrataReasoningEffort(settings: {
  promptModelId: string; strataReasoningEffort: unknown; strataQwen4ReasoningEffort?: unknown;
}): ModelReasoningEffort {
  return isStrataQwen4(settings.promptModelId)
    ? normalizeStrataQwen4ReasoningEffort(settings.strataQwen4ReasoningEffort, settings.strataReasoningEffort)
    : normalizeStrataReasoningEffort(settings.strataReasoningEffort);
}

export function normalizeStrataReasoningEffort(value: unknown): StrataReasoningEffort {
  if (value === "xhigh") return "high";
  return strataReasoningEfforts.includes(value as StrataReasoningEffort)
    ? value as StrataReasoningEffort : STRATA_DEFAULT_REASONING_EFFORT;
}
