import { describe, expect, it } from "vite-plus/test";

import { withoutSteerNote, withSteerNote } from "./steerNote";

describe("steerNote", () => {
  it("adds the note to a steer and the bubble shows the text without it", () => {
    const sent = withSteerNote("is it marked unpickable", true);
    expect(sent).toContain("Answer to:");
    expect(withoutSteerNote({ text: sent }).text).toBe("is it marked unpickable");
  });

  it("leaves a message that does not steer, and a slash command, alone", () => {
    expect(withSteerNote("hello", false)).toBe("hello");
    expect(withSteerNote("/merge auto 10", true)).toBe("/merge auto 10");
    const plain = { text: "hello" };
    expect(withoutSteerNote(plain)).toBe(plain);
  });
});
