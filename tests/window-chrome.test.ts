// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { windowChromeColors } from "../src/core/window-chrome";
import { windowChromeOptions, syncWindowChrome, bindWindowChrome } from "../electron/window-chrome";
import { mountWindowChrome } from "../src/renderer/shell/window-chrome";
import { mountShellGeometry } from "../src/renderer/shell/presentation";
import { positionFloating } from "../src/renderer/shared/ui/floating";

afterEach(() => { document.body.replaceChildren(); document.documentElement.removeAttribute("style"); delete document.documentElement.dataset.windowChrome; delete document.documentElement.dataset.palette; vi.restoreAllMocks(); });

it.each([32, 0])("keeps tall floating menus below a %ipx title area", (titlebarHeight) => {
  document.documentElement.style.setProperty("--window-titlebar-height", `${titlebarHeight}px`);
  vi.spyOn(window, "innerHeight", "get").mockReturnValue(768);
  const anchor = document.createElement("button");
  const menu = document.createElement("div");
  vi.spyOn(anchor, "getBoundingClientRect").mockReturnValue({ top: 640, bottom: 660, left: 80 } as DOMRect);
  vi.spyOn(menu, "getBoundingClientRect").mockImplementation(() => ({ width: 240, height: Math.min(900, Number.parseFloat(menu.style.maxHeight)) }) as DOMRect);
  positionFloating(anchor, menu);
  expect(menu.style.top).toBe(`${titlebarHeight + 8}px`);
  expect(Number.parseFloat(menu.style.maxHeight)).toBe(640 - titlebarHeight - 8 - 4);
});

it("uses explicit enter/leave state even before the native fullscreen query settles", () => {
  const window = Object.assign(new EventEmitter(), { isDestroyed: () => false, isFullScreen: () => false,
    webContents: Object.assign(new EventEmitter(), { send: vi.fn() }) });
  bindWindowChrome(window as never, "win32");
  window.emit("enter-full-screen");
  expect(window.webContents.send).toHaveBeenLastCalledWith("window:fullscreen-changed", true);
  window.emit("leave-full-screen");
  expect(window.webContents.send).toHaveBeenLastCalledWith("window:fullscreen-changed", false);
});

it("uses native caption controls only on Windows and validates colors", () => {
  expect(windowChromeOptions("win32")).toMatchObject({ titleBarStyle: "hidden", titleBarOverlay: { height: 32, color: "#111111" } });
  expect(windowChromeOptions("darwin")).toEqual({});
  expect(windowChromeColors({ background: "url(x)", foreground: "#ffffff" })).toBeNull();
  const window = { isDestroyed: () => false, setTitleBarOverlay: vi.fn(), setBackgroundColor: vi.fn() };
  syncWindowChrome(window, { background: "#191919", foreground: "#eeeeee" }, "win32");
  expect(window.setTitleBarOverlay).toHaveBeenCalledWith({ color: "#191919", symbolColor: "#eeeeee", height: 32 });
  syncWindowChrome(window, { background: "invalid" }, "win32");
  syncWindowChrome(window, { background: "#191919", foreground: "#eeeeee" }, "darwin");
  expect(window.setTitleBarOverlay).toHaveBeenCalledOnce();
});

it("keeps chrome outside route replacements and synchronizes palette changes without duplicate calls", async () => {
  document.body.innerHTML = '<div id="app"><div class="topbar"></div></div>';
  let colors = { background: "#111111", foreground: "#b4b4b4" };
  const setWindowChrome = vi.fn(async () => {});
  const dispose = mountWindowChrome({ setWindowChrome }, () => colors);
  try {
    const bar = document.querySelector(".desktop-titlebar")!;
    document.querySelector("#app")!.innerHTML = '<main>History</main>';
    expect(bar.isConnected).toBe(true);
    expect(setWindowChrome).toHaveBeenCalledOnce();
    document.documentElement.dataset.palette = "sand"; await Promise.resolve();
    expect(setWindowChrome).toHaveBeenCalledOnce();
    colors = { background: "#191918", foreground: "#b5b3ad" };
    document.documentElement.dataset.palette = "slate"; await Promise.resolve();
    expect(setWindowChrome).toHaveBeenLastCalledWith(colors);
  } finally { dispose(); }
  expect(document.querySelector(".desktop-titlebar")).toBeNull();
  mountWindowChrome({})();
  expect(document.querySelector(".desktop-titlebar")).toBeNull();
});

it("includes the native title area in sticky header offsets", () => {
  document.body.innerHTML = '<header class="topbar"></header>';
  document.querySelector("header")!.getBoundingClientRect = () => ({ top: 32, bottom: 96, height: 64 } as DOMRect);
  const dispose = mountShellGeometry();
  expect(document.documentElement.style.getPropertyValue("--topbar-h")).toBe("96px");
  dispose();
});

it("hides the title area for native fullscreen and restores sticky offsets on exit", () => {
  document.body.innerHTML = '<div id="app"><header class="topbar"></header></div>';
  let notify = (_fullscreen: boolean) => {};
  const unsubscribe = vi.fn();
  const disposeChrome = mountWindowChrome({ setWindowChrome: vi.fn(async () => {}),
    onWindowFullscreenChanged: listener => { notify = listener; return unsubscribe; }
  }, () => ({ background: "#111111", foreground: "#b4b4b4" }));
  document.querySelector("header")!.getBoundingClientRect = () => ({ height: 64,
    bottom: document.querySelector<HTMLElement>(".desktop-titlebar")!.hidden ? 64 : 96
  } as DOMRect);
  const disposeGeometry = mountShellGeometry();
  notify(true);
  expect(document.documentElement.style.getPropertyValue("--window-titlebar-height")).toBe("0px");
  expect(document.documentElement.style.getPropertyValue("--topbar-h")).toBe("64px");
  notify(false);
  expect(document.documentElement.style.getPropertyValue("--topbar-h")).toBe("96px");
  disposeGeometry(); disposeChrome();
  expect(unsubscribe).toHaveBeenCalledOnce();
});
