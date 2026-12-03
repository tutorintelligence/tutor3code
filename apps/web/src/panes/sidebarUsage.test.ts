import {
  ProviderDriverKind,
  ProviderInstanceId,
  type EnvironmentId,
  type ServerProvider,
  type ServerProviderUsageWindow,
} from "@t3tools/contracts";
import type { LimitPresentations } from "@t3tools/shared/usageLimits";
import { describe, expect, it } from "vite-plus/test";

import { buildSidebarUsageSummary, formatUpdatedAgo, resolveAccountLabels } from "./sidebarUsage";

const NOW = Date.parse("2026-12-03T12:00:00.000Z");
const ENV_A = "env-a" as EnvironmentId;
const ENV_B = "env-b" as EnvironmentId;

function makeProvider(
  overrides: Omit<Partial<ServerProvider>, "instanceId" | "driver"> & {
    readonly instanceId: string;
    readonly driver: string;
  },
): ServerProvider {
  const { instanceId, driver, ...rest } = overrides;
  return {
    enabled: true,
    installed: true,
    version: "1.0.0",
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: new Date(NOW).toISOString(),
    models: [],
    slashCommands: [],
    skills: [],
    ...rest,
    instanceId: ProviderInstanceId.make(instanceId),
    driver: ProviderDriverKind.make(driver),
  };
}

function makePresentations(
  entries: ReadonlyArray<readonly [EnvironmentId, string, ReadonlyArray<ServerProvider>]>,
): LimitPresentations {
  return new Map(
    entries.map(([id, label, providers]) => [
      id,
      {
        entry: { target: { label } },
        serverConfig: { providers },
      },
    ]),
  );
}

function windowAt(
  id: string,
  kind: ServerProviderUsageWindow["kind"],
  label: string,
  usedPercent: number,
  durationMins: number,
  elapsedRatio: number,
): ServerProviderUsageWindow {
  const remainingMs = Math.round(durationMins * 60_000 * (1 - elapsedRatio));
  return {
    id,
    kind,
    label,
    usedPercent,
    windowDurationMins: durationMins,
    resetsAt: new Date(NOW + remainingMs).toISOString(),
  };
}

