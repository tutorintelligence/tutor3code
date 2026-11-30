import type { ServerProvider } from "@t3tools/contracts";
import {
  collectLimitAccounts,
  providersWithLimits,
  type LimitPresentations,
} from "@t3tools/shared/usageLimits";
import { limitsNotice } from "@t3tools/shared/usageLimitsCopy";

import { noReadingReason, QUOTA_DISPLAY_DRIVERS } from "./accountQuota";

export interface HiddenLimitReason {
  readonly key: string;
  readonly driver: ServerProvider["driver"];
  /** "<environment> · <account>" with two or more environments, else the account. */
  readonly label: string;
  readonly reason: string;
}

/** Stock leaves out these accounts with no notice. A failed read gets a stock notice already. */
function stockHides(provider: ServerProvider): boolean {
  return (
    providersWithLimits([provider]).length === 0 ||
    provider.usageLimits?.unavailable?.reason === "unsupported"
  );
}

/**
 * The accounts of a quota driver that the stock Limits tab hides, with the reason, for each
 * driver that has no account on the tab. Once one account of a driver shows, its group explains
 * itself.
 */
export function hiddenLimitReasons(
  presentations: LimitPresentations,
): ReadonlyArray<HiddenLimitReason> {
  const shown = new Set(collectLimitAccounts(presentations).map((account) => account.driver));
  const reasons: HiddenLimitReason[] = [];
  for (const [environmentId, presentation] of presentations) {
    for (const provider of presentation.serverConfig?.providers ?? []) {
      if (
        !provider.enabled ||
        !QUOTA_DISPLAY_DRIVERS.includes(provider.driver) ||
        shown.has(provider.driver) ||
        !stockHides(provider)
      ) {
        continue;
      }
      const limits = providersWithLimits([provider]).length > 0 ? provider.usageLimits : undefined;
      const name = provider.displayName?.trim() || String(provider.driver);
      reasons.push({
        key: `${environmentId}:${provider.instanceId}`,
        driver: provider.driver,
        label: presentations.size > 1 ? `${presentation.entry.target.label} · ${name}` : name,
        reason: (limits && limitsNotice(limits)) ?? noReadingReason(provider),
      });
    }
  }
  return reasons;
}
