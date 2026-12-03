import {
  PROVIDER_DISPLAY_NAMES,
  type ServerProvider,
  type ServerProviderUsageWindow,
} from "@t3tools/contracts";
import {
  collectLimitAccounts,
  elapsedShare,
  type LimitAccount,
  type LimitPresentations,
} from "@t3tools/shared/usageLimits";
import { formatResetsIn } from "@t3tools/shared/usageLimitsCopy";

/** Maximum account slots rendered directly in the compact sidebar header meter. */
export const SIDEBAR_USAGE_MAX_SLOTS = 6;

export type SidebarUsagePace = "ok" | "over" | "neutral";

export interface SidebarUsageWindow {
  readonly id: string;
  readonly kind: ServerProviderUsageWindow["kind"];
  readonly label: string;
  /** Used share of the window, 0 to 100. Resets to 0 once `resetsAt` has passed. */
  readonly usedPercent: number;
  /** Elapsed share of the window, 0 to 100, or null when untimed or already reset. */
  readonly elapsedPercent: number | null;
  readonly pace: SidebarUsagePace;
  /** Human countdown such as "resets in 1d 17h", or null when unavailable or already reset. */
  readonly resetsIn: string | null;
}

export interface SidebarUsageAccount {
  readonly key: string;
  readonly driver: ServerProvider["driver"];
  readonly providerLabel: string;
  readonly accountLabel: string | null;
  readonly displayName: string;
  readonly plan: string | undefined;
  readonly accentColor: string | undefined;
  readonly checkedAtMs: number;
  readonly primaryWindow: SidebarUsageWindow;
  readonly windows: ReadonlyArray<SidebarUsageWindow>;
}

export interface SidebarUsageSummary {
  readonly accounts: ReadonlyArray<SidebarUsageAccount>;
  readonly headerAccounts: ReadonlyArray<SidebarUsageAccount>;
  readonly overflowCount: number;
  readonly latestCheckedAtMs: number | null;
}

const DRIVER_ORDER: Readonly<Record<string, number>> = {
  claudeAgent: 0,
  codex: 1,
  antigravity: 2,
  cursor: 3,
};

const WINDOW_KIND_ORDER: Readonly<Record<ServerProviderUsageWindow["kind"], number>> = {
  session: 0,
  weekly: 1,
  monthly: 2,
  other: 3,
};

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function isWindowReset(window: ServerProviderUsageWindow, now: number): boolean {
  if (window.resetsAt === undefined) return false;
  const resetsAt = Date.parse(window.resetsAt);
  return Number.isFinite(resetsAt) && resetsAt <= now;
}

function antigravityFamilyOf(id: string): string {
  return id.replace(/-(5h|weekly|quota)$/, "");
}

function selectQuotaWindows(
  driver: ServerProvider["driver"],
  windows: ReadonlyArray<ServerProviderUsageWindow>,
): ReadonlyArray<ServerProviderUsageWindow> {
  if (windows.length === 0) return [];
  if (driver === "claudeAgent") {
    const plan = windows.filter(
      (window) =>
        window.id === "five_hour" ||
        window.id === "seven_day" ||
        window.id.startsWith("seven_day_"),
    );
    const chosen = plan.length > 0 ? plan : windows;
    return [...chosen].sort(
      (left, right) =>
        (WINDOW_KIND_ORDER[left.kind] ?? 3) - (WINDOW_KIND_ORDER[right.kind] ?? 3) ||
        Number(left.id.startsWith("seven_day_")) - Number(right.id.startsWith("seven_day_")) ||
        left.id.localeCompare(right.id),
    );
  }
  if (driver === "codex") {
    const hasPlan = windows.some((window) => window.id === "primary" || window.id === "secondary");
    const filtered = hasPlan ? windows.filter((window) => window.id !== "individual") : windows;
    return [...filtered].sort(
      (left, right) => (WINDOW_KIND_ORDER[left.kind] ?? 3) - (WINDOW_KIND_ORDER[right.kind] ?? 3),
    );
  }
  if (driver === "cursor") {
    const hasSplit =
      windows.some((window) => window.id === "autoPercentUsed") &&
      windows.some((window) => window.id === "apiPercentUsed");
    return hasSplit ? windows.filter((window) => window.id !== "totalPercentUsed") : windows;
  }
  if (driver === "antigravity") {
    return [...windows].sort(
      (left, right) =>
        Number(!left.id.startsWith("gemini-")) - Number(!right.id.startsWith("gemini-")) ||
        antigravityFamilyOf(left.id).localeCompare(antigravityFamilyOf(right.id)) ||
        (WINDOW_KIND_ORDER[left.kind] ?? 3) - (WINDOW_KIND_ORDER[right.kind] ?? 3),
    );
  }
  return [...windows].sort(
    (left, right) => (WINDOW_KIND_ORDER[left.kind] ?? 3) - (WINDOW_KIND_ORDER[right.kind] ?? 3),
  );
}

