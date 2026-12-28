import { describe, expect, test } from "bun:test";
import { GuardedBrowserSession } from "./guarded-browser-session";
import type { BrowserAutomationPolicy } from "./browser-automation-policy";

const policy: BrowserAutomationPolicy = {
  enabled: true,
  allowedDomains: [{ hostname: "example.com" }, { hostname: "docs.example.com" }],
  allowDownloads: true,
  allowUploads: true,
  allowPurchases: true,
  allowAccountChanges: true,
};

function makeSession(confirm = async () => true, audit?: (event: { outcome: string }) => void) {
  let now = 100;
  let ticket = 0;
  return new GuardedBrowserSession({
    sessionId: "host-session-1",
    policy: () => policy,
    confirm,
    audit: audit as never,
    now: () => now,
    createTicketId: () => `ticket-${++ticket}`,
  });
}

describe("guarded browser session", () => {
  test("runs low-impact actions only on allowlisted domains", async () => {
    const session = makeSession();
    await expect(session.run({ url: "https://example.com/page", action: "observe" }, async () => "ok")).resolves.toBe("ok");
    await expect(session.run({ url: "https://evil.test/", action: "observe" }, async () => "bad")).rejects.toThrow();
  });

  test("requires a fresh confirmation before invoking consequential operations", async () => {
    let invoked = false;
    const session = makeSession(async () => false);
    await expect(session.run({ url: "https://example.com/pay", action: "purchase" }, async () => { invoked = true; }))
      .rejects.toThrow("not confirmed");
    expect(invoked).toBe(false);
  });

  test("confirms and audits a consequential operation before execution", async () => {
    const events: string[] = [];
    const session = makeSession(async () => true, (event) => events.push(event.outcome));
    await session.run({ url: "https://example.com/checkout", action: "submit-form" }, async () => events.push("executed"));
    expect(events).toEqual(["confirmed", "executed"]);
  });

  test("records navigation and blocks unapproved cross-origin redirects", async () => {
    const session = makeSession(async () => true);
    await session.run({ url: "https://example.com/start", action: "navigate" }, async () => undefined);
    expect(session.url).toBe("https://example.com/start");
    expect(session.checkRedirect("https://evil.test/").decision).toBe("deny");
  });

  test("requires fresh approval for an allowed cross-origin redirect", async () => {
    let confirmations = 0;
    const session = makeSession(async () => { confirmations++; return true; });
    await session.run({ url: "https://example.com/start", action: "navigate" }, async () => undefined);
    expect(session.checkRedirect("https://docs.example.com/next").decision).toBe("confirm");
    await session.followRedirect("https://docs.example.com/next", async () => undefined);
    expect(confirmations).toBe(1);
  });

  test("does not log URL query strings or paths", async () => {
    const events: Array<{ url: string }> = [];
    const session = makeSession(async () => true, (event) => events.push(event as { url: string }));
    await session.run({ url: "https://example.com/pay?access_token=secret", action: "observe" }, async () => undefined);
    expect(events[0].url).toBe("https://example.com");
  });

  test("does not execute after the session closes during confirmation", async () => {
    let release!: (value: boolean) => void;
    const confirmation = new Promise<boolean>((resolve) => { release = resolve; });
    const session = makeSession(() => confirmation);
    let invoked = false;
    const pending = session.run({ url: "https://example.com/pay", action: "purchase" }, async () => { invoked = true; });
    session.close();
    release(true);
    await expect(pending).rejects.toThrow("closed");
    expect(invoked).toBe(false);
  });

  test("cannot run after close", async () => {
    const session = makeSession();
    session.close();
    await expect(session.run({ url: "https://example.com", action: "observe" }, async () => undefined)).rejects.toThrow("closed");
  });

  test("requires a host-owned session identity", () => {
    expect(() => new GuardedBrowserSession({
      sessionId: " ", policy: () => policy, confirm: async () => true,
    })).toThrow("privileged-host");
  });
});
