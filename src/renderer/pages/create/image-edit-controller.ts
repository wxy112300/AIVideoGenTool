import { imageMarkupPromptContext, imageReferenceInputPath, pictureReferencePattern } from "../../../core/image-workflow";
import { imageModelCapabilityFor, imageOutputCountMax, normalizeImageAspectRatio, normalizeImageTargetResolution } from "../../../core/image-workflow";
import { appendPromptVersion, updateManualPromptVersion } from "../../../core/draft-prompts";
import { renumberImageReferences } from "../../../core/image-project";
import { imageLoraCompatibleWithModel, imageLoraDefinition, imageLoraSelection } from "../../../core/image-loras";
import type { AppState, ImageEditDraft, ImagePromptPreset, ImageReferenceRole } from "../../../types";
import type { RendererCleanup, RendererContext } from "../../contracts";
import { activeImagePrompt, isPromptCancellationError } from "./helpers";
import { uiKeys } from "../../../core/i18n-keys";
import { mountPromptInsertMenu } from "./insert-menu";
import { mountImageOutput } from "./image-output";
import { mountLoraMenu } from "./lora-menu";
import { paintRangeFill } from "../../shared/ui/runtime";
import { mountSortable, moveListItem } from "../../shared/ui/sortable";

export interface ImageEditControllerOptions {
  setState(nextState: AppState): void;
  patchImageDraft(patch: Partial<ImageEditDraft>): void;
  addImageSlot(): void;
  addImagePicture(path: string, replacePictureId?: string): void;
  editImagePictureMarkup(pictureId: string, mode?: "annotation" | "mask"): Promise<void>;
  imageFileIsSupported(file: File): boolean;
  resizePromptInput(input: HTMLTextAreaElement): void;
  updateImagePromptWordCounter(text: string): void;
  syncEnqueueUi(): void;
  getPromptEnhanceMode(): ImagePromptPreset;
  setPromptEnhanceMode(mode: ImagePromptPreset): void;
  isPromptEnhancing(): boolean;
  setPromptEnhancing(value: boolean): void;
  setPromptRuntimeLoaded(value: boolean): void;
  clearPromptVersion(): void;
  undoPromptEdit(): boolean;
  redoPromptEdit(): boolean;
  invalidatePromptEditHistory(): void;
  togglePromptModel(): Promise<void>;
  randomSeedValue(): number;
  isEnqueueBusy(): boolean;
  setEnqueueBusy(value: boolean): void;
  setEnqueueBusyUi(busy: boolean): void;
  requestClearDraftConfirmation(): void;
  imageReferenceRoleLabel(role: ImageReferenceRole): string;
  imageReferenceRolePromptLabel(role: ImageReferenceRole): string;
}

function remapPromptPictureReferences(
  text: string,
  pictureNumberMap: ReadonlyMap<number, number>,
  removedPictureNumbers: ReadonlySet<number>
): string {
  return text.replace(pictureReferencePattern, (match, numberText: string) => {
    const oldNumber = Number(numberText);
    const nextNumber = pictureNumberMap.get(oldNumber);
    if (nextNumber !== undefined) return match.replace(numberText, String(nextNumber));
    return removedPictureNumbers.has(oldNumber) ? "the removed image reference" : match;
  });
}

