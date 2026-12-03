import type { ScopedThreadRef } from "@t3tools/contracts";
import { ChevronDownIcon } from "lucide-react";
import { useRef, useState } from "react";

import { ThreadDetailsControl } from "../components/chat/ThreadDetailsControl";
import { PullRequestGlyph } from "../components/pullRequest/pullRequestIcons";
import {
  THREAD_DETAILS_PANEL_CHEVRON_CLASS,
  THREAD_DETAILS_PANEL_SPLIT_SEPARATOR_CLASS,
} from "../components/chat/threadDetailsPanelStyles";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemLabel,
  MenuPopup,
  MenuTrigger,
} from "../components/ui/menu";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { toastManager } from "../components/ui/toast";
import { newMessageId } from "../lib/utils";
import { readThreadShell } from "../state/entities";
import { threadEnvironment } from "../state/threads";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { useOrchestrationCommand } from "../state/use-orchestration-command";
import { DEFAULT_INTERACTION_MODE } from "../types";
import { describeMergeScope, mergeSkillPrompt, type PrMergeMode } from "./prStackMerge";

const MODES: ReadonlyArray<{ mode: PrMergeMode; label: string; detail: string }> = [
  { mode: "safe", label: "Safe (default)", detail: "Waits for green. Excuses no red check." },
  {
    mode: "auto",
    label: "Auto",
    detail: "Waits, then excuses only the reds this PR did not cause.",
  },
];

/** Sends `/merge <mode> <number>` to the thread, so its agent runs the merge skill. */
function useSendMergePrompt(threadRef: ScopedThreadRef) {
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const [pending, setPending] = useState(false);
  const send = async (mode: PrMergeMode, number: number) => {
    const thread = readThreadShell(threadRef);
    if (thread === null) return;
    const text = mergeSkillPrompt(mode, number);
    setPending(true);
    const result = await startTurn({
      environmentId: threadRef.environmentId,
      input: {
        threadId: threadRef.threadId,
        message: { messageId: newMessageId(), role: "user", text, attachments: [] },
        runtimeMode: thread.runtimeMode,
        interactionMode: DEFAULT_INTERACTION_MODE,
        dispatchMode: "queue",
      },
    });
    setPending(false);
    if (result._tag === "Failure") {
      const error = squashAtomCommandFailure(result);
      toastManager.add({
        type: "error",
        title: "Could not start the merge",
        description: error instanceof Error ? error.message : text,
      });
      return;
    }
    toastManager.add({
      type: "success",
      title: `Sent ${text}`,
      description: "The agent runs the merge skill.",
    });
  };
  return { send, pending };
}

/**
 * A split button: the main part merges in safe mode, the chevron picks the mode. `target` is the
 * pull request the skill gets; `scope` lists what it lands, bottom first.
 */
export function PrMergeMenu({
  threadRef,
  target,
  scope,
  label = "Merge",
}: {
  threadRef: ScopedThreadRef;
  target: number;
  scope: ReadonlyArray<number>;
  label?: string;
}) {
  const { send, pending } = useSendMergePrompt(threadRef);
  const anchorRef = useRef<HTMLDivElement>(null);
  const summary = describeMergeScope(scope);
  return (
    <div
      ref={anchorRef}
      role="group"
      aria-label={`${label} #${target}`}
      data-pr-merge-menu={target}
      className="flex shrink-0 items-center rounded-md"
    >
      <SharedTooltipTrigger
        render={
          <ThreadDetailsControl
            type="button"
            variant="ghost"
            size="sm"
            part="meta"
            tone="primary"
            disabled={pending}
            onClick={() => void send("safe", target)}
          />
        }
        label={`${summary}. Safe mode: ${MODES[0]!.detail}`}
      >
        <PullRequestGlyph.merged aria-hidden className="size-3" />
        {label}
      </SharedTooltipTrigger>
      <span aria-hidden="true" className={THREAD_DETAILS_PANEL_SPLIT_SEPARATOR_CLASS} />
      <Menu>
        <MenuTrigger
          disabled={pending}
          render={
            <ThreadDetailsControl
              aria-label={`Choose how to merge #${target}`}
              type="button"
              variant="ghost"
              size="sm"
              part="meta"
              tone="primary"
            />
          }
        >
          <ChevronDownIcon aria-hidden className={THREAD_DETAILS_PANEL_CHEVRON_CLASS} />
        </MenuTrigger>
        <MenuPopup align="end" anchor={anchorRef}>
          <MenuGroup>
            <MenuGroupLabel>{summary}</MenuGroupLabel>
            {MODES.map(({ mode, label: modeLabel, detail }) => (
              <MenuItem key={mode} onClick={() => void send(mode, target)}>
                <MenuItemLabel>
                  <span className="flex flex-col">
                    <span>{modeLabel}</span>
                    <span className="text-xs text-muted-foreground">{detail}</span>
                  </span>
                </MenuItemLabel>
              </MenuItem>
            ))}
          </MenuGroup>
        </MenuPopup>
      </Menu>
    </div>
  );
}
