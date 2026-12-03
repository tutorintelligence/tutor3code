import type { ThreadPullRequestLink, ThreadPullRequestSnapshot } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  describeMergeScope,
  mergeScope,
  mergeSkillPrompt,
  prStacksByMember,
  stackTop,
} from "./prStackMerge";

function link(
  number: number,
  head: string,
  base: string,
  state: ThreadPullRequestSnapshot["state"] = "open",
): ThreadPullRequestLink {
  return {
    host: "github.com",
    repository: "acme/app",
    number,
    url: `https://github.com/acme/app/pull/${number}`,
    source: "manual",
    linkedAt: "2026-01-01T00:00:00.000Z",
    snapshot: {
      state,
      title: `PR ${number}`,
      headBranch: head as ThreadPullRequestSnapshot["headBranch"],
      baseBranch: base as ThreadPullRequestSnapshot["baseBranch"],
      isDraft: false,
      updatedAt: "2026-01-01T00:00:00.000Z",
      syncedAt: "2026-01-01T00:00:00.000Z",
    },
    stack: null,
  } as ThreadPullRequestLink;
}

const key = (entry: ThreadPullRequestLink) => `${entry.host}/${entry.repository}#${entry.number}`;

describe("prStackMerge", () => {
  const bottom = link(10, "a", "main");
  const middle = link(11, "b", "a");
  const top = link(12, "c", "b");
  const lone = link(20, "z", "main");

  it("groups pull requests based on each other and leaves a lone one out", () => {
    const stacks = prStacksByMember([top, lone, bottom, middle]);
    const stack = stacks.get(key(middle));
    expect(stack?.layers.map((layer) => layer.link.number)).toEqual([10, 11, 12]);
    expect(stacks.get(key(lone))).toBeUndefined();
  });

  it("lands the layers below a middle pull request with it, bottom first", () => {
    const stack = prStacksByMember([bottom, middle, top]).get(key(bottom))!;
    expect(mergeScope(stack, middle)).toEqual([10, 11]);
    expect(mergeScope(stack, top)).toEqual([10, 11, 12]);
    expect(stackTop(stack)?.number).toBe(12);
  });

  it("skips merged layers and finds no single top when the stack forks", () => {
    const merged = link(10, "a", "main", "merged");
    const left = link(13, "d", "b");
    const stack = prStacksByMember([merged, middle, top, left]).get(key(middle))!;
    expect(mergeScope(stack, top)).toEqual([11, 12]);
    expect(stackTop(stack)).toBeNull();
  });

  it("writes the merge skill prompt and its scope", () => {
    expect(mergeSkillPrompt("auto", 12)).toBe("/merge auto 12");
    expect(describeMergeScope([10, 11, 12])).toBe("Lands #10 → #11 → #12, bottom first");
    expect(describeMergeScope([20])).toBe("Lands #20");
  });
});
