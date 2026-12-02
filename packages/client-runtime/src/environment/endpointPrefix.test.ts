import { describe, expect, it } from "@effect/vitest";

import {
  environmentEndpointUrl,
  joinEndpointPath,
  normalizeBasePathUrl,
  resolveWebSocketEndpointUrl,
} from "./endpoint.ts";
import { resolveAssetUrl } from "../state/assets.ts";

describe("endpoint path-prefix helpers", () => {
  it("preserves root-origin URLs identically to stock behavior", () => {
    expect(normalizeBasePathUrl("https://host.example/")).toBe("https://host.example/");
    expect(environmentEndpointUrl("https://host.example/", "/api/auth/session")).toBe(
      "https://host.example/api/auth/session",
    );
    expect(resolveAssetUrl("https://host.example/", "/attachments/img.png?v=1")).toBe(
      "https://host.example/attachments/img.png?v=1",
    );
    expect(resolveWebSocketEndpointUrl("wss://host.example/").toString()).toBe(
      "wss://host.example/ws",
    );
  });

  it("preserves non-root reverse-proxy base path prefixes", () => {
    const base = "https://host.example/api/proxy/target-1";
    expect(normalizeBasePathUrl(`${base}/`)).toBe(base);
    expect(environmentEndpointUrl(base, "/api/auth/session")).toBe(`${base}/api/auth/session`);
    expect(environmentEndpointUrl(`${base}/`, "/api/auth/session")).toBe(
      `${base}/api/auth/session`,
    );
    expect(joinEndpointPath(base, "/attachments/img.png?token=abc#frag")).toBe(
      `${base}/attachments/img.png?token=abc#frag`,
    );
    expect(joinEndpointPath(base, "https://cdn.example/file.png")).toBe(
      "https://cdn.example/file.png",
    );
    expect(resolveAssetUrl(base, "/api/assets/123?sig=ok")).toBe(`${base}/api/assets/123?sig=ok`);
    expect(resolveWebSocketEndpointUrl("wss://host.example/api/proxy/target-1").toString()).toBe(
      "wss://host.example/api/proxy/target-1/ws",
    );
    expect(
      resolveWebSocketEndpointUrl("wss://host.example/api/proxy/target-1/ws").toString(),
    ).toBe("wss://host.example/api/proxy/target-1/ws");
  });
});
