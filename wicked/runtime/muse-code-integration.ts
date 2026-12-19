export interface MuseCodeIntegrationProfile {
  id: "meta-muse-code";
  label: "Meta Muse Code";
  executable: "muse";
  install: {
    windows: "irm https://dev.meta.ai/install.ps1 | iex";
    macosLinux: "curl -fsSL https://dev.meta.ai/install.sh | bash";
  };
  commands: {
    interactive: "muse";
    headless: "muse exec";
    protocolServer: "muse serve";
    schema: "muse schema";
  };
  sdkPackage: "@muse-code/sdk";
  authentication: readonly ["browser-sign-in", "META_API_KEY"];
  platformSupport: readonly ["windows", "macos", "linux"];
  limitations: readonly string[];
  integrationMode: "external-agent-session-protocol";
}

export const MUSE_CODE_INTEGRATION_PROFILE: MuseCodeIntegrationProfile = {
  id: "meta-muse-code",
  label: "Meta Muse Code",
  executable: "muse",
  install: {
    windows: "irm https://dev.meta.ai/install.ps1 | iex",
    macosLinux: "curl -fsSL https://dev.meta.ai/install.sh | bash",
  },
  commands: {
    interactive: "muse",
    headless: "muse exec",
    protocolServer: "muse serve",
    schema: "muse schema",
  },
  sdkPackage: "@muse-code/sdk",
  authentication: ["browser-sign-in", "META_API_KEY"],
  platformSupport: ["windows", "macos", "linux"],
  limitations: [
    "Windows does not currently support Muse Code voice input or session messaging.",
    "The stable session protocol and SDK are a separate integration from OpenCode's native provider adapter.",
    "Muse Code execution must be explicitly installed and launched; this profile does not run installers or commands.",
  ],
  integrationMode: "external-agent-session-protocol",
};
