/**
 * Pinned launch profile for the optional Reverse Engineer Anything MCP server.
 *
 * This module deliberately describes a launch; it does not install packages or
 * start processes. The host must present the exact argv/cwd to the user and
 * obtain its normal process-launch approval before invoking an MCP transport.
 */
export const REA_PACKAGE_VERSION = "7.1.0";
export const REA_PACKAGE_SPEC = `rea-agents@${REA_PACKAGE_VERSION}`;
export const REA_NODE_ENGINE_RANGE = "^22.23.4 || ^24.22.1 || >=26.12.1";

export interface ReaMcpLaunchSpec {
  command: "npx";
  args: readonly ["--yes", string, "mcp"];
  cwd: string;
}

export interface NodeRuntimeVersion {
  major: number;
  minor: number;
  patch: number;
}

export function parseNodeRuntimeVersion(input: string): NodeRuntimeVersion | undefined {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.-]+)?$/.exec(input.trim());
  if (!match) return undefined;
  const [major, minor, patch] = match.slice(1).map(Number);
  if (![major, minor, patch].every(Number.isSafeInteger)) return undefined;
  return { major, minor, patch };
}

function atLeast(version: NodeRuntimeVersion, major: number, minor: number, patch: number): boolean {
  return version.major > major ||
    version.major === major && (version.minor > minor ||
      version.minor === minor && version.patch >= patch);
}

/** Mirrors the upstream package's currently published Node engine range. */
export function supportsReaNodeRuntime(input: string): boolean {
  const version = parseNodeRuntimeVersion(input);
  if (!version) return false;
  if (version.major === 22) return atLeast(version, 22, 23, 4);
  if (version.major === 24) return atLeast(version, 24, 22, 1);
  return version.major >= 26 && atLeast(version, 26, 12, 1);
}

export function createReaMcpLaunchSpec(workspace: string): ReaMcpLaunchSpec {
  const cwd = workspace.trim();
  if (!cwd || cwd.includes("\0") ||
      !(cwd.startsWith("/") || /^[A-Za-z]:[\\/]/.test(cwd))) {
    throw new Error("REA MCP working directory must be an absolute local path.");
  }
  return {
    command: "npx",
    args: ["--yes", REA_PACKAGE_SPEC, "mcp"],
    cwd,
  };
}
