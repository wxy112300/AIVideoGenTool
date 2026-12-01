export const WINDOW_TITLE_BAR_HEIGHT = 32;
export const WINDOW_CHROME_FALLBACK = { background: "#111111", foreground: "#b4b4b4" };

export interface WindowChromeColors { background: string; foreground: string }

export function windowChromeColors(value: unknown): WindowChromeColors | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  const valid = (color: unknown): color is string => typeof color === "string" && /^#[\da-f]{6}$/iu.test(color);
  return valid(input.background) && valid(input.foreground)
    ? { background: input.background, foreground: input.foreground } : null;
}
