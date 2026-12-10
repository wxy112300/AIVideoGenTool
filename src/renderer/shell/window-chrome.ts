import type { AppApi } from "../../types";
import { syncResourceMonitorPlacement } from "./resource-monitor";
import { WINDOW_TITLE_BAR_HEIGHT, WINDOW_CHROME_FALLBACK, type WindowChromeColors } from "../../core/window-chrome";

function computedColors(element: HTMLElement): WindowChromeColors {
  const style = getComputedStyle(element);
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d");
  if (!context) return WINDOW_CHROME_FALLBACK;
  const hex = (color: string) => {
    context.clearRect(0, 0, 1, 1); context.fillStyle = color; context.fillRect(0, 0, 1, 1);
    const bytes = context.getImageData(0, 0, 1, 1).data;
    return `#${[bytes[0], bytes[1], bytes[2]].map(value => value!.toString(16).padStart(2, "0")).join("")}`;
  };
  return { background: hex(style.backgroundColor), foreground: hex(style.color) };
}

/** Lives outside #app so route snapshots and scrolling never replace window chrome. */
export function mountWindowChrome(host: Pick<AppApi, "setWindowChrome" | "onWindowFullscreenChanged">, readColors = computedColors): () => void {
  if (!host.setWindowChrome) return () => undefined;
  const html = document.documentElement;
  const bar = document.createElement("div"); bar.className = "desktop-titlebar";
  html.dataset.windowChrome = "overlay";
  document.body.prepend(bar);
  const fullscreen = window.matchMedia?.("(display-mode: fullscreen)");
  let nativeFullscreen = false;
  const frame = () => {
    const hidden = nativeFullscreen || fullscreen?.matches || Boolean(document.fullscreenElement);
    bar.hidden = hidden;
    html.style.setProperty("--window-titlebar-height", `${hidden ? 0 : WINDOW_TITLE_BAR_HEIGHT}px`);
    syncResourceMonitorPlacement();
  };
  frame();
  fullscreen?.addEventListener("change", frame);
  document.addEventListener("fullscreenchange", frame);
  const disposeFullscreen = host.onWindowFullscreenChanged?.(value => {
    nativeFullscreen = value; frame(); window.dispatchEvent(new Event("resize"));
  });
  let previous = "";
  const sync = () => {
    const colors = readColors(bar), signature = JSON.stringify(colors);
    if (signature === previous) return;
    previous = signature;
    void host.setWindowChrome!(colors).catch(() => undefined);
  };
  sync();
  const observer = new MutationObserver(sync);
  observer.observe(html, { attributes: true, attributeFilter: ["data-palette", "data-depth"] });
  return () => {
    disposeFullscreen?.();
    fullscreen?.removeEventListener("change", frame); document.removeEventListener("fullscreenchange", frame);
    observer.disconnect(); bar.hidden = true; syncResourceMonitorPlacement(); bar.remove(); delete html.dataset.windowChrome;
    html.style.removeProperty("--window-titlebar-height");
  };
}
