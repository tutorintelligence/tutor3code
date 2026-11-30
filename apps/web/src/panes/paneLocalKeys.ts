import {
  KeybindingRule,
  type ResolvedKeybindingRule,
  type ResolvedKeybindingsConfig,
  type ServerRemoveKeybindingInput,
  type ServerUpsertKeybindingInput,
} from "@t3tools/contracts";
import {
  compileResolvedKeybindingRule,
  compileResolvedKeybindingsConfig,
  DEFAULT_KEYBINDINGS,
} from "@t3tools/shared/keybindings";
import { Atom } from "effect/reactivity";
import * as Schema from "effect/Schema";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage, type StateStorage } from "../lib/storage";
import { followOtherWindows } from "./forkStorageSync";
import { hasPaneRules, isPaneCommand, isSameRule, sameShortcut } from "./paneKeybindings";

/**
 * The pane keys that Settings changed for a stock server, which rejects a pane command, kept as
 * a server file keeps them. A rule of another command saved later on a kept pane chord is noted
 * in its place, so that the later rule wins the chord as on a fork server.
 */
export const PANE_LOCAL_KEYS_STORAGE_KEY = "t3code-fork:pane-keys:v1";

type Rules = ReadonlyArray<KeybindingRule>;

const isKeybindingRule = Schema.is(KeybindingRule);

function sanitizePaneLocalKeys(stored: unknown): Rules {
  if (!Array.isArray(stored)) return [];
  return stored.filter(
    (rule): rule is KeybindingRule =>
      isKeybindingRule(rule) && compileResolvedKeybindingRule(rule) !== null,
  );
}

function sameRule(left: KeybindingRule, right: KeybindingRule): boolean {
  const compiledLeft = compileResolvedKeybindingRule(left);
  const compiledRight = compileResolvedKeybindingRule(right);
  return compiledLeft !== null && compiledRight !== null && isSameRule(compiledLeft, compiledRight);
}

function withCommandDefaults(rules: Rules, command: KeybindingRule["command"]): Rules {
  if (!isPaneCommand(command) || rules.some((rule) => rule.command === command)) return rules;
  return [...rules, ...DEFAULT_KEYBINDINGS.filter((rule) => rule.command === command)];
}

/** The server's upsert: drops the replaced rule and an equal one, and adds the rule last. */
export function upsertPaneKeyRule(rules: Rules, input: ServerUpsertKeybindingInput): Rules {
  const rule: KeybindingRule =
    input.when === undefined
      ? { key: input.key, command: input.command }
      : { key: input.key, command: input.command, when: input.when };
  const { replace } = input;
  const kept = withCommandDefaults(rules, input.command).filter(
    (entry) => !sameRule(entry, rule) && (replace === undefined || !sameRule(entry, replace)),
  );
  return isPaneCommand(rule.command) || sharesPaneChord(kept, rule) ? [...kept, rule] : kept;
}

function sharesPaneChord(rules: Rules, rule: KeybindingRule): boolean {
  const compiled = compileResolvedKeybindingRule(rule);
  return (
    compiled !== null &&
    compileResolvedKeybindingsConfig(rules).some(
      (entry) => isPaneCommand(entry.command) && sameShortcut(entry.shortcut, compiled.shortcut),
    )
  );
}

export function removePaneKeyRule(rules: Rules, input: ServerRemoveKeybindingInput): Rules {
  return withCommandDefaults(rules, input.command).filter((entry) => !sameRule(entry, input));
}

/**
 * The server's list with the pane rules of this browser, where the server lists none. A noted
 * rule of another command moves to its noted place, and is left out when the server dropped it.
 */
export function withPaneLocalKeys(
  serverKeybindings: ResolvedKeybindingsConfig,
  rules: Rules,
): ResolvedKeybindingsConfig {
  if (rules.length === 0 || hasPaneRules(serverKeybindings)) return serverKeybindings;
  const onServer = (rule: ResolvedKeybindingRule) =>
    serverKeybindings.some((entry) => isSameRule(entry, rule));
  const local = compileResolvedKeybindingsConfig(rules).filter(
    (rule) => isPaneCommand(rule.command) || onServer(rule),
  );
  const moved = (rule: ResolvedKeybindingRule) => local.some((entry) => isSameRule(entry, rule));
  return [...serverKeybindings.filter((rule) => !moved(rule)), ...local];
}

interface PaneLocalKeysState {
  readonly rules: Rules;
}

/** The storage is a parameter so a test can open a second store on the same stored value. */
export function createPaneLocalKeysStore(storage: StateStorage) {
  return create<PaneLocalKeysState>()(
    persist((): PaneLocalKeysState => ({ rules: [] }), {
      name: PANE_LOCAL_KEYS_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => storage),
      partialize: (state) => ({ rules: state.rules }),
      merge: (persisted, current) => ({
        ...current,
        rules: sanitizePaneLocalKeys(
          typeof persisted === "object" && persisted !== null
            ? Reflect.get(persisted, "rules")
            : null,
        ),
      }),
    }),
  );
}

const usePaneLocalKeysStore = createPaneLocalKeysStore(
  resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
);
followOtherWindows(usePaneLocalKeysStore);

export const paneLocalKeysAtom = Atom.make((get): Rules => {
  get.addFinalizer(usePaneLocalKeysStore.subscribe((state) => get.setSelf(state.rules)));
  return usePaneLocalKeysStore.getState().rules;
}).pipe(Atom.keepAlive, Atom.withLabel("fork-pane-local-keys"));

export function usePaneLocalKeys(serverKeybindings: ResolvedKeybindingsConfig) {
  return withPaneLocalKeys(
    serverKeybindings,
    usePaneLocalKeysStore((state) => state.rules),
  );
}

/** Settings saves a pane key in this browser when its server is a stock server. */
export function savePaneKeyLocally(
  serverKeybindings: ResolvedKeybindingsConfig | undefined,
  input: ServerUpsertKeybindingInput,
): void {
  if (hasPaneRules(serverKeybindings)) return;
  if (!isPaneCommand(input.command) && usePaneLocalKeysStore.getState().rules.length === 0) return;
  usePaneLocalKeysStore.setState((state) => ({ rules: upsertPaneKeyRule(state.rules, input) }));
}

export function removePaneKeyLocally(
  serverKeybindings: ResolvedKeybindingsConfig | undefined,
  input: ServerRemoveKeybindingInput,
): void {
  if (hasPaneRules(serverKeybindings)) return;
  if (!isPaneCommand(input.command) && usePaneLocalKeysStore.getState().rules.length === 0) return;
  usePaneLocalKeysStore.setState((state) => ({ rules: removePaneKeyRule(state.rules, input) }));
}
