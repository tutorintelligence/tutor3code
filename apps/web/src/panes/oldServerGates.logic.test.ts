import { describe, expect, it } from "vite-plus/test";

import { isPreV012Server, singleScopePick } from "./oldServerGates.logic";

const config = (agentFeedback?: boolean) => ({
  environment: { capabilities: agentFeedback === undefined ? {} : { agentFeedback } },
});

describe("isPreV012Server", () => {
  it("marks only a known config without agentFeedback as old", () => {
    expect(isPreV012Server(config())).toBe(true);
    expect(isPreV012Server(config(true))).toBe(false);
    expect(isPreV012Server(null)).toBe(false);
    expect(isPreV012Server(undefined)).toBe(false);
  });
});

describe("singleScopePick", () => {
  it.each([
    { bound: [], next: ["ENG"], expected: ["ENG"] },
    { bound: ["ENG"], next: ["ENG", "OPS"], expected: ["OPS"] },
    { bound: ["ENG"], next: [], expected: [] },
    { bound: ["ENG", "OPS"], next: ["OPS"], expected: ["OPS"] },
  ])("keeps one scope: $bound + $next", ({ bound, next, expected }) => {
    expect(singleScopePick(bound, next)).toEqual(expected);
  });
});
