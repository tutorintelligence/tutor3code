interface CapabilitiesConfig {
  readonly environment: { readonly capabilities: { readonly agentFeedback?: boolean } };
}

/**
 * Whether a server is known to be older than v0.1.12. The v0.1.12 workspace folder and layout
 * RPCs, the workflows setting and the model of a queued-run edit shipped without a flag of their
 * own. v0.1.12 also started to send `agentFeedback` on every server, so its absence marks an old
 * server. An unknown config (never connected) is not old: stock behavior applies.
 */
export const isPreV012Server = (config: CapabilitiesConfig | null | undefined): boolean =>
  config != null && config.environment.capabilities.agentFeedback !== true;

/**
 * One scope per project for a server without `additionalScopes` (before v0.1.12), which keeps
 * only the first scope of a binding. A new pick replaces the bound scope.
 */
export function singleScopePick(
  bound: ReadonlyArray<string>,
  next: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const added = next.filter((key) => !bound.includes(key));
  return added.length > 0 ? added.slice(-1) : next.slice(0, 1);
}
