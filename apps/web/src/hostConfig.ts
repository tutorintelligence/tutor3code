/**
 * Optional runtime host configuration for embedding the web client behind a
 * reverse proxy or inside a same-origin host shell.
 *
 * When neither `window.__T3_HOST_CONFIG__` nor a same-origin
 * `window.frameElement` `data-t3-host-config` attribute is present, every
 * helper returns `null` / `false` / `undefined` and the app behaves identically
 * to a standalone install.
 */

export interface HostRuntimeConfig {
  readonly httpBaseUrl?: string;
  readonly wsBaseUrl?: string;
  readonly historyMode?: "browser" | "hash";
  /** Proactive make-before-break WebSocket rollover interval in milliseconds. */
  readonly wsRolloverMs?: number;
}

declare global {
  interface Window {
    __T3_HOST_CONFIG__?: HostRuntimeConfig;
  }
}

const MIN_WS_ROLLOVER_MS = 5_000;

function nonEmptyTrimmedString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeHostConfig(raw: unknown): HostRuntimeConfig | null {
  if (typeof raw !== "object" || raw === null) return null;
  const record = raw as Record<string, unknown>;
  const httpBaseUrl = nonEmptyTrimmedString(record.httpBaseUrl);
  const wsBaseUrl = nonEmptyTrimmedString(record.wsBaseUrl);
  const historyMode =
    record.historyMode === "hash" || record.historyMode === "browser"
      ? record.historyMode
      : undefined;
  const rawRollover = record.wsRolloverMs;
  const wsRolloverMs =
    typeof rawRollover === "number" && Number.isFinite(rawRollover) && rawRollover >= MIN_WS_ROLLOVER_MS
      ? Math.floor(rawRollover)
      : undefined;

  if (
    httpBaseUrl === undefined &&
    wsBaseUrl === undefined &&
    historyMode === undefined &&
    wsRolloverMs === undefined
  ) {
    return null;
  }

  return {
    ...(httpBaseUrl !== undefined ? { httpBaseUrl } : {}),
    ...(wsBaseUrl !== undefined ? { wsBaseUrl } : {}),
    ...(historyMode !== undefined ? { historyMode } : {}),
    ...(wsRolloverMs !== undefined ? { wsRolloverMs } : {}),
  };
}

function readSameOriginFrameConfig(): unknown {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.frameElement?.getAttribute("data-t3-host-config");
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function readHostRuntimeConfig(): HostRuntimeConfig | null {
  if (typeof window === "undefined") return null;
  return (
    normalizeHostConfig(window.__T3_HOST_CONFIG__) ??
    normalizeHostConfig(readSameOriginFrameConfig())
  );
}

export function readHostWsRolloverMs(): number | undefined {
  return readHostRuntimeConfig()?.wsRolloverMs;
}

export function useHashHistoryForHost(): boolean {
  return readHostRuntimeConfig()?.historyMode === "hash";
}
