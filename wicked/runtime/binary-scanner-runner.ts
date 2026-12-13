import type { BinaryScannerId } from "./binary-scanner-config";

export interface BinaryScannerCommand {
  executable: string;
  args: string[];
  outputFormat: "json" | "text";
  purpose: string;
}

/** Builds argument arrays for read-only static scanners. No shell string is produced. */
export function createBinaryScannerCommand(
  scanner: BinaryScannerId,
  targetPath: string,
  options: { rulesPath?: string } = {},
): BinaryScannerCommand {
  if (typeof targetPath !== "string" || !targetPath.trim() || targetPath.includes("\0")) {
    throw new Error("A valid target file path is required.");
  }
  switch (scanner) {
    case "yara-x": {
      if (!options.rulesPath || !options.rulesPath.trim() || options.rulesPath.includes("\0")) {
        throw new Error("YARA-X requires a rules file inside the workspace.");
      }
      return {
        executable: "yr",
        args: ["scan", "--output-format", "json", options.rulesPath, targetPath],
        outputFormat: "json",
        purpose: "Run YARA-X rules against a workspace file; read-only static analysis.",
      };
    }
    case "capa":
      return {
        executable: "capa",
        args: ["--json", targetPath],
        outputFormat: "json",
        purpose: "Identify static capabilities in a workspace file; read-only analysis.",
      };
    case "detect-it-easy":
      return {
        executable: "diec",
        args: ["-j", targetPath],
        outputFormat: "json",
        purpose: "Identify executable format and compiler/packer hints; read-only analysis.",
      };
    case "binwalk":
      return {
        executable: "binwalk",
        args: [targetPath],
        outputFormat: "text",
        purpose: "Inspect firmware signatures without extraction or filesystem writes.",
      };
    default: {
      const exhaustive: never = scanner;
      throw new Error("Unsupported binary scanner: " + exhaustive);
    }
  }
}

/** Bound CLI output before it is returned to an agent or retained in a report. */
export function boundBinaryScannerOutput(output: string, maximumCharacters = 500_000): {
  output: string;
  truncated: boolean;
} {
  if (typeof output !== "string") throw new Error("Scanner output must be text.");
  if (!Number.isInteger(maximumCharacters) || maximumCharacters < 1 || maximumCharacters > 1_000_000) {
    throw new Error("Scanner output limit must be between 1 and 1,000,000 characters.");
  }
  return {
    output: output.slice(0, maximumCharacters),
    truncated: output.length > maximumCharacters,
  };
}
