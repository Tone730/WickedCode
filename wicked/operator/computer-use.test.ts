import { describe, expect, test } from "bun:test";
import { createComputerUseController, validateDesktopAction, type ComputerUseHost, type DesktopPermissionBroker } from "./computer-use";

function fixture(grant: boolean, confirm = true) {
  const calls: string[] = [];
  const host: ComputerUseHost = {
    captureScreen: async () => "screen",
    accessibilityTree: async () => "tree",
    classify: async (action) => ({ requiresConfirmation: action.kind === "click" && action.x === 99, reason: "This control may publish or delete data." }),
    perform: async (action) => { calls.push(action.kind); return action.kind; },
    stop: async () => { calls.push("stop"); },
  };
  const permissions: DesktopPermissionBroker = {
    request: async () => grant,
    confirmExternalAction: async () => confirm,
  };
  return { calls, controller: createComputerUseController(host, permissions) };
}

describe("permissioned computer-use controller", () => {
  test("does not allow actions before a user-authorized session starts", async () => {
    const state = fixture(true);
    expect(await state.controller.execute({ kind: "screenshot" })).toMatchObject({ status: "unavailable" });
  });

  test("requires screen permission and keeps input permission explicit", async () => {
    const state = fixture(true);
    await state.controller.start(["screen-read", "input-control"]);
    expect((await state.controller.execute({ kind: "screenshot" })).status).toBe("completed");
    expect((await state.controller.execute({ kind: "click", x: 10, y: 10 })).status).toBe("completed");
    expect(state.controller.state.accessibilityRead).toBe(false);
    expect(state.controller.state.externalActions).toBe(false);
  });

  test("requires confirmation for external actions and validates URL schemes", async () => {
    const declined = fixture(true, false);
    await declined.controller.start(["external-actions"]);
    expect((await declined.controller.execute({ kind: "open-url", url: "https://example.com" })).status).toBe("denied");
    const accepted = fixture(true, true);
    await accepted.controller.start(["external-actions"]);
    expect((await accepted.controller.execute({ kind: "open-url", url: "file:///etc/passwd" })).status).toBe("denied");
  });

  test("asks for extra confirmation when the accessibility adapter marks a control sensitive", async () => {
    const state = fixture(true, false);
    await state.controller.start(["input-control", "external-actions"]);
    expect((await state.controller.execute({ kind: "click", x: 99, y: 10 })).status).toBe("denied");
  });

  test("desktop permissions can be granted and revoked independently", async () => {
    const state = fixture(true);
    await state.controller.start(["screen-read"]);
    expect(state.controller.state).toMatchObject({ active: true, screenRead: true, accessibilityRead: false, inputControl: false, externalActions: false });
    expect((await state.controller.execute({ kind: "click", x: 1, y: 1 })).status).toBe("denied");
    await state.controller.grant("input-control");
    expect((await state.controller.execute({ kind: "click", x: 1, y: 1 })).status).toBe("completed");
    await state.controller.revoke("input-control");
    expect((await state.controller.execute({ kind: "click", x: 1, y: 1 })).status).toBe("denied");
    await state.controller.revoke("screen-read");
    expect(state.controller.state.active).toBe(false);
    expect(state.calls).toContain("stop");
  });

  test("a denied optional permission does not disable other granted scopes", async () => {
    const calls: string[] = [];
    const host: ComputerUseHost = {
      captureScreen: async () => "screen",
      accessibilityTree: async () => "tree",
      classify: async () => ({ requiresConfirmation: false }),
      perform: async (action) => action.kind,
      stop: async () => { calls.push("stop"); },
    };
    const permissions: DesktopPermissionBroker = {
      request: async (scope) => scope === "screen-read",
      confirmExternalAction: async () => true,
    };
    const controller = createComputerUseController(host, permissions);
    expect(await controller.start(["screen-read", "input-control"])).toMatchObject({ status: "completed" });
    expect(controller.state).toMatchObject({ active: true, screenRead: true, inputControl: false });
    expect((await controller.execute({ kind: "screenshot" })).status).toBe("completed");
    expect((await controller.execute({ kind: "click", x: 1, y: 1 })).status).toBe("denied");
  });


  test("emergency stop revokes permissions even when the host stop hook rejects", async () => {
    const host: ComputerUseHost = {
      captureScreen: async () => "screen",
      accessibilityTree: async () => "tree",
      classify: async () => ({ requiresConfirmation: false }),
      perform: async (action) => action.kind,
      stop: async () => { throw new Error("adapter stop failed"); },
    };
    const permissions: DesktopPermissionBroker = {
      request: async () => true,
      confirmExternalAction: async () => true,
    };
    const controller = createComputerUseController(host, permissions);
    await controller.start(["screen-read", "input-control"]);
    await expect(controller.execute({ kind: "emergency-stop" })).rejects.toThrow("adapter stop failed");
    expect(controller.state.active).toBe(false);
    expect(controller.state.inputControl).toBe(false);
    expect((await controller.execute({ kind: "click", x: 2, y: 2 })).status).toBe("unavailable");
  });

  test("explicit stop revokes permissions before a failing host stop hook", async () => {
    const host: ComputerUseHost = {
      captureScreen: async () => "screen",
      accessibilityTree: async () => "tree",
      classify: async () => ({ requiresConfirmation: false }),
      perform: async (action) => action.kind,
      stop: async () => { throw new Error("adapter stop failed"); },
    };
    const permissions: DesktopPermissionBroker = {
      request: async () => true,
      confirmExternalAction: async () => true,
    };
    const controller = createComputerUseController(host, permissions);
    await controller.start(["screen-read"]);
    await expect(controller.stop()).rejects.toThrow("adapter stop failed");
    expect(controller.state.active).toBe(false);
    expect((await controller.execute({ kind: "screenshot" })).status).toBe("unavailable");
  });

  test("emergency stop disables the session and input control", async () => {
    const state = fixture(true);
    await state.controller.start(["screen-read", "input-control"]);
    expect((await state.controller.execute({ kind: "emergency-stop" })).status).toBe("stopped");
    expect(state.controller.state.active).toBe(false);
    expect((await state.controller.execute({ kind: "click", x: 0, y: 0 })).status).toBe("unavailable");
    expect(state.calls).toContain("stop");
  });
});


