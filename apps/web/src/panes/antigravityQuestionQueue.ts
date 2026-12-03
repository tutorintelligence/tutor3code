import type { ComposerDispatchMode } from "@t3tools/client-runtime/state/composer-dispatch";
import type { ProviderDriverKind } from "@t3tools/contracts";

/**
 * `agy acp` rejects a prompt sent while its running prompt waits on a question, and a stock
 * server then keeps that process rejecting every later prompt. A message sent past an open
 * question in an Antigravity thread therefore queues behind the run instead of steering it.
 */
export function antigravityQuestionDispatchMode(
  mode: ComposerDispatchMode,
  provider: ProviderDriverKind,
  questionOpen: boolean,
): ComposerDispatchMode {
  if (provider !== "antigravity" || !questionOpen) return mode;
  return mode === "auto" || mode === "steer" ? "queue" : mode;
}
