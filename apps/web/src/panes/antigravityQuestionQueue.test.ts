import { ProviderDriverKind } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { antigravityQuestionDispatchMode } from "./antigravityQuestionQueue";

const antigravity = ProviderDriverKind.make("antigravity");

describe("antigravityQuestionDispatchMode", () => {
  it("queues a steer or auto send while an Antigravity question is open", () => {
    expect(antigravityQuestionDispatchMode("auto", antigravity, true)).toBe("queue");
    expect(antigravityQuestionDispatchMode("steer", antigravity, true)).toBe("queue");
    expect(antigravityQuestionDispatchMode("restart", antigravity, true)).toBe("restart");
  });

  it("leaves the mode alone with no open question or for another provider", () => {
    expect(antigravityQuestionDispatchMode("steer", antigravity, false)).toBe("steer");
    expect(
      antigravityQuestionDispatchMode("steer", ProviderDriverKind.make("claudeAgent"), true),
    ).toBe("steer");
  });
});
