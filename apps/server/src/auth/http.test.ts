import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { vi } from "vite-plus/test";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  AuthTokenExchangeGrantType,
  AuthEnvironmentBootstrapTokenType,
  AuthAccessTokenType,
  EnvironmentHttpApi,
  type ManagedPolicyDocument,
} from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Etag from "effect/http/Etag";
import * as HttpPlatform from "effect/http/HttpPlatform";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpRouter from "effect/http/HttpRouter";

import * as ServerConfig from "../config.ts";
import * as ServerEnvironment from "../environment/ServerEnvironment.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as EnvironmentAuth from "./EnvironmentAuth.ts";
import { makeDpopKey } from "./dpop.testkit.ts";
import * as ServerSecretStore from "./ServerSecretStore.ts";
import * as AuthHttp from "./http.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";

const DEV_TOKEN = "reusable-dev-auth-token-that-is-long-enough";
class AuthTestApi extends HttpApi.make("environment").add(EnvironmentHttpApi.groups.auth) {}

const layerConfig = Layer.effect(
  ServerConfig.ServerConfig,
  Effect.gen(function* () {
    const config = yield* ServerConfig.ServerConfig;
    return {
      ...config,
      mode: "web",
      devUrl: new URL("http://127.0.0.1:5173"),
      devAuthToken: Redacted.make(DEV_TOKEN),
    } satisfies ServerConfig.ServerConfig["Service"];
  }),
).pipe(Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "t3-auth-http-test-" })));

const environmentAuthWith = (policy?: ManagedPolicyDocument) =>
  EnvironmentAuth.layer.pipe(
    Layer.provide(ManagedPolicy.layerTest(policy)),
    Layer.provide(SqlitePersistence.layerMemory),
    Layer.provide(ServerSecretStore.layer),
    Layer.provide(ServerEnvironment.layerIdentity),
    Layer.provide(layerConfig),
  );
const routesWith = (policy?: ManagedPolicyDocument) =>
  HttpApiBuilder.layer(AuthTestApi).pipe(
    Layer.provide(AuthHttp.layer),
    Layer.provide(AuthHttp.layerAuthenticatedAuth),
    Layer.provideMerge(environmentAuthWith(policy)),
    Layer.provide(layerConfig),
    Layer.provideMerge(
      HttpPlatform.layer.pipe(
        Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
        Layer.provideMerge(Etag.layerWeak),
      ),
    ),
    Layer.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
  );

const layerRoutes = routesWith();

