const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/;

export type ActiveModelConnection =
  | { type: "credential"; id: string }
  | { type: "env"; name: string }
  | undefined;

/**
 * Derive quota identity from trusted OpenCode connection metadata.
 * Credential IDs distinguish saved sign-ins without exposing their secrets.
 * Environment/config-only providers retain the provider bucket because their
 * underlying account cannot be identified safely from the plugin API.
 */
export function resolveModelQuotaAccountId(provider: string, connection: ActiveModelConnection): string {
  if (typeof provider !== "string" || !IDENTIFIER.test(provider)) {
    throw new Error("Provider ID must be a safe 1–160 character identifier.");
  }
  if (!connection) return provider;
  if (connection.type === "credential") {
    if (typeof connection.id !== "string" || connection.id.length > 149 || !IDENTIFIER.test(connection.id)) {
      throw new Error("Credential connection ID is invalid.");
    }
    return "credential:" + connection.id;
  }
  if (connection.type === "env") {
    if (typeof connection.name !== "string" || !/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(connection.name)) {
      throw new Error("Environment connection name is invalid.");
    }
    return provider;
  }
  return provider;
}

/** Return a UI-safe account label without displaying a complete credential record ID. */
export function formatQuotaAccountLabel(accountId: string, provider: string): string {
  if (accountId === provider) return "provider default";
  const prefix = "credential:";
  if (accountId.startsWith(prefix)) {
    const id = accountId.slice(prefix.length);
    return "saved sign-in · …" + id.slice(-6);
  }
  return "separate account";
}

/** A failed host identity lookup must not be treated as a verified provider-default account. */
export function isQuotaAccountIdentityAvailable(unavailableProviders: ReadonlySet<string>, provider: string): boolean {
  return !unavailableProviders.has(provider);
}

/**
 * Resolve the account bucket for a usage event only while the host identity is
 * verifiably available. The availability check is repeated after the async
 * lookup because a failed/concurrent refresh may invalidate identity meanwhile.
 * Fail closed: callers should omit the usage record instead of guessing a bucket.
 */
export async function resolveVerifiedUsageAccountId(
  provider: string,
  resolveAccountId: (provider: string) => Promise<string>,
  isAvailable: (provider: string) => boolean,
): Promise<string | undefined> {
  if (!isAvailable(provider)) return undefined;
  try {
    const accountId = await resolveAccountId(provider);
    if (!isAvailable(provider)) return undefined;
    if (typeof accountId !== "string" || !IDENTIFIER.test(accountId)) return undefined;
    return accountId;
  } catch {
    return undefined;
  }
}

