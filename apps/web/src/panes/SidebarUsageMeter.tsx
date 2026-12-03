import { useAtomValue } from "@effect/atom-react";
import { normalizeProviderAccentColor } from "@t3tools/client-runtime/state/provider-instance-display";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRightIcon, RotateCwIcon } from "lucide-react";
import { memo, useEffect, useState } from "react";

import { ProviderInstanceIcon, providerTextColor } from "../components/chat/ProviderInstanceIcon";
import { ClaudeAI, type Icon, OpenAI } from "../components/Icons";
import { Button } from "../components/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../components/ui/popover";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { useSidebar } from "../components/ui/sidebar";
import { cn } from "../lib/utils";
import { environmentPresentations } from "../state/presentation";
import { useReadoutSettingsStore } from "./readoutSettings";
import {
  buildSidebarUsageSummary,
  formatUpdatedAgo,
  type SidebarUsageAccount,
  type SidebarUsagePace,
  type SidebarUsageSummary,
  type SidebarUsageWindow,
} from "./sidebarUsage";

const CLOCK_TICK_MS = 60_000;

/** Marks drawn in one color, which can take an account's color in place of the brand's. */
const SINGLE_COLOR_MARKS: Readonly<Record<string, Icon>> = {
  claudeAgent: ClaudeAI,
  codex: OpenAI,
};

function accountName(account: SidebarUsageAccount): string {
  return account.accountLabel
    ? `${account.providerLabel} ${account.accountLabel}`
    : account.providerLabel;
}

/** What a bar shows, in words: "64% used · 83% elapsed · resets in 1d 4h". */
function windowReading(window: SidebarUsageWindow): string {
  return [
    `${window.usedPercent}% used`,
    window.elapsedPercent === null ? null : `${window.elapsedPercent}% elapsed`,
    window.resetsInPhrase,
  ]
    .filter((part) => part !== null)
    .join(" · ");
}

/**
 * An account's provider mark in the account's own color, so that several accounts of one provider
 * tell apart at a glance: the shape says which provider, the color says which account. The header
 * and the popover draw the same mark, which makes the popover the header's legend.
 */
function AccountMark({
  account,
  onBackdrop = false,
  className,
}: {
  readonly account: SidebarUsageAccount;
  readonly onBackdrop?: boolean;
  readonly className?: string;
}) {
  const accent = normalizeProviderAccentColor(account.accentColor);
  const Mark = SINGLE_COLOR_MARKS[account.driver];
  if (Mark) {
    // Over a stage backdrop only white is sure to read, so there the order tells accounts apart.
    const color = onBackdrop
      ? { className: "text-white" }
      : accent
        ? { style: { color: accent } }
        : providerTextColor(account.driver);
    return (
      <span
        aria-hidden="true"
        className={cn("inline-flex shrink-0", color.className, className)}
        style={color.style}
      >
        <Mark className="size-full fill-current" />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={cn("relative inline-flex shrink-0", className)}>
      <ProviderInstanceIcon
        driverKind={account.driver}
        displayName={accountName(account)}
        showBadge={false}
        className="size-full"
        iconClassName="size-full"
      />
      {accent ? (
        <span
          className="absolute -right-px -bottom-px size-[38%] rounded-full"
          style={{ backgroundColor: accent }}
        />
      ) : null}
    </span>
  );
}

function paceFillClass(pace: SidebarUsagePace): string {
  if (pace === "over") return "bg-destructive";
  if (pace === "ok") return "bg-success";
  return "bg-primary";
}

/**
 * A quota bar: the fill is the share used, the tick is the share of the window's time that has
 * passed. A fill short of the tick is within pace (green); a fill past it is over pace (red).
 */
function PaceBar({
  window,
  size,
  onBackdrop = false,
}: {
  readonly window: SidebarUsageWindow;
  /** Track height: 6px for a popover row, 4px for a scoped row or a header row, 3px when tight. */
  readonly size: "row" | "slim" | "hairline";
  readonly onBackdrop?: boolean;
}) {
  return (
    <div
      className={cn(
        "relative min-w-0 rounded-full",
        size === "row" ? "h-1.5" : size === "slim" ? "h-1" : "h-0.75",
        onBackdrop ? "bg-white/25" : "bg-foreground/10 dark:bg-foreground/14",
      )}
    >
      {window.usedPercent > 0 ? (
        <div
          className={cn(
            "absolute inset-y-0 left-0 rounded-full",
            // Never narrower than the track is tall, so 1% is a dot and not a sliver.
            size === "row" ? "min-w-1.5" : size === "slim" ? "min-w-1" : "min-w-0.75",
            paceFillClass(window.pace),
          )}
          style={{ width: `${window.usedPercent}%` }}
        />
      ) : null}
      {window.elapsedPercent !== null ? (
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute -translate-x-1/2",
            size === "row"
              ? "-inset-y-0.5 w-0.5 rounded-xs ring-1 ring-popover"
              : "-inset-y-px w-px",
            onBackdrop ? "bg-white" : "bg-foreground",
          )}
          // Held inside the track, so the tick of a window that just began or is about to end still shows.
          style={{ left: `clamp(1px, ${window.elapsedPercent}%, calc(100% - 1px))` }}
        />
      ) : null}
    </div>
  );
}

