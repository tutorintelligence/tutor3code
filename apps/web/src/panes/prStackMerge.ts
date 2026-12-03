import {
  resolveThreadPullRequestChains,
  threadPullRequestKeyOf,
} from "@t3tools/client-runtime/thread-pull-requests";
import type { ThreadPullRequestLink } from "@t3tools/contracts";

export type PrMergeMode = "safe" | "auto";

export interface PrStackLayer {
  readonly link: ThreadPullRequestLink;
  readonly depth: number;
}

export interface PrStack {
  readonly kind: "native" | "derived";
  /** Bottom first, as the stock list orders them. */
  readonly layers: ReadonlyArray<PrStackLayer>;
}

/** The message that runs the merge skill. The skill lands the layers below `number` first. */
export function mergeSkillPrompt(mode: PrMergeMode, number: number): string {
  return `/merge ${mode} ${number}`;
}

export function isOpenPullRequest(link: ThreadPullRequestLink): boolean {
  return (link.snapshot?.state ?? "open") === "open";
}

/** Chains of two or more linked pull requests, keyed by each member. */
export function prStacksByMember(
  links: ReadonlyArray<ThreadPullRequestLink>,
): ReadonlyMap<string, PrStack> {
  const byMember = new Map<string, PrStack>();
  for (const chain of resolveThreadPullRequestChains(links)) {
    if (chain.layers.length < 2) continue;
    const stack: PrStack = {
      kind: chain.kind,
      layers: chain.layers.map((link, index) => ({ link, depth: chain.depths[index]! })),
    };
    for (const link of chain.layers) byMember.set(threadPullRequestKeyOf(link), stack);
  }
  return byMember;
}

/**
 * The open pull requests that a merge of `link` lands, bottom first: `link` and the layers it
 * stands on. Layers come in depth-first order, so the parent of a layer is the nearest earlier
 * layer one level down.
 */
export function mergeScope(
  stack: PrStack | undefined,
  link: ThreadPullRequestLink,
): ReadonlyArray<number> {
  if (stack === undefined) return isOpenPullRequest(link) ? [link.number] : [];
  const key = threadPullRequestKeyOf(link);
  const index = stack.layers.findIndex((layer) => threadPullRequestKeyOf(layer.link) === key);
  if (index < 0) return isOpenPullRequest(link) ? [link.number] : [];
  const path: Array<ThreadPullRequestLink> = [stack.layers[index]!.link];
  let depth = stack.layers[index]!.depth;
  for (let cursor = index - 1; cursor >= 0 && depth > 0; cursor -= 1) {
    const layer = stack.layers[cursor]!;
    if (layer.depth !== depth - 1) continue;
    path.push(layer.link);
    depth = layer.depth;
  }
  return path
    .toReversed()
    .filter(isOpenPullRequest)
    .map((entry) => entry.number);
}

/** The one open layer with no open layer above it; null when the stack forks into two tips. */
export function stackTop(stack: PrStack): ThreadPullRequestLink | null {
  const open = stack.layers.filter((layer) => isOpenPullRequest(layer.link));
  const scopes = open.map((layer) => mergeScope(stack, layer.link));
  const tips = open.filter(
    (layer, index) =>
      !scopes.some((scope, other) => other !== index && scope.includes(layer.link.number)),
  );
  return tips.length === 1 ? tips[0]!.link : null;
}

export function describeMergeScope(numbers: ReadonlyArray<number>): string {
  if (numbers.length <= 1) return numbers.length === 1 ? `Lands #${numbers[0]}` : "Nothing open";
  return `Lands ${numbers.map((number) => `#${number}`).join(" → ")}, bottom first`;
}
