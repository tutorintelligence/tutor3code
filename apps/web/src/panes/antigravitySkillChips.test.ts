import { getSchemaByResolvedExtensions, Node, resolveExtensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { ServerProvider } from "@t3tools/contracts";
import { collectComposerInlineTokens } from "@t3tools/shared/composerInlineTokens";
import * as Schema from "effect/Schema";
import { describe, expect, it, onTestFinished } from "vite-plus/test";

import { collectComposerPromptInlineTokens } from "../composer-editor-mentions";
import { buildDocJson, serializeEditorDoc } from "../composer-rich-text-doc";
import {
  antigravitySlashSkills,
  matchSlashSkills,
  registerSlashSkillScope,
  withSlashSkillTokens,
} from "./antigravitySkillChips";
import { useReadoutSettingsStore } from "./readoutSettings";

const decodeProvider = Schema.decodeUnknownSync(ServerProvider);
const CWD = "/repo";

function skill(name: string, overrides: object = {}) {
  return { name, path: `/home/u/.claude/skills/${name}/SKILL.md`, enabled: true, ...overrides };
}

function provider(
  instanceId: string,
  driver: string,
  fields: { skills?: ReadonlyArray<object>; commands?: ReadonlyArray<string> } = {},
): ServerProvider {
  return decodeProvider({
    instanceId,
    driver,
    enabled: true,
    installed: true,
    version: "1.0.0",
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: "2026-11-30T12:00:00.000Z",
    models: [],
    slashCommands: [],
    skills: [],
    workspaceSnapshots: [
      {
        cwd: CWD,
        checkedAt: "2026-11-30T12:00:00.000Z",
        slashCommands: (fields.commands ?? []).map((name) => ({ name })),
        skills: fields.skills ?? [],
      },
    ],
  });
}

const antigravity = provider("antigravity", "antigravity", { commands: ["task", "plan", "own"] });
const claude = provider("claudeAgent", "claudeAgent", {
  skills: [
    skill("task", { displayName: "Task", description: "Start a task." }),
    skill("hidden", { userInvocable: false }),
    skill("unoffered"),
  ],
});

describe("antigravitySlashSkills", () => {
  it("lists an offered command only when a provider of the environment knows the skill", () => {
    const own = provider("antigravity", "antigravity", {
      commands: ["task", "plan", "hidden"],
      skills: [skill("own")],
    });
    expect(antigravitySlashSkills(own, [own, claude], CWD)).toEqual([
      { ...skill("own"), name: "/own", displayName: "own" },
      { ...skill("task", { description: "Start a task." }), name: "/task", displayName: "Task" },
    ]);
  });

  it("lists nothing for a provider that is not Antigravity", () => {
    expect(antigravitySlashSkills(claude, [antigravity, claude], CWD)).toEqual([]);
    expect(antigravitySlashSkills(null, [antigravity, claude], CWD)).toEqual([]);
  });

  it("prefers the Claude entry of a skill that two providers list", () => {
    const codex = provider("codex", "codex", { skills: [skill("task", { displayName: "Codex" })] });
    const [first] = antigravitySlashSkills(antigravity, [antigravity, codex, claude], CWD);
    expect(first?.displayName).toBe("Task");
  });
});

describe("matchSlashSkills", () => {
  const skills = [skill("babysit"), skill("/task", { displayName: "Task" })];

  it("matches /name at the start of the text and after whitespace", () => {
    expect(
      [...matchSlashSkills("/task go\nthen /task", skills)].map(({ start, end, rawText }) => [
        start,
        end,
        rawText,
      ]),
    ).toEqual([
      [0, 5, "/task"],
      [14, 19, "/task"],
    ]);
  });

  it.each(["/task/x", "see /home/task", "https://x.dev/task", "a/task", "/tasks", "/task."])(
    "leaves a path, a URL or another word as text: %s",
    (text) => {
      expect([...matchSlashSkills(text, skills)]).toEqual([]);
    },
  );

  it("matches nothing in a stock skill list", () => {
    expect([...matchSlashSkills("/babysit now", [skill("babysit")])]).toEqual([]);
  });
});

describe("composer slash skill tokens", () => {
  const registerTask = () => {
    const unregister = registerSlashSkillScope(
      {},
      antigravitySlashSkills(antigravity, [antigravity, claude], CWD),
    );
    onTestFinished(unregister);
    return unregister;
  };

  it("adds a /name token for a known slash skill that whitespace ends", () => {
    registerTask();
    const text = "/task fix it, then /plan, /home/task and /unknown ";
    expect(
      withSlashSkillTokens(text, collectComposerInlineTokens(text)).map((token) => token.source),
    ).toEqual(["/task"]);
    expect(withSlashSkillTokens("/task", [])).toEqual([]);
  });

  it("leaves /name as text once no Antigravity composer registers it", () => {
    const unregister = registerTask();
    expect(collectComposerPromptInlineTokens("run /task ")).toHaveLength(1);
    unregister();
    expect(collectComposerPromptInlineTokens("run /task ")).toEqual([]);
  });

  it("returns the stock tokens with the setting off", () => {
    registerTask();
    useReadoutSettingsStore.getState().setReadoutSetting("antigravitySkillChips", false);
    onTestFinished(() =>
      useReadoutSettingsStore.getState().setReadoutSetting("antigravitySkillChips", true),
    );
    const stock = collectComposerInlineTokens("/task go ");
    expect(withSlashSkillTokens("/task go ", stock)).toBe(stock);
    expect(collectComposerPromptInlineTokens("/task go ")).toEqual([]);
  });

  it("writes a slash skill chip back as /name, and a stock chip as $name", () => {
    registerTask();
    const schema = getSchemaByResolvedExtensions(
      resolveExtensions([
        StarterKit.configure({ codeBlock: false, code: false }),
        Node.create({
          name: "composer-skill",
          group: "inline",
          inline: true,
          atom: true,
          addAttributes: () => ({
            skillName: { default: "" },
            skillLabel: { default: "" },
            skillDescription: { default: null },
          }),
        }),
      ]),
    );
    const known = new Set(["/task", "babysit"]);
    const value = "/task then $babysit now";
    const json = buildDocJson(
      value,
      (name) => (known.has(name) ? { label: name, description: null } : null),
      { styling: false },
    );
    const doc = ProseMirrorNode.fromJSON(schema, json);
    const chips: string[] = [];
    doc.descendants((node) => {
      if (node.type.name === "composer-skill") chips.push(String(node.attrs.skillName));
    });
    expect(chips).toEqual(["/task", "babysit"]);
    expect(serializeEditorDoc(doc).value).toBe(value);
  });
});
