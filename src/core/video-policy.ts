import type {
  CustomNodeStatus,
  Draft,
  H3StepCount,
  UiLocale,
  VideoLoraSelection
} from "../types.js";
import {
  modelCatalog,
  SPECTRUM_PDD_MINIMUM_VERSION,
  SPECTRUM_TURBO_MINIMUM_VERSION
} from "./catalog/index.js";
import { releaseVersionAtLeast } from "./release-version.js";
import {
  isH3Ref2vTurboEnabled,
  isH3Ref2vEightStepTurboLora,
  isH3PddLoraId,
  isH3SlaTurboLoraId,
  isH3TurboFourStepLoraId,
  isH3TurboV4LoraId,
  isH3TurboEnabled,
  H3_TURBO_8STEP_V1_LORA_ID,
  usesCurrentH3LightX2vSampling,
  videoLoraCompatibleWithModel,
  videoLoraConfigurationIssues
} from "./video-loras.js";
import type { VideoLoraConfigurationIssue } from "./video-loras.js";
import { isLongVideoDraftActive } from "./long-video/capability.js";

export type VideoPolicySpectrumReason = "unsupported-model" | "motion-context" | null;
export type VideoPolicyStepMode = "standard" | "turbo";

export interface VideoGenerationPolicy {
  isH3: boolean;
  turboEnabled: boolean;
  steps: {
    mode: VideoPolicyStepMode;
    options: readonly H3StepCount[];
    defaultValue: H3StepCount;
    maxValue: H3StepCount;
  };
  spectrum: {
    supportedByModel: boolean;
    allowed: boolean;
    reason: VideoPolicySpectrumReason;
  };
  issues: VideoLoraConfigurationIssue[];
}

export interface VideoGenerationPolicyInput {
  modelId: string;
  inputMode: Draft["inputMode"];
  ratio?: Draft["ratio"];
  spectrumMode?: string;
  attentionMode?: string;
  videoLoras?: readonly VideoLoraSelection[];
  h3ReferenceSlots?: readonly Draft["h3ReferenceSlots"][number][];
  locale?: UiLocale;
}

const standardStepOptions: readonly H3StepCount[] = [20, 16, 12];
const turboStepOptions: readonly H3StepCount[] = [4, 6, 8];

