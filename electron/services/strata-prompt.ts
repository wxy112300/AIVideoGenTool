import { isH3ImageModel } from "../../src/core/minimax-h3-image-spec.js";
import { createNativeTranslator } from "../ui-translator.js";
import type { Translate } from "../../src/core/i18n.js";
import { uiKeys } from "../../src/core/i18n-keys.js";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { EnhanceRequest, Settings, PromptProgressReporter } from "../../src/types.js";
import { multimodalPromptInstruction, multimodalPromptTargetLanguage, normalizeMultimodalPromptOutput } from "./multimodal-prompt.js";
import type { StrataChatRequest, StrataContentPart } from "./strata-service.js";
import { strataH3InstructionParts } from "../../src/core/prompts/h3/strata.js";
import { checkH3Prompt } from "../../src/core/h3-prompt-check.js";
import type { H3LayerAuditIssue } from "../../src/core/prompts/h3/layer-audit.js";
import { formatH3PromptSkills, parseLazySkillLoadRequest, resolveH3SkillsByIds } from "../../src/core/prompts/h3/skills.js";
import {
  formatCachedStrataZoomCropNote,
  parseStrataZoomCropRequest,
  STRATA_GPU_SESSION_VISION_TOKENS,
  type StrataNormalizedBox
} from "../../src/core/strata-vision-crop.js";
import { cropImageForStrataZoom, type StrataImageCropper } from "./strata-vision-crop.js";
import {
  auditH3Layer2Output,
  filterSevereH3Layer2RepairIssues,
  sanitizeH3Layer2MechanicalSlips,
  strataH3Layer2RepairInstruction
} from "../../src/core/prompts/h3/layer-audit.js";
import { missingH3SourceTimepoints } from "../../src/core/h3-timing.js";
import { h3ShotPolicyForRequest, h3TimelineDurationForRequest } from "../../src/core/h3-auto-prompter.js";
import { normalizeStrataH3PromptOutput, unwrapH3ModelOutput } from "../../src/core/h3-prompt.js";
import { h3PromptModeForRequest, isH3NativeStateContinuationRequest } from "../../src/core/h3-auto-prompter.js";
import { extractH3DialogueLocks, extractH3VisibleTextLocks } from "../../src/core/h3-dialogue.js";
import { stripPromptAnnotations } from "../../src/core/prompt-annotations.js";
import type { StrataRuntimePolicy } from "./strata-model-preparation.js";
import type { StrataRuntimeOwner } from "./strata-runtime-owner.js";
import { withStrataReferenceMedia } from "./strata-reference-media.js";
import { supportsStrataUncensored, strataUncensoredMode } from "../../src/core/strata-uncensored.js";
import { selectedStrataReasoningEffort } from "../../src/core/strata-reasoning.js";
import { isQwenImage21TargetModel } from "../../src/core/image-prompt.js";
import { strataQwenImage21InstructionParts, STRATA_QWEN_IMAGE21_PROFILE } from "../../src/core/prompts/qwen-image-2-1/strata.js";

/** Completed, healthy inference whose text fails product validation; not a transport/resource failure. */
export class StrataPromptValidationError extends Error { override name = "StrataPromptValidationError"; }

interface CachedStrataZoomCrop {
  box: StrataNormalizedBox;
  cropPart: StrataContentPart;
}

const MAX_STRATA_ZOOM_CACHE_ENTRIES = 16;
const strataZoomCropCache = new Map<string, CachedStrataZoomCrop>();

export function clearStrataZoomCropCache(): void {
  strataZoomCropCache.clear();
}

async function strataImageFingerprint(filename: string): Promise<string | null> {
  try {
    const stat = await fs.stat(filename);
    if (!stat.isFile()) return null;
    return `${path.resolve(filename)}|${stat.size}|${Math.trunc(stat.mtimeMs)}`;
  } catch {
    return null;
  }
}

async function lookupCachedStrataZoomCrop(filename: string): Promise<CachedStrataZoomCrop | null> {
  const key = await strataImageFingerprint(filename);
  if (!key) return null;
  const hit = strataZoomCropCache.get(key);
  if (!hit) return null;
  // Refresh LRU order.
  strataZoomCropCache.delete(key);
  strataZoomCropCache.set(key, hit);
  return hit;
}

