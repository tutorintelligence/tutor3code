import {
  PROVIDER_DISPLAY_NAMES,
  type ServerProvider,
  type ServerProviderUsageWindow,
} from "@t3tools/contracts";
import {
  collectLimitAccounts,
  elapsedShare,
  resetCountdown,
  type LimitAccount,
  type LimitPresentations,
} from "@t3tools/shared/usageLimits";
import { formatDuration, formatResetsIn } from "@t3tools/shared/usageLimitsCopy";

/** Maximum account slots rendered directly in the compact sidebar header meter. */
export const SIDEBAR_USAGE_MAX_SLOTS = 6;

export type SidebarUsagePace = "ok" | "over" | "neutral";

export interface SidebarUsageWindow {
  readonly id: string;
  readonly kind: ServerProviderUsageWindow["kind"];
  /** "Weekly", or only the scope ("Fable") when `parentId` names the window it narrows. */
  readonly label: string;
  /** The window this one is a narrower share of ("Weekly · Fable" under "Weekly"), or null. */
  readonly parentId: string | null;
  /** Used share of the window, 0 to 100. Resets to 0 once `resetsAt` has passed. */
  readonly usedPercent: number;
  /** Elapsed share of the window, 0 to 100, or null when untimed or already reset. */
  readonly elapsedPercent: number | null;
  readonly pace: SidebarUsagePace;
  /** Time left until the reset, "1d 17h", or null when unavailable or already reset. */
  readonly resetsIn: string | null;
  /** The countdown as a phrase, "resets in 1d 17h", for tooltips and screen readers. */
  readonly resetsInPhrase: string | null;
}

export interface SidebarUsageAccount {
  readonly key: string;
  readonly driver: ServerProvider["driver"];
  /** The provider's own name: "Claude". */
  readonly providerLabel: string;
  /** What tells this account from the provider's others: "Max 20x", "Team", or null. */
  readonly accountLabel: string | null;
  /** Who it belongs to: "alex@example.com · Acme Corp", or null. */
  readonly detail: string | null;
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
    parentId: null,
    usedPercent,
    elapsedPercent,
    pace,
    resetsIn: reset ? null : formatTimeLeft(window, now),
    resetsInPhrase: reset ? null : formatResetsIn(window, now),
  };
}

function formatTimeLeft(window: ServerProviderUsageWindow, now: number): string | null {
  const countdown = resetCountdown(window, now);
  if (countdown === null) return null;
  return countdown.kind === "in" ? formatDuration(countdown.ms) : "now";
}

const SCOPE_SEPARATOR = " · ";

/**
 * Nests a window under the one before it whose label it extends: "Weekly · Fable" after "Weekly"
 * becomes "Fable" with that window as its parent, so the popover can show it as a share of it.
 */
function nestScopedWindows(
  windows: ReadonlyArray<SidebarUsageWindow>,
): ReadonlyArray<SidebarUsageWindow> {
  let parent: SidebarUsageWindow | null = null;
  return windows.map((window) => {
    const prefix = parent ? `${parent.label}${SCOPE_SEPARATOR}` : null;
    if (
      parent &&
      prefix &&
      window.label.startsWith(prefix) &&
      window.label.length > prefix.length
    ) {
      return { ...window, label: window.label.slice(prefix.length), parentId: parent.id };
    }
    parent = window;
    return window;
  });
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

function stripLeadingWord(text: string, word: string): string {
  return text.toLowerCase().startsWith(`${word.toLowerCase()} `)
    ? text.slice(word.length + 1).trim()
    : text;
}

/** "Claude Ultra Subscription" -> "Ultra", "ChatGPT Pro 500 Subscription" -> "Pro 500". */
function shortPlanName(plan: string | undefined, providerLabel: string): string | null {
  const trimmed = plan?.trim().replace(/\s+(?:subscription|plan)$/iu, "") ?? "";
  const short = ["ChatGPT", providerLabel].reduce(stripLeadingWord, trimmed);
  return short.length > 0 && short.toLowerCase() !== providerLabel.toLowerCase() ? short : null;
}

export interface SidebarUsageAccountLabels {
  readonly accountLabel: string | null;
  readonly detail: string | null;
}

/**
 * Splits what the server knows about an account into a short label and a line of detail.
 * An instance name such as "Claude Team (alex@example.com, Acme Corp)" gives "Team" and
 * "alex@example.com · Acme Corp"; a name that says nothing beyond its provider falls back to
 * the plan ("Pro 500"). Nothing is repeated between the provider name, the label and the detail.
 */
export function resolveAccountLabels(
  account: Pick<LimitAccount, "displayName" | "email" | "plan">,
  providerLabel: string,
): SidebarUsageAccountLabels {
  const displayName = account.displayName?.trim() ?? "";
  const parenthetical = /^(.*?)\s*\(([^()]*)\)$/u.exec(displayName);
  const name = stripLeadingWord((parenthetical?.[1] ?? displayName).trim(), providerLabel);
  const nameIsProvider = name.toLowerCase() === providerLabel.toLowerCase();
  // A name that is only an address identifies the owner, not the kind of account.
  const nameIsDetail = name.includes("@");
  const details: string[] = [];
  const seen = new Set<string>();
  for (const part of [
    account.email,
    nameIsDetail ? name : undefined,
    ...(parenthetical?.[2]?.split(",") ?? []),
  ]) {
    const trimmed = part?.trim();
    if (!trimmed || seen.has(trimmed.toLowerCase())) continue;
    seen.add(trimmed.toLowerCase());
    details.push(trimmed);
  }
  const ownLabel = name.length > 0 && !nameIsProvider && !nameIsDetail ? name : null;
  return {
    accountLabel: ownLabel ?? shortPlanName(account.plan, providerLabel),
    detail: details.length > 0 ? details.join(SCOPE_SEPARATOR) : null,
  };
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
    const windows = nestScopedWindows(
      selected.map((window) => toSidebarWindow(account.driver, window, now)),
    );
    const providerLabel = PROVIDER_DISPLAY_NAMES[account.driver] ?? String(account.driver);
    const { accountLabel, detail } = resolveAccountLabels(account, providerLabel);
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
      detail,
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
