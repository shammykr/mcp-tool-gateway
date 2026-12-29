function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 8088),
  databaseUrl: required("DATABASE_URL"),
  policyDir: process.env.POLICY_DIR ?? "policies",
  oidc: {
    issuer: required("OIDC_ISSUER"),
    audience: required("OIDC_AUDIENCE"),
    // Separate from the issuer because the gateway may reach the identity
    // provider on a different (internal) address than its clients do.
    jwksUrl: required("OIDC_JWKS_URL"),
  },
};
