export type BinaryScannerId = "yara-x" | "capa" | "detect-it-easy" | "binwalk";

export interface BinaryScannerDefinition {
  id: BinaryScannerId;
  name: string;
  executable: string;
  versionArgs: string[];
  outputFormats: string[];
  purpose: string;
  platforms: Array<"windows" | "macos" | "linux">;
}

export const BINARY_SCANNERS: readonly BinaryScannerDefinition[] = [
  { id: "yara-x", name: "YARA-X", executable: "yr", versionArgs: ["--version"], outputFormats: ["json"], purpose: "Rule-based pattern matching and triage.", platforms: ["windows", "macos", "linux"] },
  { id: "capa", name: "capa", executable: "capa", versionArgs: ["--version"], outputFormats: ["json"], purpose: "Identify capabilities and behaviors from static features.", platforms: ["windows", "macos", "linux"] },
  { id: "detect-it-easy", name: "Detect It Easy", executable: "diec", versionArgs: ["-v"], outputFormats: ["json"], purpose: "Identify executable formats, packers, and compiler hints.", platforms: ["windows", "macos", "linux"] },
  { id: "binwalk", name: "Binwalk", executable: "binwalk", versionArgs: ["--help"], outputFormats: ["text"], purpose: "Inspect firmware and embedded-file signatures.", platforms: ["windows", "macos", "linux"] },
] as const;

export type BinaryScanProfileId = "quick-triage" | "deep-static" | "firmware-review";

export interface BinaryScanProfile {
  id: BinaryScanProfileId;
  name: string;
  description: string;
  scanners: BinaryScannerId[];
  target: "application" | "firmware" | "library" | "unknown";
  requiresAnalystReview: true;
}

export const BINARY_SCAN_PROFILES: readonly BinaryScanProfile[] = [
  { id: "quick-triage", name: "Quick triage", description: "Identify file type and collect high-signal static indicators.", scanners: ["detect-it-easy", "yara-x"], target: "unknown", requiresAnalystReview: true },
  { id: "deep-static", name: "Deep static review", description: "Combine format identification, signatures, and capability analysis.", scanners: ["detect-it-easy", "yara-x", "capa"], target: "application", requiresAnalystReview: true },
  { id: "firmware-review", name: "Firmware review", description: "Prioritize embedded-file and firmware structure discovery.", scanners: ["binwalk", "yara-x", "capa"], target: "firmware", requiresAnalystReview: true },
] as const;

export type ScannerAvailability = "unknown" | "available" | "unavailable";

export interface BinaryScannerStatus {
  scanner: BinaryScannerId;
  availability: ScannerAvailability;
  version?: string;
  checkedAt?: number;
  detail?: string;
}

/** Normalize a CLI version/help banner without assuming a particular release format. */
export function parseBinaryScannerVersion(output: string): string | undefined {
  if (typeof output !== "string") return undefined;
  const line = output.split(/\r?\n/).map((value) => value.trim()).find(Boolean);
  if (!line) return undefined;
  return line.replace(/\s+/g, " ").slice(0, 160);
}

/** Resolve a profile to immutable scanner definitions; this does not execute commands. */
export function resolveBinaryScanProfile(profileId: BinaryScanProfileId): {
  profile: BinaryScanProfile;
  scanners: BinaryScannerDefinition[];
} {
  const profile = BINARY_SCAN_PROFILES.find((item) => item.id === profileId);
  if (!profile) throw new Error("Unknown binary scan profile.");
  return {
    profile: { ...profile, scanners: [...profile.scanners] },
    scanners: profile.scanners.map((id) => {
      const definition = BINARY_SCANNERS.find((item) => item.id === id);
      if (!definition) throw new Error("Binary scanner profile references an unknown scanner.");
      return { ...definition, versionArgs: [...definition.versionArgs], outputFormats: [...definition.outputFormats], platforms: [...definition.platforms] };
    }),
  };
}

/** Status is supplied by a future host process adapter; unknown is deliberately not treated as installed. */
export function createUnknownBinaryScannerStatuses(): BinaryScannerStatus[] {
  return BINARY_SCANNERS.map(({ id }) => ({ scanner: id, availability: "unknown" }));
}
