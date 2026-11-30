import type {
  KeybindingCommand,
  KeybindingRule,
  ResolvedKeybindingsConfig,
} from "@t3tools/contracts";
import {
  compileResolvedKeybindingsConfig,
  DEFAULT_KEYBINDINGS,
  mergeWithDefaultKeybindings,
} from "@t3tools/shared/keybindings";
import { describe, expect, it } from "vite-plus/test";

import { buildKeybindingRows } from "../components/settings/KeybindingsSettings.logic";
import type { ShortcutEventLike } from "../keybindings";
import { createMemoryStorage } from "../lib/storage";
import { isPaneCommand, withPaneKeybindings } from "./paneKeybindings";
import {
  createPaneLocalKeysStore,
  PANE_LOCAL_KEYS_STORAGE_KEY,
  removePaneKeyRule,
  upsertPaneKeyRule,
  withPaneLocalKeys,
} from "./paneLocalKeys";
import { resolvePaneCommand, type PaneKeyState } from "./paneKeys";

const MAC = "MacIntel";

/** `press("meta+alt+ArrowLeft")`: the modifiers, then the event's `key`. */
function press(chord: string): ShortcutEventLike {
  const parts = chord.split("+");
  const key = parts.at(-1)!;
  return {
    key,
    code: key.length === 1 ? `Key${key.toUpperCase()}` : key,
    metaKey: parts.includes("meta"),
    ctrlKey: parts.includes("ctrl"),
    shiftKey: parts.includes("shift"),
    altKey: parts.includes("alt"),
  };
}

/** Two panes, a turn that can stop, and a chat that takes the caret. */
const state: PaneKeyState = {
  paneCount: 2,
  tabCount: 2,
  terminalFocus: false,
  modelPickerOpen: false,
  caretBeforeTextEnd: () => false,
  turnStoppable: () => true,
  textSelected: () => false,
  rightPanelFocus: () => false,
  browserPreviewFocus: () => false,
  floatingLayerOpen: () => false,
  composerShown: () => true,
  caretInComposer: () => false,
  messageJumpAvailable: () => true,
  musicAvailable: () => true,
};

const NEW_KEY = "ctrl+alt+y";
const NEW_PRESS = "ctrl+alt+y";

/**
 * Where a server stores the user's rules. The fork's own server writes every default into its
 * file and edits the pane rules there. A stock server rejects them, so this browser keeps them.
 */
const SERVERS = {
  fork: (edit: (rules: ReadonlyArray<KeybindingRule>) => ReadonlyArray<KeybindingRule>) =>
    compileResolvedKeybindingsConfig(edit(DEFAULT_KEYBINDINGS)),
  stock: (edit: (rules: ReadonlyArray<KeybindingRule>) => ReadonlyArray<KeybindingRule>) =>
    withPaneLocalKeys(
      compileResolvedKeybindingsConfig(
        DEFAULT_KEYBINDINGS.filter((rule) => !isPaneCommand(rule.command)),
      ),
      edit([]),
    ),
};

/** What the key handler and Settings read: the server's list merged as the client merges it. */
const clientList = (server: ResolvedKeybindingsConfig) =>
  withPaneKeybindings(mergeWithDefaultKeybindings(server));

const command = (list: ResolvedKeybindingsConfig, chord: string) =>
  resolvePaneCommand(press(chord), list, state, MAC);

const defaultOf = (target: KeybindingCommand) =>
  DEFAULT_KEYBINDINGS.find((rule) => rule.command === target)!;

describe.each(Object.entries(SERVERS))("a pane key with the %s server", (_name, server) => {
  it.each<[KeybindingCommand, string]>([
    ["layout.splitRight", "meta+d"],
    ["layout.splitDown", "meta+shift+d"],
    ["layout.newTab", "meta+t"],
    ["layout.stopTurn", "ctrl+c"],
    ["layout.focusInput", "meta+l"],
    ["layout.scrollToEnd", "meta+ArrowDown"],
    ["layout.previousMessage", "meta+PageUp"],
    ["layout.nextMessage", "meta+PageDown"],
  ])("%s moves to a new key, and an unassigned key stays unbound", (target, defaultPress) => {
    const stock = defaultOf(target);
    expect(command(clientList(server((rules) => rules)), defaultPress)).toBe(target);

    // Settings > Keybindings: a new key on the default row replaces the default.
    const rebound = clientList(
      server((rules) =>
        upsertPaneKeyRule(rules, {
          command: target,
          key: NEW_KEY,
          ...(stock.when === undefined ? {} : { when: stock.when }),
          replace: stock,
        }),
      ),
    );
    expect(command(rebound, NEW_PRESS)).toBe(target);
    expect(command(rebound, defaultPress)).not.toBe(target);

    // "Unassign" on the default row writes the stock disabled form, `when: "false"`.
    const unassignedRules = (rules: ReadonlyArray<KeybindingRule>) =>
      upsertPaneKeyRule(rules, { command: target, key: stock.key, when: "false", replace: stock });
    const unassigned = clientList(server(unassignedRules));
    expect(command(unassigned, defaultPress)).not.toBe(target);
    // The fork default does not come back in the merge, nor in the merge of the merge.
    expect(command(clientList(unassigned), defaultPress)).not.toBe(target);
    const row = buildKeybindingRows(unassigned, MAC).find((entry) => entry.command === target);
    expect(row).toMatchObject({ isUnassigned: true, source: "Custom" });
  });
});