describe("buildSidebarUsageSummary", () => {
  it("returns empty summary when no provider reports usageLimits", () => {
    const presentations = makePresentations([
      [
        ENV_A,
        "box-a",
        [
          makeProvider({
            instanceId: "claudeAgent" as ServerProvider["instanceId"],
            driver: "claudeAgent",
          }),
          makeProvider({
            instanceId: "antigravity" as ServerProvider["instanceId"],
            driver: "antigravity",
            usageLimits: {
              checkedAt: new Date(NOW).toISOString(),
              windows: [],
              unavailable: { reason: "unsupported", message: "No limits" },
            },
          }),
        ],
      ],
    ]);

    const summary = buildSidebarUsageSummary(presentations, NOW);
    expect(summary.accounts).toEqual([]);
    expect(summary.headerAccounts).toEqual([]);
    expect(summary.overflowCount).toBe(0);
    expect(summary.latestCheckedAtMs).toBeNull();
  });

  it("classifies ok vs over pace and picks the most constraining primary window", () => {
    const presentations = makePresentations([
      [
        ENV_A,
        "box-a",
        [
          makeProvider({
            instanceId: "claudeTeam" as ServerProvider["instanceId"],
            driver: "claudeAgent",
            displayName: "Claude Team",
            auth: { status: "authenticated", email: "dev@example.com", label: "Team" },
            usageLimits: {
              checkedAt: new Date(NOW - 10_000).toISOString(),
              windows: [
                windowAt("five_hour", "session", "5-hour", 33, 300, 0.77),
                windowAt("seven_day", "weekly", "Weekly", 8, 10_080, 0.11),
              ],
            },
          }),
          makeProvider({
            instanceId: "antigravity" as ServerProvider["instanceId"],
            driver: "antigravity",
            displayName: "Antigravity Ultra",
            auth: { status: "authenticated", email: "dev@example.com", label: "Ultra" },
            usageLimits: {
              checkedAt: new Date(NOW - 5_000).toISOString(),
              windows: [
                windowAt("gemini-5h", "session", "Gemini · 5-hour", 44, 300, 0.81),
                windowAt("gemini-weekly", "weekly", "Gemini · Weekly", 59, 10_080, 0.26),
              ],
            },
          }),
        ],
      ],
    ]);

    const summary = buildSidebarUsageSummary(presentations, NOW);
    expect(summary.accounts).toHaveLength(2);

    const [claude, agy] = summary.accounts;
    expect(claude?.providerLabel).toBe("Claude");
    expect(claude?.accountLabel).toBe("Team");
    expect(claude?.primaryWindow.id).toBe("five_hour");
    expect(claude?.primaryWindow.usedPercent).toBe(33);
    expect(claude?.primaryWindow.elapsedPercent).toBe(77);
    expect(claude?.primaryWindow.pace).toBe("ok");

    expect(agy?.providerLabel).toBe("Antigravity");
    expect(agy?.primaryWindow.id).toBe("gemini-weekly");
    expect(agy?.primaryWindow.usedPercent).toBe(59);
    expect(agy?.primaryWindow.elapsedPercent).toBe(26);
    expect(agy?.primaryWindow.pace).toBe("over");
    expect(summary.latestCheckedAtMs).toBe(NOW - 5_000);
  });

  it("treats windows whose resetsAt has passed as 0% used", () => {
    const presentations = makePresentations([
      [
        ENV_A,
        "box-a",
        [
          makeProvider({
            instanceId: "codex" as ServerProvider["instanceId"],
            driver: "codex",
            usageLimits: {
              checkedAt: new Date(NOW - 60_000).toISOString(),
              windows: [
                {
                  id: "primary",
                  kind: "session",
                  label: "Session",
                  usedPercent: 88,
                  windowDurationMins: 300,
                  resetsAt: new Date(NOW - 1_000).toISOString(),
                },
              ],
            },
          }),
        ],
      ],
    ]);

    const summary = buildSidebarUsageSummary(presentations, NOW);
    expect(summary.accounts[0]?.primaryWindow.usedPercent).toBe(0);
    expect(summary.accounts[0]?.primaryWindow.elapsedPercent).toBeNull();
    expect(summary.accounts[0]?.primaryWindow.pace).toBe("neutral");
    expect(summary.accounts[0]?.primaryWindow.resetsIn).toBeNull();
    expect(summary.accounts[0]?.primaryWindow.resetsInPhrase).toBeNull();
  });

  it("nests a scoped window under the window it narrows and keeps unrelated labels whole", () => {
    const presentations = makePresentations([
      [
        ENV_A,
        "box-a",
        [
          makeProvider({
            instanceId: "claudeTeam" as ServerProvider["instanceId"],
            driver: "claudeAgent",
            displayName: "Claude Team (alex@example.com, Acme Corp)",
            auth: {
              status: "authenticated",
              email: "alex@example.com",
              label: "Claude Team Subscription",
            },
            usageLimits: {
              checkedAt: new Date(NOW).toISOString(),
              windows: [
                windowAt("seven_day_fable", "weekly", "Weekly · Fable", 5, 10_080, 0.5),
                windowAt("seven_day", "weekly", "Weekly", 9, 10_080, 0.5),
                windowAt("five_hour", "session", "5-hour", 2, 300, 0.2),
              ],
            },
          }),
          makeProvider({
            instanceId: "antigravity" as ServerProvider["instanceId"],
            driver: "antigravity",
            displayName: "Antigravity Ultra",
            auth: { status: "authenticated", email: "alex@example.com", label: "Ultra" },
            usageLimits: {
              checkedAt: new Date(NOW).toISOString(),
              windows: [
                windowAt("gemini-5h", "session", "Gemini · 5-hour", 44, 300, 0.8),
                windowAt("gemini-weekly", "weekly", "Gemini · Weekly", 26, 10_080, 0.5),
              ],
            },
          }),
        ],
      ],
    ]);

    const [claude, agy] = buildSidebarUsageSummary(presentations, NOW).accounts;
    expect(claude?.windows.map((window) => [window.label, window.parentId])).toEqual([
      ["Session", null],
      ["Weekly", null],
      ["Fable", "seven_day"],
    ]);
    // The compact countdown for the column, the phrase for tooltips and screen readers.
    expect(claude?.windows[1]?.resetsIn).toBe("3d 12h");
    expect(claude?.windows[1]?.resetsInPhrase).toBe("resets in 3d 12h");
    expect(agy?.windows.map((window) => [window.label, window.parentId])).toEqual([
      ["Gemini · 5-hour", null],
      ["Gemini · Weekly", null],
    ]);
  });

  it("renders all 6 simultaneous accounts directly in the header without overflow", () => {
    const providers = [
      ["c1", "claudeAgent", "Claude Alpha", 75, 0.75],
      ["c2", "claudeAgent", "Claude Beta", 33, 0.77],
      ["c3", "claudeAgent", "Claude Gamma", 61, 0.8],
      ["x1", "codex", "Codex Pro", 11, 0.13],
      ["a1", "antigravity", "Antigravity One", 26, 0.26],
      ["a2", "antigravity", "Antigravity Two", 59, 0.26],
    ] as const;

    const presentations = makePresentations([
      [
        ENV_A,
        "box-a",
        providers.map(([id, driver, name, used, elapsed]) =>
          makeProvider({
            instanceId: id as ServerProvider["instanceId"],
            driver,
            displayName: name,
            auth: { status: "authenticated", email: `${id}@example.com` },
            usageLimits: {
              checkedAt: new Date(NOW).toISOString(),
              windows: [windowAt("seven_day", "weekly", "Weekly", used, 10_080, elapsed)],
            },
          }),
        ),
      ],
    ]);

    const summary = buildSidebarUsageSummary(presentations, NOW);
    expect(summary.accounts).toHaveLength(6);
    expect(summary.headerAccounts).toHaveLength(6);
    expect(summary.overflowCount).toBe(0);
  });

  it("caps header slots at 5 + overflow when 7 or more accounts exist, prioritizing urgent accounts", () => {
    const specs = [
      ["c1", "claudeAgent", "Claude A", 10, 0.5],
      ["c2", "claudeAgent", "Claude B", 20, 0.5],
      ["c3", "claudeAgent", "Claude C", 80, 0.5], // over (+30)
      ["c4", "claudeAgent", "Claude D", 40, 0.5],
      ["x1", "codex", "Codex A", 5, 0.5], // lowest -> dropped from header
      ["a1", "antigravity", "Antigravity A", 70, 0.3], // over (+40)
      ["a2", "antigravity", "Antigravity B", 30, 0.5],
    ] as const;

    const presentations = makePresentations([
      [
        ENV_A,
        "box-a",
        specs.map(([id, driver, name, used, elapsed]) =>
          makeProvider({
            instanceId: id as ServerProvider["instanceId"],
            driver,
            displayName: name,
            auth: { status: "authenticated", email: `${id}@example.com` },
            usageLimits: {
              checkedAt: new Date(NOW).toISOString(),
              windows: [windowAt("seven_day", "weekly", "Weekly", used, 10_080, elapsed)],
            },
          }),
        ),
      ],
    ]);

    const summary = buildSidebarUsageSummary(presentations, NOW);
    expect(summary.accounts).toHaveLength(7);
    expect(summary.headerAccounts).toHaveLength(5);
    expect(summary.overflowCount).toBe(2);
    const headerNames = summary.headerAccounts.map((a) => `${a.providerLabel} ${a.accountLabel}`);
    expect(headerNames).toContain("Claude C");
    expect(headerNames).toContain("Antigravity A");
    expect(headerNames).not.toContain("Codex A");
    expect(headerNames).not.toContain("Claude A");
  });

  it("deduplicates the same account across multiple connected environments", () => {
    const sharedProvider = makeProvider({
      instanceId: "claudeTeam" as ServerProvider["instanceId"],
      driver: "claudeAgent",
      displayName: "Claude Team",
      auth: { status: "authenticated", email: "shared@example.com", workspaceId: "ws-1" },
      usageLimits: {
        checkedAt: new Date(NOW).toISOString(),
        windows: [windowAt("seven_day", "weekly", "Weekly", 42, 10_080, 0.5)],
      },
    });
    const presentations = makePresentations([
      [ENV_A, "box-a", [sharedProvider]],
      [ENV_B, "box-b", [sharedProvider]],
    ]);

    const summary = buildSidebarUsageSummary(presentations, NOW);
    expect(summary.accounts).toHaveLength(1);
    expect(summary.accounts[0]?.primaryWindow.usedPercent).toBe(42);
  });
});