function HeaderSlot({
  account,
  rows,
  showPercent,
  onBackdrop,
  tooltipOffset,
  tooltipDisabled,
}: {
  readonly account: SidebarUsageAccount;
  readonly rows: number;
  readonly showPercent: boolean;
  readonly onBackdrop: boolean;
  /** Distance from this slot to below the whole meter, so the tooltip covers no other slot. */
  readonly tooltipOffset: number;
  readonly tooltipDisabled: boolean;
}) {
  const window = account.primaryWindow;
  const reading = `${window.label} ${windowReading(window)}`;
  return (
    <SharedTooltipTrigger
      side="bottom"
      sideOffset={tooltipOffset}
      disabled={tooltipDisabled}
      label={
        <span className="flex flex-col gap-0.5 whitespace-nowrap">
          <span className="font-medium">{accountName(account)}</span>
          <span className="text-muted-foreground">{reading}</span>
        </span>
      }
      render={
        <div
          data-sidebar-usage-slot={account.key}
          data-pace={window.pace}
          role="img"
          aria-label={`${accountName(account)}: ${reading}`}
          className="flex min-w-0 items-center gap-1"
        />
      }
    >
      <AccountMark
        account={account}
        onBackdrop={onBackdrop}
        className={rows === 1 ? "size-3" : rows === 2 ? "size-2.5" : "size-2"}
      />
      <div className="min-w-0 flex-1">
        <PaceBar window={window} size={rows === 3 ? "hairline" : "slim"} onBackdrop={onBackdrop} />
      </div>
      {showPercent ? (
        <span
          className={cn(
            // Wide enough for "100%", so the bars of two rows end on one line.
            "w-6.5 shrink-0 text-right text-3xs leading-none tabular-nums",
            window.pace === "over"
              ? "font-medium text-destructive"
              : onBackdrop
                ? "text-white/80"
                : "text-muted-foreground",
          )}
        >
          {window.usedPercent}%
        </span>
      ) : null}
    </SharedTooltipTrigger>
  );
}

function PopoverWindowRow({
  window,
  parent,
}: {
  readonly window: SidebarUsageWindow;
  readonly parent: SidebarUsageWindow | undefined;
}) {
  const scoped = parent !== undefined;
  // A scoped window almost always resets with the window it narrows; say it once.
  const resetsIn = scoped && window.resetsIn === parent.resetsIn ? null : window.resetsIn;
  return (
    <SharedTooltipTrigger
      side="top"
      label={windowReading(window)}
      render={
        <div
          data-sidebar-usage-window={window.id}
          className={cn(
            "col-span-4 col-start-2 grid grid-cols-subgrid items-center tabular-nums",
            scoped ? "h-4" : "h-5",
          )}
        />
      }
    >
      <span
        className={cn(
          "max-w-28 truncate text-2xs leading-none",
          scoped ? "text-muted-foreground" : "font-medium text-foreground",
        )}
      >
        {window.label}
      </span>
      <PaceBar window={window} size={scoped ? "slim" : "row"} />
      <span
        className={cn(
          "text-right text-2xs leading-none",
          window.pace === "over"
            ? "font-semibold text-destructive"
            : scoped
              ? "text-muted-foreground"
              : "font-semibold text-foreground",
        )}
      >
        {window.usedPercent}%
      </span>
      {resetsIn ? (
        <span className="flex items-center justify-end gap-0.75 text-3xs leading-none text-muted-foreground">
          <RotateCwIcon aria-hidden="true" className="size-2.25 opacity-70" strokeWidth={2.5} />
          {resetsIn}
        </span>
      ) : (
        <span />
      )}
    </SharedTooltipTrigger>
  );
}

function PopoverAccount({ account }: { readonly account: SidebarUsageAccount }) {
  return (
    <section
      data-sidebar-usage-account={account.key}
      aria-label={accountName(account)}
      className="col-span-full grid grid-cols-subgrid gap-y-0.5 border-border/60 py-2.5 not-first:border-t first:pt-1"
    >
      <AccountMark account={account} className="mt-px size-3.5" />
      <div className="col-span-4 flex min-w-0 flex-col pb-1">
        <div className="truncate text-xs leading-4">
          <span className="font-semibold text-foreground">{account.providerLabel}</span>
          {account.accountLabel ? (
            <span className="text-muted-foreground"> {account.accountLabel}</span>
          ) : null}
        </div>
        {account.detail ? (
          <div className="truncate text-3xs leading-3.5 text-muted-foreground/80">
            {account.detail}
          </div>
        ) : null}
      </div>
      {account.windows.map((window) => (
        <PopoverWindowRow
          key={window.id}
          window={window}
          parent={account.windows.find((candidate) => candidate.id === window.parentId)}
        />
      ))}
    </section>
  );
}

