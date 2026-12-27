import { describe, expect, test } from "bun:test";
import { evaluateBrowserAction, evaluateBrowserRedirect, type BrowserAutomationPolicy } from "./browser-automation-policy";

const policy: BrowserAutomationPolicy = {
  enabled: true,
  allowedDomains: [{ hostname: "example.com", includeSubdomains: true }],
  allowDownloads: true, allowUploads: true, allowPurchases: true, allowAccountChanges: true,
};

describe("browser automation policy", () => {
  test("allows observation only on explicitly approved domains", () => {
    expect(evaluateBrowserAction(policy, { url: "https://docs.example.com/guide", action: "observe" }).decision).toBe("allow");
    expect(evaluateBrowserAction(policy, { url: "https://example.net", action: "observe" }).decision).toBe("deny");
  });
  test("requires exact fresh confirmation for consequential actions", () => {
    const request = { url: "https://example.com/checkout", action: "purchase" as const };
    expect(evaluateBrowserAction(policy, request)).toMatchObject({ decision: "confirm", requiresFreshConfirmation: true });
    expect(evaluateBrowserAction(policy, { ...request, confirmed: true }).decision).toBe("allow");
  });
  test("blocks credential entry, embedded credentials, and non-HTTPS targets", () => {
    expect(evaluateBrowserAction(policy, { url: "https://example.com", action: "credential-entry" }).decision).toBe("deny");
    expect(evaluateBrowserAction(policy, { url: "https://user:pass@example.com", action: "observe" }).decision).toBe("deny");
    expect(evaluateBrowserAction(policy, { url: "http://example.com", action: "observe" }).decision).toBe("deny");
  });
  test("blocks local, private, and IP-literal destinations", () => {
    for (const url of ["http://localhost:3000", "https://127.0.0.1", "https://192.168.1.2", "https://10.0.0.4", "https://service.internal", "https://[::1]"]) {
      expect(evaluateBrowserAction(policy, { url, action: "observe" }).decision).toBe("deny");
    }
  });
  test("gates file transfer and account operations independently", () => {
    expect(evaluateBrowserAction({ ...policy, allowUploads: false }, { url: "https://example.com", action: "upload" }).decision).toBe("deny");
    expect(evaluateBrowserAction({ ...policy, allowDownloads: false }, { url: "https://example.com", action: "download" }).decision).toBe("deny");
    expect(evaluateBrowserAction({ ...policy, allowAccountChanges: false }, { url: "https://example.com", action: "account-change" }).decision).toBe("deny");
  });
  test("does not carry approval across a cross-origin redirect", () => {
    expect(evaluateBrowserRedirect(policy, "https://example.com/start", "https://docs.example.com/next"))
      .toMatchObject({ decision: "confirm", requiresFreshConfirmation: true });
    expect(evaluateBrowserRedirect(policy, "https://example.com/start", "https://evil.test/"))
      .toMatchObject({ decision: "deny" });
  });
  test("disables all actions when the feature is disabled", () => {
    expect(evaluateBrowserAction({ ...policy, enabled: false }, { url: "https://example.com", action: "observe" }).decision).toBe("deny");
  });
});
