import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ThreadStructureTurnItem } from "@t3tools/client-runtime/state/models";
import { isOrchestrationV2WorkActive, type EnvironmentId, type ThreadId } from "@t3tools/contracts";
import { formatDuration } from "@t3tools/shared/orchestrationTimingCopy";
import * as DateTime from "effect/DateTime";
import { ChevronRightIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { m } from "~/i18n/messages";
import { cn } from "~/lib/utils";
import { tickTextContent } from "~/lib/tickTextContent";
import { useThreadProjection } from "../state/entities";
import { activityLines } from "./backgroundWorkActivity";
import { formatWorkTokens } from "./workTokens";
import { useSubagentWorkTokens } from "./WorkTokenLabels";

/**
 * One task of the stock "Background work" dialog: its time and tokens under the title, and for a
 * subagent a click on the title shows what its thread did, thinking included.
 */
export function BackgroundWorkTaskSection(props: {
  readonly environmentId: EnvironmentId;
  readonly item: ThreadStructureTurnItem | undefined;
  readonly childThreadId: ThreadId | undefined;
  readonly title: ReactNode;
  readonly status: string;
  readonly children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const { item, childThreadId } = props;
  const header = (
    <>
      <div className="min-w-0 space-y-0.5">
        <h3 className="flex items-baseline gap-1 font-medium">
          {childThreadId ? (
            <ChevronRightIcon
              aria-hidden
              className={cn("size-3.5 shrink-0 self-center", expanded && "rotate-90")}
            />
          ) : null}
          <span>{props.title}</span>
        </h3>
        {item ? <TaskMeta environmentId={props.environmentId} item={item} /> : null}
      </div>
      <span className="shrink-0 text-xs text-muted-foreground">{props.status}</span>
    </>
  );
  return (
    <section className="space-y-2 text-sm">
      {childThreadId ? (
        <button
          type="button"
          aria-expanded={expanded}
          className="flex w-full items-baseline justify-between gap-3 text-left"
          onClick={() => setExpanded((value) => !value)}
        >
          {header}
        </button>
      ) : (
        <div className="flex items-baseline justify-between gap-3">{header}</div>
      )}
      {expanded && childThreadId ? (
        <SubagentActivity environmentId={props.environmentId} threadId={childThreadId} />
      ) : null}
      {props.children}
    </section>
  );
}

function TaskMeta({
  environmentId,
  item,
}: {
  environmentId: EnvironmentId;
  item: ThreadStructureTurnItem;
}) {
  const tokens = useSubagentWorkTokens(
    scopeThreadRef(environmentId, item.threadId),
    item.type === "subagent" ? item.subagentId : null,
  );
  const startedAtMs = item.startedAt ? DateTime.toEpochMillis(item.startedAt) : null;
  const completedAtMs = item.completedAt ? DateTime.toEpochMillis(item.completedAt) : null;
  const live = completedAtMs === null && isOrchestrationV2WorkActive(item.status);
  if (startedAtMs === null && tokens === null) return null;
  return (
    <p className="text-xs text-muted-foreground tabular-nums">
      {startedAtMs === null ? null : (
        <span
          ref={tickTextContent(
            (nowMs) => formatDuration(Math.max(1_000, (completedAtMs ?? nowMs) - startedAtMs), m),
            live,
          )}
        />
      )}
      {startedAtMs !== null && tokens !== null ? " · " : null}
      {tokens === null ? null : formatWorkTokens(tokens)}
    </p>
  );
}

function SubagentActivity({
  environmentId,
  threadId,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
}) {
  const thread = useThreadProjection(scopeThreadRef(environmentId, threadId));
  if (thread === null) {
    return <p className="text-xs text-muted-foreground">Loading…</p>;
  }
  const lines = activityLines(thread.projection.turnItems);
  if (lines.length === 0) {
    return <p className="text-xs text-muted-foreground">No activity yet.</p>;
  }
  return (
    <ol className="max-h-80 space-y-2 overflow-y-auto rounded-md border border-border bg-muted/20 p-3 text-xs">
      {lines.map((line) => (
        <li
          key={line.id}
          className={cn(
            "break-words whitespace-pre-wrap",
            line.kind === "thinking" && "text-muted-foreground italic",
            line.kind === "tool" && "font-mono",
          )}
        >
          {line.label ? <span className="font-medium not-italic">{line.label} </span> : null}
          {line.text}
        </li>
      ))}
    </ol>
  );
}
