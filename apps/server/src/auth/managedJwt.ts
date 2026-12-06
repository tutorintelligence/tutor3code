import { TrimmedNonEmptyString } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { createRemoteJWKSet, customFetch, decodeProtectedHeader, errors, jwtVerify } from "jose";

const policySchema = Schema.Struct({
  issuer: TrimmedNonEmptyString,
  jwksUrl: Schema.optionalKey(TrimmedNonEmptyString),
  tokenHeader: Schema.optionalKey(TrimmedNonEmptyString),
  audience: Schema.NonEmptyArray(TrimmedNonEmptyString),
  audienceClaim: Schema.optionalKey(TrimmedNonEmptyString),
  expectClaims: Schema.optionalKey(
    Schema.Record(Schema.String, Schema.Union([Schema.String, Schema.Boolean, Schema.Finite])),
  ),
  identityClaim: Schema.optionalKey(TrimmedNonEmptyString),
  allowedIdentities: Schema.NonEmptyArray(TrimmedNonEmptyString),
  clockSkewSeconds: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
});

class JwtPolicyError extends Schema.TaggedError<JwtPolicyError>()("JwtPolicyError", {
  message: Schema.String,
}) {}

export function jwtFailureReason(error: unknown): string {
  if (Schema.is(JwtPolicyError)(error)) return error.message;
  if (error instanceof errors.JOSEError) return error.code;
  return "identity provider unavailable";
}

function httpsUrl(value: string): URL {
  const url = URL.parse(value);
  if (!url || url.protocol !== "https:" || url.username || url.password || url.hash) {
    throw new JwtPolicyError({ message: "JWT policy requires a secure HTTPS endpoint" });
  }
  return url;
}

// A single verifier per server shares discovery and the JWKS cache across all clients.
export function createManagedJwtVerifier(raw: unknown, fetcher: typeof fetch = fetch) {
  const policy = Schema.decodeUnknownOption(policySchema)(raw, { onExcessProperty: "error" });
  if (policy._tag === "None") throw new JwtPolicyError({ message: "invalid auth.jwt policy" });
  const config = policy.value;
  const issuer = httpsUrl(config.issuer);
  if (issuer.search) throw new JwtPolicyError({ message: "invalid issuer URL" });
  const header = (config.tokenHeader ?? "authorization").toLowerCase();
  if (
    !/^[a-z0-9-]+$/.test(header) ||
    ["cookie", "set-cookie", "proxy-authorization"].includes(header)
  ) {
    throw new JwtPolicyError({ message: "invalid identity token header" });
  }
  const jwksUrl = config.jwksUrl === undefined ? undefined : httpsUrl(config.jwksUrl);
  const cooldown = 30_000;
  const nextFetch = new Map<string, number>();
  const fetchJson: typeof fetch = async (input, init) => {
    const endpoint = String(input);
    if (performance.now() < (nextFetch.get(endpoint) ?? 0))
      throw new JwtPolicyError({ message: "identity provider retry cooldown" });
    nextFetch.set(endpoint, performance.now() + cooldown);
    const response = await fetcher(input, {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new JwtPolicyError({ message: "identity provider returned an error" });
    return response;
  };
  let keys: Promise<ReturnType<typeof createRemoteJWKSet>> | undefined;
  async function resolveKeys() {
    let url = jwksUrl;
    if (!url) {
      const response = await fetchJson(
        config.issuer.replace(/\/$/, "") + "/.well-known/openid-configuration",
      );
      const metadata: unknown = await response.json();
      if (
        !metadata ||
        typeof metadata !== "object" ||
        !("issuer" in metadata) ||
        metadata.issuer !== config.issuer ||
        !("jwks_uri" in metadata) ||
        typeof metadata.jwks_uri !== "string"
      ) {
        throw new JwtPolicyError({ message: "invalid OIDC discovery metadata" });
      }
      url = httpsUrl(metadata.jwks_uri);
    }
    return createRemoteJWKSet(url, { cooldownDuration: cooldown, [customFetch]: fetchJson });
  }
  return async (
    headers: Readonly<Record<string, string | undefined>>,
  ): Promise<string | undefined> => {
    const value = headers[header];
    if (value === undefined) return undefined;
    const token = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(value)?.[1];
    if (!token) throw new JwtPolicyError({ message: "expected a signed bearer JWT" });
    const { alg, kid } = decodeProtectedHeader(token);
    if ((alg !== "RS256" && alg !== "ES256") || typeof kid !== "string" || !kid) {
      throw new JwtPolicyError({ message: "unsupported signing algorithm or missing key ID" });
    }
    keys ??= resolveKeys().catch((error: unknown) => {
      keys = undefined;
      throw error;
    });
    const audienceClaim = config.audienceClaim ?? "aud";
    const identityClaim = config.identityClaim ?? "email";
    const { payload } = await jwtVerify(token, await keys, {
      algorithms: ["RS256", "ES256"],
      issuer: config.issuer,
      requiredClaims: ["exp", audienceClaim, identityClaim],
      clockTolerance: config.clockSkewSeconds ?? 60,
    });
    const aud = Object.hasOwn(payload, audienceClaim) ? payload[audienceClaim] : undefined;
    const audiences = typeof aud === "string" ? [aud] : aud;
    if (
      !Array.isArray(audiences) ||
      !audiences.every((a) => typeof a === "string") ||
      !config.audience.some((a) => audiences.includes(a))
    ) {
      throw new JwtPolicyError({ message: "unexpected token audience" });
    }
    for (const [claim, expected] of Object.entries(config.expectClaims ?? {})) {
      if (!Object.hasOwn(payload, claim) || payload[claim] !== expected)
        throw new JwtPolicyError({ message: "expected claim mismatch" });
    }
    const identity = Object.hasOwn(payload, identityClaim) ? payload[identityClaim] : undefined;
    if (typeof identity !== "string" || !config.allowedIdentities.includes(identity)) {
      throw new JwtPolicyError({ message: "identity outside allowlist" });
    }
    return "jwt:" + JSON.stringify([config.issuer, identity]);
  };
}