async function rememberStrataZoomCrop(
  filename: string,
  box: StrataNormalizedBox,
  cropPart: StrataContentPart
): Promise<void> {
  const key = await strataImageFingerprint(filename);
  if (!key) return;
  strataZoomCropCache.delete(key);
  strataZoomCropCache.set(key, { box, cropPart });
  while (strataZoomCropCache.size > MAX_STRATA_ZOOM_CACHE_ENTRIES) {
    const oldest = strataZoomCropCache.keys().next().value;
    if (oldest === undefined) break;
    strataZoomCropCache.delete(oldest);
  }
}
function usesQwenImage21Profile(request: EnhanceRequest): boolean {
  return request.mode === "image-edit" && (!request.promptStrategy || request.promptStrategy === "rewrite")
    && isQwenImage21TargetModel(request.imageTargetModelId);
}
function validatedOutput(output: string, request: EnhanceRequest, locale: Settings["uiLocale"] = "zh-CN"): string {
  try {
    if (request.mode === "h3-vision" && request.promptStrategy !== "targeted-revision") {
      const source = stripPromptAnnotations(request.prompt);
      const continuation = isH3NativeStateContinuationRequest(request);
      return normalizeStrataH3PromptOutput(
        output,
        h3PromptModeForRequest(request),
        request.h3DurationSeconds ?? 5,
        extractH3DialogueLocks(source),
        extractH3VisibleTextLocks(source),
        source,
        request.prompt,
        continuation,
        continuation,
        request.continuumPreviousChunk,
        locale
      );
    }
    return normalizeMultimodalPromptOutput(output, request, locale);
  } catch (error) {
    throw new StrataPromptValidationError(error instanceof Error ? error.message : String(error));
  }
}

/** Stable preparation identity. Hardware admission/reserve is a transient launch overlay,
 * not a reason to rehash/repack weights whenever available RAM changes. */
export function strataPromptPolicy(_settings: Pick<Settings, "vramReserveGb">): StrataRuntimePolicy {
  return { maxContext: 32768, kv: "k8v4", visionTokens: 1024, visionGpu: true,
    vramReserveMiB: 2048 };
}

export async function strataImageContent(filename: string, signal: AbortSignal, t: Translate = createNativeTranslator(undefined).t): Promise<StrataContentPart> {
  signal.throwIfAborted();
  const stat = await fs.stat(filename);
  if (!stat.isFile() || stat.size === 0 || stat.size > 32 * 1024 ** 2) throw new Error(t(uiKeys.strataPrompt.imageSize));
  const bytes = await fs.readFile(filename, { signal });
  const mime = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? "image/png"
    : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? "image/jpeg"
    : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP" ? "image/webp" : null;
  if (!mime) throw new Error(t(uiKeys.strataPrompt.imageFormat, { file: path.basename(filename) }));
  signal.throwIfAborted();
  return { type: "image_url", image_url: { url: `data:${mime};base64,${bytes.toString("base64")}` } };
}

