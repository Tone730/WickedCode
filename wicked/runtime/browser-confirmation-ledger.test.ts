import { describe, expect, test } from "bun:test";
import { BrowserConfirmationLedger } from "./browser-confirmation-ledger";
import type { BrowserAutomationPolicy } from "./browser-automation-policy";

const policy: BrowserAutomationPolicy = {
  enabled: true,
  allowedDomains: [{ hostname: "example.com" }],
  allowDownloads: true,
  allowUploads: true,
  allowPurchases: true,
  allowAccountChanges: true,
};

describe("browser confirmation ledger", () => {
  test("issues a short-lived ticket only for an allowed high-impact action", () => {
    const ledger = new BrowserConfirmationLedger(() => "ticket-1", 30_000);
    const ticket = ledger.issue(policy, { url: "https://example.com/pay", action: "purchase" }, "session-a", 1000);
    expect(ticket).toMatchObject({ id: "ticket-1", action: "purchase", canonicalUrl: "https://example.com/pay", expiresAt: 31_000 });
    expect(ledger.size).toBe(1);
  });

  test("consumes a ticket once and binds it to exact action and URL", () => {
    const ledger = new BrowserConfirmationLedger(() => "ticket-2");
    const request = { url: "https://example.com/checkout", action: "submit-form" as const };
    const ticket = ledger.issue(policy, request, "session-a", 10_000)!;
    expect(ledger.consume(ticket, { ...request, url: "https://example.com/other" }, "session-a", 10_001)).toBeUndefined();
    expect(ledger.consume(ticket, request, "session-a", 10_002)).toBeUndefined();
  });

  test("allows one exact use and rejects replay", () => {
    const ledger = new BrowserConfirmationLedger(() => "ticket-3");
    const request = { url: "https://example.com/file", action: "download" as const };
    const ticket = ledger.issue(policy, request, "session-a", 0)!;
    expect(ledger.consume(ticket, request, "session-a", 1)).toMatchObject({ confirmed: true, action: "download" });
    expect(ledger.consume(ticket, request, "session-a", 2)).toBeUndefined();
  });

  test("rejects expired, disabled, unapproved, low-impact, and insecure requests", () => {
    const ledger = new BrowserConfirmationLedger(() => "ticket-4", 1000);
    expect(ledger.issue(policy, { url: "https://example.com", action: "click" }, "session-a", 0)).toBeUndefined();
    expect(ledger.issue({ ...policy, enabled: false }, { url: "https://example.com", action: "purchase" }, "session-a", 0)).toBeUndefined();
    expect(ledger.issue(policy, { url: "https://evil.test", action: "purchase" }, "session-a", 0)).toBeUndefined();
    expect(ledger.issue(policy, { url: "http://example.com", action: "purchase" }, "session-a", 0)).toBeUndefined();
    const request = { url: "https://example.com/pay", action: "purchase" as const };
    const ticket = ledger.issue(policy, request, "session-a", 0)!;
    expect(ledger.consume(ticket, request, "session-a", 1000)).toBeUndefined();
  });

  test("bounds pending tickets and validates lifetime", () => {
    expect(() => new BrowserConfirmationLedger(() => "x", 120_001)).toThrow();
    let next = 0;
    const ledger = new BrowserConfirmationLedger(() => String(++next));
    for (let i = 0; i < 140; i++) {
      ledger.issue(policy, { url: `https://example.com/${i}`, action: "purchase" }, "session-a", i);
    }
    expect(ledger.size).toBe(128);
  });

  test("does not allow a confirmation to move between browser sessions", () => {
    const ledger = new BrowserConfirmationLedger(() => "session-ticket");
    const request = { url: "https://example.com/account", action: "account-change" as const };
    const ticket = ledger.issue(policy, request, "session-a", 0)!;
    expect(ledger.consume(ticket, request, "session-b", 1)).toBeUndefined();
    expect(ledger.consume(ticket, request, "session-a", 2)).toBeUndefined();
  });

  test("rejects non-finite clock values and empty session identities", () => {
    const ledger = new BrowserConfirmationLedger(() => "clock-ticket");
    const request = { url: "https://example.com/pay", action: "purchase" as const };
    expect(ledger.issue(policy, request, "session-a", Number.NaN)).toBeUndefined();
    expect(ledger.issue(policy, request, "", 0)).toBeUndefined();
    const ticket = ledger.issue(policy, request, "session-a", 0)!;
    expect(ledger.consume(ticket, request, "session-a", Number.NaN)).toBeUndefined();
  });

  test("rejects malformed runtime inputs and oversized session identities", () => {
    const ledger = new BrowserConfirmationLedger(() => "malformed-ticket");
    const request = { url: "https://example.com/pay", action: "purchase" as const };
    expect(ledger.issue(policy, null as never, "session-a", 0)).toBeUndefined();
    expect(ledger.issue({ ...policy, allowedDomains: null as never }, request, "session-a", 0)).toBeUndefined();
    expect(ledger.issue(policy, request, "x".repeat(257), 0)).toBeUndefined();
    expect(ledger.issue(policy, request, "session-a", Number.MAX_VALUE)).toBeUndefined();
    const ticket = ledger.issue(policy, request, "session-a", 0)!;
    expect(ledger.consume(ticket, null as never, "session-a", 1)).toBeUndefined();
    expect(ledger.consume(ticket, request, "x".repeat(257), 1)).toBeUndefined();
  });

  test("prunes expired tickets before admitting new ones", () => {
    let next = 0;
    const ledger = new BrowserConfirmationLedger(() => String(++next), 1000);
    ledger.issue(policy, { url: "https://example.com/old", action: "purchase" }, "session-a", 0);
    ledger.issue(policy, { url: "https://example.com/new", action: "purchase" }, "session-a", 1001);
    expect(ledger.size).toBe(1);
  });
});