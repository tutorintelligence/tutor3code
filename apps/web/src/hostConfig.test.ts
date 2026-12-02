import { afterEach, describe, expect, it } from "vite-plus/test";

import {
  readHostRuntimeConfig,
  readHostWsRolloverMs,
  useHashHistoryForHost,
} from "./hostConfig";

function setMockWindow(value: Record<string, unknown> | undefined) {
  if (value === undefined) {
    Reflect.deleteProperty(globalThis, "window");
  } else {
    Object.defineProperty(globalThis, "window", {
      value,
      configurable: true,
      writable: true,
    });
  }
}

describe("hostConfig", () => {
  afterEach(() => {
    setMockWindow(undefined);
  });

  it("returns null / defaults when no host config is present", () => {
    setMockWindow({});
    expect(readHostRuntimeConfig()).toBeNull();
    expect(readHostWsRolloverMs()).toBeUndefined();
    expect(useHashHistoryForHost()).toBe(false);
  });

  it("reads validated fields from window.__T3_HOST_CONFIG__", () => {
    setMockWindow({
      __T3_HOST_CONFIG__: {
        httpBaseUrl: " https://host.example/proxy/1 ",
        wsBaseUrl: "wss://host.example/proxy/1/ws",
        historyMode: "hash",
        wsRolloverMs: 660_000,
      },
    });

    expect(readHostRuntimeConfig()).toEqual({
      httpBaseUrl: "https://host.example/proxy/1",
      wsBaseUrl: "wss://host.example/proxy/1/ws",
      historyMode: "hash",
      wsRolloverMs: 660_000,
    });
    expect(readHostWsRolloverMs()).toBe(660_000);
    expect(useHashHistoryForHost()).toBe(true);
  });

  it("falls back to same-origin frameElement data-t3-host-config attribute", () => {
    setMockWindow({
      frameElement: {
        getAttribute: (name: string) =>
          name === "data-t3-host-config"
            ? JSON.stringify({
                httpBaseUrl: "https://host.example/proxy/2",
                historyMode: "hash",
                wsRolloverMs: 300_000,
              })
            : null,
      },
    });

    expect(readHostRuntimeConfig()).toEqual({
      httpBaseUrl: "https://host.example/proxy/2",
      historyMode: "hash",
      wsRolloverMs: 300_000,
    });
    expect(useHashHistoryForHost()).toBe(true);
  });

  it("ignores invalid or too-small wsRolloverMs values", () => {
    setMockWindow({
      __T3_HOST_CONFIG__: {
        wsRolloverMs: 100,
      },
    });
    expect(readHostRuntimeConfig()).toBeNull();
    expect(readHostWsRolloverMs()).toBeUndefined();
  });
});
