import type { H3PromptMode, H3PromptPreset } from "../types.js";
import { countPromptWords } from "./prompt-count.js";
import { stripH3ContentFromSource } from "./h3-dialogue.js";

/** Content only: transport syntax and timeline labels are not expansion detail. */
export function h3ExpansionContent(text: string): string {
  return text.replace(/<\/?(?:d|think|analysis)>/giu, " ")
    .replace(/\[(?:Shot\s*\d+|Chinese|English|Japanese|Korean|Spanish|French|German|Russian)\]/giu, " ")
    .replace(/<(?:Picture|Video|Subject)\s*\d+>/giu, " ")
    .replace(/\b\d{1,2}:\d{2}(?:\.\d+)?\b/gu, " ").trim();
}

/** Official timeline only; multiple shots belong inside one field, not repeated field headers. */
export function h3ExpansionTimeline(text: string, mode: H3PromptMode): string | undefined {
  const field = mode === "R2V" ? "detailed_description" : "integrated_multimodal_description";
  const fields = [...text.matchAll(/^\s*(subject_definitions|summary|retention_analysis|detailed_description|integrated_multimodal_description|overall_soundscape|non_diegetic_music)\s*:/gimu)];
  const timelines = fields.flatMap((match, index) => match[1]?.toLowerCase() === field
    ? [text.slice(match.index! + match[0].length, fields[index + 1]?.index)] : []);
  if (timelines.length > 1) throw new Error("影视细节扩写重复了主时间线字段；结果没有保存，原提示词已保持不变。");
  return timelines[0];
}

/** Repeated filler contributes once, unless the source itself requests the same sentence repeatedly. */
export function h3ExpansionUniqueContent(text: string, source: string): string {
  const segmenter = new Intl.Segmenter(undefined, { granularity: "sentence" });
  const sentences = (value: string) => [...segmenter.segment(h3ExpansionContent(value))]
    .map((part) => part.segment.trim()).filter(Boolean);
  const key = (value: string) => value.normalize("NFKC").replace(/\s+/gu, " ").toLocaleLowerCase();
  const allowances = new Map<string, number>();
  for (const sentence of sentences(source)) allowances.set(key(sentence), (allowances.get(key(sentence)) ?? 0) + 1);
  const seen = new Map<string, number>();
  return sentences(text).filter((sentence) => {
    const token = key(sentence), count = (seen.get(token) ?? 0) + 1;
    seen.set(token, count);
    return count <= Math.max(1, allowances.get(token) ?? 0);
  }).join("\n");
}

export function h3ExpansionCharacterCount(text: string): number {
  return [...h3ExpansionContent(text).matchAll(/[\p{L}\p{N}]/gu)].length;
}

/** Dialogue/visible literals do not determine the prose language. Not a semantic language detector. */
export function h3ExpansionUsesHanProse(text: string): boolean {
  const prose = stripH3ContentFromSource(text).replace(/<d>[\s\S]*?<\/d>/giu, " ")
    .replace(/["“「『«][\s\S]*?["”」』»]/gu, " ");
  const letters = prose.match(/\p{L}/gu)?.length ?? 0;
  const han = prose.match(/\p{Script=Han}/gu)?.length ?? 0;
  return han > 0 && han / Math.max(1, letters) >= 0.2;
}

/** Strip common trailing quality/lens boilerplate when estimating narrative action density in I2V briefs. */
export function stripTrailingStyleBoilerplate(sourcePrompt: string): string {
  return sourcePrompt
    .replace(/Live-action photographic texture[^.\n]*\./giu, "")
    .replace(/Extreme macro surface realism[^.\n]*\./giu, "")
    .replace(/Ultra-low-angle wide-macro probe lens[^.\n]*\./giu, "")
    .replace(/One continuous unbroken take[^.\n]*\./giu, "")
    .replace(/non_diegetic_music\s*:\s*N\/A/giu, "")
    .trim();
}

const multiBeatSeparatorPattern = /[.!?。！？;\n]+|,\s+(?:and\s+then|then|while|meanwhile|after\s+that|next|finally)\b|\b(?:and\s+then|after\s+that|meanwhile)\b/iu;

function countNarrativeActionBeats(narrative: string): number {
  if (!narrative.trim()) return 0;
  return narrative
    .split(multiBeatSeparatorPattern)
    .map((part) => part.trim())
    .filter((part) => countPromptWords(part) >= 4)
    .length;
}

export function strataH3WordGuidance(
  mode: H3PromptMode,
  durationSeconds: number,
  preset: H3PromptPreset,
  sourcePrompt = ""
): { min: number; max: number } {
  const detailed = preset === "detailed-cinematic";
  const isImageAnchored = mode === "I2VA" || mode === "FL2VA" || mode === "L2VA";
  const r2vBonus = mode === "R2V" ? 60 : 0;
  const narrative = isImageAnchored ? stripTrailingStyleBoilerplate(sourcePrompt) : sourcePrompt;
  const narrativeWords = countPromptWords(narrative);
  const denseBonus = narrativeWords > 80 ? Math.min(160, Math.round((narrativeWords - 80) * 0.8)) : 0;
  const actionBeats = detailed && isImageAnchored ? countNarrativeActionBeats(narrative) : 0;
  const beatBonus = actionBeats >= 3 ? Math.min(180, (actionBeats - 2) * 45) : 0;
  const totalBonus = Math.min(220, denseBonus + beatBonus);

  let base: { min: number; max: number };
  if (isImageAnchored) {
    if (durationSeconds <= 6.5) base = detailed ? { min: 150, max: 360 } : { min: 100, max: 200 };
    else if (durationSeconds <= 11) base = detailed ? { min: 300, max: 580 } : { min: 160, max: 280 };
    else if (durationSeconds <= 16) base = detailed ? { min: 420, max: 820 } : { min: 220, max: 380 };
    else base = detailed ? { min: 500, max: 960 } : { min: 260, max: 460 };
  } else {
    if (durationSeconds <= 6.5) base = detailed ? { min: 280, max: 420 } : { min: 160, max: 250 };
    else if (durationSeconds <= 11) base = detailed ? { min: 380, max: 580 } : { min: 220, max: 340 };
    else if (durationSeconds <= 16) base = detailed ? { min: 480, max: 720 } : { min: 280, max: 440 };
    else base = detailed ? { min: 580, max: 860 } : { min: 340, max: 540 };
  }
  return {
    min: base.min + r2vBonus + Math.round(totalBonus * 0.5),
    max: base.max + r2vBonus + totalBonus
  };
}

export function h3TimelineSize(timeline: string) {
  const chinese = h3ExpansionUsesHanProse(timeline);
  return { chinese, count: chinese ? h3ExpansionCharacterCount(timeline) : countPromptWords(timeline) };
}

export function strataH3LengthRange(mode: H3PromptMode, duration: number, preset: H3PromptPreset, source: string, chinese: boolean) {
  const words = strataH3WordGuidance(mode, duration, preset, source);
  return chinese ? { min: Math.round(words.min * 1.8), max: Math.round(words.max * 1.8) } : words;
}