const encodeJson = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));
const postJson = (path: string, body: unknown, headers?: Readonly<Record<string, string>>) =>
  new Request(`http://127.0.0.1${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: encodeJson(body),
  });

it.effect("sets the selected browser session cookies through the HTTP route", () =>
  Effect.gen(function* () {
    const random = yield* SecureRandom.SecureRandom;
    const unusedSecretStore = ServerSecretStore.ServerSecretStore.of({
      get: () => Effect.succeedNone,
      set: () => Effect.void,
      create: () => Effect.void,
      getOrCreateRandom: () => Effect.die("Not used by these routes."),
      remove: () => Effect.void,
    });
    const requestContext = Context.make(SecureRandom.SecureRandom, random).pipe(
      Context.add(ServerSecretStore.ServerSecretStore, unusedSecretStore),
    );
    return yield* Effect.acquireUseRelease(
      Effect.sync(
        () =>
          [
            HttpRouter.toWebHandler(layerRoutes, { disableLogger: true }),
            HttpRouter.toWebHandler(layerRoutes, { disableLogger: true }),
          ] as const,
      ),
      ([environmentA, environmentB]) =>
        Effect.promise(async () => {
          const devResponse = await environmentA.handler(
            postJson("/api/auth/browser-session", { credential: DEV_TOKEN }),
            requestContext,
          );
          expect(devResponse.status).toBe(200);
          const retiredScopeResponse = await environmentA.handler(
            new Request("http://127.0.0.1/oauth/token", {
              method: "POST",
              body: new URLSearchParams({
                grant_type: AuthTokenExchangeGrantType,
                subject_token: DEV_TOKEN,
                subject_token_type: AuthEnvironmentBootstrapTokenType,
                requested_token_type: AuthAccessTokenType,
                scope: "review:write",
              }),
            }),
            requestContext,
          );
          expect(retiredScopeResponse.status).toBe(400);
          expect(await retiredScopeResponse.json()).toMatchObject({ reason: "invalid_scope" });

          const devCookies = devResponse.headers.getSetCookie();
          const devCookie = devCookies.find((cookie) => cookie.startsWith("t3_dev_session_"));
          expect(devCookie).toContain("HttpOnly");
          expect(devCookie).toContain(`=${DEV_TOKEN};`);
          expect(devCookies).toContainEqual(
            expect.stringMatching(/^t3_session_[^=]*=;.*Max-Age=0/),
          );
          expect(devCookies.filter((cookie) => /;\s*Secure/i.test(cookie))).toEqual([]);
          const httpsResponse = await environmentA.handler(
            postJson(
              "/api/auth/browser-session",
              { credential: DEV_TOKEN },
              { "x-forwarded-proto": "https" },
            ),
            requestContext,
          );
          const httpsCookies = httpsResponse.headers.getSetCookie();
          expect(httpsCookies).toHaveLength(2);
          for (const cookie of httpsCookies) expect(cookie).toMatch(/;\s*Secure/i);
          const devCookieHeader = devCookie?.split(";", 1)[0] ?? "";
          const environmentBSession = await environmentB.handler(
            new Request("http://127.0.0.1/api/auth/session", {
              headers: { cookie: devCookieHeader },
            }),
            requestContext,
          );
          expect(environmentBSession.status).toBe(200);
          expect(await environmentBSession.json()).toMatchObject({ authenticated: true });

          const pairingResponse = await environmentA.handler(
            postJson(
              "/api/auth/pairing-token",
              { scopes: ["orchestration:read"] },
              { cookie: devCookieHeader },
            ),
            requestContext,
          );
          expect(pairingResponse.status).toBe(200);
          const pairing = (await pairingResponse.json()) as { credential: string };
          const restrictedResponse = await environmentA.handler(
            postJson("/api/auth/browser-session", { credential: pairing.credential }),
            requestContext,
          );
          expect(restrictedResponse.status).toBe(200);
          const restrictedCookies = restrictedResponse.headers.getSetCookie();
          expect(restrictedCookies).toHaveLength(1);
          expect(restrictedCookies[0]).toMatch(/^t3_session_/);
          expect(restrictedCookies[0]).not.toContain("t3_dev_session_");
        }),
      ([environmentA, environmentB]) =>
        Effect.promise(() => Promise.all([environmentA.dispose(), environmentB.dispose()])),
    );
  }).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
);

// The web handler runs on its own runtime, so proofs need wall-clock time.
it.live("checks token-endpoint DPoP proofs without writing replay state", () =>
  Effect.gen(function* () {
    const random = yield* SecureRandom.SecureRandom;
    const written: Array<string> = [];
    const recordingSecretStore = ServerSecretStore.ServerSecretStore.of({
      get: () => Effect.succeedNone,
      set: () => Effect.void,
      create: (name) => Effect.sync(() => void written.push(name)),
      getOrCreateRandom: () => Effect.die("Not used by these routes."),
      remove: () => Effect.void,
    });
    const requestContext = Context.make(SecureRandom.SecureRandom, random).pipe(
      Context.add(ServerSecretStore.ServerSecretStore, recordingSecretStore),
    );
    const url = "http://127.0.0.1/oauth/token";
    const key = makeDpopKey();
    const iat = Math.floor((yield* DateTime.now).epochMilliseconds / 1_000);
    const tokenRequest = (subjectToken: string, proof: string) =>
      new Request(url, {
        method: "POST",
        headers: { host: "127.0.0.1", dpop: proof },
        body: new URLSearchParams({
          grant_type: AuthTokenExchangeGrantType,
          subject_token: subjectToken,
          subject_token_type: AuthEnvironmentBootstrapTokenType,
          requested_token_type: AuthAccessTokenType,
        }),
      });
    return yield* Effect.acquireUseRelease(
      Effect.sync(() => HttpRouter.toWebHandler(layerRoutes, { disableLogger: true })),
      (environment) =>
        Effect.promise(async () => {
          const unknownToken = await environment.handler(
            tokenRequest("not-a-pairing-token", key.sign({ method: "POST", url, token: "", iat })),
            requestContext,
          );
          expect(unknownToken.status).toBe(401);
          expect(await unknownToken.json()).not.toHaveProperty("dpopFailureReason");

          const accepted = await environment.handler(
            tokenRequest(DEV_TOKEN, key.sign({ method: "POST", url, token: "", iat })),
            requestContext,
          );
          expect(accepted.status).toBe(200);
          expect(await accepted.json()).toMatchObject({ token_type: "DPoP" });

          const badProof = await environment.handler(
            tokenRequest(DEV_TOKEN, "not-a-proof"),
            requestContext,
          );
          expect(badProof.status).toBe(401);
          expect(badProof.headers.get("www-authenticate")).toBe("DPoP");
          expect(written).toEqual([]);
        }),
      (environment) => Effect.promise(() => environment.dispose()),
    );
  }).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
);

it.live("bootstraps an ordinary browser or bearer session with a managed JWT", () =>
  Effect.gen(function* () {
    const random = yield* SecureRandom.SecureRandom;
    const store = yield* ServerSecretStore.ServerSecretStore;
    const context = Context.make(SecureRandom.SecureRandom, random).pipe(
      Context.add(ServerSecretStore.ServerSecretStore, store),
    );
    const issuer = "https://identity.example.test";
    const email = "owner@example.test";
    const jwt = {
      issuer,
      jwksUrl: issuer + "/keys",
      audience: ["console"],
      allowedIdentities: [email],
    };
    const server = HttpRouter.toWebHandler(
      routesWith({ schemaVersion: 1, organization: "Test", auth: { jwt } }),
      { disableLogger: true },
    );
    yield* Effect.promise(async () => {
      const key = await generateKeyPair("ES256");
      const jwk = { ...(await exportJWK(key.publicKey)), kid: "test" };
      const token = await new SignJWT({ email })
        .setIssuer(issuer)
        .setAudience("console")
        .setExpirationTime("1h")
        .setProtectedHeader({ kid: "test", alg: "ES256" })
        .sign(key.privateKey);
      const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
        expect(String(input)).toBe(jwt.jwksUrl);
        return Response.json({ keys: [jwk] });
      });
      const endpoint = "http://192.0.2.1/api/auth/";
      const headers = { authorization: "Bearer " + token };
      try {
        for (const authorization of [
          "Bearer stale.session",
          "DPoP stale.session",
          "Bearer e30.e30.AA",
        ]) {
          const state = await server.handler(
            new Request(endpoint + "session", { headers: { authorization } }),
            context,
          );
          expect(state.status).toBe(200);
          expect(await state.json()).toMatchObject({ authenticated: false });
          expect(state.headers.getSetCookie()).toHaveLength(0);
          const exchange = await server.handler(
            new Request(endpoint + "jwt/token", { method: "POST", headers: { authorization } }),
            context,
          );
          expect(exchange.status).toBe(401);
        }
        const crossOrigin = await server.handler(
          new Request(endpoint + "session", {
            headers: { ...headers, origin: "https://untrusted.example" },
          }),
          context,
        );
        expect(await crossOrigin.json()).toMatchObject({ authenticated: false });
        expect(crossOrigin.headers.getSetCookie()).toHaveLength(0);
        for (const document of [
          { schemaVersion: 1 as const, organization: "Test", auth: { jwt: { issuer: null } } },
          {
            schemaVersion: 1 as const,
            organization: "Test",
            auth: { jwt },
            limits: { clients: ["local-browser"] as const },
          },
        ]) {
          const restricted = HttpRouter.toWebHandler(routesWith(document), { disableLogger: true });
          try {
            const state = await restricted.handler(
              new Request(endpoint + "session", { headers }),
              context,
            );
            expect(await state.json()).toMatchObject({ authenticated: false });
            const exchange = await restricted.handler(
              new Request(endpoint + "jwt/token", { method: "POST", headers }),
              context,
            );
            expect(exchange.status).toBe(401);
            if (!document.limits) {
              const paired = await restricted.handler(
                postJson("/api/auth/browser-session", { credential: DEV_TOKEN }),
                context,
              );
              expect(paired.status).toBe(200);
            }
          } finally {
            await restricted.dispose();
          }
        }
        const session = await server.handler(
          new Request(endpoint + "session", { headers }),
          context,
        );
        expect(session.status).toBe(200);
        expect(await session.json()).toMatchObject({
          authenticated: true,
          sessionMethod: "browser-session-cookie",
        });
        const cookie = session.headers.getSetCookie()[0]?.split(";")[0] ?? "";
        expect(cookie).toMatch(/^t3_session_/);
        const reload = await server.handler(
          new Request(endpoint + "session", { headers: { cookie } }),
          context,
        );
        expect(await reload.json()).toMatchObject({ authenticated: true });
        expect(reload.headers.getSetCookie()).toEqual([]);
        const ticket = await server.handler(
          new Request(endpoint + "websocket-ticket", { method: "POST", headers: { cookie } }),
          context,
        );
        expect(ticket.status).toBe(200);
        const exchange = await server.handler(
          new Request(endpoint + "jwt/token", { method: "POST", headers }),
          context,
        );
        expect(exchange.status).toBe(200);
        const { access_token } = (await exchange.json()) as { access_token: string };
        const bearer = await server.handler(
          new Request(endpoint + "session", {
            headers: { authorization: "Bearer " + access_token },
          }),
          context,
        );
        expect(await bearer.json()).toMatchObject({
          authenticated: true,
          sessionMethod: "bearer-access-token",
        });
        const missing = await server.handler(
          new Request(endpoint + "session?token=" + token),
          context,
        );
        expect(await missing.json()).toMatchObject({ authenticated: false });
      } finally {
        fetcher.mockRestore();
        await server.dispose();
      }
    });
  }).pipe(
    Effect.provide(
      ServerSecretStore.layer.pipe(
        Layer.provideMerge(layerConfig),
        Layer.provideMerge(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
      ),
    ),
  ),
);