describe("resolveAccountLabels", () => {
  it("splits an instance name into a short label and the detail in its parentheses", () => {
    expect(
      resolveAccountLabels(
        {
          displayName: "Claude Max 20x (alex@example.com)",
          email: "alex@example.com",
          plan: "Claude Ultra Subscription",
        },
        "Claude",
      ),
    ).toEqual({ accountLabel: "Max 20x", detail: "alex@example.com" });
    expect(
      resolveAccountLabels(
        {
          displayName: "Claude Team (alex@example.com, Acme Corp)",
          email: "alex@example.com",
          plan: "Claude Team Subscription",
        },
        "Claude",
      ),
    ).toEqual({ accountLabel: "Team", detail: "alex@example.com · Acme Corp" });
    expect(
      resolveAccountLabels(
        {
          displayName: "Claude Ultra (alex.personal@example.com)",
          email: "alex.personal@example.com",
          plan: "Claude Ultra Subscription",
        },
        "Claude",
      ),
    ).toEqual({ accountLabel: "Ultra", detail: "alex.personal@example.com" });
  });

  it("falls back to the plan, without its boilerplate, when the name says only the provider", () => {
    expect(
      resolveAccountLabels(
        { displayName: "Codex", email: "alex@example.com", plan: "ChatGPT Pro 500 Subscription" },
        "Codex",
      ),
    ).toEqual({ accountLabel: "Pro 500", detail: "alex@example.com" });
    expect(
      resolveAccountLabels({ displayName: null, email: undefined, plan: "Claude" }, "Claude"),
    ).toEqual({ accountLabel: null, detail: null });
  });

  it("keeps a custom name as the label and treats a name that is an address as detail", () => {
    expect(
      resolveAccountLabels(
        { displayName: "Work", email: "alex@example.com", plan: "Max" },
        "Claude",
      ),
    ).toEqual({ accountLabel: "Work", detail: "alex@example.com" });
    expect(
      resolveAccountLabels(
        { displayName: "alex@example.com", email: "Alex@Example.com", plan: "Pro" },
        "Claude",
      ),
    ).toEqual({ accountLabel: "Pro", detail: "Alex@Example.com" });
  });
});

describe("formatUpdatedAgo", () => {
  it("formats recent and older timestamps cleanly", () => {
    expect(formatUpdatedAgo(null, NOW)).toBe("Live usage");
    expect(formatUpdatedAgo(NOW - 15_000, NOW)).toBe("Updated just now");
    expect(formatUpdatedAgo(NOW - 5 * 60_000, NOW)).toBe("Updated 5m ago");
    expect(formatUpdatedAgo(NOW - 2 * 3_600_000, NOW)).toBe("Updated 2h ago");
  });
});
