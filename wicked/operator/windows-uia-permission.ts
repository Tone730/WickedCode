export interface TemporaryWindowsUiaPermission {
  grant(): number;
  isAuthorized(): boolean;
  revoke(): void;
  readonly expiresAt: number;
}

/** In-memory, non-persistent permission with a bounded lifetime. */
export function createTemporaryWindowsUiaPermission(
  durationMs = 5 * 60_000,
  now: () => number = Date.now,
): TemporaryWindowsUiaPermission {
  if (!Number.isSafeInteger(durationMs) || durationMs < 1_000 || durationMs > 15 * 60_000) {
    throw new Error("Windows UIA permission duration must be between one second and fifteen minutes.");
  }
  let expiresAt = 0;
  return {
    grant() {
      expiresAt = now() + durationMs;
      return expiresAt;
    },
    isAuthorized() {
      return expiresAt > now();
    },
    revoke() {
      expiresAt = 0;
    },
    get expiresAt() {
      return expiresAt;
    },
  };
}
