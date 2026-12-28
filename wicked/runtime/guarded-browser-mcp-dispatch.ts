import type { GuardedBrowserSession } from "./guarded-browser-session";

export type BrowserMcpAction =
  | "observe" | "navigate" | "click" | "type" | "submit-form"
  | "download" | "upload" | "purchase" | "account-change";

export interface BrowserMcpToolCall {
  serverId: string;
  toolName: string;
  arguments: unknown;
}

export interface GuardedBrowserMcpDispatcherOptions<T> {
  /** Must call RemoteMcpLifecycle.authorizeTool with the host-owned server ID. */
  authorizeTool: (serverId: string, toolName: string) => boolean;
  /** The connected MCP session's actual tool invocation function. */
  invokeTool: (serverId: string, toolName: string, argumentsValue: unknown) => Promise<T>;
  /** Host-owned guarded session; never constructed from renderer-supplied identity. */
  browserSession: GuardedBrowserSession;
}

export interface BrowserMcpToolClassification {
  action: BrowserMcpAction;
  requiresExplicitUrl: boolean;
}

const TOOL_ACTIONS: Readonly<Record<string, BrowserMcpToolClassification>> = {
  browser_navigate: { action: "navigate", requiresExplicitUrl: true },
  navigate_page: { action: "navigate", requiresExplicitUrl: true },
  browser_snapshot: { action: "observe", requiresExplicitUrl: false },
  browser_take_screenshot: { action: "observe", requiresExplicitUrl: false },
  take_screenshot: { action: "observe", requiresExplicitUrl: false },
  browser_list_pages: { action: "observe", requiresExplicitUrl: false },
  list_pages: { action: "observe", requiresExplicitUrl: false },
  browser_get_console_logs: { action: "observe", requiresExplicitUrl: false },
  get_console_message: { action: "observe", requiresExplicitUrl: false },
  get_page_content: { action: "observe", requiresExplicitUrl: false },
  browser_click: { action: "click", requiresExplicitUrl: false },
  click: { action: "click", requiresExplicitUrl: false },
  browser_type: { action: "type", requiresExplicitUrl: false },
  type: { action: "type", requiresExplicitUrl: false },
  fill: { action: "type", requiresExplicitUrl: false },
  fill_form: { action: "type", requiresExplicitUrl: false },
  select_option: { action: "type", requiresExplicitUrl: false },
  press_key: { action: "submit-form", requiresExplicitUrl: false },
  browser_submit_form: { action: "submit-form", requiresExplicitUrl: false },
  submit_form: { action: "submit-form", requiresExplicitUrl: false },
  browser_download_file: { action: "download", requiresExplicitUrl: false },
  download_file: { action: "download", requiresExplicitUrl: false },
  browser_file_upload: { action: "upload", requiresExplicitUrl: false },
  upload_file: { action: "upload", requiresExplicitUrl: false },
  browser_purchase: { action: "purchase", requiresExplicitUrl: false },
  purchase_item: { action: "purchase", requiresExplicitUrl: false },
  browser_account_change: { action: "account-change", requiresExplicitUrl: false },
  account_change: { action: "account-change", requiresExplicitUrl: false },
};

function boundedRecord(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}

function targetUrl(args: unknown, fallback: string | undefined): string | undefined {
  const record = boundedRecord(args);
  if (!record) return fallback;
  for (const key of ["url", "targetUrl", "target_url"]) {
    const value = record[key];
    if (typeof value === "string" && value.length > 0 && value.length <= 4096) return value;
  }
  return fallback;
}

/** Maps known browser MCP tools to guarded actions; unknown tools fail closed. */
export function classifyBrowserMcpTool(toolName: string): BrowserMcpToolClassification | undefined {
  if (typeof toolName !== "string" || toolName.length > 128) return undefined;
  return TOOL_ACTIONS[toolName.trim().toLowerCase()];
}

/**
 * Wraps the real connected MCP invocation boundary. The remote MCP lifecycle
 * remains responsible for server consent, connection state, and per-tool
 * permissions; this dispatcher adds browser-domain/action policy and fresh
 * confirmation for consequential calls. Unknown tools are never forwarded.
 *
 * Browser transports must additionally route network redirects through
 * GuardedBrowserSession.checkRedirect/followRedirect before following them.
 */
export function createGuardedBrowserMcpDispatcher<T>(
  options: GuardedBrowserMcpDispatcherOptions<T>,
): (call: BrowserMcpToolCall) => Promise<T> {
  return async (call) => {
    if (!call || typeof call.serverId !== "string" || !call.serverId.trim() ||
        typeof call.toolName !== "string" || call.toolName.length > 128) {
      throw new Error("A valid host-selected browser MCP server and tool are required.");
    }
    const classification = classifyBrowserMcpTool(call.toolName);
    if (!classification) throw new Error("Browser MCP tool is not in the guarded tool catalog.");
    if (!options.authorizeTool(call.serverId, call.toolName)) {
      throw new Error("The remote MCP lifecycle denied this browser tool.");
    }
    const url = targetUrl(call.arguments, options.browserSession.url);
    if (!url || (classification.requiresExplicitUrl && url === options.browserSession.url)) {
      throw new Error("This browser tool requires an explicit target URL.");
    }
    const request = { url, action: classification.action };
    return options.browserSession.run(request, () =>
      options.invokeTool(call.serverId, call.toolName, call.arguments),
    );
  };
}
