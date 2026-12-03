import type { ScopedThreadRef } from "@t3tools/contracts";

import { formatWorkingTimerNow } from "../components/chat/TimelineWorkGroupRows.logic";
import { tickTextContent } from "../lib/tickTextContent";
import { ThreadWorkTokens } from "./WorkTokenLabels";

/**
 * A copy of the stock "Working for ..." line, with its tokens, at the end of the timeline, so a
 * long turn shows its time and size where its newest output is.
 */
export function BottomWorkingLine({
  threadRef,
  startedAt,
}: {
  threadRef: ScopedThreadRef | null;
  startedAt: string | null;
}) {
  if (threadRef === null || startedAt === null) return null;
  return (
    <div
      data-fork-bottom-working
      className="mx-auto flex w-full min-w-0 max-w-(--chat-content-max-width) items-baseline gap-2 px-1 pb-2 text-sm text-muted-foreground tabular-nums"
    >
      <span className="shrink-0 whitespace-nowrap">
        Working for{" "}
        <span
          ref={tickTextContent(
            () => formatWorkingTimerNow(startedAt, threadRef.environmentId),
            true,
          )}
        />
      </span>
      <ThreadWorkTokens threadRef={threadRef} />
    </div>
  );
}