describe("desktop action input validation", () => {
  test("accepts bounded pointer, typing, keyboard, scroll, and HTTP URL actions", () => {
    expect(validateDesktopAction({ kind: "click", x: 10, y: 20 })).toBeUndefined();
    expect(validateDesktopAction({ kind: "type-text", text: "Hello Wicked" })).toBeUndefined();
    expect(validateDesktopAction({ kind: "press-keys", keys: ["CTRL", "S"] })).toBeUndefined();
    expect(validateDesktopAction({ kind: "scroll", x: 20, y: 30, deltaX: 0, deltaY: 600 })).toBeUndefined();
    expect(validateDesktopAction({ kind: "open-url", url: "https://example.com" })).toBeUndefined();
  });

  test("rejects invalid coordinates, oversized text, and malformed key names", () => {
    expect(validateDesktopAction({ kind: "click", x: Number.NaN, y: 10 })).toContain("coordinates");
    expect(validateDesktopAction({ kind: "scroll", x: 1, y: 1, deltaX: 0, deltaY: 20_000 })).toContain("bounds");
    expect(validateDesktopAction({ kind: "type-text", text: "x".repeat(20_001) })).toContain("20000");
    expect(validateDesktopAction({ kind: "press-keys", keys: ["CTRL", "NOT A KEY"] })).toContain("recognized");
    expect(validateDesktopAction({ kind: "press-keys", keys: ["CTRL", "ALT", "DELETE"] })).toContain("Secure-attention");
    expect(validateDesktopAction({ kind: "press-keys", keys: ["WIN", "L"] })).toContain("workstation-lock");
  });

  test("rejects non-HTTP URLs and malformed external action targets", () => {
    expect(validateDesktopAction({ kind: "open-url", url: "file:///etc/passwd" })).toContain("HTTP(S)");
    expect(validateDesktopAction({ kind: "send-message", target: " " })).toContain("target");
    expect(validateDesktopAction({ kind: "launch-app", appId: "app\u0000name" })).toContain("identifier");
  });

  test("emergency stop cancels a sensitive action while native confirmation is pending", async () => {
    let finishConfirmation!: (approved: boolean) => void;
    const calls: string[] = [];
    const host: ComputerUseHost = {
      captureScreen: async () => "screen",
      accessibilityTree: async () => "tree",
      classify: async () => ({ requiresConfirmation: true, reason: "Sensitive control" }),
      perform: async (action) => { calls.push(action.kind); return action.kind; },
      stop: async () => { calls.push("stop"); },
    };
    const permissions: DesktopPermissionBroker = {
      request: async () => true,
      confirmExternalAction: async () => await new Promise<boolean>((resolve) => { finishConfirmation = resolve; }),
    };
    const controller = createComputerUseController(host, permissions);
    await controller.start(["input-control", "external-actions"]);
    const pending = controller.execute({ kind: "click", x: 10, y: 10 });
    await Promise.resolve();
    await controller.execute({ kind: "emergency-stop" });
    finishConfirmation(true);
    expect(await pending).toMatchObject({ status: "stopped" });
    expect(calls).toEqual(["stop"]);
  });

  test("stop invalidates a permission prompt that completes late", async () => {
    let finishPermission!: (granted: boolean) => void;
    const host: ComputerUseHost = {
      captureScreen: async () => "screen",
      accessibilityTree: async () => "tree",
      classify: async () => ({ requiresConfirmation: false }),
      perform: async (action) => action.kind,
      stop: async () => undefined,
    };
    const permissions: DesktopPermissionBroker = {
      request: async () => await new Promise<boolean>((resolve) => { finishPermission = resolve; }),
      confirmExternalAction: async () => true,
    };
    const controller = createComputerUseController(host, permissions);
    const pending = controller.start(["screen-read"]);
    await Promise.resolve();
    await controller.stop();
    finishPermission(true);
    expect(await pending).toMatchObject({ status: "denied" });
    expect(controller.state.active).toBe(false);
    expect(controller.state.screenRead).toBe(false);
  });

});
