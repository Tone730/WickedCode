import { describe, expect, test } from "bun:test";
import { evaluateCommand, requiresNativeCommandApproval } from "./command-policy";

const base = { cwd: "C:/work/game", workspaceRoot: "C:/work/game", purpose: "inspect source" };

describe("operator command policy", () => {
  test("requires one native confirmation for every task-bound allowed command", () => {
    const safeRead = evaluateCommand({ ...base, executable: "git", args: ["status"] });
    const autoApprovedBuild = evaluateCommand({ ...base, executable: "tsc", args: ["--noEmit"], autonomy: "autonomous" });
    const reviewedBuild = evaluateCommand({ ...base, executable: "bun", args: ["test"] });
    const blocked = evaluateCommand({ ...base, executable: "powershell.exe", args: ["--help"] });

    expect(requiresNativeCommandApproval(safeRead, false)).toBe(false);
    expect(requiresNativeCommandApproval(safeRead, true)).toBe(true);
    expect(requiresNativeCommandApproval(autoApprovedBuild, true)).toBe(true);
    expect(requiresNativeCommandApproval(reviewedBuild, true)).toBe(true);
    expect(requiresNativeCommandApproval(reviewedBuild, false)).toBe(true);
    expect(requiresNativeCommandApproval(blocked, true)).toBe(false);
  });

  test("routes native OS package managers through explicit build approval", () => {
    for (const executable of ["winget", "choco", "scoop", "apt", "apt-get", "dnf", "yum", "pacman", "brew"]) {
      const decision = evaluateCommand({ ...base, executable, args: ["install", "ffmpeg"] });
      expect(decision).toMatchObject({ allowed: true, risk: "build", approval: "per-command" });
    }
  });

  test("allows package metadata inspection without granting install privileges", () => {
    const decision = evaluateCommand({ ...base, executable: "apt-cache", args: ["policy", "ffmpeg"] });
    expect(decision).toMatchObject({ allowed: true, risk: "read", approval: "none" });
  });


  test("allows read-only inspection in workspace without approval", () => {
    expect(evaluateCommand({ ...base, executable: "git", args: ["status"] })).toMatchObject({ allowed: true, risk: "read", approval: "none" });
  });

  test("requires approval for build, git writes, and file mutations", () => {
    expect(evaluateCommand({ ...base, executable: "bun", args: ["test"] })).toMatchObject({ allowed: true, risk: "build", approval: "per-command" });
    expect(evaluateCommand({ ...base, executable: "mkdir", args: ["new-folder"] })).toMatchObject({ allowed: true, risk: "write", approval: "per-command" });
    expect(evaluateCommand({ ...base, executable: "git", args: ["add", "."] })).toMatchObject({ allowed: true, risk: "write", approval: "per-command" });
  });

  test("routes local static-analysis scanners through explicit command approval", () => {
    for (const executable of ["yr", "capa", "diec", "binwalk"]) {
      expect(evaluateCommand({ ...base, executable, args: ["--json", "sample.bin"], autonomy: "paranoid" }))
        .toMatchObject({ allowed: true, risk: "build", approval: "per-command" });
    }
  });

  test("flexible mode allows an unlisted developer tool only through explicit approval", () => {
    expect(evaluateCommand({ ...base, executable: "custom-compiler", args: ["--build"], policyMode: "guarded" }))
      .toMatchObject({ allowed: false, approval: "blocked" });
    expect(evaluateCommand({ ...base, executable: "custom-compiler", args: ["--build"], policyMode: "flexible" }))
      .toMatchObject({ allowed: true, risk: "build", approval: "per-command" });
  });

  test("developer mode permits project scripts and module execution with approval", () => {
    for (const [executable, args] of [
      ["node", ["scripts/build.mjs"]],
      ["python", ["tools/generate.py"]],
      ["python3", ["-m", "pytest"]],
    ] as const) {
      expect(evaluateCommand({ ...base, executable, args: [...args], policyMode: "flexible" }))
        .toMatchObject({ allowed: true, risk: "build", approval: "per-command" });
      expect(evaluateCommand({ ...base, executable, args: [...args], policyMode: "guarded" }))
        .toMatchObject({ allowed: false, approval: "blocked" });
    }
  });

  test("developer mode permits package execution and publishing only with approval", () => {
    for (const [executable, args] of [
      ["npm", ["exec", "--", "vite", "build"]],
      ["bun", ["x", "some-tool"]],
      ["pnpm", ["dlx", "create-vite"]],
    ] as const) {
      expect(evaluateCommand({ ...base, executable, args: [...args], policyMode: "flexible" }))
        .toMatchObject({ allowed: true, risk: "build", approval: "per-command" });
      expect(evaluateCommand({ ...base, executable, args: [...args], policyMode: "guarded" }))
        .toMatchObject({ allowed: false, approval: "blocked" });
    }
    expect(evaluateCommand({ ...base, executable: "npm", args: ["publish"], policyMode: "flexible" }))
      .toMatchObject({ allowed: true, risk: "network", approval: "per-command" });
  });

  test("developer mode still rejects inline interpreter code and credential configuration", () => {
    for (const [executable, args] of [
      ["node", ["-e", "process.exit(0)"]],
      ["python", ["-c", "print('hello')"]],
      ["npm", ["config", "set", "registry", "https://example.com"]],
      ["npm", ["login"]],
    ] as const) {
      expect(evaluateCommand({ ...base, executable, args: [...args], policyMode: "flexible" }))
        .toMatchObject({ allowed: false, approval: "blocked" });
    }
  });

  test("flexible mode does not disable hard blocks", () => {
    for (const executable of ["powershell.exe", "bash", "sudo", "diskpart"]) {
      expect(evaluateCommand({ ...base, executable, args: ["--help"], policyMode: "flexible" }))
        .toMatchObject({ allowed: false, approval: "blocked" });
    }
    expect(evaluateCommand({ ...base, executable: "custom-compiler", args: ["--token", "secret"], policyMode: "flexible" }))
      .toMatchObject({ allowed: false, approval: "blocked" });
  });

  test("blocks shell wrappers, privileged tools, and unknown executables", () => {
    for (const executable of ["powershell.exe", "bash", "sudo", "diskpart", "unknown-tool"]) {
      expect(evaluateCommand({ ...base, executable, args: ["--help"] })).toMatchObject({ allowed: false, approval: "blocked" });
    }
  });

  test("blocks inline code, arbitrary package executors, traversal, credentials, and destructive commands", () => {
    for (const args of [["-e", "process.exit()"], ["x", "some-package"]]) {
      expect(evaluateCommand({ ...base, executable: "bun", args })).toMatchObject({ allowed: false, approval: "blocked" });
    }
    expect(evaluateCommand({ ...base, executable: "git", args: ["status", "../outside"] })).toMatchObject({ allowed: false, approval: "blocked" });
    expect(evaluateCommand({ ...base, executable: "git", args: ["reset", "--hard"] })).toMatchObject({ allowed: false, approval: "blocked" });
    expect(evaluateCommand({ ...base, executable: "npm", args: ["--token", "secret"] })).toMatchObject({ allowed: false, approval: "blocked" });
    expect(evaluateCommand({ ...base, executable: "python", args: ["-c", "import os"] })).toMatchObject({ allowed: false, approval: "blocked" });
    expect(evaluateCommand({ ...base, executable: "cp", args: ["source", "outside"] })).toMatchObject({ allowed: false, approval: "blocked" });
    expect(evaluateCommand({ ...base, executable: "mkdir", args: ["C:/outside"] })).toMatchObject({ allowed: false, approval: "blocked" });
  });

  test("blocks destructive Git operations and requires approval for repository mutations", () => {
    expect(evaluateCommand({ ...base, executable: "git", args: ["branch", "-D", "main"] })).toMatchObject({ allowed: false, approval: "blocked" });
    expect(evaluateCommand({ ...base, executable: "git", args: ["commit", "--amend"] })).toMatchObject({ allowed: false, approval: "blocked" });
    expect(evaluateCommand({ ...base, executable: "git", args: ["stash", "clear"] })).toMatchObject({ allowed: false, approval: "blocked" });
    expect(evaluateCommand({ ...base, executable: "git", args: ["branch", "feature/new"] })).toMatchObject({ allowed: true, risk: "write", approval: "per-command" });
    expect(evaluateCommand({ ...base, executable: "git", args: ["remote", "add", "origin", "https://example.com/repo.git"] })).toMatchObject({ allowed: true, risk: "write", approval: "per-command" });
  });

  test("allows reviewed GitHub CLI reads and approval-gates repository writes", () => {
    expect(evaluateCommand({ ...base, executable: "gh", args: ["status"] }))
      .toMatchObject({ allowed: true, risk: "read", approval: "none" });
    expect(evaluateCommand({ ...base, executable: "gh", args: ["auth", "status"] }))
      .toMatchObject({ allowed: true, risk: "read", approval: "none" });
    expect(evaluateCommand({ ...base, executable: "gh", args: ["repo", "view"] }))
      .toMatchObject({ allowed: true, risk: "read", approval: "none" });
    expect(evaluateCommand({ ...base, executable: "gh", args: ["pr", "list"] }))
      .toMatchObject({ allowed: true, risk: "read", approval: "none" });
    for (const args of [
      ["repo", "clone", "owner/project"],
      ["pr", "create"],
      ["pr", "merge", "42"],
      ["issue", "create"],
      ["workflow", "run", "ci.yml"],
      ["release", "create", "v1.0.0"],
    ]) {
      expect(evaluateCommand({ ...base, executable: "gh", args }))
        .toMatchObject({ allowed: true, risk: "network", approval: "per-command" });
    }
  });

  test("blocks broad or credential-sensitive GitHub CLI commands", () => {
    for (const args of [
      ["auth", "token"],
      ["auth", "login"],
      ["api", "/repos/owner/project"],
      ["secret", "set", "TOKEN"],
      ["variable", "set", "KEY"],
      ["repo", "delete", "owner/project"],
      ["release", "delete", "v1.0.0"],
      ["unknown", "command"],
    ]) {
      expect(evaluateCommand({ ...base, executable: "gh", args }))
        .toMatchObject({ allowed: false, approval: "blocked" });
    }
  });

  test("requires approval for remote publishing and deployment", () => {
    expect(evaluateCommand({ ...base, executable: "git", args: ["push", "origin", "main"] })).toMatchObject({ allowed: true, risk: "network", approval: "per-command" });
    expect(evaluateCommand({ ...base, executable: "git", args: ["fetch", "origin"] })).toMatchObject({ allowed: true, risk: "network", approval: "per-command" });
  });

  test("rejects arbitrary executable paths even when their basename is allowed", () => {
    expect(evaluateCommand({ ...base, executable: "C:/temp/git.exe", args: ["status"] })).toMatchObject({ allowed: false, approval: "blocked" });
    expect(evaluateCommand({ ...base, executable: "/tmp/git", args: ["status"] })).toMatchObject({ allowed: false, approval: "blocked" });
  });

  test("blocks absolute file arguments outside the selected workspace", () => {
    expect(evaluateCommand({ ...base, executable: "cat", args: ["C:/Users/Public/secret.txt"] })).toMatchObject({ allowed: false, approval: "blocked" });
    expect(evaluateCommand({ ...base, executable: "git", args: ["-C", "/etc", "status"] })).toMatchObject({ allowed: false, approval: "blocked" });
    expect(evaluateCommand({ ...base, executable: "cat", args: ["C:/work/game/src/main.ts"] })).toMatchObject({ allowed: true });
  });

  test("routes short-form editing and transcription tools through approval", () => {
    for (const executable of ["auto-editor", "whisper", "handbrakecli", "exiftool", "gifsicle", "gifski", "realesrgan-ncnn-vulkan", "rembg"]) {
      expect(evaluateCommand({ ...base, executable, args: ["--version"] })).toMatchObject({ allowed: true, risk: "build", approval: "per-command" });
    }
    expect(evaluateCommand({ ...base, executable: "yt-dlp", args: ["--version"] }))
      .toMatchObject({ allowed: true, risk: "network", approval: "per-command" });
  });

  test("routes common developer and creative tools through approval", () => {
    for (const executable of ["uv", "ruff", "mypy", "pytest", "cargo", "rustc", "playwright", "mcp-inspector", "spectral", "buf", "postman", "bru", "ffmpeg", "magick", "blender"]) {
      expect(evaluateCommand({ ...base, executable, args: ["--version"] })).toMatchObject({ allowed: true, approval: "per-command" });
    }
    for (const executable of ["dig", "whois", "traceroute", "mtr", "iperf3", "subfinder", "grpcurl"]) {
      expect(evaluateCommand({ ...base, executable, args: ["example.com"] })).toMatchObject({ allowed: true, risk: "network", approval: "per-command" });
    }
    expect(evaluateCommand({ ...base, executable: "figlet", args: ["Wicked"] })).toMatchObject({ allowed: true, risk: "read", approval: "none" });
    expect(evaluateCommand({ ...base, executable: "THEHARVESTER", args: ["--help"] })).toMatchObject({ allowed: true, risk: "network", approval: "per-command" });
  });

  test("routes expanded web, DNS, OSINT, and packet-diagnostic tools through approval", () => {
    for (const executable of ["cypress", "deno", "biome", "electron", "HandBrakeCLI", "exiftool", "ascii-image-converter", "boxes"]) {
      expect(evaluateCommand({ ...base, executable, args: ["--version"] })).toMatchObject({ allowed: true, approval: "per-command" });
    }
    for (const executable of ["doggo", "kdig", "dnsx", "tcpdump", "tshark", "theHarvester", "sherlock"]) {
      expect(evaluateCommand({ ...base, executable, args: ["--help"] })).toMatchObject({ allowed: true, risk: "network", approval: "per-command" });
    }
  });

  test("routes expanded DNS, OSINT, ISP, and reverse-engineering CLIs through approval", () => {
    for (const executable of ["puredns", "shuffledns", "massdns", "dnsrecon", "dnsgen", "dnstwist", "fierce", "recon-ng", "photon", "gau", "waybackurls", "httpx", "naabu", "nmap", "nuclei", "asnmap", "pathping", "psping", "ethtool"]) {
      expect(evaluateCommand({ ...base, executable, args: ["--help"] }))
        .toMatchObject({ allowed: true, risk: "network", approval: "per-command" });
    }
    for (const executable of ["r2", "radare2", "rizin", "frida", "frida-trace", "frida-ps", "drrun", "floss", "jadx", "apktool", "ilspycmd", "retdec-decompiler.py", "revng", "goresym", "ksc"]) {
      expect(evaluateCommand({ ...base, executable, args: ["--help"] }))
        .toMatchObject({ allowed: true, risk: "build", approval: "per-command" });
    }
  });

  test("blocks active or brute-force Amass modes", () => {
    expect(evaluateCommand({ ...base, executable: "amass", args: ["enum", "-active", "-d", "example.com"] })).toMatchObject({ allowed: false, approval: "blocked" });
    expect(evaluateCommand({ ...base, executable: "amass", args: ["enum", "-passive", "-d", "example.com"] })).toMatchObject({ allowed: true, risk: "network", approval: "per-command" });
  });

  test("blocks working outside the chosen project by default", () => {
    expect(evaluateCommand({ ...base, cwd: "C:/Users/Public", executable: "git", args: ["status"] })).toMatchObject({ allowed: false, approval: "blocked" });
  });

  test("allows explicitly requested unrestricted filesystem scope without removing command safeguards", () => {
    expect(evaluateCommand({
      ...base, cwd: "C:/Users/Public", workspaceScope: "unrestricted",
      executable: "cat", args: ["C:/Users/Public/notes.txt"],
    })).toMatchObject({ allowed: true, risk: "read", approval: "none" });
    expect(evaluateCommand({
      ...base, cwd: "C:/Users/Public", workspaceScope: "unrestricted",
      executable: "git", args: ["status", "../other-project"],
    })).toMatchObject({ allowed: true, risk: "read", approval: "none" });
    expect(evaluateCommand({
      ...base, cwd: "C:/Users/Public", workspaceScope: "unrestricted",
      executable: "powershell.exe", args: ["--help"],
    })).toMatchObject({ allowed: false, approval: "blocked" });
    expect(evaluateCommand({
      ...base, cwd: "C:/Users/Public", workspaceScope: "unrestricted",
      executable: "rm", args: ["-rf", "C:/Users/Public"],
    })).toMatchObject({ allowed: false, approval: "blocked" });
  });
  test("autonomous profile auto-approves only reviewed low-risk build/check tools", () => {
    expect(evaluateCommand({ ...base, executable: "tsc", args: ["--noEmit"], autonomy: "autonomous" }))
      .toMatchObject({ allowed: true, risk: "build", approval: "none" });
    expect(evaluateCommand({ ...base, executable: "eslint", args: ["src"], autonomy: "autonomous" }))
      .toMatchObject({ allowed: true, risk: "build", approval: "none" });
    expect(evaluateCommand({ ...base, executable: "npm", args: ["install"], autonomy: "autonomous" }))
      .toMatchObject({ allowed: true, risk: "build", approval: "per-command" });
    expect(evaluateCommand({ ...base, executable: "ffmpeg", args: ["-version"], autonomy: "autonomous" }))
      .toMatchObject({ allowed: true, risk: "build", approval: "per-command" });
  });

  test("per-tool overrides can require approval or opt in eligible tools only", () => {
    expect(evaluateCommand({
      ...base, executable: "vitest", args: ["run"],
      toolApprovalOverrides: { vitest: "none" },
    })).toMatchObject({ allowed: true, risk: "build", approval: "none" });
    expect(evaluateCommand({
      ...base, executable: "tsc", args: ["--noEmit"], autonomy: "autonomous",
      toolApprovalOverrides: { tsc: "per-command" },
    })).toMatchObject({ allowed: true, risk: "build", approval: "per-command" });
    expect(evaluateCommand({
      ...base, executable: "npm", args: ["install"],
      toolApprovalOverrides: { npm: "none" },
    })).toMatchObject({ allowed: true, risk: "build", approval: "per-command" });
  });

  test("autonomy never bypasses network, workspace, credential, or hard-block rules", () => {
    expect(evaluateCommand({
      ...base, executable: "curl", args: ["https://example.com"], autonomy: "autonomous",
    })).toMatchObject({ allowed: true, risk: "network", approval: "per-command" });
    expect(evaluateCommand({
      ...base, executable: "powershell.exe", args: ["--help"], autonomy: "autonomous",
    })).toMatchObject({ allowed: false, approval: "blocked" });
    expect(evaluateCommand({
      ...base, executable: "tsc", args: ["--noEmit", "--token", "secret"], autonomy: "autonomous",
    })).toMatchObject({ allowed: false, approval: "blocked" });
    expect(evaluateCommand({
      ...base, cwd: "C:/outside", executable: "tsc", args: ["--noEmit"], autonomy: "autonomous",
    })).toMatchObject({ allowed: false, approval: "blocked" });
  });

  test("autonomy levels progressively opt into the reviewed build-tool allowlist", () => {
    expect(evaluateCommand({ ...base, executable: "tsc", args: ["--noEmit"], autonomy: "cautious" }))
      .toMatchObject({ approval: "none" });
    expect(evaluateCommand({ ...base, executable: "prettier", args: ["--check", "."], autonomy: "cautious" }))
      .toMatchObject({ approval: "per-command" });
    expect(evaluateCommand({ ...base, executable: "prettier", args: ["--check", "."], autonomy: "balanced" }))
      .toMatchObject({ approval: "none" });
    expect(evaluateCommand({ ...base, executable: "vitest", args: ["run"], autonomy: "balanced" }))
      .toMatchObject({ approval: "per-command" });
    expect(evaluateCommand({ ...base, executable: "vitest", args: ["run"], autonomy: "autonomous" }))
      .toMatchObject({ approval: "none" });
    expect(evaluateCommand({ ...base, executable: "tsc", args: ["--noEmit"], autonomy: "paranoid" }))
      .toMatchObject({ approval: "per-command" });
  });

});
