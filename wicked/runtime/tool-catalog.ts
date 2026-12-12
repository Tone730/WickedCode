export type ToolCategory =
  | "web" | "frontend-ui" | "nui-imgui" | "desktop-gui"
  | "dns" | "osint" | "isp" | "image" | "video" | "ascii"
  | "rust" | "python" | "general";

export type ToolKind = "cli" | "library" | "application" | "mcp";

export interface DeveloperTool {
  id: string;
  name: string;
  category: ToolCategory;
  kind: ToolKind;
  purpose: string;
  command?: string;
  safeUse: "local" | "passive" | "authorized-targets" | "creative";
  installHint: string;
}

export const DEVELOPER_TOOL_CATALOG: readonly DeveloperTool[] = [
  { id: "playwright", name: "Playwright", category: "web", kind: "library", purpose: "Browser automation, end-to-end tests, screenshots, and cross-browser checks.", command: "playwright", safeUse: "authorized-targets", installHint: "Add @playwright/test to the project and install the required browsers." },
  { id: "storybook", name: "Storybook", category: "frontend-ui", kind: "application", purpose: "Isolated component development, documentation, and visual review.", command: "storybook", safeUse: "local", installHint: "Initialize Storybook using the project's framework preset." },
  { id: "axe-core", name: "axe-core", category: "frontend-ui", kind: "library", purpose: "Automated accessibility checks for web components and pages.", safeUse: "local", installHint: "Add axe-core or @axe-core/playwright to the test toolchain." },
  { id: "lighthouse", name: "Lighthouse", category: "web", kind: "cli", purpose: "Performance, accessibility, SEO, and best-practice audits.", command: "lighthouse", safeUse: "authorized-targets", installHint: "Install Lighthouse with npm or use Chrome DevTools." },
  { id: "openapi-generator", name: "OpenAPI Generator", category: "web", kind: "cli", purpose: "Generate typed API clients, server stubs, and schema artifacts.", command: "openapi-generator", safeUse: "local", installHint: "Use the official CLI/container and pin its version." },
  { id: "dear-imgui", name: "Dear ImGui", category: "nui-imgui", kind: "library", purpose: "Immediate-mode native UI for tools, debug panels, and editors.", safeUse: "local", installHint: "Integrate the upstream library through the project's native build system." },
  { id: "implot", name: "ImPlot", category: "nui-imgui", kind: "library", purpose: "Real-time plots and data visualization for Dear ImGui.", safeUse: "local", installHint: "Pin an ImPlot version compatible with the Dear ImGui version." },
  { id: "imguizmo", name: "ImGuizmo", category: "nui-imgui", kind: "library", purpose: "3D translation, rotation, and scale gizmos for editor viewports.", safeUse: "local", installHint: "Integrate alongside Dear ImGui and the engine's math types." },
  { id: "imgui-bundle", name: "imgui-bundle", category: "nui-imgui", kind: "library", purpose: "Python bindings and bundled immediate-mode GUI components.", safeUse: "local", installHint: "Install imgui-bundle in the selected Python environment." },
  { id: "fivem-nui", name: "FiveM NUI", category: "nui-imgui", kind: "mcp", purpose: "HTML/CSS/JS interfaces connected to authorized FiveM resources.", safeUse: "authorized-targets", installHint: "Use the Cfx.re NUI documentation and validate all callbacks server-side." },
  { id: "tauri", name: "Tauri", category: "desktop-gui", kind: "application", purpose: "Cross-platform desktop apps with Rust backends and web frontends.", command: "cargo tauri", safeUse: "local", installHint: "Install the Tauri CLI and platform prerequisites." },
  { id: "qt", name: "Qt", category: "desktop-gui", kind: "library", purpose: "Native cross-platform desktop GUI framework.", safeUse: "local", installHint: "Use the official Qt installer or system package manager." },
  { id: "dig", name: "dig", category: "dns", kind: "cli", purpose: "Inspect DNS records, delegation, TTLs, DNSSEC, and resolver responses.", command: "dig", safeUse: "passive", installHint: "Usually provided by bind-utils or dnsutils." },
  { id: "nslookup", name: "nslookup", category: "dns", kind: "cli", purpose: "Basic DNS query and resolver troubleshooting.", command: "nslookup", safeUse: "passive", installHint: "Included with Windows and commonly available on Unix-like systems." },
  { id: "whois-rdap", name: "WHOIS / RDAP", category: "dns", kind: "cli", purpose: "Look up public domain and IP registration records.", command: "whois", safeUse: "passive", installHint: "Use a system WHOIS client or the relevant registry's RDAP service." },
  { id: "mtr", name: "MTR", category: "isp", kind: "cli", purpose: "Measure packet loss and latency along a route to a chosen endpoint.", command: "mtr", safeUse: "authorized-targets", installHint: "Install mtr; use only reasonable probe rates against permitted endpoints." },
  { id: "traceroute", name: "Traceroute / tracert", category: "isp", kind: "cli", purpose: "Trace network paths and identify routing or peering symptoms.", command: "traceroute", safeUse: "authorized-targets", installHint: "Use traceroute on Unix-like systems or tracert on Windows." },
  { id: "iperf3", name: "iperf3", category: "isp", kind: "cli", purpose: "Measure throughput between endpoints you control or have permission to test.", command: "iperf3", safeUse: "authorized-targets", installHint: "Install iperf3 and run a server only on a host you administer." },
  { id: "speedtest", name: "Speedtest CLI", category: "isp", kind: "cli", purpose: "Measure internet throughput and latency using an approved test service.", command: "speedtest", safeUse: "authorized-targets", installHint: "Install the official Ookla Speedtest CLI and review its terms." },
  { id: "subfinder", name: "Subfinder", category: "osint", kind: "cli", purpose: "Passive subdomain discovery from public sources.", command: "subfinder", safeUse: "passive", installHint: "Install ProjectDiscovery Subfinder; keep workflows passive." },
  { id: "amass-passive", name: "OWASP Amass (passive mode)", category: "osint", kind: "cli", purpose: "Passive asset discovery and public-source enumeration.", command: "amass", safeUse: "passive", installHint: "Install OWASP Amass and explicitly select passive enumeration modes." },
  { id: "crtsh", name: "Certificate Transparency lookup", category: "osint", kind: "application", purpose: "Search publicly logged TLS certificate names for an authorized domain.", safeUse: "passive", installHint: "Use public CT search services or their documented APIs." },
  { id: "rdap", name: "RDAP lookup", category: "osint", kind: "application", purpose: "Query authoritative public registration data with structured responses.", safeUse: "passive", installHint: "Use the relevant RIR or ICANN RDAP endpoint." },
  { id: "gimp", name: "GIMP", category: "image", kind: "application", purpose: "Raster editing, masks, retouching, and layered image composition.", safeUse: "creative", installHint: "Install GIMP from its official distribution." },
  { id: "krita", name: "Krita", category: "image", kind: "application", purpose: "Digital painting, concept art, textures, and frame-by-frame animation.", safeUse: "creative", installHint: "Install Krita from its official distribution." },
  { id: "inkscape", name: "Inkscape", category: "image", kind: "application", purpose: "Vector illustration, SVG icons, diagrams, and print assets.", safeUse: "creative", installHint: "Install Inkscape from its official distribution." },
  { id: "comfyui", name: "ComfyUI", category: "image", kind: "application", purpose: "Node-based local generative image workflows and model pipelines.", safeUse: "creative", installHint: "Install from the official repository; verify model licenses and checkpoint sources." },
  { id: "imagemagick", name: "ImageMagick", category: "image", kind: "cli", purpose: "Batch image conversion, resizing, metadata inspection, and compositing.", command: "magick", safeUse: "creative", installHint: "Install ImageMagick and restrict input/output paths to user-selected media." },
  { id: "ffmpeg", name: "FFmpeg / ffprobe", category: "video", kind: "cli", purpose: "Video/audio transcoding, trimming, filters, metadata probing, and batch workflows.", command: "ffmpeg", safeUse: "creative", installHint: "Install a trusted FFmpeg build and verify codec licensing for distribution." },
  { id: "kdenlive", name: "Kdenlive", category: "video", kind: "application", purpose: "Timeline-based video editing and compositing.", safeUse: "creative", installHint: "Install Kdenlive from its official distribution." },
  { id: "blender", name: "Blender", category: "video", kind: "application", purpose: "3D creation, animation, rendering, compositing, and video sequencing.", command: "blender", safeUse: "creative", installHint: "Install Blender and use background mode for reproducible render jobs." },
  { id: "figlet", name: "FIGlet", category: "ascii", kind: "cli", purpose: "Generate terminal banners and text logos.", command: "figlet", safeUse: "local", installHint: "Install FIGlet from the system package manager." },
  { id: "toilet", name: "TOIlet", category: "ascii", kind: "cli", purpose: "Styled terminal text banners with fonts and effects.", command: "toilet", safeUse: "local", installHint: "Install TOIlet from the system package manager." },
  { id: "chafa", name: "Chafa", category: "ascii", kind: "cli", purpose: "Render images in terminals using ANSI, Unicode, or symbol graphics.", command: "chafa", safeUse: "local", installHint: "Install Chafa and detect terminal color/Unicode support." },
  { id: "viu", name: "viu", category: "ascii", kind: "cli", purpose: "Display images in compatible terminals using Unicode blocks.", command: "viu", safeUse: "local", installHint: "Install viu with Cargo or a trusted package manager." },
  { id: "rustfmt", name: "rustfmt", category: "rust", kind: "cli", purpose: "Format Rust code consistently.", command: "cargo fmt", safeUse: "local", installHint: "Install the rustfmt rustup component." },
  { id: "clippy", name: "Clippy", category: "rust", kind: "cli", purpose: "Rust linting and common correctness/performance diagnostics.", command: "cargo clippy", safeUse: "local", installHint: "Install the clippy rustup component." },
  { id: "cargo-nextest", name: "cargo-nextest", category: "rust", kind: "cli", purpose: "Fast, structured Rust test execution.", command: "cargo nextest", safeUse: "local", installHint: "Install cargo-nextest and use the workspace's test profile." },
  { id: "cargo-audit", name: "cargo-audit", category: "rust", kind: "cli", purpose: "Audit Rust dependencies against the RustSec advisory database.", command: "cargo audit", safeUse: "local", installHint: "Install cargo-audit and review advisories before updating dependencies." },
  { id: "uv", name: "uv", category: "python", kind: "cli", purpose: "Fast Python environments, dependency management, and project workflows.", command: "uv", safeUse: "local", installHint: "Install uv using its official installer or package manager." },
  { id: "ruff", name: "Ruff", category: "python", kind: "cli", purpose: "Python linting and formatting.", command: "ruff", safeUse: "local", installHint: "Add Ruff to the project's development dependencies." },
  { id: "mypy", name: "mypy", category: "python", kind: "cli", purpose: "Static type checking for Python projects.", command: "mypy", safeUse: "local", installHint: "Add mypy to the project's development dependencies." },
  { id: "pytest", name: "pytest", category: "python", kind: "cli", purpose: "Python unit, integration, and plugin test execution.", command: "pytest", safeUse: "local", installHint: "Add pytest and project-specific plugins to the development environment." },
  { id: "cypress", name: "Cypress", category: "web", kind: "library", purpose: "Browser end-to-end testing, component tests, network stubbing, and debugging.", command: "cypress", safeUse: "authorized-targets", installHint: "Add Cypress to the project and use a dedicated test environment." },
  { id: "deno", name: "Deno", category: "web", kind: "cli", purpose: "JavaScript and TypeScript runtime, package tooling, tests, and task automation.", command: "deno", safeUse: "local", installHint: "Install Deno from its official distribution and pin project dependencies." },
  { id: "biome", name: "Biome", category: "web", kind: "cli", purpose: "Fast JavaScript, TypeScript, JSON linting and formatting.", command: "biome", safeUse: "local", installHint: "Add Biome to the project and commit its configuration." },
  { id: "tailwindcss", name: "Tailwind CSS", category: "frontend-ui", kind: "library", purpose: "Utility-first styling, responsive design tokens, and production CSS generation.", safeUse: "local", installHint: "Install the Tailwind version matching the framework integration." },
  { id: "radix-ui", name: "Radix UI", category: "frontend-ui", kind: "library", purpose: "Accessible, unstyled React primitives for dialogs, menus, popovers, and controls.", safeUse: "local", installHint: "Add only the primitives required by the design system." },
  { id: "imnodes", name: "ImNodes", category: "nui-imgui", kind: "library", purpose: "Node-editor canvases for visual scripting and graph-based native tools.", safeUse: "local", installHint: "Pin a version compatible with the project Dear ImGui integration." },
  { id: "egui", name: "egui", category: "desktop-gui", kind: "library", purpose: "Immediate-mode GUI framework for native Rust desktop tools and editors.", safeUse: "local", installHint: "Add egui and its selected windowing/backend integration to Cargo." },
  { id: "electron", name: "Electron", category: "desktop-gui", kind: "application", purpose: "Cross-platform desktop apps using Chromium and Node.js.", command: "electron", safeUse: "local", installHint: "Use a maintained Electron release and review preload/context-isolation settings." },
  { id: "doggo", name: "doggo", category: "dns", kind: "cli", purpose: "Human-friendly DNS client supporting multiple record types and resolvers.", command: "doggo", safeUse: "passive", installHint: "Install the official doggo binary and query only intended domains." },
  { id: "kdig", name: "kdig", category: "dns", kind: "cli", purpose: "Advanced DNS queries, DNSSEC inspection, and resolver diagnostics.", command: "kdig", safeUse: "passive", installHint: "Install Knot DNS utilities from a trusted package source." },
  { id: "dnsx", name: "dnsx", category: "dns", kind: "cli", purpose: "Resolve and inspect DNS records for explicitly supplied domains and authorized inventories.", command: "dnsx", safeUse: "authorized-targets", installHint: "Install ProjectDiscovery dnsx and use bounded input lists and reasonable rates." },
  { id: "theharvester", name: "theHarvester", category: "osint", kind: "cli", purpose: "Collect public-source email, host, and metadata references for scoped research.", command: "theHarvester", safeUse: "passive", installHint: "Install the official project and use public-source modes within an approved scope." },
  { id: "sherlock", name: "Sherlock", category: "osint", kind: "cli", purpose: "Check public username references across supported websites for legitimate research.", command: "sherlock", safeUse: "passive", installHint: "Install the official project; respect site terms, rate limits, and privacy." },
  { id: "tcpdump", name: "tcpdump", category: "isp", kind: "cli", purpose: "Capture and inspect network packets on interfaces you administer.", command: "tcpdump", safeUse: "authorized-targets", installHint: "Install tcpdump and capture only traffic you are authorized to inspect." },
  { id: "tshark", name: "TShark", category: "isp", kind: "cli", purpose: "CLI packet analysis, protocol statistics, and capture-file inspection.", command: "tshark", safeUse: "authorized-targets", installHint: "Install Wireshark command-line tools and limit captures to authorized interfaces." },
  { id: "wireshark", name: "Wireshark", category: "isp", kind: "application", purpose: "GUI packet analysis for troubleshooting DNS, TCP, TLS, and routing behavior.", safeUse: "authorized-targets", installHint: "Install Wireshark and capture only networks you own or are authorized to assess." },
  { id: "darktable", name: "darktable", category: "image", kind: "application", purpose: "Non-destructive RAW photo development and color-managed editing.", safeUse: "creative", installHint: "Install darktable from its official distribution." },
  { id: "exiftool", name: "ExifTool", category: "image", kind: "cli", purpose: "Read and manage image, audio, and video metadata for media workflows.", command: "exiftool", safeUse: "creative", installHint: "Install ExifTool and work on copies when modifying metadata." },
  { id: "obs", name: "OBS Studio", category: "video", kind: "application", purpose: "Screen recording, live production, scene composition, and capture.", safeUse: "creative", installHint: "Install OBS Studio and configure capture sources explicitly." },
  { id: "handbrake", name: "HandBrake", category: "video", kind: "application", purpose: "Transcode video with presets, filters, subtitles, and batch queues.", command: "HandBrakeCLI", safeUse: "creative", installHint: "Install HandBrake CLI or desktop app from the official distribution." },
  { id: "ascii-image-converter", name: "ASCII Image Converter", category: "ascii", kind: "cli", purpose: "Convert raster images into terminal-friendly ASCII and colored symbol art.", command: "ascii-image-converter", safeUse: "creative", installHint: "Install a trusted release and test terminal Unicode/color support." },
  { id: "boxes", name: "boxes", category: "ascii", kind: "cli", purpose: "Draw configurable text boxes and comment frames around terminal text.", command: "boxes", safeUse: "local", installHint: "Install boxes from the system package manager." },
  { id: "ascii-diagrams", name: "ASCII diagram toolkit", category: "ascii", kind: "application", purpose: "Create text-based architecture, sequence, and terminal diagrams.", safeUse: "local", installHint: "Use Mermaid CLI for rendering or generate plain-text diagrams directly." },
] as const;

export function listDeveloperTools(category?: ToolCategory): readonly DeveloperTool[] {
  return category
    ? DEVELOPER_TOOL_CATALOG.filter((tool) => tool.category === category)
    : DEVELOPER_TOOL_CATALOG;
}

export function findDeveloperTool(id: string): DeveloperTool | undefined {
  return DEVELOPER_TOOL_CATALOG.find((tool) => tool.id === id);
}
