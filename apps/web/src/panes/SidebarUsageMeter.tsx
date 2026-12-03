import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { memo, useEffect, useState } from "react";

import { ProviderInstanceIcon } from "../components/chat/ProviderInstanceIcon";
import { Popover, PopoverPopup, PopoverTrigger } from "../components/ui/popover";
import { useSidebar } from "../components/ui/sidebar";
import { cn } from "../lib/utils";
import { environmentPresentations } from "../state/presentation";
import { useReadoutSettingsStore } from "./readoutSettings";
import {
  buildSidebarUsageSummary,
  formatUpdatedAgo,
  type SidebarUsageAccount,
  type SidebarUsagePace,
  type SidebarUsageWindow,
} from "./sidebarUsage";

const CLOCK_TICK_MS = 60_000;

function paceFillClass(pace: SidebarUsagePace): string {
  if (pace === "over") return "bg-destructive";
  if (pace === "ok") return "bg-success";
  return "bg-primary";
}

function accountSummaryLabel(account: SidebarUsageAccount): string {
  const name = account.accountLabel
    ? `${account.providerLabel} · ${account.accountLabel}`
    : account.providerLabel;
  const w = account.primaryWindow;
  const elapsed = w.elapsedPercent === null ? "" : ` (${w.elapsedPercent}% elapsed)`;
  const resets = w.resetsIn ? `, ${w.resetsIn}` : "";
  return `${name}: ${w.label} ${w.usedPercent}% used${elapsed}${resets}`;
}

function HeaderAccountSlot({
  account,
  compact,
  onBackdrop,
}: {
  readonly account: SidebarUsageAccount;
  readonly compact: boolean;
  readonly onBackdrop: boolean;
}) {
  const window = account.primaryWindow;
  return (
    <div
      data-sidebar-usage-slot={account.key}
      data-pace={window.pace}
      aria-label={accountSummaryLabel(account)}
      className="flex min-w-0 items-center gap-1"
    >
      <ProviderInstanceIcon
        driverKind={account.driver}
        displayName={account.displayName}
        accentColor={account.accentColor}
        showBadge={false}
        className={cn("shrink-0", compact ? "size-2.5" : "size-3")}
        iconClassName={compact ? "size-2.5" : "size-3"}
      />
      <div
        className={cn(
          "relative min-w-0 flex-1 overflow-visible rounded-full",
          compact ? "h-0.75" : "h-1",
          onBackdrop ? "bg-white/20" : "bg-foreground/15",
        )}
      >
        <div
          className={cn("h-full rounded-full", paceFillClass(window.pace))}
          style={{ width: `${window.usedPercent}%` }}
        />
        {window.elapsedPercent !== null ? (
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute -top-0.5 -bottom-0.5 w-0.5 -translate-x-1/2 rounded-full",
              onBackdrop ? "bg-white/95" : "bg-foreground/90",
            )}
            style={{ left: `${window.elapsedPercent}%` }}
          />
        ) : null}
      </div>
      <span
        className={cn(
          "hidden w-6 shrink-0 text-right leading-none tabular-nums @[132px]/usage:inline",
          compact ? "text-4xs" : "text-3xs",
          window.pace === "over"
            ? "font-medium text-destructive"
            : onBackdrop
              ? "text-white/80"
              : "text-muted-foreground",
        )}
      >
        {window.usedPercent}%
      </span>
    </div>
  );
}

function PopoverQuotaBar({ window }: { readonly window: SidebarUsageWindow }) {
  return (
    <div className="flex flex-col gap-1" data-sidebar-usage-window={window.id}>
      <div className="flex items-baseline justify-between gap-2 text-2xs tabular-nums">
        <div className="flex min-w-0 items-baseline gap-1.5">
          <span className="truncate font-medium text-foreground">{window.label}</span>
          {window.resetsIn ? (
            <span className="shrink-0 text-3xs text-muted-foreground">{window.resetsIn}</span>
          ) : null}
        </div>
        <span
          className={cn(
            "shrink-0 font-semibold",
            window.pace === "over" ? "text-destructive" : "text-foreground",
          )}
        >
          {window.usedPercent}%
        </span>
      </div>
      <div className="relative h-1.5 w-full overflow-visible rounded-full bg-foreground/12">
        <div
          className={cn("h-full rounded-full", paceFillClass(window.pace))}
          style={{ width: `${window.usedPercent}%` }}
        />
        {window.elapsedPercent !== null ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-0.5 -bottom-0.5 w-0.5 -translate-x-1/2 rounded-full bg-foreground/90"
            style={{ left: `${window.elapsedPercent}%` }}
          />
        ) : null}
      </div>
    </div>
  );
}