export async function buildStrataPromptRequest(
  request: EnhanceRequest, settings: Settings, signal: AbortSignal,
  encodeImage: typeof strataImageContent = strataImageContent,
  evaluation?: { layout: "structured" | "flat"; dossier?: string; reasoning?: StrataChatRequest["reasoning"] }
): Promise<StrataChatRequest> {
  const t = createNativeTranslator(settings.uiLocale).t;
  const paths = [...new Set(request.imagePaths ?? (request.imagePath ? [request.imagePath] : []))].filter(Boolean);
  if (paths.length > (request.mode === "image-edit" && isH3ImageModel(request.imageTargetModelId) ? 16 : 12)) throw new Error(t(uiKeys.strataPrompt.tooManyImages));
  // One compiler for every full H3 rewrite: no mode-specific layout or runtime policy.
  // The Pack owns reference/continuation differences; targeted edits keep their splice contract.
  const profile = evaluation ?? (request.mode === "h3-vision"
    && request.promptStrategy !== "targeted-revision"
    ? { layout: "structured" as const } : undefined);
  const policy = strataPromptPolicy(settings);
  const effort = selectedStrataReasoningEffort(settings);
  // Upstream 0 means automatic thinking with answer_room, NOT disabled thinking.
  const reasoning = evaluation?.reasoning ?? (effort === "off" ? undefined : { effort, budgetTokens: 0 });
  const imageParts = usesQwenImage21Profile(request)
    ? strataQwenImage21InstructionParts(request) : undefined;
  const h3Parts = !imageParts && profile?.layout === "structured"
    ? strataH3InstructionParts(request, settings, profile.dossier, multimodalPromptTargetLanguage(request, settings)) : undefined;
  const parts = imageParts ?? h3Parts;
  const systemText = h3Parts ? h3Parts.systemContract : parts?.contract;
  const dynamicTail = h3Parts?.dynamicRules ?? "";
  const instruction = parts ? parts.sourceData : multimodalPromptInstruction(request, settings);
  const maxTokens = request.mode === "image-edit" ? 4096 : 8192;
  // Place static system + stable image(s) BEFORE dynamic matched skills and the mutable brief so
  // editing the brief or switching skills on the same reference image preserves Strata's
  // [--prompt-cache-root + image(s)] KV prefix AND gives Qwen Hybrid/IQ3_XXS recency focus on skills.
  const imagesFirst = Boolean(parts);
  const content: StrataContentPart[] = imagesFirst ? [] : [{ type: "text", text: instruction }];
  let encodedBytes = instruction.length + dynamicTail.length;
  const cachedZoomNotes: string[] = [];
  const cachedZoomParts: StrataContentPart[] = [];
  for (let index = 0; index < paths.length; index += 1) {
    const filename = paths[index]!;
    const image = await encodeImage(filename, signal, t);
    encodedBytes += image.type === "image_url" ? image.image_url.url.length : 0;
    if (encodedBytes > 48 * 1024 ** 2) throw new Error(t(uiKeys.strataPrompt.requestTooLarge));
    content.push(image);
    if (parts && !imageParts && paths.length <= 5 && cachedZoomParts.length < 2) {
      const cached = await lookupCachedStrataZoomCrop(filename);
      if (cached && cached.cropPart.type === "image_url") {
        const nextBytes = encodedBytes + cached.cropPart.image_url.url.length;
        if (nextBytes <= 48 * 1024 ** 2) {
          encodedBytes = nextBytes;
          cachedZoomParts.push(cached.cropPart);
          cachedZoomNotes.push(formatCachedStrataZoomCropNote(index + 1, cached.box));
        }
      }
    }
  }
  for (const zoomPart of cachedZoomParts) content.push(zoomPart);
  const directTaskOpener = h3Parts
    ? "TASK: Compile the AUTHOR'S BRIEF and attached reference(s) below into the final MiniMax H3 prompt now. Output ONLY the required H3 fields (never reply with acknowledgments, greetings, or questions)."
    : "";
  const finalInstruction = [directTaskOpener, cachedZoomNotes.join("\n"), dynamicTail, instruction].filter(Boolean).join("\n\n");
  if (imagesFirst) content.push({ type: "text", text: finalInstruction });
  if (parts) content.push({ type: "text", text: parts.task });
  signal.throwIfAborted();
  const totalImages = paths.length + cachedZoomParts.length;
  const visionTokensPerImage = totalImages <= 6 ? STRATA_GPU_SESSION_VISION_TOKENS : policy.visionTokens;
  return { modelId: settings.promptModelId, messages: [
    ...(systemText ? [{ role: "system" as const, content: systemText }] : []), { role: "user", content }],
    maxTokens, contextSize: policy.maxContext, visionTokensPerImage, automaticOutputBudget: true,
    uncensored: strataUncensoredMode(settings) !== "off" && supportsStrataUncensored(settings.promptModelId),
    uncensoredMode: supportsStrataUncensored(settings.promptModelId) ? strataUncensoredMode(settings) : "off",
    // Use the model's official profile without changing saved creativity for other backends.
    temperature: reasoning ? 1 : 0.7,
    ...(reasoning ? {} : { presencePenalty: 0.2 }),
    reasoning };
}

