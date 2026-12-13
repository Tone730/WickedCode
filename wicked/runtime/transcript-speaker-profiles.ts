export type TranscriptSpeakerProfile = {
  id: string;
  displayName: string;
  role?: string;
  color?: string;
  voiceNotes?: string;
};

export type TranscriptSpeakerProfileLibrary = {
  version: 1;
  profiles: TranscriptSpeakerProfile[];
};

const MAX_PROFILES = 200;
const SAFE_COLOR = /^#[0-9a-fA-F]{6}$/;

/** Validates and normalizes speaker metadata without changing transcript word identities. */
export function validateTranscriptSpeakerProfile(input: unknown): TranscriptSpeakerProfile {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Speaker profile must be an object.");
  const value = input as Record<string, unknown>;
  const id = typeof value.id === "string" ? value.id.trim() : "";
  const displayName = typeof value.displayName === "string" ? value.displayName.trim() : "";
  const role = typeof value.role === "string" ? value.role.trim() : undefined;
  const color = typeof value.color === "string" ? value.color.trim() : undefined;
  const voiceNotes = typeof value.voiceNotes === "string" ? value.voiceNotes.trim() : undefined;
  if (!id || id.length > 80 || /[\\r\\n\\0]/.test(id)) throw new Error("Speaker profile IDs must contain 1–80 characters and no line breaks.");
  if (!displayName || displayName.length > 80 || /[\\r\\n\\0]/.test(displayName)) throw new Error("Speaker display names must contain 1–80 characters and no line breaks.");
  if (role !== undefined && role.length > 80) throw new Error("Speaker role must be at most 80 characters.");
  if (color !== undefined && color && !SAFE_COLOR.test(color)) throw new Error("Speaker color must be a six-digit hexadecimal color.");
  if (voiceNotes !== undefined && voiceNotes.length > 1000) throw new Error("Speaker voice notes must be at most 1000 characters.");
  return { id, displayName, ...(role ? { role } : {}), ...(color ? { color: color.toLowerCase() } : {}), ...(voiceNotes ? { voiceNotes } : {}) };
}

/** Builds a deterministic profile library, rejecting duplicate speaker IDs. */
export function createTranscriptSpeakerProfileLibrary(profiles: readonly unknown[]): TranscriptSpeakerProfileLibrary {
  if (profiles.length > MAX_PROFILES) throw new Error("Speaker profile library cannot contain more than 200 profiles.");
  const normalized = profiles.map(validateTranscriptSpeakerProfile);
  const ids = new Set<string>();
  for (const profile of normalized) {
    if (ids.has(profile.id)) throw new Error("Speaker profile IDs must be unique.");
    ids.add(profile.id);
  }
  return { version: 1, profiles: normalized };
}

/** Parses a versioned speaker-profile JSON file with strict schema validation. */
export function parseTranscriptSpeakerProfileLibrary(input: string | unknown): TranscriptSpeakerProfileLibrary {
  let value: unknown = input;
  if (typeof input === "string") {
    try { value = JSON.parse(input) as unknown; }
    catch { throw new Error("Speaker profile file must contain valid JSON."); }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Speaker profile file must be a JSON object.");
  const root = value as Record<string, unknown>;
  if (root.version !== 1) throw new Error("Unsupported speaker profile schema version; expected version 1.");
  if (!Array.isArray(root.profiles)) throw new Error("Speaker profile file must contain a profiles array.");
  return createTranscriptSpeakerProfileLibrary(root.profiles);
}

/** Serializes a validated, portable speaker-profile sidecar. */
export function formatTranscriptSpeakerProfileLibrary(profiles: readonly unknown[]): string {
  return JSON.stringify(createTranscriptSpeakerProfileLibrary(profiles), null, 2) + "\\n";
}

/** Adds or replaces one profile by stable speaker ID, preserving other profiles. */
export function upsertTranscriptSpeakerProfile(
  profiles: readonly TranscriptSpeakerProfile[],
  input: unknown,
): TranscriptSpeakerProfileLibrary {
  const profile = validateTranscriptSpeakerProfile(input);
  const next = profiles.filter((entry) => entry.id !== profile.id);
  next.push(profile);
  return createTranscriptSpeakerProfileLibrary(next);
}

/** Removes one profile by ID; transcript words and speaker IDs are never modified. */
export function removeTranscriptSpeakerProfile(
  profiles: readonly TranscriptSpeakerProfile[],
  id: string,
): TranscriptSpeakerProfileLibrary {
  const target = id.trim();
  if (!target) throw new Error("Choose a speaker profile to remove.");
  return createTranscriptSpeakerProfileLibrary(profiles.filter((profile) => profile.id !== target));
}
