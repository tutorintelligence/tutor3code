import { describe, expect, it } from "vite-plus/test";
import { activatedSocket } from "./socketActivation.ts";

describe("systemd socket activation", () => {
  it("takes only a single descriptor addressed to this process", () => {
    expect(activatedSocket({}, 42)).toBeUndefined();
    expect(activatedSocket({ LISTEN_PID: "41", LISTEN_FDS: "1" }, 42)).toBeUndefined();
    expect(activatedSocket({ LISTEN_PID: "42", LISTEN_FDS: "0" }, 42)).toBeUndefined();
    expect(activatedSocket({ LISTEN_PID: "42", LISTEN_FDS: "1" }, 42)).toBe(3);
    expect(() => activatedSocket({ LISTEN_PID: "42", LISTEN_FDS: "2" }, 42)).toThrow();
  });
});
