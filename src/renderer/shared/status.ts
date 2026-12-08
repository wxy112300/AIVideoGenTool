import {
  isComfyMultimodalPromptModel,
  isGemmaPromptModel,
  isQwenVlPeftPromptModel,
  isStrataPromptModel
} from "../../core/prompt-models";
import { modelCatalog } from "../../core/catalog";
import { strataModelSoftwareReady } from "../../core/strata-preparation";
import { isStrataDeepSeek } from "../../core/catalog/models/strata-deepseek";
import { createTranslator, type Translate } from "../../core/i18n";
import { uiKeys } from "../../core/i18n-keys";
import type {
  EnvironmentItem,
  EnvironmentScanResult,
  CustomNodeStatus,
  ModelScanProfile,
  Settings
} from "../../types";

export type SettingsStatusTone = "available" | "warning" | "missing";

export interface PromptModelStatus {
  ready: boolean;
  detail: string;
  recoveryHint?: string;
}

export interface ModelProfileEvidence {
  files: "ready" | "missing";
  nodePackage: "not-required" | "ready" | "warning" | "incompatible" | "missing";
  runtime: "not-required" | "pending" | "ready" | "missing";
  integration: "ready" | "pending";
}

export function modelProfileEvidence(profile: ModelScanProfile): ModelProfileEvidence {
  return {
    files: profile.available ? "ready" : "missing",
    nodePackage: !profile.requiredCustomNodeIds?.length
      ? "not-required"
      : profile.missingCustomNodeIds?.length
        ? "missing"
        : profile.customNodeCompatibility === "error"
          ? "incompatible"
          : profile.customNodeCompatibility === "warning"
            ? "warning"
            : "ready",
    runtime: profile.runtimeVerified === undefined
      ? "not-required"
      : profile.runtimeVerified === false
        ? "pending"
        : profile.runtimeReady
          ? "ready"
          : "missing",
    integration: profile.integrated ? "ready" : "pending"
  };
}

/**
 * Settings uses a deliberately small status vocabulary.  A file scan can be
 * complete while runtime validation is still waiting for ComfyUI, so that
 * state must not be rendered as an error.
 */
export function modelProfileStatusTone(
  profile: ModelScanProfile
): SettingsStatusTone {
  const evidence = modelProfileEvidence(profile);
  if (
    evidence.files === "missing" ||
    evidence.nodePackage === "missing" ||
    evidence.nodePackage === "incompatible" ||
    evidence.runtime === "missing"
  ) {
    return "missing";
  }
  if (evidence.nodePackage === "warning" || evidence.integration === "pending") return "warning";
  return "available";
}

export function modelComponentSatisfied(
  profile: ModelScanProfile,
  component: ModelScanProfile["components"][number]
): boolean {
  if (component.found || component.optional === true) return true;
  return Boolean(
    component.alternativeGroup &&
    profile.components.some((candidate) =>
      candidate.alternativeGroup === component.alternativeGroup && candidate.found
    )
  );
}

export function modelProfileMissingComponentCount(profile: ModelScanProfile): number {
  const countedAlternativeGroups = new Set<string>();
  let count = 0;
  for (const component of profile.components) {
    if (modelComponentSatisfied(profile, component)) continue;
    if (component.alternativeGroup) {
      if (countedAlternativeGroups.has(component.alternativeGroup)) continue;
      countedAlternativeGroups.add(component.alternativeGroup);
    }
    count += 1;
  }
  return count;
}

export function customNodeStatusTone(
  node: CustomNodeStatus,
  installPending = false
): SettingsStatusTone {
  if (installPending) return "warning";
  if (node.compatibilityState === "error") return "missing";
  if (node.compatibilityState === "warning") return "warning";
  if (node.loadError) return "missing";
  if (!node.installed) return "missing";
  if (!node.loaded || node.updateAvailable) return "warning";
  return "available";
}

export function environmentItemStatusTone(item: EnvironmentItem): SettingsStatusTone {
  if (item.status) return item.status;
  if (item.ok) return "available";
  return item.optional ? "warning" : "missing";
}