function normalizeWindowLabel(
  driver: ServerProvider["driver"],
  window: ServerProviderUsageWindow,
): string {
  if (driver === "claudeAgent") {
    if (window.id === "five_hour") return "Session";
    if (window.id === "seven_day") return "Weekly";
  }
  const trimmed = window.label.trim();
  if (trimmed.length > 0) return trimmed;
  if (window.kind === "session") return "Session";
  if (window.kind === "weekly") return "Weekly";
  if (window.kind === "monthly") return "Monthly";
  return window.id;
}

function toSidebarWindow(
  driver: ServerProvider["driver"],
  window: ServerProviderUsageWindow,
  now: number,
): SidebarUsageWindow {
  const reset = isWindowReset(window, now);
  const usedPercent = reset ? 0 : clampPercent(window.usedPercent);
  const elapsed = reset ? null : elapsedShare(window, now);
  const elapsedPercent = elapsed === null ? null : clampPercent(elapsed * 100);
  const pace: SidebarUsagePace =
    elapsedPercent === null ? "neutral" : usedPercent > elapsedPercent ? "over" : "ok";
  return {
    id: window.id,
    kind: window.kind,
    label: normalizeWindowLabel(driver, window),
    usedPercent,
    elapsedPercent,
    pace,
    resetsIn: reset ? null : formatResetsIn(window, now),
  };
}

/**
 * Pick the single most informative window to represent one account in the compact header bar.
 * Over-pace windows take priority (largest excess over elapsed time); otherwise pick the window
 * with the highest used percent, breaking ties in favor of weekly over session.
 */
export function pickPrimaryWindow(windows: ReadonlyArray<SidebarUsageWindow>): SidebarUsageWindow {
  let best = windows[0]!;
  for (let index = 1; index < windows.length; index += 1) {
    const candidate = windows[index]!;
    if (compareWindowUrgency(candidate, best) > 0) {
      best = candidate;
    }
  }
  return best;
}

function compareWindowUrgency(left: SidebarUsageWindow, right: SidebarUsageWindow): number {
  const leftOver = left.pace === "over";
  const rightOver = right.pace === "over";
  if (leftOver !== rightOver) return leftOver ? 1 : -1;
  if (leftOver && rightOver) {
    const leftExcess = left.usedPercent - (left.elapsedPercent ?? 0);
    const rightExcess = right.usedPercent - (right.elapsedPercent ?? 0);
    if (leftExcess !== rightExcess) return leftExcess - rightExcess;
  }
  if (left.usedPercent !== right.usedPercent) return left.usedPercent - right.usedPercent;
  const leftWeekly = left.kind === "weekly" ? 1 : 0;
  const rightWeekly = right.kind === "weekly" ? 1 : 0;
  return leftWeekly - rightWeekly;
}

