import { historyTagKey, normalizeHistoryTags } from "./history-filter.js";

export const HISTORY_QUICK_TAG_LIMIT = 8;

// Topic vocabulary, not instructions: reuse the user's spelling whenever possible.
const topics: ReadonlyArray<readonly [string, string, string, readonly string[]]> = [
  ["汽车", "汽車", "Cars", ["car", "cars", "automobile", "汽车", "汽車", "轿车", "轎車"]],
  ["猫", "貓", "Cats", ["cat", "cats", "kitten", "猫", "貓"]],
  ["狗", "狗", "Dogs", ["dog", "dogs", "puppy", "小狗", "犬"]],
  ["人物", "人物", "People", ["person", "people", "woman", "man", "人物", "女人", "男人"]],
  ["舞蹈", "舞蹈", "Dance", ["dance", "dancing", "dancer", "舞蹈", "跳舞"]],
  ["夜景", "夜景", "Night", ["night", "nighttime", "夜景", "夜晚", "夜间", "夜間"]],
  ["日落", "日落", "Sunset", ["sunset", "dusk", "golden hour", "日落", "黄昏", "黃昏"]],
  ["雨景", "雨景", "Rain", ["rain", "rainy", "rainfall", "雨景", "下雨", "雨中"]],
  ["雪景", "雪景", "Snow", ["snow", "snowy", "snowfall", "雪景", "下雪"]],
  ["城市", "城市", "City", ["city", "urban", "cityscape", "城市", "都市"]],
  ["街景", "街景", "Street", ["street", "streets", "alley", "街景", "街道", "巷子"]],
  ["室内", "室內", "Interior", ["interior", "indoors", "indoor", "室内", "室內"]],
  ["森林", "森林", "Forest", ["forest", "woodland", "森林", "树林", "樹林"]],
  ["海边", "海邊", "Beach", ["beach", "seaside", "coast", "海边", "海邊", "沙滩", "沙灘"]],
  ["山景", "山景", "Mountains", ["mountain", "mountains", "山景", "山脉", "山脈"]],
  ["美食", "美食", "Food", ["food", "cooking", "meal", "美食", "食物", "烹饪", "烹飪"]],
  ["建筑", "建築", "Architecture", ["architecture", "building", "建筑", "建築"]],
  ["科幻", "科幻", "Sci-fi", ["sci-fi", "science fiction", "spaceship", "科幻", "宇宙飞船", "宇宙飛船"]],
  ["赛博朋克", "賽博龐克", "Cyberpunk", ["cyberpunk", "赛博朋克", "賽博龐克"]],
  ["动画", "動畫", "Animation", ["animation", "animated", "cartoon", "动画", "動畫", "卡通"]],
  ["微距", "微距", "Macro", ["macro", "微距"]],
  ["特写", "特寫", "Close-up", ["close-up", "closeup", "close up", "特写", "特寫"]],
  ["航拍", "航拍", "Aerial", ["aerial", "drone shot", "航拍", "鸟瞰", "鳥瞰"]],
  ["慢动作", "慢動作", "Slow motion", ["slow motion", "slow-motion", "慢动作", "慢動作"]]
];

function position(text: string, phrase: string): number {
  const key = historyTagKey(phrase);
  if (!key) return -1;
  if (!text.includes(key)) return -1;
  if (/\p{Script=Han}/u.test(key)) return text.indexOf(key);
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const match = new RegExp(`(^|[^\\p{L}\\p{N}_])(${escaped})(?=$|[^\\p{L}\\p{N}_])`, "u").exec(text);
  return match ? match.index + match[1]!.length : -1;
}

/** Local, bounded prompt matching. The returned labels remain uncommitted choices. */
export function historyPromptTagSuggestions(choices: readonly string[], prompt: string, locale = "zh-CN"): string[] {
  const text = prompt.slice(0, 64_000).normalize("NFKC").toLowerCase()
    .replace(/\b(?:no|without|avoid|exclude|do not|don't)\b[^,.;!?\n]*/gu, " ")
    .replace(/(?:不要|没有|沒有|避免|禁止|不含|不出现|不出現)[^，。；！？\n]*/gu, " ");
  const names = normalizeHistoryTags([...choices]);
  const related = topics.map(topic => {
    const hits = topic[3].map(alias => position(text, alias)).filter(index => index >= 0);
    return { topic, index: hits.length ? Math.min(...hits) : -1 };
  }).filter(item => item.index >= 0).sort((a, b) => a.index - b.index);
  const topicMatches = new Map<string, number>();
  for (const { topic, index } of related) {
    for (const alias of [topic[0], topic[1], topic[2], ...topic[3]]) {
      const key = historyTagKey(alias);
      if (!topicMatches.has(key)) topicMatches.set(key, index);
    }
  }
  const existingKeys = new Set(names.map(historyTagKey));
  const ranked = names.map((name, order) => {
    const direct = position(text, name);
    return { name, order, index: direct >= 0 ? direct : topicMatches.get(historyTagKey(name)) ?? -1 };
  });
  const inferred = related.filter(({ topic }) =>
    ![topic[0], topic[1], topic[2], ...topic[3]].some(alias => existingKeys.has(historyTagKey(alias)))
  ).slice(0, HISTORY_QUICK_TAG_LIMIT).map(({ topic }) => topic[locale === "en-US" ? 2 : locale === "zh-TW" ? 1 : 0]);
  return normalizeHistoryTags([
    ...ranked.filter(item => item.index >= 0).sort((a, b) => a.index - b.index || a.order - b.order).map(item => item.name),
    ...inferred,
    ...ranked.filter(item => item.index < 0).map(item => item.name)
  ]);
}
