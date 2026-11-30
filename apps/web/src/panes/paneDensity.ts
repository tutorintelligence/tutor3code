import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage, type StateStorage } from "../lib/storage";
import { followOtherWindows } from "./forkStorageSync";
import type { PaneHeightClass, PaneWidthClass } from "./paneSize";

export const CHAT_DENSITIES = ["normal", "compact", "very-compact"] as const;
export type ChatDensity = (typeof CHAT_DENSITIES)[number];

export const CHAT_DENSITY_LABELS: Record<ChatDensity, string> = {
  normal: "Normal",
  compact: "Compact",
  "very-compact": "Very compact",
};

export const PANE_HEADER_MODES = ["auto", "normal", "compact"] as const;
export type PaneHeaderMode = (typeof PANE_HEADER_MODES)[number];
export type PaneHeader = "normal" | "compact";

export const PANE_HEADER_MODE_LABELS: Record<PaneHeaderMode, string> = {
  auto: "Auto",
  normal: "Normal",
  compact: "Compact",
};

export type ChatDensityKey = "chatDensity" | "splitPaneDensity";

export interface PaneDensitySettings {
  /** Used while the active tab shows one pane. `normal` is the stock look. */
  readonly chatDensity: ChatDensity;
  /** Used for every pane while the active tab shows two or more panes. */
  readonly splitPaneDensity: ChatDensity;
  /** The header height of every pane while the active tab shows two or more panes. */
  readonly splitPaneHeader: PaneHeaderMode;
}

export const DEFAULT_PANE_DENSITY_SETTINGS: PaneDensitySettings = {
  chatDensity: "normal",
  splitPaneDensity: "compact",
  splitPaneHeader: "auto",
};

// The stock client settings are decoded with a strict schema on the desktop side, and a stock
// server knows no density key, so the two values stay in the fork's own browser storage.
export const PANE_DENSITY_STORAGE_KEY = "t3code-fork:density:v1";
const PANE_DENSITY_STORAGE_VERSION = 1;

export function isChatDensity(value: unknown): value is ChatDensity {
  return CHAT_DENSITIES.some((density) => density === value);
}

export function isPaneHeaderMode(value: unknown): value is PaneHeaderMode {
  return PANE_HEADER_MODES.some((mode) => mode === value);
}

/** Auto is Compact in a pane below 720 px of height or 640 px of width. */
export function resolvePaneHeader(
  mode: PaneHeaderMode,
  widthClass: PaneWidthClass,
  heightClass: PaneHeightClass,
): PaneHeader {
  if (mode !== "auto") return mode;
  return widthClass === "compact" || heightClass !== "tall" ? "compact" : "normal";
}

/** Tabs do not count: two tabs of one pane each show the single-pane density. */
export function resolveChatDensity(
  settings: Pick<PaneDensitySettings, ChatDensityKey>,
  paneCount: number,
): ChatDensity {
  return paneCount >= 2 ? settings.splitPaneDensity : settings.chatDensity;
}

/** A stored value that is not a density falls back to the default of its own setting. */
export function sanitizePaneDensitySettings(stored: unknown): PaneDensitySettings {
  const value = (key: keyof PaneDensitySettings) =>
    typeof stored === "object" && stored !== null ? Reflect.get(stored, key) : null;
  const read = (key: ChatDensityKey) => {
    const density = value(key);
    return isChatDensity(density) ? density : DEFAULT_PANE_DENSITY_SETTINGS[key];
  };
  const header = value("splitPaneHeader");
  return {
    chatDensity: read("chatDensity"),
    splitPaneDensity: read("splitPaneDensity"),
    splitPaneHeader: isPaneHeaderMode(header)
      ? header
      : DEFAULT_PANE_DENSITY_SETTINGS.splitPaneHeader,
  };
}

export interface PaneDensityStoreState extends PaneDensitySettings {
  setDensity: (key: ChatDensityKey, density: ChatDensity) => void;
  setSplitPaneHeader: (mode: PaneHeaderMode) => void;
}

/** The storage is a parameter so a test can open a second store on the same stored value. */
export function createPaneDensityStore(storage: StateStorage) {
  return create<PaneDensityStoreState>()(
    persist(
      (set) => ({
        ...DEFAULT_PANE_DENSITY_SETTINGS,
        setDensity: (key, density) => {
          set((state) => (state[key] === density ? state : { [key]: density }));
        },
        setSplitPaneHeader: (mode) => {
          set((state) => (state.splitPaneHeader === mode ? state : { splitPaneHeader: mode }));
        },
      }),
      {
        name: PANE_DENSITY_STORAGE_KEY,
        version: PANE_DENSITY_STORAGE_VERSION,
        storage: createJSONStorage(() => storage),
        partialize: ({ chatDensity, splitPaneDensity, splitPaneHeader }) => ({
          chatDensity,
          splitPaneDensity,
          splitPaneHeader,
        }),
        merge: (persistedState, currentState) => ({
          ...currentState,
          ...sanitizePaneDensitySettings(persistedState),
        }),
      },
    ),
  );
}

export const usePaneDensityStore = createPaneDensityStore(
  resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
);
followOtherWindows(usePaneDensityStore);
