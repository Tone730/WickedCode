export type DesktopScope = "screen-read" | "accessibility-read" | "input-control" | "external-actions";
export type DesktopAction =
  | { kind: "screenshot" }
  | { kind: "accessibility-tree" }
  | { kind: "click"; x: number; y: number; button?: "left" | "right" | "middle" }
  | { kind: "type-text"; text: string }
  | { kind: "press-keys"; keys: string[] }
  | { kind: "scroll"; x: number; y: number; deltaX: number; deltaY: number }
  | { kind: "open-url"; url: string }
  | { kind: "launch-app"; appId: string }
  | { kind: "submit"; target: string }
  | { kind: "delete"; target: string }
  | { kind: "purchase"; target: string }
  | { kind: "publish"; target: string }
  | { kind: "send-message"; target: string }
  | { kind: "account-change"; target: string }
  | { kind: "emergency-stop" };

type PerformAction = Exclude<DesktopAction, { kind: "screenshot" | "accessibility-tree" | "emergency-stop" }>;

export interface ComputerUseHost {
  captureScreen(): Promise<unknown>;
  accessibilityTree(): Promise<unknown>;
  classify(action: PerformAction): Promise<{ requiresConfirmation: boolean; reason?: string }>;
  perform(action: PerformAction): Promise<unknown>;
  stop(): Promise<void>;
}

export interface DesktopPermissionBroker {
  request(scope: DesktopScope, reason: string): Promise<boolean>;
  confirmExternalAction(action: DesktopAction): Promise<boolean>;
}

export type ComputerUseResult =
  | { status: "completed"; result?: unknown }
  | { status: "denied"; reason: string }
  | { status: "stopped" }
  | { status: "unavailable"; reason: string };

const EXTERNAL_ACTIONS = new Set(["open-url", "launch-app", "submit", "delete", "purchase", "publish", "send-message", "account-change"]);

/**
 * Safety/controller layer for a future OS accessibility adapter. It intentionally does not
 * implement global input itself; the host must provide an OS-supported, permissioned adapter.
 */
export function createComputerUseController(host: ComputerUseHost, permissions: DesktopPermissionBroker) {
  let active = false;
  let screenRead = false;
  let accessibilityRead = false;
  let inputControl = false;
  let externalActions = false;

  return {
    get state() {
      return { active, screenRead, accessibilityRead, inputControl, externalActions };
    },

    async start(requestedScopes: DesktopScope[] = ["screen-read"]): Promise<ComputerUseResult> {
      active = false;
      screenRead = false;
      accessibilityRead = false;
      inputControl = false;
      externalActions = false;
      const uniqueScopes = [...new Set(requestedScopes)];
      if (uniqueScopes.length === 0) return { status: "denied", reason: "Choose at least one desktop permission to start a session." };
      const prompts: Record<DesktopScope, string> = {
        "screen-read": "Allow Wicked Code to capture the desktop when you request it.",
        "accessibility-read": "Allow Wicked Code to inspect accessible window and control labels.",
        "input-control": "Allow Wicked Code to click, type, and control applications.",
        "external-actions": "Allow Wicked Code to open applications, URLs, and perform external actions after confirmation.",
      };
      for (const scope of uniqueScopes) {
        const granted = await permissions.request(scope, prompts[scope]);
        if (scope === "screen-read") screenRead = granted;
        if (scope === "accessibility-read") accessibilityRead = granted;
        if (scope === "input-control") inputControl = granted;
        if (scope === "external-actions") externalActions = granted;
      }
      active = screenRead || accessibilityRead || inputControl || externalActions;
      if (!active) return { status: "denied", reason: "No desktop permissions were granted." };
      return { status: "completed", result: { ...this.state } };
    },

    async grant(scope: DesktopScope): Promise<ComputerUseResult> {
      const prompts: Record<DesktopScope, string> = {
        "screen-read": "Allow Wicked Code to capture the desktop when you request it.",
        "accessibility-read": "Allow Wicked Code to inspect accessible window and control labels.",
        "input-control": "Allow Wicked Code to click, type, and control applications.",
        "external-actions": "Allow Wicked Code to open applications, URLs, and perform external actions after confirmation.",
      };
      if (!await permissions.request(scope, prompts[scope])) {
        return { status: "denied", reason: "The requested desktop permission was not granted." };
      }
      if (scope === "screen-read") screenRead = true;
      if (scope === "accessibility-read") accessibilityRead = true;
      if (scope === "input-control") inputControl = true;
      if (scope === "external-actions") externalActions = true;
      active = true;
      return { status: "completed", result: { ...this.state } };
    },

    async revoke(scope: DesktopScope): Promise<void> {
      if (scope === "screen-read") screenRead = false;
      if (scope === "accessibility-read") accessibilityRead = false;
      if (scope === "input-control") inputControl = false;
      if (scope === "external-actions") externalActions = false;
      active = screenRead || accessibilityRead || inputControl || externalActions;
      if (!active) await host.stop();
    },

    async execute(action: DesktopAction): Promise<ComputerUseResult> {
      if (action.kind === "emergency-stop") {
        await host.stop();
        active = false;
        screenRead = false;
        accessibilityRead = false;
        inputControl = false;
        externalActions = false;
        return { status: "stopped" };
      }
      if (!active) return { status: "unavailable", reason: "Start a user-authorized computer-use session first." };
      if (action.kind === "screenshot") {
        if (!screenRead) return { status: "denied", reason: "Screen capture permission is missing." };
        return { status: "completed", result: await host.captureScreen() };
      }
      if (action.kind === "accessibility-tree") {
        if (!accessibilityRead) return { status: "denied", reason: "Accessibility inspection permission is missing." };
        return { status: "completed", result: await host.accessibilityTree() };
      }
      if (["click", "type-text", "press-keys", "scroll"].includes(action.kind) && !inputControl) {
        return { status: "denied", reason: "Input-control permission is missing." };
      }
      const classification = await host.classify(action);
      if (EXTERNAL_ACTIONS.has(action.kind) || classification.requiresConfirmation) {
        if (!externalActions) return { status: "denied", reason: "External-action permission is missing for this sensitive control." };
        if (!await permissions.confirmExternalAction(action)) {
          return { status: "denied", reason: classification.reason ?? "User declined the sensitive desktop action." };
        }
      }
      if (action.kind === "open-url") {
        try {
          const url = new URL(action.url);
          if (!["https:", "http:"].includes(url.protocol)) return { status: "denied", reason: "Only HTTP(S) URLs can be opened." };
        } catch {
          return { status: "denied", reason: "URL is invalid." };
        }
      }
      return { status: "completed", result: await host.perform(action) };
    },

    async stop(): Promise<void> {
      await host.stop();
      active = false;
      screenRead = false;
      accessibilityRead = false;
      inputControl = false;
      externalActions = false;
    },
  };
}
