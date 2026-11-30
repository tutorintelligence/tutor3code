import { describe, expect, it } from "vite-plus/test";

import { searchSettings } from "../components/settings/settingsSearch";
import { createMemoryStorage } from "../lib/storage";
import {
  DEFAULT_PANE_DENSITY_SETTINGS,
  PANE_DENSITY_STORAGE_KEY,
  createPaneDensityStore,
  resolveChatDensity,
  resolvePaneHeader,
  sanitizePaneDensitySettings,
  usePaneDensityStore,
} from "./paneDensity";
import { paneHeightClassOf, paneWidthClassOf } from "./paneSize";

describe("paneDensity", () => {
  it("defaults to the stock look for one pane and to Compact for a split", () => {
    expect(DEFAULT_PANE_DENSITY_SETTINGS).toEqual({
      chatDensity: "normal",
      splitPaneDensity: "compact",
      splitPaneHeader: "auto",
    });
    expect(usePaneDensityStore.getState()).toMatchObject(DEFAULT_PANE_DENSITY_SETTINGS);
    expect(usePaneDensityStore.persist.getOptions()).toMatchObject({
      name: "t3code-fork:density:v1",
      version: 1,
    });
  });

  it("resolves the density from the pane count of the active tab", () => {
    const settings = { chatDensity: "very-compact", splitPaneDensity: "normal" } as const;
    expect(resolveChatDensity(settings, 1)).toBe("very-compact");
    expect(resolveChatDensity(settings, 2)).toBe("normal");
    expect(resolveChatDensity(settings, 12)).toBe("normal");
    expect(resolveChatDensity(DEFAULT_PANE_DENSITY_SETTINGS, 1)).toBe("normal");
    expect(resolveChatDensity(DEFAULT_PANE_DENSITY_SETTINGS, 2)).toBe("compact");
  });

  it.each([
    // A pane of the 2x2 grid that Dale reported, a full window, and the edges of each limit.
    ["auto", 830, 510, "compact"],
    ["auto", 1440, 900, "normal"],
    ["auto", 640, 720, "normal"],
    ["auto", 639, 720, "compact"],
    ["auto", 640, 719, "compact"],
    ["auto", 200, 140, "compact"],
    ["normal", 830, 510, "normal"],
    ["normal", 200, 140, "normal"],
    ["compact", 1440, 900, "compact"],
  ] as const)("resolves the header of %s in a %i x %i px pane to %s", (mode, w, h, expected) => {
    expect(resolvePaneHeader(mode, paneWidthClassOf(w), paneHeightClassOf(h))).toBe(expected);
  });

  it("restores the values in a new store on the same storage", () => {
    const storage = createMemoryStorage();
    const written = createPaneDensityStore(storage);
    written.getState().setDensity("chatDensity", "compact");
    written.getState().setDensity("splitPaneDensity", "very-compact");
    written.getState().setSplitPaneHeader("normal");
    expect(JSON.parse(storage.getItem(PANE_DENSITY_STORAGE_KEY) as string).state).toEqual({
      chatDensity: "compact",
      splitPaneDensity: "very-compact",
      splitPaneHeader: "normal",
    });

    const restored = createPaneDensityStore(storage).getState();
    expect(restored.chatDensity).toBe("compact");
    expect(restored.splitPaneDensity).toBe("very-compact");
    expect(restored.splitPaneHeader).toBe("normal");
  });

  it.each([
    ["nothing stored", null, DEFAULT_PANE_DENSITY_SETTINGS],
    ["a value that is not an object", "compact", DEFAULT_PANE_DENSITY_SETTINGS],
    [
      "an unknown value in two settings",
      { chatDensity: "tiny", splitPaneDensity: "normal", splitPaneHeader: "short" },
      { chatDensity: "normal", splitPaneDensity: "normal", splitPaneHeader: "auto" },
    ],
    [
      "one missing setting",
      { chatDensity: "very-compact" },
      { chatDensity: "very-compact", splitPaneDensity: "compact", splitPaneHeader: "auto" },
    ],
  ])("falls back to the default of each setting for %s", (_name, stored, expected) => {
    expect(sanitizePaneDensitySettings(stored)).toEqual(expected);
  });

  it("is found by the settings search, on the Appearance page", () => {
    expect(searchSettings("chat density")[0]).toMatchObject({
      id: "chat-density",
      to: "/settings/appearance",
    });
    expect(searchSettings("split pane density")[0]).toMatchObject({
      id: "split-pane-density",
      to: "/settings/appearance",
    });
    expect(searchSettings("pane header")[0]).toMatchObject({
      id: "split-pane-header",
      to: "/settings/appearance",
    });
  });
});
