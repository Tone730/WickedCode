import {
  buildAccessibilitySnapshot,
  type AccessibilitySnapshot,
  type DesktopRect,
  type DesktopWindowIdentity,
  type RawAccessibilityNode,
} from "./desktop-accessibility";

const MAX_PROTOCOL_BYTES = 2 * 1024 * 1024;
const MAX_NODES = 500;
const MAX_DEPTH = 12;

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must be an object.`);
  return value as Record<string, unknown>;
}

function boundedString(value: unknown, label: string, max: number, required = false): string | undefined {
  if (value === undefined || value === null) {
    if (required) throw new Error(`${label} is required.`);
    return undefined;
  }
  if (typeof value !== "string" || (required && !value.trim())) {
    throw new Error(`${label} must be a valid string.`);
  }
  return value.slice(0, max);
}

function optionalBoolean(value: unknown, label: string, fallback: boolean): boolean {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "boolean") throw new Error(`${label} must be boolean.`);
  return value;
}

function finiteNumber(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`${label} must be finite.`);
  return value;
}

function parseRect(value: unknown): DesktopRect | undefined {
  if (value === undefined || value === null) return undefined;
  const rect = record(value, "bounds");
  return {
    x: finiteNumber(rect.x, "bounds.x"),
    y: finiteNumber(rect.y, "bounds.y"),
    width: finiteNumber(rect.width, "bounds.width"),
    height: finiteNumber(rect.height, "bounds.height"),
  };
}

function parseNode(value: unknown, depth: number, count: { value: number }): RawAccessibilityNode {
  if (depth > MAX_DEPTH) throw new Error("Windows UIA response exceeded the maximum tree depth.");
  count.value += 1;
  if (count.value > MAX_NODES) throw new Error("Windows UIA response exceeded the maximum node count.");
  const node = record(value, "node");
  const childrenValue = node.children ?? [];
  if (!Array.isArray(childrenValue)) throw new Error("Windows UIA node children must be an array.");
  return {
    role: boundedString(node.role, "role", 80),
    name: boundedString(node.name, "name", 300),
    automationId: boundedString(node.automationId, "automationId", 128),
    className: boundedString(node.className, "className", 128),
    isPassword: optionalBoolean(node.isPassword, "isPassword", false),
    isEnabled: optionalBoolean(node.isEnabled, "isEnabled", true),
    isOffscreen: optionalBoolean(node.isOffscreen, "isOffscreen", false),
    isFocused: optionalBoolean(node.isFocused, "isFocused", false),
    bounds: parseRect(node.bounds),
    children: childrenValue.map((child) => parseNode(child, depth + 1, count)),
  };
}

/**
 * Parse the fixed-purpose PowerShell UIA helper response. The helper is read-only:
 * it never reads ValuePattern/TextPattern contents and never injects input.
 */
export function parseWindowsUiaSnapshot(
  json: string,
  snapshotId: string,
): AccessibilitySnapshot {
  if (typeof json !== "string" || !json.length || Buffer.byteLength(json, "utf8") > MAX_PROTOCOL_BYTES) {
    throw new Error("Windows UIA response is empty or exceeds the 2 MiB protocol limit.");
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(json);
  } catch {
    throw new Error("Windows UIA helper returned invalid JSON.");
  }
  const response = record(decoded, "response");
  if (response.version !== 1) throw new Error("Windows UIA protocol version is unsupported.");
  const windowData = record(response.window, "window");
  const window: DesktopWindowIdentity = {
    handle: boundedString(windowData.handle, "window.handle", 64, true)!,
    processId: finiteNumber(windowData.processId, "window.processId"),
    title: boundedString(windowData.title, "window.title", 512) ?? "",
  };
  if (!Number.isSafeInteger(window.processId) || window.processId <= 0) throw new Error("Windows UIA foreground process ID is invalid.");
  const capturedAt = boundedString(response.capturedAt, "capturedAt", 64, true)!;
  const count = { value: 0 };
  if (response.truncated !== undefined && typeof response.truncated !== "boolean") {
    throw new Error("Windows UIA truncation metadata must be boolean.");
  }
  const root = parseNode(response.root, 0, count);
  const snapshot = buildAccessibilitySnapshot(root, { snapshotId, capturedAt, window, maxDepth: MAX_DEPTH, maxNodes: MAX_NODES });
  snapshot.truncated = snapshot.truncated || response.truncated === true;
  return snapshot;
}