function PopoverAccountSection({ account }: { readonly account: SidebarUsageAccount }) {
  const showPlan =
    Boolean(account.plan) &&
    account.plan?.toLowerCase() !== account.accountLabel?.toLowerCase() &&
    account.plan?.toLowerCase() !== account.providerLabel.toLowerCase();
  return (
    <div
      data-sidebar-usage-account={account.key}
      className="flex flex-col gap-1.5 py-2 first:pt-0.5 last:pb-0.5"
    >
      <div className="flex min-w-0 items-center gap-1.5 text-xs">
        <ProviderInstanceIcon
          driverKind={account.driver}
          displayName={account.displayName}
          accentColor={account.accentColor}
          showBadge={Boolean(account.accentColor)}
          indicatorBackground="var(--popover)"
          className="size-4 shrink-0"
          iconClassName="size-3.5"
        />
        <span className="shrink-0 font-semibold text-foreground">{account.providerLabel}</span>
        {account.accountLabel ? (
          <span className="min-w-0 truncate text-2xs text-muted-foreground">
            · {account.accountLabel}
          </span>
        ) : null}
        {showPlan ? (
          <span className="shrink-0 text-3xs text-muted-foreground/80">({account.plan})</span>
        ) : null}
      </div>
      <div className="flex flex-col gap-1.5">
        {account.windows.map((window) => (
          <PopoverQuotaBar key={window.id} window={window} />
        ))}
      </div>
    </div>
  );
}

/**
 * Compact live AI usage pace meter in the sidebar header next to the Tutor³ brand mark.
 * Supports 1 to 6 simultaneous accounts directly in a responsive grid (plus "+N" overflow for 7+)
 * and opens a `tip`-style breakdown popover on click. Hides automatically when no connected
 * environment reports usage limits.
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

  const slotCount = summary.headerAccounts.length + (summary.overflowCount > 0 ? 1 : 0);
  const compactRows = slotCount >= 5;
  const singleColumn = slotCount === 1;

  const handleOpenFullUsage = () => {
    setOpen(false);
    if (isMobile) setOpenMobile(false);
    void navigate({ to: "/usage" });
  };

  return (
    <div
      data-sidebar-usage="true"
      className="relative z-10 ml-auto flex min-w-0 flex-1 items-center justify-end [-webkit-app-region:no-drag]"
    >
      <Popover
        open={open}
        onOpenChange={(nextOpen) => {
          if (nextOpen) setNow(Date.now());
          setOpen(nextOpen);
        }}
      >
        <PopoverTrigger
          render={
            <button
              type="button"
              aria-label={`AI usage (${summary.accounts.length} ${summary.accounts.length === 1 ? "account" : "accounts"})`}
              data-sidebar-usage-trigger="true"
              className={cn(
                "@container/usage w-full max-w-54 cursor-pointer rounded-md border text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                compactRows ? "px-1.5 py-0.5" : "px-1.5 py-1",
                onBackdrop
                  ? "border-white/15 bg-white/10 hover:bg-white/16"
                  : "border-border/75 bg-secondary/45 hover:border-border hover:bg-secondary/80",
                open && (onBackdrop ? "bg-white/18" : "border-border bg-secondary/85"),
              )}
            />
          }
        >
          <div
            className={cn(
              "grid items-center",
              singleColumn ? "grid-cols-1" : "grid-cols-2",
              compactRows ? "gap-x-1.5 gap-y-0.5" : "gap-x-2 gap-y-0.75",
            )}
          >
            {summary.headerAccounts.map((account) => (
              <HeaderAccountSlot
                key={account.key}
                account={account}
                compact={compactRows}
                onBackdrop={onBackdrop}
              />
            ))}
            {summary.overflowCount > 0 ? (
              <div
                data-sidebar-usage-overflow={summary.overflowCount}
                className={cn(
                  "flex items-center justify-center rounded-sm text-4xs leading-none font-medium tabular-nums",
                  onBackdrop ? "text-white/80" : "text-muted-foreground",
                )}
              >
                +{summary.overflowCount} more
              </div>
            ) : null}
          </div>
        </PopoverTrigger>

        <PopoverPopup
          width="md"
          side="bottom"
          align="start"
          sideOffset={6}
          padding="compact"
          data-sidebar-usage-popover="true"
        >
          <div className="flex max-h-120 flex-col">
            <div className="divide-y divide-border/60 overflow-y-auto pr-0.5">
              {summary.accounts.map((account) => (
                <PopoverAccountSection key={account.key} account={account} />
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-border/60 pt-2 text-2xs text-muted-foreground">
              <span>{formatUpdatedAgo(summary.latestCheckedAtMs, now)}</span>
              <button
                type="button"
                onClick={handleOpenFullUsage}
                className="cursor-pointer rounded-xs font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
              >
                Full usage →
              </button>
            </div>
          </div>
        </PopoverPopup>
      </Popover>
    </div>
  );
});
