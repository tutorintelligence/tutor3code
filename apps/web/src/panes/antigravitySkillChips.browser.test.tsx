import type { ServerProviderSkill } from "@t3tools/contracts";
import type { Editor } from "@tiptap/core";
import { createRef, useState } from "react";
import { expect, it, vi } from "vite-plus/test";

import { render } from "../../test/render";
import { serializeEditorDoc } from "~/composer-rich-text-doc";
import {
  ComposerPromptEditorTiptap,
  type ComposerPromptEditorHandle,
} from "~/components/ComposerPromptEditorTiptap";
import { registerSlashSkillScope } from "./antigravitySkillChips";

const TASK: ServerProviderSkill = {
  name: "/task",
  displayName: "Task",
  description: "Start a task.",
  path: "/home/u/.claude/skills/task/SKILL.md",
  enabled: true,
};
// A pick from the slash menu writes "/task " into the prompt, which the editor rebuilds.
const PROMPT = "/task go";

function Composer(props: { skills: ReadonlyArray<ServerProviderSkill> }) {
  const [prompt, setPrompt] = useState({ value: PROMPT, cursor: PROMPT.length });
  return (
    <ComposerPromptEditorTiptap
      editorRef={createRef<ComposerPromptEditorHandle>()}
      value={prompt.value}
      cursor={prompt.cursor}
      richTextEnabled
      contextRecords={new Map()}
      skills={props.skills}
      disabled={false}
      placeholder=""
      onChange={(value, cursor) => setPrompt({ value, cursor })}
      onPaste={() => {}}
      onCommandKeyDown={() => false}
    />
  );
}

it.each([
  { skills: [TASK], chips: 1 },
  // A thread of another provider has no `/name` entries, so the same text stays text.
  { skills: [], chips: 0 },
])("shows /task as a skill chip only with the slash skill listed", async ({ skills, chips }) => {
  // The Antigravity composer registers its `/name` skills with the tokenizer before it lists them.
  using _scope = { [Symbol.dispose]: registerSlashSkillScope({}, skills) };
  await using screen = await render(<Composer skills={skills} />);
  const element = screen.container.querySelector<HTMLElement & { editor: Editor }>(".tiptap");
  if (!element) throw new Error("Composer did not mount");
  const skillChips = () => {
    let count = 0;
    element.editor.state.doc.descendants((node) => {
      if (node.type.name === "composer-skill") count += 1;
    });
    return count;
  };
  await vi.waitFor(() => expect(skillChips()).toBe(chips));
  if (chips > 0) {
    await expect.element(screen.getByRole("button", { name: /Skill Task/ })).toBeVisible();
  }
  expect(serializeEditorDoc(element.editor.state.doc).value).toBe(PROMPT);
});
