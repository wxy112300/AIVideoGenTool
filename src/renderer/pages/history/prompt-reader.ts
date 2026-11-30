import type { AssetVersion } from "../../../types";
import { uiKeys } from "../../../core/i18n-keys";
import { countPromptWords } from "../../../core/prompt-count";
import type { HistoryPageOptions } from "./page";

export function historyPromptReader(
  run: NonNullable<AssetVersion["longVideoExecution"]>,
  { t, escapeHtml }: Pick<HistoryPageOptions, "t" | "escapeHtml">
): string {
  const savedPage = (page: typeof run.script.pages[number] | undefined, executed?: string) => {
    const revisions = page?.versions ?? [];
    const versions = revisions.flatMap((revision, index) => revision.text.trim() ? [{
      text: revision.text,
      label: [
        t(uiKeys.history.version, { version: index + 1 }),
        revision.stage === "allocation" ? t(uiKeys.create.editor.allocateStory) : "",
        revision.id === page?.versionId && (executed === undefined || executed === revision.text) ? t(uiKeys.history.page.selectedPromptVersion) : ""
      ].filter(Boolean).join(" · "),
      selected: revision.id === page?.versionId && (executed === undefined || executed === revision.text)
    }] : []);
    const selectedText = executed ?? page?.text;
    if (!versions.some(version => version.selected) && selectedText?.trim()) {
      versions.push({ text: selectedText, label: executed === undefined ? "" : t(uiKeys.history.page.selectedPromptVersion), selected: true });
    }
    return versions;
  };
  const brief = savedPage(run.script.pages[0]);
  const prefix = run.script.layout.prefixChunks;
  const tabs = [
    { label: t(uiKeys.promptVersion.original), name: t(uiKeys.history.page.fullPrompt), versions: [] },
    ...(brief.length ? [{ label: t(uiKeys.create.editor.global), name: t(uiKeys.create.editor.global), versions: brief }] : []),
    ...run.profile.prompts.map((text, index) => ({
      label: String(index + 1),
      name: t(uiKeys.history.page.continuumChunk, { index: index + 1 }),
      versions: savedPage(index >= prefix ? run.script.pages[index - prefix + 1] : undefined, text)
    }))
  ];
  return `<div class="create-long-tabs"><div role="tablist" aria-label="${escapeHtml(t(uiKeys.history.page.promptHeading))}">${tabs.map((tab, index) =>
    `<button type="button" role="tab" id="history-prompt-tab-${index}" aria-controls="history-prompt-reading-panel" aria-selected="${index === 0}" aria-label="${escapeHtml(tab.name)}" tabindex="${index === 0 ? 0 : -1}">${escapeHtml(tab.label)}</button>`
  ).join("")}</div></div>
  ${tabs.slice(1).map(tab => `<template data-history-prompt-versions>${tab.versions.map(version => {
    const count = countPromptWords(version.text);
    const meta = [version.label, count ? t(uiKeys.history.page.wordCountValue, { count }) : ""].filter(Boolean).join(" · ");
    return `<span data-meta="${escapeHtml(meta)}"${version.selected ? " data-adopted" : ""}>${escapeHtml(version.text)}</span>`;
  }).join("")}</template>`).join("")}`;
}

export function mountHistoryPromptReader(reader: HTMLElement, signal: AbortSignal): void {
  const tabs = Array.from(reader.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const panel = reader.querySelector<HTMLElement>('[role="tabpanel"]')!;
  const text = panel.querySelector<HTMLElement>(".history-prompt")!;
  const meta = reader.querySelector<HTMLElement>(".history-prompt-meta")!;
  const controls = reader.querySelector<HTMLElement>("[data-history-prompt-controls]")!;
  const previous = controls.querySelector<HTMLButtonElement>("[data-history-prompt-prev]")!;
  const next = controls.querySelector<HTMLButtonElement>("[data-history-prompt-next]")!;
  const pages = [
    [{ text: text.textContent ?? "", meta: meta.textContent ?? "", adopted: true }],
    ...Array.from(reader.querySelectorAll<HTMLTemplateElement>("template[data-history-prompt-versions]"), template =>
      Array.from(template.content.querySelectorAll<HTMLElement>("[data-meta]"), version => ({
        text: version.textContent ?? "", meta: version.dataset.meta ?? "", adopted: version.hasAttribute("data-adopted")
      })))
  ];
  const revisions = pages.map(page => Math.max(0, page.findIndex(version => version.adopted)));
  let active = 0;
  function select(index: number): void {
    active = index;
    const button = tabs[index]!;
    tabs.forEach(tab => {
      tab.setAttribute("aria-selected", String(tab === button));
      tab.tabIndex = tab === button ? 0 : -1;
    });
    const page = pages[index]!;
    const revision = revisions[index]!;
    const version = page[revision];
    panel.setAttribute("aria-labelledby", button.id);
    text.textContent = version?.text ?? "";
    meta.textContent = version?.meta ?? "";
    panel.scrollTop = 0;
    controls.hidden = page.length < 2;
    previous.disabled = revision === 0;
    next.disabled = revision >= page.length - 1;
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => select(index), { signal });
    tab.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const target = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 :
        (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
      select(target);
      tabs[target]!.focus();
    }, { signal });
  });
  for (const [arrow, step, other] of [[previous, -1, next], [next, 1, previous]] as const) {
    arrow.addEventListener("click", () => {
      revisions[active] = revisions[active]! + step;
      select(active);
      if (arrow.disabled) other.focus();
    }, { signal });
  }
}