export function mountImageEditController(
  context: RendererContext,
  options: ImageEditControllerOptions
): RendererCleanup {
  const events = new AbortController();
  const signal = events.signal;
  const root = context.root;
  const getDraft = () => context.getState()?.imageDraft;
  const t = context.t;

  const choosePicture = async (pictureId?: string) => {
    const filename = await context.hostCapabilities.pickImage();
    if (filename) options.addImagePicture(filename, pictureId);
  };
  root.querySelector("#add-image-slot")?.addEventListener("click", (event) => {
    event.stopImmediatePropagation();
    options.addImageSlot();
  }, { signal });
  const bindImageDropZone = (zone: HTMLElement, replacePictureId?: string) => {
    const clearDragState = () => zone.classList.remove("drag-over");
    zone.addEventListener("click", (event) => {
      event.stopImmediatePropagation();
      void choosePicture(replacePictureId);
    }, { signal });
    zone.addEventListener("dragenter", (event) => {
      event.preventDefault();
      zone.classList.add("drag-over");
    }, { signal });
    zone.addEventListener("dragover", (event) => {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
      zone.classList.add("drag-over");
    }, { signal });
    zone.addEventListener("dragleave", (event) => {
      const nextTarget = event.relatedTarget;
      if (nextTarget instanceof Node && zone.contains(nextTarget)) return;
      clearDragState();
    }, { signal });
    zone.addEventListener("drop", (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      clearDragState();
      const file = event.dataTransfer?.files.item(0);
      if (!file) return;
      if (!options.imageFileIsSupported(file)) {
        context.notify(t(uiKeys.create.interaction.invalidImageDrop));
        return;
      }
      const filename = context.hostCapabilities.getDroppedFilePath(file);
      if (!filename) {
        context.notify(t(uiKeys.create.interaction.imagePathFailed));
        return;
      }
      const targetWasOccupied = replacePictureId
        ? Boolean(getDraft()?.pictures.find((picture) => picture.id === replacePictureId)?.absolutePath)
        : false;
      options.addImagePicture(filename, replacePictureId);
      if (replacePictureId) {
        context.notify(t(targetWasOccupied
          ? uiKeys.create.interaction.replacedPicture
          : uiKeys.create.interaction.addedPicture));
      }
    }, { signal });
  };
  root.querySelectorAll<HTMLElement>("[data-image-picture-pick]").forEach((button) => {
    bindImageDropZone(button, button.dataset.imagePicturePick);
  });
  root.querySelectorAll<HTMLElement>("[data-clear-image-picture]").forEach(button => {
    button.addEventListener("click", event => {
      event.stopImmediatePropagation();
      const draft = getDraft(), id = button.dataset.clearImagePicture;
      if (!draft || !id) return;
      options.patchImageDraft({ pictures: draft.pictures.map(picture => picture.id === id
        ? { ...picture, absolutePath: "", width: 0, height: 0, crop: undefined, markup: undefined, mask: undefined,
          contentHash: undefined, managedRelativePath: undefined, originalPath: undefined }
        : picture) });
      context.requestRender();
    }, { signal });
  });
  root.querySelectorAll<HTMLElement>("[data-remove-image-picture]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopImmediatePropagation();
      const pictureId = button.dataset.removeImagePicture;
      const draft = getDraft();
      const picture = draft?.pictures.find((item) => item.id === pictureId);
      if (!draft || !pictureId || !picture) return;
      const remainingPictures = draft.pictures.filter((item) => item.id !== pictureId);
      const pictures = renumberImageReferences(remainingPictures);
      const pictureNumberMap = new Map<number, number>();
      const nextPictureNumberById = new Map(pictures.map((item) => [item.id, item.pictureNumber]));
      for (const item of remainingPictures) {
        const nextPictureNumber = nextPictureNumberById.get(item.id);
        if (nextPictureNumber !== undefined) pictureNumberMap.set(item.pictureNumber, nextPictureNumber);
      }
      const promptVersions = draft.promptVersions.map((version) => ({
        ...version,
        text: remapPromptPictureReferences(
          version.text,
          pictureNumberMap,
          new Set([picture.pictureNumber])
        )
      }));
      options.invalidatePromptEditHistory();
      options.patchImageDraft({
        pictures,
        nextPictureNumber: Math.max(1, pictures.length + 1),
        promptVersions
      });
      context.requestRender();
    }, { signal });
  });
  root.querySelectorAll<HTMLElement>("[data-markup-image-picture]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      const pictureId = button.dataset.markupImagePicture;
      if (pictureId) void options.editImagePictureMarkup(pictureId);
    }, { signal });
  });
  root.querySelectorAll<HTMLElement>("[data-mask-image-picture]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      const pictureId = button.dataset.maskImagePicture;
      if (pictureId) void options.editImagePictureMarkup(pictureId, "mask");
    }, { signal });
  });
  root.querySelectorAll<HTMLSelectElement>("[data-image-picture-role]").forEach((select) => {
    select.addEventListener("change", () => {
      const pictureId = select.dataset.imagePictureRole;
      const draft = getDraft();
      if (!pictureId || !draft) return;
      options.patchImageDraft({
        pictures: draft.pictures.map((picture) =>
          picture.id === pictureId
            ? { ...picture, role: select.value as ImageReferenceRole }
            : picture
        )
      });
      options.syncEnqueueUi();
    }, { signal });
  });
  root.querySelectorAll<HTMLInputElement>("[data-image-picture-note]").forEach((input) => {
    input.addEventListener("input", () => {
      const pictureId = input.dataset.imagePictureNote;
      const draft = getDraft();
      if (!pictureId || !draft) return;
      options.patchImageDraft({
        pictures: draft.pictures.map((picture) =>
          picture.id === pictureId
            ? { ...picture, note: input.value }
            : picture
        )
      });
      options.syncEnqueueUi();
    }, { signal });
  });

  const dropZone = root.querySelector<HTMLElement>("#image-picture-drop-zone");
  if (dropZone) bindImageDropZone(dropZone);

  const promptInput = root.querySelector<HTMLTextAreaElement>("#image-edit-prompt-input");
  const snippetSelect = root.querySelector<HTMLSelectElement>("#image-edit-instruction");
  const insertSnippet = root.querySelector<HTMLButtonElement>("#insert-image-edit-instruction");
  const syncPromptEnhanceButton = () => {
    const button = root.querySelector<HTMLButtonElement>("#enhance-prompt");
    if (!button || !promptInput) return;
    button.disabled = !options.isPromptEnhancing() && (
      button.dataset.promptEnhanceBlocked === "true" || !promptInput.value.trim()
    );
  };
  const syncSnippetButton = () => {
    if (insertSnippet) insertSnippet.disabled = !snippetSelect?.value;
  };
  snippetSelect?.addEventListener("change", syncSnippetButton, { signal });
  insertSnippet?.addEventListener("click", (event) => {
    event.stopImmediatePropagation();
    if (!promptInput || !snippetSelect?.value) return;
    const start = promptInput.selectionStart;
    const prefix = promptInput.value && !/\s$/u.test(promptInput.value) ? "\n" : "";
    const insertion = `${prefix}${snippetSelect.value}`;
    promptInput.setRangeText(insertion, start, promptInput.selectionEnd, "end");
    promptInput.dispatchEvent(new Event("input", { bubbles: true }));
    snippetSelect.value = "";
    syncSnippetButton();
  }, { signal });
  promptInput?.addEventListener("input", () => {
    const draft = getDraft();
    if (!draft) return;
    options.invalidatePromptEditHistory();
    const updated = updateManualPromptVersion(
      draft.promptVersions,
      draft.activePromptVersion,
      promptInput.value,
      t(uiKeys.create.interaction.manualEdit)
    );
    options.patchImageDraft(updated);
    options.resizePromptInput(promptInput);
    options.updateImagePromptWordCounter(promptInput.value);
    options.syncEnqueueUi();
    syncPromptEnhanceButton();
  }, { signal });
  if (promptInput) {
    options.resizePromptInput(promptInput);
    window.requestAnimationFrame(() => options.resizePromptInput(promptInput));
    options.updateImagePromptWordCounter(promptInput.value);
    syncPromptEnhanceButton();
  }
  const focusPromptInput = () => {
    window.requestAnimationFrame(() => {
      const nextInput = root.querySelector<HTMLTextAreaElement>("#image-edit-prompt-input");
      if (!nextInput) return;
      nextInput.focus();
      nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length);
    });
  };
  promptInput?.addEventListener("keydown", (event) => {
    const modifier = event.ctrlKey || event.metaKey;
    if (!modifier || event.altKey) return;
    const key = event.key.toLowerCase();
    const undo = key === "z" && !event.shiftKey;
    const redo = key === "y" || (key === "z" && event.shiftKey);
    const handled = undo
      ? options.undoPromptEdit()
      : redo
        ? options.redoPromptEdit()
        : false;
    if (!handled) return;
    event.preventDefault();
    event.stopPropagation();
    context.requestRender();
    focusPromptInput();
  }, { signal });

  root.querySelector("#clear-image-prompt")?.addEventListener("click", (event) => {
    event.stopImmediatePropagation();
    const draft = getDraft();
    if (!draft) return;
    options.clearPromptVersion();
    context.requestRender();
    focusPromptInput();
  }, { signal });

  root.querySelector("#prompt-enhance-mode")?.addEventListener("change", (event) => {
    const select = event.currentTarget as HTMLSelectElement;
    options.setPromptEnhanceMode(
      select.value === "faithful"
        ? "faithful"
        : "detail-enhance"
    );
  }, { signal });
  root.querySelector("#release-prompt-model-create")?.addEventListener("click", () => {
    void options.togglePromptModel();
  }, { signal });
  root.querySelector("#enhance-prompt")?.addEventListener("click", async (event) => {
    event.stopImmediatePropagation();
    if (options.isPromptEnhancing()) {
      try {
        const result = await context.application.cancelPrompt();
        if (!result.ok) throw new Error(result.message);
      } catch (error) {
        context.notify(error instanceof Error ? error.message : String(error), { kind: "error" });
      }
      return;
    }
    const draft = getDraft();
    if (!draft) return;
    const requestPrompt = activeImagePrompt(draft, context.getState()?.settings.uiLocale).text.trim();
    if (!requestPrompt) {
      context.notify(t(uiKeys.create.validation.imagePromptEmpty));
      return;
    }
    options.setPromptEnhancing(true);
    context.requestRender();
    try {
      const pictures = draft.pictures.filter((picture) => picture.absolutePath);
      const enhanceMode = options.getPromptEnhanceMode();
      const text = await context.enhancePrompt({
        prompt: requestPrompt,
        modelId: context.getState()?.settings.promptModelId ?? "",
        imageTargetModelId: draft.modelId,
        origin: "image-edit",
        mode: "image-edit",
        imageEditEnhanceMode: enhanceMode,
        imageEditPresetText: context.getState()?.settings.imagePromptPresets[enhanceMode] ?? "",
        imagePaths: pictures.map(imageReferenceInputPath),
        referenceContext: [
          pictures.map((picture, index) =>
            `Input image ${index + 1} / Slot ${picture.pictureNumber} / Picture ${picture.pictureNumber} = ${options.imageReferenceRolePromptLabel(picture.role ?? "auto")}`
          ).join("\n"),
          imageMarkupPromptContext(pictures)
        ].filter(Boolean).join("\n\n")
      });
      options.setPromptRuntimeLoaded(true);
      const nextDraft = getDraft();
      if (!nextDraft) return;
      options.invalidatePromptEditHistory();
      const versions = appendPromptVersion(nextDraft.promptVersions, {
        id: crypto.randomUUID(),
        label: t(uiKeys.create.interaction.imageOptimizedVersion, { count: nextDraft.promptVersions.filter((item) => item.label.startsWith(t(uiKeys.create.interaction.imageOptimizedVersion, { count: "" }).trim())).length + 1 }),
        text,
        createdAt: new Date().toISOString()
      });
      options.patchImageDraft({ promptVersions: versions, activePromptVersion: versions.length - 1 });
      context.notify(t(uiKeys.create.interaction.promptEnhanceCompleted, {
        page: t(uiKeys.create.imageEditMode)
      }), { kind: "task-complete" });
    } catch (error) {
      if (!isPromptCancellationError(error)) {
        context.notify(error instanceof Error ? error.message : String(error), { kind: "error" });
      }
    } finally {
      options.setPromptEnhancing(false);
      context.requestRender();
    }
  }, { signal });

  root.querySelector("#image-prompt-prev")?.addEventListener("click", (event) => {
    event.stopImmediatePropagation();
    const draft = getDraft();
    if (draft) {
      options.invalidatePromptEditHistory();
      options.patchImageDraft({ activePromptVersion: Math.max(0, draft.activePromptVersion - 1) });
      context.requestRender();
    }
  }, { signal });
  root.querySelector("#image-prompt-next")?.addEventListener("click", (event) => {
    event.stopImmediatePropagation();
    const draft = getDraft();
    if (draft) {
      options.invalidatePromptEditHistory();
      options.patchImageDraft({ activePromptVersion: Math.min(draft.promptVersions.length - 1, draft.activePromptVersion + 1) });
      context.requestRender();
    }
  }, { signal });

  root.querySelector("#add-image-lora")?.addEventListener("click", () => {
    const draft = getDraft();
    const id = root.querySelector<HTMLSelectElement>("#image-lora-to-add")?.value ?? "";
    const definition = id ? imageLoraDefinition(id) : undefined;
    if (!draft || !definition || draft.imageLoras.length > 0 ||
      !imageLoraCompatibleWithModel(definition, draft.modelId)) return;
    const prompt = draft.promptVersions[draft.activePromptVersion]?.text.trim() ?? "";
    const defaultPrompt = !prompt && definition.defaultPrompt
      ? updateManualPromptVersion(
          draft.promptVersions,
          draft.activePromptVersion,
          definition.defaultPrompt,
          t(uiKeys.create.interaction.manualEdit)
        )
      : {};
    options.patchImageDraft({ imageLoras: [imageLoraSelection(definition)], ...defaultPrompt });
    options.syncEnqueueUi();
    context.requestRender();
  }, { signal });

  root.querySelectorAll<HTMLButtonElement>("[data-remove-image-lora]").forEach((button) => {
    button.addEventListener("click", () => {
      const draft = getDraft();
      const id = button.dataset.removeImageLora;
      if (!draft || !id) return;
      options.patchImageDraft({
        imageLoras: draft.imageLoras.filter((lora) => lora.id !== id)
      });
      options.syncEnqueueUi();
      context.requestRender();
    }, { signal });
  });

  const updateImageLoraStrength = (id: string, rawValue: string): void => {
    const draft = getDraft();
    if (!draft || !id) return;
    const strength = Math.max(0, Math.min(2, Number(rawValue) || 0));
    options.patchImageDraft({
      imageLoras: draft.imageLoras.map((lora) => lora.id === id ? { ...lora, strength } : lora)
    });
    const range = root.querySelector<HTMLInputElement>("[data-image-lora-strength=\"" + CSS.escape(id) + "\"]");
    const number = root.querySelector<HTMLInputElement>("[data-image-lora-strength-number=\"" + CSS.escape(id) + "\"]");
    if (range) { range.value = String(strength); paintRangeFill(range); }
    if (number) number.value = String(strength);
  };
  root.querySelectorAll<HTMLInputElement>("[data-image-lora-strength]").forEach((input) => {
    input.addEventListener("input", () => updateImageLoraStrength(input.dataset.imageLoraStrength ?? "", input.value), { signal });
  });
  root.querySelectorAll<HTMLInputElement>("[data-image-lora-strength-number]").forEach((input) => {
    input.addEventListener("change", () => updateImageLoraStrength(input.dataset.imageLoraStrengthNumber ?? "", input.value), { signal });
  });

  for (const id of ["image-edit-model", "image-edit-quality", "image-edit-aspect-ratio", "image-edit-resolution", "image-edit-seed"]) {
    root.querySelector(`#${id}`)?.addEventListener("change", (event) => {
      const draft = getDraft();
      if (!draft) return;
      const value = (event.currentTarget as HTMLInputElement | HTMLSelectElement).value;
      const modelCapability = id === "image-edit-model" ? imageModelCapabilityFor(value) : undefined;
      options.patchImageDraft(
        id === "image-edit-model"
          ? {
              modelId: value,
              qualityProfile: modelCapability?.qualityProfiles.some((profile) => profile.id === draft.qualityProfile)
                ? draft.qualityProfile
                : modelCapability?.qualityProfiles[0]?.id ?? "native",
              ...(modelCapability?.maxPictures === 1 ? { pictures: draft.pictures.slice(0, 1) } : {}),
              ...(modelCapability?.sourceResolutionOnly ? { targetResolution: "source" as const } : {}),
              ...(modelCapability?.sourceResolutionOnly ? { aspectRatio: "source" as const } : {}),
              ...(modelCapability?.deterministic ? { outputCount: 1 } : {}),
              imageLoras: draft.imageLoras.filter((lora) => imageLoraCompatibleWithModel(lora, value))
            }
            : id === "image-edit-quality"
              ? { qualityProfile: value }
              : id === "image-edit-aspect-ratio"
                ? { aspectRatio: normalizeImageAspectRatio(value) }
                : id === "image-edit-resolution"
                  ? {
                  targetResolution: normalizeImageTargetResolution(
                    value,
                    draft.pictures[0]?.width ?? 0,
                    draft.pictures[0]?.height ?? 0,
                    draft.modelId
                  )
                  }
                  : { seed: value ? Number(value) : null }
      );
      options.syncEnqueueUi();
      if (["image-edit-model", "image-edit-quality"].includes(id)) context.requestRender();
      else root.dispatchEvent(new Event("image-controls-updated"));
    }, { signal });
  }

  const countInput = root.querySelector<HTMLInputElement>("#image-edit-count");
  countInput?.addEventListener("input", () => {
    const outputCount = Math.min(imageOutputCountMax, Math.max(1, Number(countInput.value) || 1));
    options.patchImageDraft({ outputCount });
    const countValue = root.querySelector("#image-edit-count-value");
    if (countValue) countValue.textContent = t(uiKeys.create.imageEdit.outputCountValue, { count: outputCount });
    root.dispatchEvent(new Event("image-controls-updated"));
  }, { signal });
  root.querySelector<HTMLInputElement>("[data-image-count-number]")?.addEventListener("change", event => {
    if (!countInput) return;
    const input = event.currentTarget as HTMLInputElement;
    countInput.value = String(Math.min(imageOutputCountMax, Math.max(1, input.valueAsNumber || 1)));
    countInput.dispatchEvent(new Event("input", { bubbles: true })); paintRangeFill(countInput);
  }, { signal });
  root.querySelector("#random-image-edit-seed")?.addEventListener("click", (event) => {
    event.stopImmediatePropagation();
    options.patchImageDraft({ seed: options.randomSeedValue() });
    const input = root.querySelector<HTMLInputElement>("#image-edit-seed"); if (input) input.value = String(getDraft()?.seed ?? "");
  }, { signal });
  root.querySelector("#clear-image-edit-seed")?.addEventListener("click", (event) => {
    event.stopImmediatePropagation();
    options.patchImageDraft({ seed: null });
    const input = root.querySelector<HTMLInputElement>("#image-edit-seed"); if (input) input.value = "";
  }, { signal });
  root.querySelector("#clear-image-edit-draft")?.addEventListener("click", (event) => {
    event.stopImmediatePropagation();
    options.requestClearDraftConfirmation();
  }, { signal });
  root.querySelector("#enqueue-image-edit")?.addEventListener("click", async (event) => {
    event.stopImmediatePropagation();
    if (options.isEnqueueBusy()) return;
    const draft = getDraft();
    if (!draft) return;
    options.setEnqueueBusy(true);
    options.setEnqueueBusyUi(true);
    try {
      context.reportUserAction("image-queue-enqueue", {
        modelId: draft.modelId,
        outputCount: draft.outputCount,
        pictureCount: draft.pictures.length
      });
      const nextState = await context.application.enqueueImageEdit(draft);
      const outputFilename = nextState.queue.at(-1)?.outputFilename ?? "";
      context.notify(t(uiKeys.create.interaction.imageQueueAdded, { filename: outputFilename }));
      options.setState(nextState);
    } catch (error) {
      context.notify(error instanceof Error ? error.message : String(error), { kind: "error" });
    } finally {
      options.setEnqueueBusy(false);
      options.setEnqueueBusyUi(false);
      context.requestRender();
    }
  }, { signal });

  const pictureList = root.querySelector<HTMLElement>(".image-picture-list");
  const disposePictureSort = pictureList
    ? mountSortable(pictureList, (from, to) => {
        const draft = getDraft();
        if (!draft) return;
        const movedId = draft.pictures[from]?.id;
        const pictures = moveListItem(draft.pictures, from, to).map((picture, index) => ({
          ...picture,
          pictureNumber: index + 1,
          role: index === 0
            ? "base" as const
            : picture.role === "base"
              ? "auto" as const
              : picture.role ?? "auto"
        }));
        options.patchImageDraft({ pictures });
        context.requestRender();
        if (movedId) {
          queueMicrotask(() => {
            const safeId = typeof CSS !== "undefined" && typeof CSS.escape === "function"
              ? CSS.escape(movedId)
              : movedId.replace(/["\\]/gu, "\\$&");
            root.querySelector<HTMLButtonElement>(`[data-image-picture-grip="${safeId}"]`)?.focus({ preventScroll: true });
          });
        }
      })
    : undefined;

  const disposeInsertMenu = mountPromptInsertMenu(root, id => {
    if (!snippetSelect || !insertSnippet) return;
    snippetSelect.value = id; syncSnippetButton(); insertSnippet.click();
  }, true);
  const disposeOutput = mountImageOutput(root, getDraft, t);
  const disposeLoraMenu = mountLoraMenu(root, async id => {
    const source = root.querySelector<HTMLSelectElement>("#image-lora-to-add");
    if (source) { source.value = id; root.querySelector<HTMLButtonElement>("#add-image-lora")?.click(); }
  }, true);
  return () => { disposePictureSort?.(); disposeLoraMenu(); disposeOutput(); disposeInsertMenu(); events.abort(); };
}
