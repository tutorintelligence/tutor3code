import { describe, expect, it, vi } from "vite-plus/test";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { createManagedJwtVerifier } from "./managedJwt.ts";

const issuer = "https://identity.example.com";
const policy = {
  issuer,
  audience: ["console"],
  allowedIdentities: ["owner@example.com"],
  expectClaims: { token_use: "id", email_verified: true },
};
const claims = {
  iss: issuer,
  aud: "console",
  exp: Math.floor(vi.getRealSystemTime() / 1000) + 3600,
  email: "owner@example.com",
  token_use: "id",
  email_verified: true,
};
const key = await generateKeyPair("RS256");
const other = await generateKeyPair("ES256");
async function signed(
  payload: Record<string, unknown>,
  kid = "first",
  alg = "RS256",
  privateKey = key.privateKey,
) {
  return "Bearer " + (await new SignJWT(payload).setProtectedHeader({ alg, kid }).sign(privateKey));
}
const initialJwk = { ...(await exportJWK(key.publicKey)), kid: "first", alg: "RS256" };
const rotatedJwk = { ...(await exportJWK(other.publicKey)), kid: "second", alg: "ES256" };
function idp() {
  let jwks = [initialJwk];
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    if (String(input) === issuer + "/.well-known/openid-configuration")
      return Response.json({ issuer, jwks_uri: issuer + "/keys" });
    if (String(input) === issuer + "/keys") return Response.json({ keys: jwks });
    throw new Error("unexpected endpoint");
  });
  return {
    fetcher,
    rotate: () => {
      jwks = [rotatedJwk];
    },
  };
}

describe("managed JWT sign-in", () => {
  it("admits a signed ID token, preserves boolean types and caches discovery and keys", async () => {
    const { fetcher } = idp();
    const verify = createManagedJwtVerifier(policy, fetcher);
    const headers = { authorization: await signed(claims) };
    expect(await verify(headers)).toContain(claims.email);
    await verify(headers);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it.each([
    ["issuer", { iss: "https://other.example" }],
    ["audience", { aud: "other" }],
    ["wrong audience claim", { aud: undefined, client_id: "console" }],
    ["missing expected claim", { token_use: undefined }],
    ["access token", { token_use: "access" }],
    ["unverified email", { email_verified: false }],
    ["string boolean", { email_verified: "true" }],
    ["identity", { email: "other@example.com" }],
    ["expiry", { exp: 1 }],
    ["missing expiry", { exp: undefined }],
    ["early", { nbf: claims.exp }],
  ])("rejects an incorrect %s", async (_reason, updates) => {
    const verify = createManagedJwtVerifier(policy, idp().fetcher);
    await expect(
      verify({ authorization: await signed({ ...claims, ...updates }) }),
    ).rejects.toThrow();
  });
  it("uses only the configured header, including with a custom audience claim", async () => {
    const verify = createManagedJwtVerifier(
      {
        ...policy,
        tokenHeader: "X-Identity",
        audienceClaim: "client_id",
        jwksUrl: issuer + "/keys",
      },
      idp().fetcher,
    );
    const token = await signed({ ...claims, client_id: "console" });
    expect(
      await verify({ authorization: token, cookie: token, ":path": "/?token=" + token }),
    ).toBeUndefined();
    expect(await verify({ "x-identity": token })).toContain(claims.email);
    await expect(verify({ "x-identity": await signed(claims) })).rejects.toThrow();
  });
  it("rejects unknown signers and algorithms", async () => {
    const verify = createManagedJwtVerifier(policy, idp().fetcher);
    const wrong = await generateKeyPair("RS256");
    await expect(
      verify({ authorization: await signed(claims, "first", "RS256", wrong.privateKey) }),
    ).rejects.toThrow();
    await expect(verify({ authorization: await signed(claims, "missing") })).rejects.toThrow();
    for (const alg of ["none", "HS256"]) {
      const header = Buffer.from(JSON.stringify({ alg, kid: "first" })).toString("base64url");
      await expect(verify({ authorization: "Bearer " + header + ".e30.AA" })).rejects.toThrow();
    }
  });
  it("refreshes keys after rotation and limits requests for unknown key IDs", async () => {
    const provider = idp();
    const verify = createManagedJwtVerifier(policy, provider.fetcher);
    const token = await signed(claims, "second", "ES256", other.privateKey);
    await verify({ authorization: await signed(claims) });
    provider.rotate();
    await expect(verify({ authorization: token })).rejects.toThrow();
    expect(provider.fetcher).toHaveBeenCalledTimes(2);
    const now = vi.getRealSystemTime();
    const monotonic = vi.spyOn(performance, "now").mockReturnValue(performance.now() + 31_000);
    const clock = vi.spyOn(Date, "now").mockReturnValue(now + 31_000);
    try {
      expect(await verify({ authorization: token })).toContain(claims.email);
    } finally {
      clock.mockRestore();
      monotonic.mockRestore();
    }
    expect(provider.fetcher).toHaveBeenCalledTimes(3);
  });
  it.each([
    { issuer: "http://identity.example.test" },
    { issuer: "https://user@identity.example.test" },
    { issuer: "https://identity.example.test?pool=1" },
    { jwksUrl: "http://identity.example.test/keys" },
    { tokenHeader: "Cookie" },
    { tokenHeader: "set-cookie" },
    { tokenHeader: "proxy-authorization" },
    { tokenHeader: "bad header" },
  ])("validates the configured endpoints and header %#", (settings) => {
    expect(() => createManagedJwtVerifier({ ...policy, ...settings })).toThrow();
  });
  it("fails closed on invalid policy, discovery, or unavailable keys", async () => {
    expect(() => createManagedJwtVerifier({ ...policy, issuer: undefined })).toThrow();
    const token = await signed(claims);
    for (const reply of [
      () => Response.json({ issuer: "wrong", jwks_uri: issuer + "/keys" }),
      () => new Response(null, { status: 503 }),
    ]) {
      const verify = createManagedJwtVerifier(policy, async () => reply());
      await expect(verify({ authorization: token })).rejects.toThrow();
    }
  });
});
