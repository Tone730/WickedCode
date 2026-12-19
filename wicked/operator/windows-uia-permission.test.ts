import { describe, expect, test } from "bun:test";
import { createTemporaryWindowsUiaPermission } from "./windows-uia-permission";

describe("temporary Windows UIA permission", () => {
  test("expires automatically after its bounded grant duration", () => {
    let now = 10_000;
    const permission = createTemporaryWindowsUiaPermission(60_000, () => now);
    expect(permission.isAuthorized()).toBe(false);
    expect(permission.grant()).toBe(70_000);
    expect(permission.isAuthorized()).toBe(true);
    now = 69_999;
    expect(permission.isAuthorized()).toBe(true);
    now = 70_000;
    expect(permission.isAuthorized()).toBe(false);
  });

  test("revocation invalidates a grant immediately", () => {
    const permission = createTemporaryWindowsUiaPermission(60_000);
    permission.grant();
    expect(permission.isAuthorized()).toBe(true);
    permission.revoke();
    expect(permission.isAuthorized()).toBe(false);
    expect(permission.expiresAt).toBe(0);
  });

  test("a later grant replaces the previous expiry", () => {
    let now = 1_000;
    const permission = createTemporaryWindowsUiaPermission(5_000, () => now);
    permission.grant();
    now = 3_000;
    expect(permission.grant()).toBe(8_000);
    now = 6_000;
    expect(permission.isAuthorized()).toBe(true);
  });

  test("rejects unbounded or invalid durations", () => {
    expect(() => createTemporaryWindowsUiaPermission(0)).toThrow();
    expect(() => createTemporaryWindowsUiaPermission(16 * 60_000)).toThrow();
    expect(() => createTemporaryWindowsUiaPermission(1.5)).toThrow();
  });
});
