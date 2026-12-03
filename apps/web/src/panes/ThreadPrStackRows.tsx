import { threadPullRequestKeyOf } from "@t3tools/client-runtime/thread-pull-requests";
import type { ScopedThreadRef, ThreadPullRequestLink } from "@t3tools/contracts";
import type { ReactNode } from "react";

import { ThreadDetailsMoreButton } from "../components/chat/ThreadDetailsControl";
import { PullRequestGlyph } from "../components/pullRequest/pullRequestIcons";
import { PrMergeMenu } from "./PrMergeMenu";
import {
  isOpenPullRequest,
  mergeScope,
  prStacksByMember,
  stackTop,
  type PrStack,
} from "./prStackMerge";

function MergeableRow({
  threadRef,
  stack,
  link,
  number,
  depth,
  open,
  children,
}: {
  threadRef: ScopedThreadRef;
  stack: PrStack | undefined;
  link: ThreadPullRequestLink | null;
  number: number;
  depth: number;
  /** Overrides the saved snapshot, which can lag behind the live row. */
  open?: boolean | undefined;
  children: ReactNode;
}) {
  const scope = link === null ? [number] : mergeScope(stack, link);
  const isOpen = open ?? (link === null || isOpenPullRequest(link));
  return (
    <div
      data-pr-stack-row={number}
      className="flex min-w-0 items-start gap-1"
      style={{ paddingLeft: `${Math.min(depth, 3) * 0.75}rem` }}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {isOpen && scope.length > 0 ? (
        <div className="shrink-0 pt-1.5 pe-1">
          <PrMergeMenu threadRef={threadRef} target={number} scope={scope} />
        </div>
      ) : null}
    </div>
  );
}

function StackGroup({
  threadRef,
  stack,
  renderLayer,
}: {
  threadRef: ScopedThreadRef;
  stack: PrStack;
  renderLayer: (link: ThreadPullRequestLink) => ReactNode;
}) {
  const top = stackTop(stack);
  const name = stack.kind === "native" ? "Stack" : "Chain";
  return (
    <div
      data-pr-stack={threadPullRequestKeyOf(stack.layers[0]!.link)}
      className="my-1 flex flex-col rounded-lg border border-border/60 py-0.5"
    >
      <div className="flex min-w-0 items-center gap-1.5 ps-3 pe-1 pt-1 text-xs text-muted-foreground">
        <PullRequestGlyph.stack aria-hidden className="size-3.5 shrink-0" />
        <span className="min-w-0 flex-1 truncate">
          {name} · {stack.layers.length} PRs
        </span>
        {top === null ? null : (
          <PrMergeMenu
            threadRef={threadRef}
            target={top.number}
            scope={mergeScope(stack, top)}
            label={`Merge ${name.toLowerCase()}`}
          />
        )}
      </div>
      {stack.layers.map((layer) => (
        <MergeableRow
          key={threadPullRequestKeyOf(layer.link)}
          threadRef={threadRef}
          stack={stack}
          link={layer.link}
          number={layer.link.number}
          depth={layer.depth}
        >
          {renderLayer(layer.link)}
        </MergeableRow>
      ))}
    </div>
  );
}

/**
 * The pull requests of the thread details panel, with stacked ones grouped. Every open pull
 * request and every stack gets a merge menu that runs the merge skill in this thread.
 */
export function ThreadPrStackRows({
  threadRef,
  links,
  currentLink,
  currentNumber,
  currentOpen,
  currentRow,
  rest,
  expanded,
  onToggle,
  renderLink,
}: {
  threadRef: ScopedThreadRef;
  links: ReadonlyArray<ThreadPullRequestLink>;
  currentLink: ThreadPullRequestLink | null;
  currentNumber: number;
  currentOpen: boolean;
  currentRow: ReactNode;
  /** The other pull requests in stock list order. */
  rest: ReadonlyArray<ThreadPullRequestLink>;
  expanded: boolean;
  onToggle: () => void;
  renderLink: (link: ThreadPullRequestLink) => ReactNode;
}) {
  const stacks = prStacksByMember(links);
  const currentKey = currentLink === null ? null : threadPullRequestKeyOf(currentLink);
  const currentStack = currentKey === null ? undefined : stacks.get(currentKey);
  const renderLayer = (link: ThreadPullRequestLink) =>
    threadPullRequestKeyOf(link) === currentKey ? currentRow : renderLink(link);

  const shown = new Set(
    currentStack?.layers.map((layer) => threadPullRequestKeyOf(layer.link)) ?? [],
  );
  if (currentKey !== null) shown.add(currentKey);
  const others: Array<ReactNode> = [];
  let hidden = 0;
  for (const link of rest) {
    const key = threadPullRequestKeyOf(link);
    if (shown.has(key)) continue;
    const stack = stacks.get(key);
    if (stack !== undefined) {
      for (const layer of stack.layers) shown.add(threadPullRequestKeyOf(layer.link));
      hidden += stack.layers.length;
      others.push(
        <StackGroup key={key} threadRef={threadRef} stack={stack} renderLayer={renderLink} />,
      );
      continue;
    }
    shown.add(key);
    hidden += 1;
    others.push(
      <MergeableRow
        key={key}
        threadRef={threadRef}
        stack={undefined}
        link={link}
        number={link.number}
        depth={0}
      >
        {renderLink(link)}
      </MergeableRow>,
    );
  }

  return (
    <>
      {currentStack === undefined ? (
        <MergeableRow
          threadRef={threadRef}
          stack={undefined}
          link={currentLink}
          number={currentNumber}
          depth={0}
          open={currentOpen}
        >
          {currentRow}
        </MergeableRow>
      ) : (
        <StackGroup threadRef={threadRef} stack={currentStack} renderLayer={renderLayer} />
      )}
      {others.length === 0 ? null : (
        <>
          {expanded ? (
            <div data-thread-details-pr-list className="flex flex-col">
              {others}
            </div>
          ) : null}
          <ThreadDetailsMoreButton expanded={expanded} remaining={hidden} onToggle={onToggle} />
        </>
      )}
    </>
  );
}
