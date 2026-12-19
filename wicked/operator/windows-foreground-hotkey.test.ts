import { describe, expect, test } from "bun:test";
import { waitForWindowsForegroundHotkey, type GlobalShortcutHost } from "./windows-foreground-hotkey";

function fakeShortcuts(registered = true) {
  let callback: (() => void) | undefined;
  const registrations: string[] = [];
  const unregistrations: string[] = [];
  const host: GlobalShortcutHost = {
    register: (accelerator, handler) => {
      registrations.push(accelerator);
      callback = handler;
      return registered;
    },
    unregister: (accelerator) => { unregistrations.push(accelerator); },
  };
  return { host, registrations, unregistrations, press: () => callback?.() };
}

describe("Windows foreground hotkey", () => {
  test("registers the one-shot accelerator and unregisters it after capture", async () => {
    const shortcuts = fakeShortcuts();
    const controller = new AbortController();
    const pending = waitForWindowsForegroundHotkey(shortcuts.host, controller.signal, 100);
    expect(shortcuts.registrations).toEqual(["Control+Shift+F12"]);
    shortcuts.press();
    await expect(pending).resolves.toBeUndefined();
    expect(shortcuts.unregistrations).toEqual(["Control+Shift+F12"]);
  });

  test("fails closed when another app owns the shortcut", async () => {
    const shortcuts = fakeShortcuts(false);
    await expect(waitForWindowsForegroundHotkey(shortcuts.host, new AbortController().signal, 100))
      .rejects.toThrow("already registered");
    expect(shortcuts.unregistrations).toEqual([]);
  });

  test("emergency stop aborts the wait and unregisters the accelerator", async () => {
    const shortcuts = fakeShortcuts();
    const controller = new AbortController();
    const pending = waitForWindowsForegroundHotkey(shortcuts.host, controller.signal, 100);
    controller.abort();
    await expect(pending).rejects.toThrow("cancelled");
    expect(shortcuts.unregistrations).toEqual(["Control+Shift+F12"]);
  });

  test("times out and unregisters without capturing a window", async () => {
    const shortcuts = fakeShortcuts();
    await expect(waitForWindowsForegroundHotkey(shortcuts.host, new AbortController().signal, 1))
      .rejects.toThrow("Timed out");
    expect(shortcuts.unregistrations).toEqual(["Control+Shift+F12"]);
  });
});
