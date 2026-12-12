import { describe, expect, test } from "bun:test";
import { createComputerUseController, type ComputerUseHost, type DesktopPermissionBroker } from "./computer-use";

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

  test("emergency stop disables the session and input control", async () => {
    const state = fixture(true);
    await state.controller.start(["screen-read", "input-control"]);
    expect((await state.controller.execute({ kind: "emergency-stop" })).status).toBe("stopped");
    expect(state.controller.state.active).toBe(false);
    expect((await state.controller.execute({ kind: "click", x: 0, y: 0 })).status).toBe("unavailable");
    expect(state.calls).toContain("stop");
  });
});
