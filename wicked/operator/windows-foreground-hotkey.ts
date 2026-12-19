export interface GlobalShortcutHost {
  register(accelerator: string, callback: () => void): boolean;
  unregister(accelerator: string): void;
}

/** Wait for a user hotkey while another app is foregrounded, without activating Operator. */
export function waitForWindowsForegroundHotkey(
  shortcuts: GlobalShortcutHost,
  signal: AbortSignal,
  timeoutMs = 45_000,
): Promise<void> {
  const accelerator = "Control+Shift+F12";
  return new Promise((resolvePromise, reject) => {
    let settled = false;
    let registered = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      if (registered) {
        try { shortcuts.unregister(accelerator); } catch { /* Authorization is already revoked; cleanup is best-effort. */ }
      }
      if (error) reject(error);
      else resolvePromise();
    };
    const abort = () => finish(new Error("Foreground capture was cancelled by Emergency stop."));
    const timer = setTimeout(() => finish(new Error("Timed out waiting for Ctrl+Shift+F12. No window was inspected.")), timeoutMs);
    if (signal.aborted) {
      finish(new Error("Foreground capture was cancelled."));
      return;
    }
    signal.addEventListener("abort", abort, { once: true });
    try {
      registered = shortcuts.register(accelerator, () => finish());
      if (!registered) finish(new Error("Ctrl+Shift+F12 is already registered by another application. Choose another shortcut and try again."));
    } catch {
      finish(new Error("Could not register the temporary foreground-capture hotkey."));
    }
  });
}

