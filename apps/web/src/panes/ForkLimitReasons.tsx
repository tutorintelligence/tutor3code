import type { LimitPresentations } from "@t3tools/shared/usageLimits";

import { ProviderInstanceIcon } from "../components/chat/ProviderInstanceIcon";
import { providerClients } from "../components/settings/providerDriverMeta";
import { hiddenLimitReasons } from "./forkLimitReasons.logic";
import { useReadoutSettingsStore } from "./readoutSettings";

/**
 * On the Usage Limits tab: why a Claude or Antigravity account shows no limits. Stock leaves out
 * an account with no reading, or with an "unsupported" one, and says nothing.
 */
export function ForkLimitReasons({
  presentations,
}: {
  readonly presentations: LimitPresentations;
}) {
  const enabled = useReadoutSettingsStore((settings) => settings.showAccountQuota);
  if (!enabled) return null;
  const reasons = hiddenLimitReasons(presentations);
  const drivers = [...new Set(reasons.map((reason) => reason.driver))];
  return drivers.map((driver) => {
    const label = providerClients.get(driver)?.label ?? String(driver);
    return (
      <section key={driver} data-fork-limit-reasons={driver} className="flex flex-col gap-3">
        <h2 className="flex items-center gap-2 text-sm font-medium text-foreground">
          <ProviderInstanceIcon
            driverKind={driver}
            displayName={label}
            indicatorBackground="var(--background)"
            className="size-5"
            iconClassName="size-4 text-foreground/80"
          />
          {label}
        </h2>
        {reasons
          .filter((reason) => reason.driver === driver)
          .map((reason) => (
            <p key={reason.key} className="text-xs break-words text-muted-foreground">
              {reason.label}: {reason.reason}
            </p>
          ))}
      </section>
    );
  });
}
