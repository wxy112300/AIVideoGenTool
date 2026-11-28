import type { Draft, PromptVersion } from "../types.js";

export type DraftPromptPatch = Partial<Pick<
  Draft,
  "promptVersions" | "activePromptVersion" | "extensionPromptVersions" | "extensionActivePromptVersion"
>>;

type DraftPromptSource = Pick<
  Draft,
  "inputMode" | "promptVersions" | "activePromptVersion" | "extensionPromptVersions" | "extensionActivePromptVersion"
>;

function activeIndexForVersions(index: number | undefined, versions: readonly PromptVersion[]): number {
  if (!versions.length) return 0;
  return Math.min(
    versions.length - 1,
    Math.max(0, Math.trunc(index ?? 0))
  );
}

export function copyPromptVersions(promptVersions: readonly PromptVersion[]): PromptVersion[] {
  return promptVersions.map((version) => ({
    ...version,
    id: crypto.randomUUID()
  }));
}

export function appendPromptVersion(
  promptVersions: readonly PromptVersion[],
  promptVersion: PromptVersion
): PromptVersion[] {
  return [...promptVersions, promptVersion];
}

export function updateManualPromptVersion(
  promptVersions: readonly PromptVersion[],
  activePromptVersion: number,
  text: string,
  manualLabel: string,
  createVersion: () => Pick<PromptVersion, "id" | "createdAt"> = () => ({
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString()
  })
): { promptVersions: PromptVersion[]; activePromptVersion: number } {
  const versions = [...promptVersions];
  const active = activeIndexForVersions(activePromptVersion, versions);
  const current = versions[active];
  if (current?.label === manualLabel) {
    versions[active] = { ...current, text };
    return { promptVersions: versions, activePromptVersion: active };
  }

  const version: PromptVersion = {
    ...createVersion(),
    label: manualLabel,
    text,
    ...(current?.source === "enhanced" ? { source: "enhanced" as const } : {})
  };
  if (versions.length === 1 && !current?.text.trim()) {
    const { source: _clearedSource, ...blankVersion } = version;
    versions[0] = blankVersion;
    return { promptVersions: versions, activePromptVersion: 0 };
  }

  versions.splice(active + 1);
  versions.push(version);
  return { promptVersions: versions, activePromptVersion: versions.length - 1 };
}

export function promptVersionsForDraft(draft: DraftPromptSource): readonly PromptVersion[] {
  if (draft.inputMode === "video" && draft.extensionPromptVersions?.length) {
    return draft.extensionPromptVersions;
  }
  return draft.promptVersions;
}

export function activePromptIndexForDraft(draft: DraftPromptSource): number {
  const versions = promptVersionsForDraft(draft);
  const index = draft.inputMode === "video"
    ? draft.extensionActivePromptVersion ?? draft.activePromptVersion
    : draft.activePromptVersion;
  return activeIndexForVersions(index, versions);
}

export function promptPatchForDraft(
  draft: DraftPromptSource,
  promptVersions: PromptVersion[],
  activePromptVersion: number
): DraftPromptPatch {
  return draft.inputMode === "video"
    ? {
        extensionPromptVersions: promptVersions,
        extensionActivePromptVersion: activePromptVersion
      }
    : {
        promptVersions,
        activePromptVersion
      };
}

export function ensureDraftPromptState(draft: Draft): Draft {
  if (draft.extensionPromptVersions?.length) {
    const activePromptVersion = activeIndexForVersions(
      draft.extensionActivePromptVersion,
      draft.extensionPromptVersions
    );
    return activePromptVersion === draft.extensionActivePromptVersion
      ? draft
      : { ...draft, extensionActivePromptVersion: activePromptVersion };
  }
  const sourceVersions = draft.promptVersions.length
    ? draft.promptVersions
    : [{
        id: crypto.randomUUID(),
        label: "新建",
        text: "",
        createdAt: new Date().toISOString()
      }];
  return {
    ...draft,
    extensionPromptVersions: copyPromptVersions(sourceVersions),
    extensionActivePromptVersion: activeIndexForVersions(
      draft.activePromptVersion,
      sourceVersions
    )
  };
}

export function clearPromptVersion(
  promptVersions: readonly PromptVersion[],
  activePromptVersion: number
): { promptVersions: PromptVersion[]; activePromptVersion: number } {
  const nextPromptVersions = [...promptVersions];
  const safeActivePromptVersion = activeIndexForVersions(activePromptVersion, nextPromptVersions);
  if (nextPromptVersions.length > 1) {
    nextPromptVersions.splice(safeActivePromptVersion, 1);
  } else if (nextPromptVersions[0]) {
    const { source: _clearedSource, ...rest } = nextPromptVersions[0];
    nextPromptVersions[0] = { ...rest, text: "" };
  }
  return {
    promptVersions: nextPromptVersions,
    activePromptVersion: Math.min(
      safeActivePromptVersion,
      Math.max(0, nextPromptVersions.length - 1)
    )
  };
}