describe("the pane keys that this browser keeps for a stock server", () => {
  it("keeps the other default key of a command when one key changes", () => {
    const tabs = DEFAULT_KEYBINDINGS.filter((rule) => rule.command === "layout.previousTab");
    const rules = upsertPaneKeyRule([], {
      command: "layout.previousTab",
      key: "mod+alt+[",
      when: "paneMultiTab",
      replace: tabs[0]!,
    });
    expect(rules).toEqual([
      tabs[1],
      { key: "mod+alt+[", command: "layout.previousTab", when: "paneMultiTab" },
    ]);
    // Removing the user's key leaves the other default.
    expect(removePaneKeyRule(rules, rules[1]!)).toEqual([tabs[1]]);
  });

  it("does not apply where the server lists pane rules", () => {
    const fork = compileResolvedKeybindingsConfig(DEFAULT_KEYBINDINGS);
    const rules = upsertPaneKeyRule([], { command: "layout.newTab", key: "mod+t", when: "false" });
    expect(withPaneLocalKeys(fork, rules)).toBe(fork);
  });

  it("gives a chord to the rule that the user saved last, as a fork server does", () => {
    const stockServer = compileResolvedKeybindingsConfig(
      DEFAULT_KEYBINDINGS.filter((rule) => !isPaneCommand(rule.command)),
    );
    const split = upsertPaneKeyRule([], {
      command: "layout.splitRight",
      key: "mod+e",
      when: "!terminalFocus",
      replace: defaultOf("layout.splitRight"),
    });
    const diff = { key: "mod+e", command: "diff.toggle" } as const;
    const withDiff = [...stockServer, ...compileResolvedKeybindingsConfig([diff])];

    const diffLast = clientList(withPaneLocalKeys(withDiff, upsertPaneKeyRule(split, diff)));
    expect(command(diffLast, "meta+e")).toBeNull();
    expect(
      diffLast.some((rule) => rule.command === "diff.toggle" && rule.shortcut.key === "e"),
    ).toBe(true);

    // A pane key saved after it takes the chord back.
    const splitLast = upsertPaneKeyRule(upsertPaneKeyRule(split, diff), {
      command: "layout.splitRight",
      key: "mod+e",
      when: "!terminalFocus",
    });
    expect(command(clientList(withPaneLocalKeys(withDiff, splitLast)), "meta+e")).toBe(
      "layout.splitRight",
    );
    // A noted rule that the server no longer lists is not brought back.
    expect(
      command(clientList(withPaneLocalKeys(stockServer, upsertPaneKeyRule(split, diff))), "meta+e"),
    ).toBe("layout.splitRight");
  });

  it("restores the stored rules in a new store, and drops a rule that does not compile", () => {
    const storage = createMemoryStorage();
    const written = createPaneLocalKeysStore(storage);
    const rules = upsertPaneKeyRule([], {
      command: "layout.splitRight",
      key: "mod+d",
      when: "false",
      replace: defaultOf("layout.splitRight"),
    });
    written.setState({ rules });
    expect(createPaneLocalKeysStore(storage).getState().rules).toEqual(rules);

    const stored = JSON.parse(storage.getItem(PANE_LOCAL_KEYS_STORAGE_KEY) as string);
    stored.state.rules.push({ key: "mod+k", command: "no.such.command" }, { key: 1 });
    storage.setItem(PANE_LOCAL_KEYS_STORAGE_KEY, JSON.stringify(stored));
    expect(createPaneLocalKeysStore(storage).getState().rules).toEqual(rules);
  });
});