function resolveAccountSubtitle(account: LimitAccount, providerLabel: string): string | null {
  const name = account.displayName?.trim();
  if (name && name.toLowerCase() !== providerLabel.toLowerCase()) {
    // Strip redundant leading provider name such as "Claude Team" -> "Team" when clear.
    const prefix = `${providerLabel.toLowerCase()} `;
    if (name.toLowerCase().startsWith(prefix) && name.length > prefix.length) {
      return name.slice(prefix.length).trim();
    }
    return name;
  }
  if (account.email?.trim()) return account.email.trim();
  if (account.plan?.trim()) return account.plan.trim();
  return null;
}

function driverRank(driver: ServerProvider["driver"]): number {
  return DRIVER_ORDER[driver] ?? 10;
}

function sortAccounts(
  accounts: ReadonlyArray<SidebarUsageAccount>,
): ReadonlyArray<SidebarUsageAccount> {
  return [...accounts].sort(
    (left, right) =>
      driverRank(left.driver) - driverRank(right.driver) ||
      left.driver.localeCompare(right.driver) ||
      (left.accountLabel ?? left.providerLabel).localeCompare(
        right.accountLabel ?? right.providerLabel,
      ) ||
      left.key.localeCompare(right.key),
  );
}

/**
 * Project pooled usage-limit accounts from connected environments into the sidebar header meter
 * and its expanded `tip`-style popover. Returns an empty summary when no provider reports limits.
 */
export function buildSidebarUsageSummary(
  presentations: LimitPresentations,
  now: number,
): SidebarUsageSummary {
  const rawAccounts = collectLimitAccounts(presentations);
  const projected: SidebarUsageAccount[] = [];
  let latestCheckedAtMs: number | null = null;

  for (const account of rawAccounts) {
    const selected = selectQuotaWindows(account.driver, account.limits.windows);
    if (selected.length === 0) continue;
    const windows = selected.map((window) => toSidebarWindow(account.driver, window, now));
    const providerLabel = PROVIDER_DISPLAY_NAMES[account.driver] ?? String(account.driver);
    const accountLabel = resolveAccountSubtitle(account, providerLabel);
    const checkedAtMs = Date.parse(account.limits.checkedAt);
    const validCheckedAtMs = Number.isFinite(checkedAtMs) ? checkedAtMs : 0;
    if (
      validCheckedAtMs > 0 &&
      (latestCheckedAtMs === null || validCheckedAtMs > latestCheckedAtMs)
    ) {
      latestCheckedAtMs = validCheckedAtMs;
    }
    projected.push({
      key: account.key,
      driver: account.driver,
      providerLabel,
      accountLabel,
      displayName: account.displayName ?? account.email ?? providerLabel,
      plan: account.plan,
      accentColor: account.accentColor,
      checkedAtMs: validCheckedAtMs,
      primaryWindow: pickPrimaryWindow(windows),
      windows,
    });
  }

  const accounts = sortAccounts(projected);
  if (accounts.length <= SIDEBAR_USAGE_MAX_SLOTS) {
    return {
      accounts,
      headerAccounts: accounts,
      overflowCount: 0,
      latestCheckedAtMs,
    };
  }

  // More than 6 accounts: show the 5 most urgent accounts (preserving their stable display order)
  // and reserve the 6th slot for an overflow "+N" pill.
  const keepCount = SIDEBAR_USAGE_MAX_SLOTS - 1;
  const urgentKeys = new Set(
    [...accounts]
      .sort((left, right) => compareWindowUrgency(right.primaryWindow, left.primaryWindow))
      .slice(0, keepCount)
      .map((account) => account.key),
  );
  return {
    accounts,
    headerAccounts: accounts.filter((account) => urgentKeys.has(account.key)),
    overflowCount: accounts.length - keepCount,
    latestCheckedAtMs,
  };
}

export function formatUpdatedAgo(checkedAtMs: number | null, now: number): string {
  if (checkedAtMs === null || checkedAtMs <= 0) return "Live usage";
  const ageMs = Math.max(0, now - checkedAtMs);
  const mins = Math.floor(ageMs / 60_000);
  if (mins < 1) return "Updated just now";
  if (mins < 60) return `Updated ${mins}m ago`;
  const hours = Math.floor(mins / 60);
  return `Updated ${hours}h ago`;
}
