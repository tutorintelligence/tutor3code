import { EnvironmentId, ServerProvider } from "@t3tools/contracts";
import type { LimitPresentations } from "@t3tools/shared/usageLimits";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { hiddenLimitReasons } from "./forkLimitReasons.logic";

const decodeProvider = Schema.decodeUnknownSync(ServerProvider);
const CHECKED_AT = "2026-11-18T11:59:00.000Z";

function provider(instanceId: string, driver: string, overrides: object = {}): ServerProvider {
  return decodeProvider({
    instanceId,
    driver,
    displayName: instanceId,
    enabled: true,
    installed: true,
    version: "1.0.0",
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: CHECKED_AT,
    models: [],
    ...overrides,
  });
}

const unsupported = (message?: string) => ({
  usageLimits: {
    checkedAt: CHECKED_AT,
    windows: [],
    unavailable: { reason: "unsupported", ...(message ? { message } : {}) },
  },
});
const windows = {
  usageLimits: {
    checkedAt: CHECKED_AT,
    windows: [{ id: "gemini-5h", kind: "session", label: "Gemini · 5-hour", usedPercent: 10 }],
  },
};

function presentations(
  environments: Record<string, ReadonlyArray<ServerProvider>>,
): LimitPresentations {
  return new Map(
    Object.entries(environments).map(([id, providers]) => {
      const environmentId = EnvironmentId.make(id);
      return [environmentId, { entry: { target: { label: id } }, serverConfig: { providers } }];
    }),
  );
}

describe("hiddenLimitReasons", () => {
  it("says why stock hides a Claude or Antigravity account, and skips what stock shows", () => {
    expect(
      hiddenLimitReasons(
        presentations({
          mac: [
            provider("antigravity", "antigravity", unsupported("Sign in with Google.")),
            provider("antigravity-key", "antigravity", unsupported()),
            provider("claude", "claudeAgent"),
            provider("claude-off", "claudeAgent", { enabled: false }),
            provider("claude-gone", "claudeAgent", { installed: false, ...windows }),
            // Stock shows a failed read as a notice, and another driver is not a quota driver.
            provider("antigravity-failed", "antigravity", {
              usageLimits: {
                checkedAt: CHECKED_AT,
                windows: [],
                unavailable: { reason: "probeFailed" },
              },
            }),
            provider("codex", "codex", unsupported()),
          ],
        }),
      ),
    ).toEqual([
      {
        key: "mac:antigravity",
        driver: "antigravity",
        label: "antigravity",
        reason: "Sign in with Google.",
      },
      {
        key: "mac:antigravity-key",
        driver: "antigravity",
        label: "antigravity-key",
        reason: "This account has no subscription limits.",
      },
      {
        key: "mac:claude",
        driver: "claudeAgent",
        label: "claude",
        reason: "The server of this environment reports no quota.",
      },
      {
        key: "mac:claude-gone",
        driver: "claudeAgent",
        label: "claude-gone",
        reason: "This account is not installed on its environment.",
      },
    ]);
  });

  it("says nothing for a driver that has an account on the tab, and names the environment", () => {
    expect(
      hiddenLimitReasons(
        presentations({
          mac: [provider("antigravity", "antigravity", unsupported())],
          box: [provider("antigravity", "antigravity", windows), provider("claude", "claudeAgent")],
        }),
      ),
    ).toEqual([
      {
        key: "box:claude",
        driver: "claudeAgent",
        label: "box · claude",
        reason: "The server of this environment reports no quota.",
      },
    ]);
  });
});
