import { createRemoteJWKSet, errors, jwtVerify, type JWTPayload } from "jose";
import { config } from "./config.js";
import { GatewayError } from "./errors.js";

export interface Agent {
  id: string;
  regions: string[];
}

const jwks = createRemoteJWKSet(new URL(config.oidc.jwksUrl));

/** Verifies the bearer token and returns the agent it was issued to. */
export async function authenticate(authorization: string | undefined): Promise<Agent> {
  const token = authorization?.match(/^Bearer +(\S+)$/i)?.[1];
  if (!token) throw new GatewayError("UNAUTHENTICATED", "A bearer access token is required.");

  const claims = await verify(token);
  if (typeof claims.azp !== "string" || !claims.azp) {
    throw new GatewayError("UNAUTHENTICATED", "The access token does not identify a client.");
  }
  const regions = Array.isArray(claims.regions) ? claims.regions : [];
  return { id: claims.azp, regions: regions.filter((r) => typeof r === "string") };
}

async function verify(token: string): Promise<JWTPayload> {
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: config.oidc.issuer,
      audience: config.oidc.audience,
      algorithms: ["RS256"],
      requiredClaims: ["exp"],
    });
    return payload;
  } catch (error) {
    if (isKeyFetchFailure(error)) {
      console.error("could not fetch signing keys:", error);
      throw new GatewayError("AUTH_UNAVAILABLE", "The identity provider is unreachable.", true);
    }
    const reason = error instanceof errors.JWTExpired ? "has expired" : "is invalid";
    throw new GatewayError("UNAUTHENTICATED", `The access token ${reason}.`);
  }
}

/** An identity provider outage says nothing about the token, so it is not a 401. */
function isKeyFetchFailure(error: unknown): boolean {
  return (
    !(error instanceof errors.JOSEError) ||
    error instanceof errors.JWKSTimeout ||
    error instanceof errors.JWKSInvalid ||
    error.code === errors.JOSEError.code
  );
}
