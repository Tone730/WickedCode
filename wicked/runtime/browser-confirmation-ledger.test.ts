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
    const ticket = ledger.issue(policy, { url: "https://example.com/pay", action: "purchase" }, 1000);
    expect(ticket).toMatchObject({ id: "ticket-1", action: "purchase", canonicalUrl: "https://example.com/pay", expiresAt: 31_000 });
    expect(ledger.size).toBe(1);
  });

  test("consumes a ticket once and binds it to exact action and URL", () => {
    const ledger = new BrowserConfirmationLedger(() => "ticket-2");
    const request = { url: "https://example.com/checkout", action: "submit-form" as const };
    const ticket = ledger.issue(policy, request, 10_000)!;
    expect(ledger.consume(ticket, { ...request, url: "https://example.com/other" }, 10_001)).toBeUndefined();
    expect(ledger.consume(ticket, request, 10_002)).toBeUndefined();
  });

  test("allows one exact use and rejects replay", () => {
    const ledger = new BrowserConfirmationLedger(() => "ticket-3");
    const request = { url: "https://example.com/file", action: "download" as const };
    const ticket = ledger.issue(policy, request, 0)!;
    expect(ledger.consume(ticket, request, 1)).toMatchObject({ confirmed: true, action: "download" });
    expect(ledger.consume(ticket, request, 2)).toBeUndefined();
  });

  test("rejects expired, disabled, unapproved, low-impact, and insecure requests", () => {
    const ledger = new BrowserConfirmationLedger(() => "ticket-4", 1000);
    expect(ledger.issue(policy, { url: "https://example.com", action: "click" }, 0)).toBeUndefined();
    expect(ledger.issue({ ...policy, enabled: false }, { url: "https://example.com", action: "purchase" }, 0)).toBeUndefined();
    expect(ledger.issue(policy, { url: "https://evil.test", action: "purchase" }, 0)).toBeUndefined();
    expect(ledger.issue(policy, { url: "http://example.com", action: "purchase" }, 0)).toBeUndefined();
    const request = { url: "https://example.com/pay", action: "purchase" as const };
    const ticket = ledger.issue(policy, request, 0)!;
    expect(ledger.consume(ticket, request, 1000)).toBeUndefined();
  });

  test("bounds pending tickets and validates lifetime", () => {
    expect(() => new BrowserConfirmationLedger(() => "x", 120_001)).toThrow();
    let next = 0;
    const ledger = new BrowserConfirmationLedger(() => String(++next));
    for (let i = 0; i < 140; i++) {
      ledger.issue(policy, { url: `https://example.com/${i}`, action: "purchase" }, i);
    }
    expect(ledger.size).toBe(128);
  });
});
