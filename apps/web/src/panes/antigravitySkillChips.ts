import type { EnvironmentId, ServerProvider, ServerProviderSkill } from "@t3tools/contracts";
import {
  isProviderSkillUserInvocable,
  resolveProviderSkillsForCwd,
  resolveProviderSlashCommandsForCwd,
} from "@t3tools/client-runtime/providerSkills";
import { composerMathRanges, type ComposerInlineToken } from "@t3tools/shared/composerInlineTokens";

import { use, useEffect, useState, useSyncExternalStore } from "react";

import { useProviderWorkspaceSnapshotRefresh } from "../components/chat/useProviderWorkspaceSnapshotRefresh";
import { markdownMathRanges } from "../markdown/wordsHast";

import { PaneCellContext } from "./paneContext";
import { useReadoutSettingsStore } from "./readoutSettings";

/**
 * Antigravity advertises skills only as ACP slash commands, so a skill there is typed `/name`.
 * The fork adds each such skill to the skill list of the thread as an entry named `/name`. A
 * stock skill name starts with a letter or a digit, so only these entries match `/name` text.
 */
const SLASH = "/";

const SLASH_NAME = "([a-zA-Z0-9][a-zA-Z0-9:_-]*)";
// Start of text or whitespace before the slash keeps out paths such as `a/b` and URLs.
const COMPOSER_SLASH_TOKEN = new RegExp(`(^|\\s)\\/${SLASH_NAME}(?=\\s)`, "g");
const CHAT_SLASH_TOKEN = new RegExp(`(^|\\s)\\/${SLASH_NAME}(?=\\s|$)`, "g");

function isSlashSkill(skill: Pick<ServerProviderSkill, "name">): boolean {
  return skill.name.startsWith(SLASH);
}

/**
 * The skills of an Antigravity provider that it offers as slash commands for `cwd`. A command
 * counts as a skill only when Antigravity or another provider of the environment lists a skill
 * of that name, because a command such as `/plan` is not a skill.
 */