export async function enhancePromptWithStrata(
  request: EnhanceRequest, settings: Settings, owner: Pick<StrataRuntimeOwner, "chat">,
  signal: AbortSignal, onProgress: PromptProgressReporter,
  beforeChat?: (chat: StrataChatRequest) => Promise<void>,
  cropZoom: StrataImageCropper = cropImageForStrataZoom
): Promise<string> {
  const t = createNativeTranslator(settings.uiLocale).t;
  onProgress("uploading", null, usesQwenImage21Profile(request)
    ? t(uiKeys.strataPrompt.preparingProfileImages, { profile: STRATA_QWEN_IMAGE21_PROFILE }) : t(uiKeys.strataPrompt.preparingImages));
  return withStrataReferenceMedia(request, signal, async (prepared) => {
    let chat = await buildStrataPromptRequest(prepared, settings, signal);
    await beforeChat?.(chat);
    signal.throwIfAborted();
    let characters = 0;
    let outputBudget = chat.maxTokens;
    const runChatTurn = async (activeChat: StrataChatRequest, initialLabel: string): Promise<string> => {
      characters = 0;
      outputBudget = activeChat.maxTokens;
      onProgress("generating", null, initialLabel);
      const reply = await owner.chat(activeChat, signal, (delta) => {
        characters += delta.length;
        onProgress("generating", null, t(uiKeys.strataPrompt.generated, { count: characters, tokens: outputBudget }));
      }, (tokens) => {
        outputBudget = tokens;
        onProgress("generating", null, t(uiKeys.strataPrompt.budgetAdjusted, { tokens: tokens, reasoning: activeChat.reasoning ? t(uiKeys.strataPrompt.includingReasoning) : "", context: String(activeChat.contextSize) }));
      }, (count) => onProgress("generating", null,
        t(uiKeys.strataPrompt.reasoning, { count: count, tokens: outputBudget })));
      signal.throwIfAborted();
      return reply;
    };
    let output = await runChatTurn(
      chat,
      chat.reasoning
        ? t(uiKeys.strataPrompt.planning, { budget: chat.reasoning.budgetTokens ? t(uiKeys.strataPrompt.reasoningBudget, { tokens: chat.reasoning.budgetTokens }) : t(uiKeys.strataPrompt.automaticReasoning) })
        : t(uiKeys.strataPrompt.generating)
    );
    // One skill load, one crop and at most one corrected scale localization, all append-only.
    if (prepared.mode === "h3-vision" && prepared.promptStrategy !== "targeted-revision" && chat.messages[0]?.role === "system") {
      const h3Parts = strataH3InstructionParts(prepared, settings, undefined, multimodalPromptTargetLanguage(prepared, settings));
      const attachedPaths = [...new Set(prepared.imagePaths ?? (prepared.imagePath ? [prepared.imagePath] : []))].filter(Boolean);
      let usedSkillLoad = false;
      const cropRequests = new Set<string>();
      const cropLimit = h3Parts.imageScale ? 2 : 1;
      for (let step = 0; step <= cropLimit; step += 1) {
        if (!usedSkillLoad) {
          const requestedSkillIds = parseLazySkillLoadRequest(output, h3Parts.unloadedSkillIds);
          if (requestedSkillIds?.length) {
            const extraSkills = resolveH3SkillsByIds(requestedSkillIds, false);
            if (extraSkills.length) {
              usedSkillLoad = true;
              const loadedBlock = formatH3PromptSkills(extraSkills, h3Parts.skillContext, { maxExamples: h3Parts.imageScale ? 0 : 1 });
              chat = {
                ...chat,
                messages: [
                  ...chat.messages,
                  { role: "assistant", content: output },
                  {
                    role: "user",
                    content: `${loadedBlock}\n\nNow write the complete final H3 prompt directly following the contract, references, and loaded skills. Do not emit LOAD_SKILLS again.`
                  }
                ]
              };
              output = await runChatTurn(chat, t(uiKeys.strataPrompt.generating));
              continue;
            }
          }
        }
        if (cropRequests.size < cropLimit && attachedPaths.length > 0) {
          const zoom = parseStrataZoomCropRequest(output, attachedPaths.length);
          if (zoom) {
            const cropKey = JSON.stringify(zoom);
            if (cropRequests.has(cropKey)) break;
            cropRequests.add(cropKey);
            const targetPath = attachedPaths[zoom.imageIndex]!;
            const cropped = await cropZoom(targetPath, zoom.box, signal);
            // Keep an unverified first attempt out of the cache if a correction is requested.
            const cropInstruction = h3Parts.imageScale
              ? "Recheck the original brief's location and support against the full frame. " +
                (cropRequests.size < cropLimit
                  ? "If the named person is missing, request ZOOM_CROP once on a different region of the ORIGINAL image. Otherwise write the final prompt now."
                  : "Use only verified details and explicit brief facts. Never add a replacement person. Write the final prompt now without further tools.")
              : "Now write the complete final H3 prompt directly. Do not emit ZOOM_CROP or LOAD_SKILLS again.";
            const followUpContent: StrataContentPart[] | string = cropped
              ? [
                  cropped,
                  {
                    type: "text",
                    text: `ZOOMED VISUAL INSPECTION CROP (enhancer-only, NOT a new <Picture N> reference): this high-resolution crop magnifies Attachment ${zoom.imageIndex + 1} around [${zoom.box.x1}, ${zoom.box.y1}, ${zoom.box.x2}, ${zoom.box.y2}]. Inspect the small subject's REAL visible appearance, clothing, pose, orientation, and exact contact surface here—omit anything still unclear rather than guessing or borrowing from another character. ${cropInstruction}`
                  }
                ]
              : "High-resolution crop is unavailable for this attachment. Recheck the original location clues and keep only stated facts about unresolved people. Proceed directly with the full attached image(s), omitting any tiny detail that cannot be verified cleanly rather than guessing or borrowing from another character. Output the complete final H3 prompt now without emitting ZOOM_CROP again.";
            chat = {
              ...chat,
              messages: [
                ...chat.messages,
                { role: "assistant", content: output },
                { role: "user", content: followUpContent }
              ]
            };
            output = await runChatTurn(chat, t(uiKeys.strataPrompt.generating));
            if (cropped && !parseStrataZoomCropRequest(output, attachedPaths.length)) {
              await rememberStrataZoomCrop(targetPath, zoom.box, cropped);
            }
            continue;
          }
        }
        break;
      }
    }
    onProgress("validating", null, t(uiKeys.strataPrompt.validating));
    let result: string;
    try {
      result = validatedOutput(output, request, settings.uiLocale);
    } catch (error) {
      if (!(error instanceof StrataPromptValidationError)
        || prepared.mode !== "h3-vision"
        || prepared.promptStrategy === "targeted-revision"
        || chat.messages[0]?.role !== "system") {
        throw error;
      }
      // Single bounded format-recovery turn when the model greets, repeats ZOOM_CROP/LOAD_SKILLS,
      // or omits the required H3 section skeleton instead of crashing immediately.
      const h3Mode = h3PromptModeForRequest(prepared);
      const requiredSection = h3Mode === "R2V" ? "detailed_description:" : "integrated_multimodal_description:";
      onProgress("generating", null, t(uiKeys.strataPrompt.generating));
      const recoveryChat: StrataChatRequest = {
        ...chat,
        messages: [
          ...chat.messages,
          { role: "assistant", content: output },
          {
            role: "user",
            content: `Your previous reply did not return a valid MiniMax H3 prompt (missing required ${requiredSection} section). Do NOT reply with greetings, acknowledgments, questions, ZOOM_CROP, or LOAD_SKILLS. Output ONLY the complete final MiniMax H3 prompt for the AUTHOR'S BRIEF now, starting with the exact required alignment line and field headings.`
          }
        ]
      };
      output = await runChatTurn(recoveryChat, t(uiKeys.strataPrompt.generating));
      signal.throwIfAborted();
      onProgress("validating", null, t(uiKeys.strataPrompt.validating));
      result = validatedOutput(output, request, settings.uiLocale);
    }
    if (chat.messages[0]?.role === "system" && request.mode === "h3-vision"
      && request.h3PromptPreset === "detailed-cinematic") {
      const mode = h3PromptModeForRequest(request), duration = request.h3DurationSeconds ?? 5;
      const missing = missingH3SourceTimepoints(request.prompt, unwrapH3ModelOutput(output, mode), mode, duration, h3TimelineDurationForRequest(request));
      if (missing.length) {
        onProgress("generating", null, t(uiKeys.strataPrompt.repairTimes, { times: missing.join(t(uiKeys.nodeInstaller.listSeparator)) }));
        const repair: StrataChatRequest = { ...chat,
          messages: [...chat.messages, { role: "assistant", content: output }, { role: "user", content:
            `The candidate omits these explicitly requested times from the MAIN timeline: ${missing.join(", ")} seconds. Read the original brief, identify each event at those times and integrate it into its proper interval. Return the COMPLETE corrected H3 prompt, not a patch or checklist. Preserve all existing correct details and exact speech. Do not merely list the numbers, invent events or alter other event times.` }] };
        // Same owner, full original context, official tokenizer, no queue or unbounded retry.
        output = await owner.chat(repair, signal, undefined, (tokens) =>
          onProgress("generating", null, t(uiKeys.strataPrompt.repairBudget, { tokens: tokens })));
        signal.throwIfAborted();
        result = validatedOutput(output, request, settings.uiLocale);
        const remaining = missingH3SourceTimepoints(request.prompt, unwrapH3ModelOutput(output, mode), mode, duration, h3TimelineDurationForRequest(request));
        if (remaining.length) throw new StrataPromptValidationError(t(uiKeys.strataPrompt.timesStillMissing, { times: remaining.join(t(uiKeys.nodeInstaller.listSeparator)) }));
      }
    }
    // Sub-millisecond live Layer-2 quality guard:
    // 1) Fix mechanical surface slips locally in 0ms (no extra LLM roundtrip, zero brevity loss);
    // 2) Only run at most 1 prefix-cached silent repair turn when severe semantic/structural H3 defects remain.
    if (chat.messages[0]?.role === "system" && prepared.mode === "h3-vision" && prepared.promptStrategy !== "targeted-revision") {
      const h3Mode = h3PromptModeForRequest(prepared);
      const source = stripPromptAnnotations(prepared.prompt);
      const allowMultiShot = h3ShotPolicyForRequest(prepared) === "allow-multiple";
      const sanitized = sanitizeH3Layer2MechanicalSlips(result, { mode: h3Mode, sourcePrompt: source, allowMultiShot });
      if (sanitized !== result) {
        try {
          result = validatedOutput(sanitized, request, settings.uiLocale);
        } catch {
          // Keep original validated result if sanitization ever alters envelope boundaries.
        }
      }
      const review = (candidate: string): H3LayerAuditIssue[] => {
        const audit = auditH3Layer2Output(candidate, { mode: h3Mode, sourcePrompt: source, allowMultiShot });
        const enT = createNativeTranslator("en-US").t;
        const softLengthMessages = new Set([
          enT(uiKeys.h3PromptCheck.soundscapeLength),
          enT(uiKeys.h3PromptCheck.musicLength)
        ]);
        const format = checkH3Prompt(candidate, {
          mode: h3Mode, durationSeconds: h3TimelineDurationForRequest(request),
          // The extension adapter prepends a boundary frame for inspection, not an R2V picture.
          hasImageReference: (request.imagePaths?.length ?? Number(Boolean(request.imagePath))) > (request.extensionSource ? 1 : 0),
          hasVideoReference: Boolean(request.extensionSource) || /<Video \d+>/iu.test(request.referenceContext ?? ""),
          t: enT
        });
        return [
          ...filterSevereH3Layer2RepairIssues(audit.issues),
          ...format.items
            .filter(({ message }) => !softLengthMessages.has(message))
            .map(({ message }) => ({
              layer: "layer2-h3" as const, code: "h3-format", scope: h3Mode, message
            }))
        ];
      };
      const severeIssues = review(result);
      if (severeIssues.length) {
        const repairPrompt = strataH3Layer2RepairInstruction(severeIssues);
        if (repairPrompt) {
          onProgress("generating", null, t(uiKeys.strataPrompt.generating));
          const repairChat: StrataChatRequest = {
            ...chat,
            messages: [
              ...chat.messages,
              { role: "assistant", content: output },
              { role: "user", content: repairPrompt }
            ]
          };
          try {
            const repairedOutput = await runChatTurn(repairChat, t(uiKeys.strataPrompt.generating));
            signal.throwIfAborted();
            const repairedCandidate = sanitizeH3Layer2MechanicalSlips(
              validatedOutput(repairedOutput, request, settings.uiLocale),
              { mode: h3Mode, sourcePrompt: source, allowMultiShot }
            );
            const repairedResult = validatedOutput(repairedCandidate, request, settings.uiLocale);
            const repairedSevere = review(repairedResult);
            const preservesTimes = missingH3SourceTimepoints(request.prompt, repairedResult, h3Mode,
              request.h3DurationSeconds ?? 5, h3TimelineDurationForRequest(request)).length === 0;
            if (preservesTimes && repairedSevere.length < severeIssues.length
              && repairedSevere.every(issue => severeIssues.some(original => original.code === issue.code
                && (issue.code !== "h3-format" || original.message === issue.message)))) {
              result = repairedResult;
            }
          } catch (error) {
            if (signal.aborted) throw error;
            // Keep the already-validated candidate if the optional silent polish pass fails.
          }
        }
      }
    }
    return result;
  }, undefined, t);
}
