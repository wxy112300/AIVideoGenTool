import type { BrowserWindow, BrowserWindowConstructorOptions } from "electron";
import { WINDOW_TITLE_BAR_HEIGHT, WINDOW_CHROME_FALLBACK, windowChromeColors } from "../src/core/window-chrome.js";

export function windowChromeOptions(platform: NodeJS.Platform): BrowserWindowConstructorOptions {
  return platform === "win32" ? {
    titleBarStyle: "hidden",
    backgroundColor: WINDOW_CHROME_FALLBACK.background,
    titleBarOverlay: { color: WINDOW_CHROME_FALLBACK.background, symbolColor: WINDOW_CHROME_FALLBACK.foreground, height: WINDOW_TITLE_BAR_HEIGHT }
  } : {};
}

export function syncWindowChrome(window: Pick<BrowserWindow, "isDestroyed" | "setTitleBarOverlay" | "setBackgroundColor"> | null, colors: unknown, platform: NodeJS.Platform): void {
  const value = windowChromeColors(colors);
  if (platform !== "win32" || !window || window.isDestroyed() || !value) return;
  window.setTitleBarOverlay({ color: value.background, symbolColor: value.foreground, height: WINDOW_TITLE_BAR_HEIGHT });
  window.setBackgroundColor(value.background);
}

export function bindWindowChrome(window: BrowserWindow, platform: NodeJS.Platform): void {
  if (platform !== "win32") return;
  const notify = (fullscreen: boolean) => {
    if (!window.isDestroyed()) window.webContents.send("window:fullscreen-changed", fullscreen);
  };
  window.on("enter-full-screen", () => notify(true));
  window.on("leave-full-screen", () => notify(false));
  window.webContents.on("did-finish-load", () => notify(window.isFullScreen()));
}
