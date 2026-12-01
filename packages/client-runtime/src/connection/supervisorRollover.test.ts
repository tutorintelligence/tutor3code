import { EnvironmentId } from "@t3tools/contracts";
import { describe, expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as TestClock from "effect/testing/TestClock";

import type { ConnectionCatalogEntry } from "./catalog.ts";
import * as Connectivity from "./connectivity.ts";
import * as ConnectionDriver from "./driver.ts";
import {
  ConnectionTransientError,
  PrimaryConnectionTarget,
  type NetworkStatus,
  type PreparedConnection,
} from "./model.ts";
import * as EnvironmentSupervisor from "./supervisor.ts";
import * as ConnectionWakeups from "./wakeups.ts";
import type * as RpcSession from "../rpc/session.ts";

const TARGET = new PrimaryConnectionTarget({
  environmentId: EnvironmentId.make("environment-rollover-test"),
  label: "Rollover test environment",
  httpBaseUrl: "https://environment.example.test/proxy/node-1",
  wsBaseUrl: "wss://environment.example.test/proxy/node-1/ws",
});

const TARGET_ENTRY: ConnectionCatalogEntry = {
  target: TARGET,
  profile: Option.none(),
  enabled: true,
};

const PREPARED_CONNECTION: PreparedConnection = {
  environmentId: TARGET.environmentId,
  label: TARGET.label,
  httpBaseUrl: TARGET.httpBaseUrl,
  socketUrl: TARGET.wsBaseUrl,
  httpAuthorization: null,
  target: TARGET,
};

function makeFakeSession(): RpcSession.RpcSession {
  const closedDeferred = Deferred.makeUnsafe<never, ConnectionTransientError>();
  return {
    client: {} as RpcSession.RpcSession["client"],
    initialConfig: Effect.die(new Error("unused")),
    subscribeServerConfig: () => Stream.empty,
    ready: Effect.void,
    probe: Effect.void,
    inboundFrames: Effect.succeed(1),
    closed: Deferred.await(closedDeferred),
  };
}

describe("EnvironmentSupervisor proactive WebSocket rollover", () => {
  it.effect("swaps to a fresh session make-before-break while staying connected", () =>
    Effect.gen(function* () {
      const network = yield* SubscriptionRef.make<NetworkStatus>("online");
      const sessions: Array<RpcSession.RpcSession> = [];
      const releasedIndices: Array<number> = [];
      let attempts = 0;

      const driverLayer = Layer.succeed(
        ConnectionDriver.ConnectionDriver,
        ConnectionDriver.ConnectionDriver.of({
          connect: () =>
            Effect.gen(function* () {
              const index = attempts;
              attempts += 1;
              const session = makeFakeSession();
              sessions.push(session);
              yield* Effect.addFinalizer(() =>
                Effect.sync(() => {
                  releasedIndices.push(index);
                }),
              );
              return {
                prepared: PREPARED_CONNECTION,
                session,
                refusedRouteIds: [],
              };
            }),
          preflight: () => Effect.succeed("silent" as const),
          checkHost: () => Effect.succeed("answered" as const),
        }),
      );

      const connectivityLayer = Layer.succeed(
        Connectivity.Connectivity,
        Connectivity.Connectivity.of({
          status: SubscriptionRef.get(network),
          changes: SubscriptionRef.changes(network),
        }),
      );

      const wakeupsLayer = Layer.succeed(
        ConnectionWakeups.ConnectionWakeups,
        ConnectionWakeups.ConnectionWakeups.of({
          changes: Stream.empty,
        }),
      );

      const supervisor = yield* EnvironmentSupervisor.make(TARGET_ENTRY, {
        initiallyDesired: true,
        wsRolloverMs: 60_000,
      }).pipe(Effect.provide(Layer.mergeAll(driverLayer, connectivityLayer, wakeupsLayer)));

      yield* TestClock.adjust("100 millis");
      const firstState = yield* SubscriptionRef.get(supervisor.state);
      const firstSession = yield* SubscriptionRef.get(supervisor.session);
      expect(firstState.phase).toBe("connected");
      expect(Option.getOrNull(firstSession)).toBe(sessions[0]);
      expect(attempts).toBe(1);

      // Advance to the rollover interval: replacement opens and swaps atomically.
      yield* TestClock.adjust("60 seconds");
      const swappedState = yield* SubscriptionRef.get(supervisor.state);
      const swappedSession = yield* SubscriptionRef.get(supervisor.session);
      expect(swappedState.phase).toBe("connected");
      expect(swappedState.generation).toBeGreaterThan(firstState.generation);
      expect(Option.getOrNull(swappedSession)).toBe(sessions[1]);
      expect(attempts).toBe(2);
      // Grace period has not elapsed yet, so lease 0 is still open for in-flight RPCs.
      expect(releasedIndices).toEqual([]);

      // After the 1-second grace period, lease 0 closes cleanly while lease 1 stays live.
      yield* TestClock.adjust("1 second");
      expect(releasedIndices).toEqual([0]);
      expect((yield* SubscriptionRef.get(supervisor.state)).phase).toBe("connected");
    }),
  );

  it.effect("keeps the existing session alive if a rollover attempt fails", () =>
    Effect.gen(function* () {
      const network = yield* SubscriptionRef.make<NetworkStatus>("online");
      const sessions: Array<RpcSession.RpcSession> = [];
      let attempts = 0;

      const driverLayer = Layer.succeed(
        ConnectionDriver.ConnectionDriver,
        ConnectionDriver.ConnectionDriver.of({
          connect: () =>
            Effect.gen(function* () {
              attempts += 1;
              if (attempts === 2) {
                return yield* new ConnectionTransientError({
                  reason: "transport",
                  detail: "temporary rollover failure",
                });
              }
              const session = makeFakeSession();
              sessions.push(session);
              return {
                prepared: PREPARED_CONNECTION,
                session,
                refusedRouteIds: [],
              };
            }),
          preflight: () => Effect.succeed("silent" as const),
          checkHost: () => Effect.succeed("answered" as const),
        }),
      );

      const connectivityLayer = Layer.succeed(
        Connectivity.Connectivity,
        Connectivity.Connectivity.of({
          status: SubscriptionRef.get(network),
          changes: SubscriptionRef.changes(network),
        }),
      );

      const wakeupsLayer = Layer.succeed(
        ConnectionWakeups.ConnectionWakeups,
        ConnectionWakeups.ConnectionWakeups.of({
          changes: Stream.empty,
        }),
      );

      const supervisor = yield* EnvironmentSupervisor.make(TARGET_ENTRY, {
        initiallyDesired: true,
        wsRolloverMs: 60_000,
      }).pipe(Effect.provide(Layer.mergeAll(driverLayer, connectivityLayer, wakeupsLayer)));

      yield* TestClock.adjust("100 millis");
      expect(Option.getOrNull(yield* SubscriptionRef.get(supervisor.session))).toBe(sessions[0]);

      // First rollover fails: keep original session connected.
      yield* TestClock.adjust("60 seconds");
      expect((yield* SubscriptionRef.get(supervisor.state)).phase).toBe("connected");
      expect(Option.getOrNull(yield* SubscriptionRef.get(supervisor.session))).toBe(sessions[0]);

      // Retry after 15s succeeds and swaps to the new session.
      yield* TestClock.adjust("15 seconds");
      expect((yield* SubscriptionRef.get(supervisor.state)).phase).toBe("connected");
      expect(Option.getOrNull(yield* SubscriptionRef.get(supervisor.session))).toBe(sessions[1]);
    }),
  );
});
