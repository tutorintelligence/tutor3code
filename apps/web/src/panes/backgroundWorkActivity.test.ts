import type { OrchestrationV2TurnItem } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { activityLines } from "./backgroundWorkActivity";

const item = (id: string, fields: Record<string, unknown>) =>
  ({ id, title: null, ...fields }) as unknown as OrchestrationV2TurnItem;

describe("activityLines", () => {
  it("lists thinking, replies and tools in order, and skips empty text and other items", () => {
    const lines = activityLines([
      item("a", { type: "user_message", text: "go" }),
      item("b", { type: "reasoning", text: "  plan it  " }),
      item("c", { type: "reasoning", text: "   " }),
      item("d", { type: "command_execution", input: "ls" }),
      item("e", { type: "dynamic_tool", toolName: "Read" }),
      item("f", { type: "file_change", fileName: "a.ts" }),
      item("g", { type: "assistant_message", text: "done" }),
    ]);
    expect(lines.map(({ id, kind, label, text }) => [id, kind, label, text])).toEqual([
      ["b", "thinking", null, "plan it"],
      ["d", "tool", "$", "ls"],
      ["e", "tool", "Tool", "Read"],
      ["f", "tool", "Edit", "a.ts"],
      ["g", "message", null, "done"],
    ]);
  });

  it("keeps the last 40 lines and clips long text", () => {
    const many = Array.from({ length: 45 }, (_, index) =>
      item(`i${index}`, { type: "reasoning", text: "x".repeat(2_000) }),
    );
    const lines = activityLines(many);
    expect(lines).toHaveLength(40);
    expect(lines[0]?.id).toBe("i5");
    expect(lines[0]?.text).toHaveLength(1_501);
  });
});
