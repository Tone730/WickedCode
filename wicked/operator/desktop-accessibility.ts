export interface DesktopRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DesktopWindowIdentity {
  /** OS window handle represented as a string; never used as a durable identifier. */
  handle: string;
  processId: number;
  title: string;
}

export interface RawAccessibilityNode {
  role?: string;
  name?: string;
  value?: string;
  text?: string;
  automationId?: string;
  className?: string;
  isPassword?: boolean;
  isEnabled?: boolean;
  isOffscreen?: boolean;
  isFocused?: boolean;
  bounds?: DesktopRect;
  children?: readonly RawAccessibilityNode[];
}

export interface AccessibilityNode {
  ref: string;
  role: string;
  name: string;
  /** Omitted for password controls and when the provider marks a node as a password. */
  value?: string;
  text?: string;
  automationId?: string;
  className?: string;
  enabled: boolean;
  offscreen: boolean;
  focused: boolean;
  bounds?: DesktopRect;
  children: AccessibilityNode[];
}

export interface AccessibilitySnapshot {
  version: 1;
  snapshotId: string;
  capturedAt: string;
  window: DesktopWindowIdentity;
  truncated: boolean;
  nodeCount: number;
  root: AccessibilityNode;
}

export interface AccessibilitySnapshotOptions {
  snapshotId: string;
  capturedAt?: string;
  window: DesktopWindowIdentity;
  maxDepth?: number;
  maxNodes?: number;
}

/** UIA references are snapshot-local and must never be treated as durable element IDs. The adapter must re-check window identity before acting. */
export function buildAccessibilitySnapshot(
  root: RawAccessibilityNode,
  options: AccessibilitySnapshotOptions,
): AccessibilitySnapshot {
  if (!options.snapshotId || options.snapshotId.length > 128) throw new Error("A bounded snapshot ID is required.");
  if (!options.window.handle || options.window.handle.length > 64 ||
      !Number.isSafeInteger(options.window.processId) || options.window.processId <= 0 ||
      typeof options.window.title !== "string" || options.window.title.length > 512) {
    throw new Error("Foreground window identity is invalid.");
  }
  const capturedAt = options.capturedAt ?? new Date().toISOString();
  if (!Number.isFinite(Date.parse(capturedAt))) throw new Error("Snapshot timestamp is invalid.");
  const maxDepth = Math.max(0, Math.min(12, Math.floor(options.maxDepth ?? 8)));
  const maxNodes = Math.max(1, Math.min(500, Math.floor(options.maxNodes ?? 300)));
  let count = 0;
  let truncated = false;

  const clean = (value: unknown, limit: number): string => {
    if (typeof value !== "string") return "";
    return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ").slice(0, limit);
  };
  const rect = (value?: DesktopRect): DesktopRect | undefined => {
    if (!value || ![value.x, value.y, value.width, value.height].every(Number.isFinite) ||
        value.width < 0 || value.height < 0 || Math.abs(value.x) > 1_000_000 ||
        Math.abs(value.y) > 1_000_000 || value.width > 100_000 || value.height > 100_000) return undefined;
    return { x: value.x, y: value.y, width: value.width, height: value.height };
  };
  const visit = (node: RawAccessibilityNode, depth: number): AccessibilityNode => {
    const ref = "e" + count.toString(36);
    count += 1;
    const password = node.isPassword === true;
    const children: AccessibilityNode[] = [];
    if (depth >= maxDepth && node.children?.length) truncated = true;
    else {
      for (const child of node.children ?? []) {
        if (count >= maxNodes) { truncated = true; break; }
        children.push(visit(child, depth + 1));
      }
    }
    return {
      ref,
      role: clean(node.role, 80) || "unknown",
      name: clean(node.name, 300),
      ...(password ? {} : { ...(clean(node.value, 500) ? { value: clean(node.value, 500) } : {}) }),
      ...(password ? {} : { ...(clean(node.text, 1_000) ? { text: clean(node.text, 1_000) } : {}) }),
      ...(clean(node.automationId, 128) ? { automationId: clean(node.automationId, 128) } : {}),
      ...(clean(node.className, 128) ? { className: clean(node.className, 128) } : {}),
      enabled: node.isEnabled !== false,
      offscreen: node.isOffscreen === true,
      focused: node.isFocused === true,
      ...(rect(node.bounds) ? { bounds: rect(node.bounds) } : {}),
      children,
    };
  };
  const normalizedRoot = visit(root, 0);
  return {
    version: 1,
    snapshotId: options.snapshotId,
    capturedAt,
    window: { handle: options.window.handle, processId: options.window.processId, title: clean(options.window.title, 512) },
    truncated,
    nodeCount: count,
    root: normalizedRoot,
  };
}

/** Rejects an element reference unless it belongs to this exact snapshot and is actionable. */
export function resolveSnapshotElement(
  snapshot: AccessibilitySnapshot,
  snapshotId: string,
  ref: string,
): AccessibilityNode | undefined {
  if (snapshot.snapshotId !== snapshotId || !/^e[0-9a-z]+$/.test(ref)) return undefined;
  const pending = [snapshot.root];
  while (pending.length) {
    const node = pending.pop()!;
    if (node.ref === ref) return node.enabled && !node.offscreen ? node : undefined;
    pending.push(...node.children);
  }
  return undefined;
}

/** Require the same foreground window before acting on coordinates or a snapshot-local ref. */
export function isSameForegroundWindow(
  captured: DesktopWindowIdentity,
  current: DesktopWindowIdentity | undefined,
): boolean {
  return !!current &&
    captured.handle === current.handle &&
    captured.processId === current.processId;
}


/** Combine snapshot freshness, foreground identity, and element state checks for an action gate. */
export function authorizeSnapshotAction(
  snapshot: AccessibilitySnapshot,
  currentWindow: DesktopWindowIdentity | undefined,
  snapshotId: string,
  ref: string,
): AccessibilityNode | undefined {
  if (!isSameForegroundWindow(snapshot.window, currentWindow)) return undefined;
  return resolveSnapshotElement(snapshot, snapshotId, ref);
}