export function promptModelStatus(
  settings: Settings,
  environmentScan: EnvironmentScanResult | null,
  t: Translate = createTranslator("zh-CN").t
): PromptModelStatus {
  if (!environmentScan) {
    return { ready: false, detail: t(uiKeys.status.promptWaitingScan) };
  }
  const profile = environmentScan.modelProfiles.find(
    (item) => item.category === "prompt" && item.id === settings.promptModelId
  );
  if (!profile) {
    return { ready: false, detail: t(uiKeys.status.promptNotFound) };
  }
  if (!profile.available) {
    const missing = profile.components
      .filter((component) => !modelComponentSatisfied(profile, component))
      .map((component) => component.expected)
      .join("、");
    return {
      ready: false,
      ...(isStrataDeepSeek(settings.promptModelId) ? { recoveryHint: t(uiKeys.status.promptIncomplete, { missing: "" }) } : {}),
      detail: `${t(uiKeys.status.promptIncomplete, { missing: missing ? `：${t(uiKeys.status.promptMissing, { missing })}` : "" })}`
    };
  }
  if (isStrataPromptModel(settings.promptModelId) && !strataModelSoftwareReady(settings.promptModelId, environmentScan.strataPreparation, settings.strataQwen4Community)) {
    return { ready: false, detail: t(uiKeys.status.promptStrataMissingSoftware),
      ...(isStrataDeepSeek(settings.promptModelId) ? { recoveryHint: t(uiKeys.status.promptStrataMissingSoftware) } : {}) };
  }
  const evidence = modelProfileEvidence(profile);
  if (evidence.nodePackage === "missing") {
    const nodes = profile.missingCustomNodeNames?.join("、") ||
      profile.missingCustomNodeIds?.join("、") ||
      profile.requiredCustomNodeIds?.join("、") || "-";
    return {
      ready: false,
      detail: t(uiKeys.status.promptMissingNodes, { nodes })
    };
  }
  if (evidence.nodePackage === "incompatible" || evidence.runtime === "missing") {
    return { ready: false, detail: t(uiKeys.status.promptRuntimeFailed) };
  }
  if (evidence.integration === "pending") {
    return { ready: false, detail: t(uiKeys.status.promptPendingIntegration) };
  }
  return {
    ready: true,
    detail: isStrataPromptModel(settings.promptModelId)
      ? t(uiKeys.status.promptStrata)
      : isQwenVlPeftPromptModel(settings.promptModelId)
      ? t(uiKeys.status.promptQwenVlPeft)
      : isComfyMultimodalPromptModel(settings.promptModelId)
        ? t(uiKeys.status.promptQwenMultimodal)
      : isGemmaPromptModel(settings.promptModelId)
        ? t(uiKeys.status.promptGemma)
        : t(uiKeys.status.promptQwen)
  };
}

export function isImageModelSelectable(profile?: ModelScanProfile): boolean {
  const productGate = profile
    ? profile.productGate ?? modelCatalog.get(profile.id)?.definition.scan?.productGate
    : undefined;
  // Selection only needs a complete model profile. Runtime node/schema evidence
  // is deliberately enforced by cachedImageProfileAllowsEnqueue at queue time,
  // so a user can choose a model while ComfyUI is offline or still being scanned.
  return Boolean(
    profile?.category === "image" &&
    profile.integrated &&
    profile.available &&
    productGate !== "locked"
  );
}

export function imageWorkflowStatus(profile?: ModelScanProfile, t: Translate = createTranslator("zh-CN").t): string {
  if (!profile) return t(uiKeys.status.imageWaitingScan);
  if (!profile.available) return t(uiKeys.status.imageIncomplete);
  if (!profile.integrated) return t(uiKeys.status.imagePendingIntegration);
  const productGate = profile.productGate ?? modelCatalog.get(profile.id)?.definition.scan?.productGate;
  if (productGate === "locked") return t(uiKeys.status.imageProductGatePending);
  if (profile.missingCustomNodeNames?.length) {
    return t(uiKeys.status.imageMissingNodes, { nodes: profile.missingCustomNodeNames.join("、") });
  }
  if (!profile.runtimeVerified) return t(uiKeys.status.imageRuntimePending);
  if (!profile.runtimeReady) {
    return profile.runtimeMissingNodes?.length
      ? t(uiKeys.status.imageMissingNodes, { nodes: profile.runtimeMissingNodes.join("、") })
      : t(uiKeys.status.imageRuntimeFailed);
  }
  return t(uiKeys.status.imageVerified);
}
