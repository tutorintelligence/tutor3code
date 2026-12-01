import type { OrchestrationV2TurnItem } from "@t3tools/contracts";

export interface ActivityLine {
  readonly id: string;
  readonly kind: "thinking" | "message" | "tool";
  readonly label: string | null;
  readonly text: string;
}

const MAX_LINES = 40;
const MAX_TEXT = 1_500;

function clip(text: string): string {
  const trimmed = text.trim();
  return trimmed.length > MAX_TEXT ? `${trimmed.slice(0, MAX_TEXT)}…` : trimmed;
}

function lineOf(item: OrchestrationV2TurnItem): ActivityLine | null {
  const id = item.id;
  switch (item.type) {
    case "reasoning":
      return item.text.trim() ? { id, kind: "thinking", label: null, text: clip(item.text) } : null;
    case "assistant_message":
      return item.text.trim() ? { id, kind: "message", label: null, text: clip(item.text) } : null;
    case "command_execution":
      return { id, kind: "tool", label: "$", text: clip(item.input) };
    case "dynamic_tool":
      return { id, kind: "tool", label: "Tool", text: item.toolName ?? item.title ?? "unknown" };
    case "file_change":
      return { id, kind: "tool", label: "Edit", text: item.fileName };
    case "file_search":
      return { id, kind: "tool", label: "Search", text: item.pattern ?? item.title ?? "" };
    case "web_search":
      return {
        id,
        kind: "tool",
        label: "Web",
        text: item.patterns?.join(", ") ?? item.title ?? "",
      };
    case "subagent":
      return { id, kind: "tool", label: "Subagent", text: clip(item.title ?? item.prompt) };
    default:
      return null;
  }
}

/** The last steps of a subagent's thread, oldest first: its thinking, its replies and its tools. */
export function activityLines(
  turnItems: ReadonlyArray<OrchestrationV2TurnItem>,
): ReadonlyArray<ActivityLine> {
  const lines: Array<ActivityLine> = [];
  for (const item of turnItems) {
    const line = lineOf(item);
    if (line !== null) lines.push(line);
  }
  return lines.slice(-MAX_LINES);
}