export function antigravitySlashSkills(
  provider: ServerProvider | null | undefined,
  providers: ReadonlyArray<ServerProvider>,
  cwd: string | null | undefined,
): ServerProviderSkill[] {
  if (provider?.driver !== "antigravity") return [];
  const ownSkills = resolveProviderSkillsForCwd(provider, cwd);
  const offered = new Set([
    ...resolveProviderSlashCommandsForCwd(provider, cwd).map((command) =>
      command.name.replace(/^\//, ""),
    ),
    ...ownSkills.map((skill) => skill.name),
  ]);
  const candidates = [
    ...ownSkills,
    // A Claude skill reads the same skill folders, so its entry comes before other providers'.
    ...providers
      .filter((other) => other !== provider)
      .toSorted(
        (left, right) =>
          Number(right.driver === "claudeAgent") - Number(left.driver === "claudeAgent"),
      )
      .flatMap((other) => resolveProviderSkillsForCwd(other, cwd)),
  ];
  const result: ServerProviderSkill[] = [];
  const taken = new Set<string>();
  for (const skill of candidates) {
    if (!offered.has(skill.name) || taken.has(skill.name)) continue;
    if (!isProviderSkillUserInvocable(skill)) continue;
    taken.add(skill.name);
    result.push({
      ...skill,
      name: `${SLASH}${skill.name}`,
      displayName: skill.displayName ?? skill.name,
    });
  }
  return result;
}

// The composer tokenizer has no provider context. Each mounted Antigravity composer outside a
// pane cell or in the focused cell registers its `/name` skills here, so `/name` text in a
// composer of another provider stays text.
const composerScopes = new Map<object, string>();
const scopeListeners = new Set<() => void>();
let slashSkillNames: ReadonlySet<string> = new Set();

function notifyScopes() {
  slashSkillNames = new Set([...composerScopes.values()].flatMap((key) => key.split(" ")));
  for (const listener of scopeListeners) listener();
}

function subscribeScopes(listener: () => void) {
  scopeListeners.add(listener);
  return () => scopeListeners.delete(listener);
}

/** Registers the `/name` skills of one composer for the tokenizer. Returns the cleanup. */
export function registerSlashSkillScope(
  owner: object,
  slashSkills: ReadonlyArray<Pick<ServerProviderSkill, "name">>,
): () => void {
  return registerScopeKey(owner, slashSkillsKey(slashSkills));
}

function registerScopeKey(owner: object, key: string): () => void {
  if (key === "") return () => {};
  composerScopes.set(owner, key);
  notifyScopes();
  return () => {
    if (composerScopes.get(owner) !== key) return;
    composerScopes.delete(owner);
    notifyScopes();
  };
}

function slashSkillsKey(slashSkills: ReadonlyArray<Pick<ServerProviderSkill, "name">>): string {
  return slashSkills.map((skill) => skill.name.slice(SLASH.length)).join(" ");
}

function slashSkillChipsEnabled(): boolean {
  return useReadoutSettingsStore.getState().antigravitySkillChips;
}

function withAntigravitySlashSkills(
  skills: ReadonlyArray<ServerProviderSkill>,
  slashSkills: ReadonlyArray<ServerProviderSkill>,
): ReadonlyArray<ServerProviderSkill> {
  return slashSkills.length === 0 ? skills : [...skills, ...slashSkills];
}

/** The skill list of a thread, with the `/name` skills of an Antigravity provider added. */
export function useAntigravitySkillChips(
  skills: ReadonlyArray<ServerProviderSkill>,
  provider: ServerProvider | null | undefined,
  providers: ReadonlyArray<ServerProvider>,
  cwd: string | null | undefined,
): ReadonlyArray<ServerProviderSkill> {
  const enabled = useReadoutSettingsStore((settings) => settings.antigravitySkillChips);
  return enabled
    ? withAntigravitySlashSkills(skills, antigravitySlashSkills(provider, providers, cwd))
    : skills;
}

/**
 * The composer's skill list. It holds the `/name` skills only while the tokenizer knows them,
 * so the editor reconciles its chips each time that scope changes.
 */
export function useAntigravityComposerSkillChips(
  environmentId: EnvironmentId | null,
  skills: ReadonlyArray<ServerProviderSkill>,
  provider: ServerProvider | null | undefined,
  providers: ReadonlyArray<ServerProvider>,
  cwd: string | null | undefined,
): ReadonlyArray<ServerProviderSkill> {
  const enabled = useReadoutSettingsStore((settings) => settings.antigravitySkillChips);
  // The project skills of `cwd` come from a Claude scan of it, which the app fetches only for
  // the composer's own provider. Without it a project skill such as `/merge` stays text.
  const claude = providers.find((other) => other.driver === "claudeAgent");
  useProviderWorkspaceSnapshotRefresh({
    environmentId,
    gitCwd: enabled && provider?.driver === "antigravity" ? (cwd ?? null) : null,
    instanceId: claude?.instanceId,
  });
  const cell = use(PaneCellContext);
  const active = enabled && (cell === null || cell.focused);
  const slashSkills = active ? antigravitySlashSkills(provider, providers, cwd) : [];
  const key = slashSkillsKey(slashSkills);
  const [owner] = useState(() => ({}));
  const registered = useSyncExternalStore(
    subscribeScopes,
    () => composerScopes.get(owner) ?? "",
    () => "",
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- registers this composer's `/name` skills with the module-level tokenizer scope
  useEffect(() => registerScopeKey(owner, key), [owner, key]);
  return key !== "" && registered === key
    ? withAntigravitySlashSkills(skills, slashSkills)
    : skills;
}

/** `/name` skill references in chat text, in the shape of `matchInlineSkills`. */
export function* matchSlashSkills<Skill extends Pick<ServerProviderSkill, "name">>(
  text: string,
  skills: ReadonlyArray<Skill>,
) {
  if (!skills.some(isSlashSkill)) return;
  for (const match of text.matchAll(CHAT_SLASH_TOKEN)) {
    const rawText = `${SLASH}${match[2] ?? ""}`;
    const skill = skills.find((candidate) => candidate.name === rawText);
    if (!skill) continue;
    const start = match.index + (match[1]?.length ?? 0);
    yield { start, end: match.index + match[0].length, skill, rawText };
  }
}

/**
 * Adds `/name` skill tokens to the composer's stock tokens. The value keeps the slash, so the
 * chip writes `/name` back. Returns the stock tokens unchanged while the setting is off.
 */
export function withSlashSkillTokens(
  text: string,
  tokens: ReadonlyArray<ComposerInlineToken>,
): ReadonlyArray<ComposerInlineToken> {
  if (slashSkillNames.size === 0 || !text.includes(SLASH) || !slashSkillChipsEnabled()) {
    return tokens;
  }
  const added: ComposerInlineToken[] = [];
  for (const match of text.matchAll(COMPOSER_SLASH_TOKEN)) {
    const name = match[2] ?? "";
    if (!slashSkillNames.has(name)) continue;
    const start = match.index + (match[1]?.length ?? 0);
    const end = match.index + match[0].length;
    if (tokens.some((token) => start < token.end && end > token.start)) continue;
    added.push({
      type: "skill",
      value: `${SLASH}${name}`,
      source: text.slice(start, end),
      start,
      end,
    });
  }
  if (added.length === 0) return tokens;
  const math = composerMathRanges(text, markdownMathRanges);
  const kept = added.filter(
    (token) => !math.some((formula) => token.start < formula.end && token.end > formula.start),
  );
  if (kept.length === 0) return tokens;
  return [...tokens, ...kept].sort((left, right) => left.start - right.start);
}

/** The text a skill chip writes: `/name` for an Antigravity slash skill, else stock `$name`. */
export function skillChipSource(name: string): string {
  return name.startsWith(SLASH) ? name : `$${name}`;
}