export function resolveVideoGenerationPolicy(
  input: VideoGenerationPolicyInput
): VideoGenerationPolicy {
  const definition = modelCatalog.get(input.modelId)?.definition;
  const isH3 = definition?.family === "minimax-h3";
  const turboEnabled = isH3TurboEnabled({
    modelId: input.modelId,
    videoLoras: input.videoLoras
  });
  const pddEnabled = input.videoLoras?.some((lora) =>
    isH3PddLoraId(lora.id) && videoLoraCompatibleWithModel(lora, input.modelId)
  ) === true;
  const lowStepPathEnabled = turboEnabled || pddEnabled;
  const currentEightStepEnabled = input.videoLoras?.some((lora) =>
    ((lora.id === H3_TURBO_8STEP_V1_LORA_ID && usesCurrentH3LightX2vSampling(lora)) ||
      isH3Ref2vEightStepTurboLora(lora)) &&
    videoLoraCompatibleWithModel(lora, input.modelId)
  ) === true;
  const ref2vTurboEnabled = isH3Ref2vTurboEnabled({
    modelId: input.modelId,
    videoLoras: input.videoLoras
  });
  const currentRef2vFourStepEnabled = ref2vTurboEnabled && input.videoLoras?.some(usesCurrentH3LightX2vSampling) === true;
  const fl2vaFourStepTurboEnabled = input.videoLoras?.some((lora) =>
    isH3TurboFourStepLoraId(lora.id) && videoLoraCompatibleWithModel(lora, input.modelId)
  ) === true;
  const fl2vaSlaTurboEnabled = input.videoLoras?.some((lora) =>
    isH3SlaTurboLoraId(lora.id) && videoLoraCompatibleWithModel(lora, input.modelId)
  ) === true;
  const h3TurboV4Enabled = input.videoLoras?.some((lora) =>
    isH3TurboV4LoraId(lora.id) && videoLoraCompatibleWithModel(lora, input.modelId)
  ) === true;
  const supportedByModel = definition?.capabilities?.supportsSpectrum === true;
  const motionContext = input.inputMode === "video" && definition?.variant === "r2v";
  const reason: VideoPolicySpectrumReason = !supportedByModel
    ? "unsupported-model"
    : motionContext
      ? "motion-context"
      : null;
  return {
    isH3,
    turboEnabled: lowStepPathEnabled,
    steps: {
      mode: lowStepPathEnabled ? "turbo" : "standard",
      options: pddEnabled || currentEightStepEnabled
        ? [8]
        : currentRef2vFourStepEnabled
        ? [4]
        : h3TurboV4Enabled
        ? [6, 8]
        : definition?.capabilities?.generationSteps ??
          (fl2vaFourStepTurboEnabled || fl2vaSlaTurboEnabled ? [4] : turboEnabled ? turboStepOptions : standardStepOptions),
      defaultValue: pddEnabled || currentEightStepEnabled
        ? 8
        : fl2vaFourStepTurboEnabled || fl2vaSlaTurboEnabled || ref2vTurboEnabled
        ? 4
        : h3TurboV4Enabled
          ? 8
          : definition?.capabilities?.defaultGenerationSteps ??
            (turboEnabled ? 8 : 20),
      maxValue: pddEnabled || currentEightStepEnabled
        ? 8
        : fl2vaFourStepTurboEnabled || fl2vaSlaTurboEnabled || currentRef2vFourStepEnabled
        ? 4
        : h3TurboV4Enabled
          ? 8
          : definition?.capabilities?.maxGenerationSteps ??
            (lowStepPathEnabled ? 8 : 20)
    },
    spectrum: {
      supportedByModel,
      allowed: reason === null,
      reason
    },
    issues: videoLoraConfigurationIssues({
      modelId: input.modelId,
      inputMode: input.inputMode,
      ratio: input.ratio,
      spectrumMode: input.spectrumMode ?? "off",
      attentionMode: input.attentionMode ?? "sage",
      videoLoras: input.videoLoras ?? [],
      h3ReferenceSlots: input.h3ReferenceSlots,
      locale: input.locale
    })
  };
}

export function normalizeVideoSteps(
  value: unknown,
  policy: VideoGenerationPolicy
): H3StepCount {
  const normalized = policy.steps.options.find((step) => step === value) ?? policy.steps.defaultValue;
  return normalized > policy.steps.maxValue
    ? policy.steps.maxValue
    : normalized;
}

export function shouldApplySpectrum(input: VideoGenerationPolicyInput): boolean {
  return input.spectrumMode === "balanced" &&
    resolveVideoGenerationPolicy(input).spectrum.allowed;
}

export function shouldEnableSpectrumByDefault(
  draft: Pick<Draft, "modelId" | "inputMode" | "spectrumMode" | "spectrumModeUserSet" | "videoLoras"> & Partial<Pick<Draft, "longVideoEditor">>,
  spectrumNode: Pick<CustomNodeStatus, "installed" | "loaded" | "version"> | null | undefined
): boolean {
  if (draft.spectrumModeUserSet || draft.spectrumMode === "balanced") return false;
  // Long-video Continuum uses Masked-AV chunk stitching where Spectrum's residual
  // step-skipping compounds seam drift and marks contracts non-resume-safe; keep
  // Spectrum off by default while still honoring explicit user opt-in.
  if (isLongVideoDraftActive(draft)) return false;
  // Offline installation evidence is enough for the default. Runtime loaded
  // status remains a separate enqueue/readiness gate.
  if (!spectrumNode?.installed) return false;
  if (isH3TurboEnabled(draft) && !releaseVersionAtLeast(
    spectrumNode.version,
    SPECTRUM_TURBO_MINIMUM_VERSION
  )) return false;
  const pddEnabled = draft.videoLoras?.some((lora) =>
    isH3PddLoraId(lora.id) && videoLoraCompatibleWithModel(lora, draft.modelId)
  ) === true;
  if (pddEnabled && !releaseVersionAtLeast(
    spectrumNode.version,
    SPECTRUM_PDD_MINIMUM_VERSION
  )) return false;
  return resolveVideoGenerationPolicy({
    modelId: draft.modelId,
    inputMode: draft.inputMode,
    spectrumMode: draft.spectrumMode,
    videoLoras: draft.videoLoras
  }).spectrum.allowed;
}