/**
 * The sidebar header's usage meter and its popover, drawn from a summary. One to three accounts
 * stack in a column (with their percentages while there is room for legible ones); four to six
 * take two columns of bars. Every bar of the popover shares one column, so accounts compare at a
 * glance.
 */
function SidebarUsageMeterView({
  summary,
  now,
  onBackdrop,
  open,
  onOpenChange,
  onOpenFullUsage,
}: {
  readonly summary: SidebarUsageSummary;
  readonly now: number;
  readonly onBackdrop: boolean;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onOpenFullUsage: () => void;
}) {
  const slotCount = summary.headerAccounts.length + (summary.overflowCount > 0 ? 1 : 0);
  const columns = slotCount > 3 ? 2 : 1;
  const rows = Math.ceil(slotCount / columns);
  // Row pitch in px: one roomy row, two rows that fit 10px numerals, or three tight ones.
  const rowPitch = rows === 1 ? 16 : rows === 2 ? 13 : 9;
  return (
    <div
      data-sidebar-usage="true"
      // The 4px pulled into the header's padding ends the hover surface on the sidebar's content
      // column and the bars on the right edge of the icons in the row below.
      className="relative z-10 -mr-1 flex min-w-0 flex-1 items-center justify-end [-webkit-app-region:no-drag]"
    >
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger
          render={
            <button
              type="button"
              aria-label={`AI usage (${summary.accounts.length} ${summary.accounts.length === 1 ? "account" : "accounts"})`}
              data-sidebar-usage-trigger="true"
              style={{ gridAutoRows: rowPitch }}
              className={cn(
                "grid h-7 w-full cursor-pointer content-center gap-x-2.5 rounded-md px-1.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                columns === 2 ? "max-w-38 grid-cols-2" : "max-w-30 grid-cols-1",
                onBackdrop
                  ? "hover:bg-white/10 data-popup-open:bg-white/10"
                  : "hover:bg-accent data-popup-open:bg-accent",
              )}
            />
          }
        >
          {summary.headerAccounts.map((account, index) => (
            <HeaderSlot
              key={account.key}
              account={account}
              rows={rows}
              showPercent={columns === 1 && rows < 3}
              onBackdrop={onBackdrop}
              tooltipOffset={(rows - 1 - Math.floor(index / columns)) * rowPitch + 8}
              tooltipDisabled={open}
            />
          ))}
          {summary.overflowCount > 0 ? (
            <div
              data-sidebar-usage-overflow={summary.overflowCount}
              className={cn(
                "flex items-center text-4xs leading-none font-medium tabular-nums",
                onBackdrop ? "text-white/80" : "text-muted-foreground",
              )}
            >
              +{summary.overflowCount} more
            </div>
          ) : null}
        </PopoverTrigger>

        <PopoverPopup
          width="md"
          side="bottom"
          align="start"
          sideOffset={6}
          padding="compact"
          data-sidebar-usage-popover="true"
        >
          <div className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] gap-x-2">
            {summary.accounts.map((account) => (
              <PopoverAccount key={account.key} account={account} />
            ))}
          </div>
          <div className="flex items-center justify-between border-t border-border/60 pt-1.5 text-2xs text-muted-foreground">
            <span>{formatUpdatedAgo(summary.latestCheckedAtMs, now)}</span>
            <Button variant="ghost" size="xs" className="-mr-1.5" onClick={onOpenFullUsage}>
              Full usage
              <ArrowRightIcon />
            </Button>
          </div>
        </PopoverPopup>
      </Popover>
    </div>
  );
}

/**
 * Live AI usage pace meter in the sidebar header next to the Tutor³ brand mark, with a `tip`-style
 * breakdown popover on click. Hides when no connected environment reports usage limits.
 */
export const SidebarUsageHeader = memo(function SidebarUsageHeader({
  onBackdrop,
}: {
  readonly onBackdrop: boolean;
}) {
  const enabled = useReadoutSettingsStore((settings) => settings.showSidebarUsage);
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebar();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- advances relative reset countdowns and elapsed pace ticks once per minute while visible
  useEffect(() => {
    if (!enabled) return;
    const tick = () => {
      if (!document.hidden) setNow(Date.now());
    };
    const timer = window.setInterval(tick, CLOCK_TICK_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [enabled]);

  if (!enabled) return null;

  const summary = buildSidebarUsageSummary(presentations, now);
  if (summary.accounts.length === 0) return null;

  return (
    <SidebarUsageMeterView
      summary={summary}
      now={now}
      onBackdrop={onBackdrop}
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) setNow(Date.now());
        setOpen(nextOpen);
      }}
      onOpenFullUsage={() => {
        setOpen(false);
        if (isMobile) setOpenMobile(false);
        void navigate({ to: "/usage" });
      }}
    />
  );
});
