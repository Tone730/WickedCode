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

const MAX_COORDINATE = 100_000;
const MAX_TEXT_INPUT = 20_000;
const MAX_SCROLL_DELTA = 10_000;
const SAFE_KEY = /^(?:CTRL|CONTROL|ALT|SHIFT|META|CMD|WIN|ENTER|RETURN|ESC|ESCAPE|TAB|SPACE|BACKSPACE|DELETE|HOME|END|PAGEUP|PAGEDOWN|ARROWUP|ARROWDOWN|ARROWLEFT|ARROWRIGHT|UP|DOWN|LEFT|RIGHT|F(?:[1-9]|1[0-9]|2[0-4])|[A-Z0-9])$/i;

/** Reject malformed or unbounded input before it reaches an OS automation adapter. */
export function validateDesktopAction(action: DesktopAction): string | undefined {
  switch (action.kind) {
    case "click":
      if (!Number.isFinite(action.x) || !Number.isFinite(action.y) || action.x < 0 || action.y < 0 || action.x > MAX_COORDINATE || action.y > MAX_COORDINATE) {
        return "Click coordinates must be finite values between 0 and 100000.";
      }
      break;
    case "type-text":
      if (typeof action.text !== "string" || action.text.length > MAX_TEXT_INPUT || action.text.includes("\0")) {
        return "Typed text must be valid text of 20000 characters or fewer.";
      }
      break;
    case "press-keys":
      if (!Array.isArray(action.keys) || action.keys.length < 1 || action.keys.length > 8 || action.keys.some((key) => typeof key !== "string" || !SAFE_KEY.test(key))) {
        return "Keyboard actions accept one to eight recognized key names only.";
      }
      const chord = action.keys.map((key) => key.toUpperCase());
      if ((chord.includes("CTRL") && chord.includes("ALT") && chord.includes("DELETE")) ||
          (chord.includes("WIN") && chord.includes("L"))) {
        return "Secure-attention and workstation-lock shortcuts are blocked from automated key injection.";
      }
      break;
    case "scroll":
      if (![action.x, action.y, action.deltaX, action.deltaY].every(Number.isFinite) ||
          action.x < 0 || action.y < 0 || action.x > MAX_COORDINATE || action.y > MAX_COORDINATE ||
          Math.abs(action.deltaX) > MAX_SCROLL_DELTA || Math.abs(action.deltaY) > MAX_SCROLL_DELTA) {
        return "Scroll coordinates and deltas are outside the supported bounds.";
      }
      break;
    case "open-url":
      try {
        const url = new URL(action.url);
        if (!["https:", "http:"].includes(url.protocol)) return "Only HTTP(S) URLs can be opened.";
      } catch {
        return "URL is invalid.";
      }
      break;
    case "launch-app":
      if (typeof action.appId !== "string" || !action.appId.trim() || action.appId.length > 256 || /[\u0000-\u001f\u007f]/.test(action.appId)) {
        return "Application identifier is invalid or too long.";
      }
      break;
    case "submit":
    case "delete":
    case "purchase":
    case "publish":
    case "send-message":
    case "account-change":
      if (typeof action.target !== "string" || !action.target.trim() || action.target.length > 1_024 || /[\u0000-\u001f\u007f]/.test(action.target)) {
        return "External-action target is required and must be at most 1024 characters.";
      }
      break;
    case "screenshot":
    case "accessibility-tree":
    case "emergency-stop":
      break;
  }
}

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
  // Invalidates permission prompts and confirmations already in flight when the user stops
  // or revokes a scope. Every async boundary must re-check this generation before acting.
  let authorizationGeneration = 0;

  return {
    get state() {
      return { active, screenRead, accessibilityRead, inputControl, externalActions };
    },

    async start(requestedScopes: DesktopScope[] = ["screen-read"]): Promise<ComputerUseResult> {
      const generation = ++authorizationGeneration;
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
        if (generation !== authorizationGeneration) {
          return { status: "denied", reason: "The computer-use session was stopped or replaced while permissions were being requested." };
        }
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
      const generation = authorizationGeneration;
      const prompts: Record<DesktopScope, string> = {
        "screen-read": "Allow Wicked Code to capture the desktop when you request it.",
        "accessibility-read": "Allow Wicked Code to inspect accessible window and control labels.",
        "input-control": "Allow Wicked Code to click, type, and control applications.",
        "external-actions": "Allow Wicked Code to open applications, URLs, and perform external actions after confirmation.",
      };
      const granted = await permissions.request(scope, prompts[scope]);
      if (generation !== authorizationGeneration) {
        return { status: "denied", reason: "The computer-use session was stopped while permission was being requested." };
      }
      if (!granted) return { status: "denied", reason: "The requested desktop permission was not granted." };
      if (scope === "screen-read") screenRead = true;
      if (scope === "accessibility-read") accessibilityRead = true;
      if (scope === "input-control") inputControl = true;
      if (scope === "external-actions") externalActions = true;
      active = true;
      return { status: "completed", result: { ...this.state } };
    },

    async revoke(scope: DesktopScope): Promise<void> {
      authorizationGeneration += 1;
      if (scope === "screen-read") screenRead = false;
      if (scope === "accessibility-read") accessibilityRead = false;
      if (scope === "input-control") inputControl = false;
      if (scope === "external-actions") externalActions = false;
      active = screenRead || accessibilityRead || inputControl || externalActions;
      if (!active) await host.stop();
    },

    async execute(action: DesktopAction): Promise<ComputerUseResult> {
      if (action.kind === "emergency-stop") {
        authorizationGeneration += 1;
        // Revoke controller permissions before awaiting the host stop hook. If the adapter
        // hangs or rejects, subsequent actions still fail closed at this policy boundary.
        active = false;
        screenRead = false;
        accessibilityRead = false;
        inputControl = false;
        externalActions = false;
        await host.stop();
        return { status: "stopped" };
      }
      if (!active) return { status: "unavailable", reason: "Start a user-authorized computer-use session first." };
      const invalid = validateDesktopAction(action);
      if (invalid) return { status: "denied", reason: invalid };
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
      const generation = authorizationGeneration;
      const classification = await host.classify(action);
      if (generation !== authorizationGeneration || !active) {
        return { status: "stopped" };
      }
      if (EXTERNAL_ACTIONS.has(action.kind) || classification.requiresConfirmation) {
        if (!externalActions) return { status: "denied", reason: "External-action permission is missing for this sensitive control." };
        const approved = await permissions.confirmExternalAction(action);
        if (generation !== authorizationGeneration || !active) return { status: "stopped" };
        if (!approved) {
          return { status: "denied", reason: classification.reason ?? "User declined the sensitive desktop action." };
        }
      }
      if (generation !== authorizationGeneration || !active) return { status: "stopped" };
      if ([ "click", "type-text", "press-keys", "scroll" ].includes(action.kind) && !inputControl) {
        return { status: "denied", reason: "Input-control permission was revoked before the action could run." };
      }
      if ((EXTERNAL_ACTIONS.has(action.kind) || classification.requiresConfirmation) && !externalActions) {
        return { status: "denied", reason: "External-action permission was revoked before the action could run." };
      }
      return { status: "completed", result: await host.perform(action) };
    },

    async stop(): Promise<void> {
      // Revoke first so a failing OS adapter cannot leave the controller authorized.
      authorizationGeneration += 1;
      active = false;
      screenRead = false;
      accessibilityRead = false;
      inputControl = false;
      externalActions = false;
      await host.stop();
    },
  };
}
