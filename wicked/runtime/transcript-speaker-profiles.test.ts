import { describe, expect, test } from "bun:test";
import {
  createTranscriptSpeakerProfileLibrary,
  formatTranscriptSpeakerProfileLibrary,
  parseTranscriptSpeakerProfileLibrary,
  removeTranscriptSpeakerProfile,
  upsertTranscriptSpeakerProfile,
} from "./transcript-speaker-profiles";

describe("reusable transcript speaker profiles", () => {
  const host = { id: "speaker_1", displayName: "Host", role: "Presenter", color: "#12aBef", voiceNotes: "Warm, measured delivery" };

  test("normalizes profiles and round-trips the versioned JSON sidecar", () => {
    const library = createTranscriptSpeakerProfileLibrary([host]);
    expect(library).toEqual({ version: 1, profiles: [{ ...host, color: "#12abef" }] });
    expect(parseTranscriptSpeakerProfileLibrary(formatTranscriptSpeakerProfileLibrary([host]))).toEqual(library);
  });

  test("upserts by stable speaker ID and removes only profile metadata", () => {
    const first = createTranscriptSpeakerProfileLibrary([host, { id: "speaker_2", displayName: "Guest" }]);
    const updated = upsertTranscriptSpeakerProfile(first.profiles, { ...host, displayName: "Main Host" });
    expect(updated.profiles).toHaveLength(2);
    expect(updated.profiles.find((profile) => profile.id === "speaker_1")?.displayName).toBe("Main Host");
    expect(removeTranscriptSpeakerProfile(updated.profiles, "speaker_2").profiles.map((profile) => profile.id)).toEqual(["speaker_1"]);
  });

  test("rejects malformed fields, duplicate IDs, and excessive libraries", () => {
    expect(() => createTranscriptSpeakerProfileLibrary([{ id: "x", displayName: "Bad", color: "red" }])).toThrow("six-digit hexadecimal");
    expect(() => createTranscriptSpeakerProfileLibrary([{ id: "x", displayName: "One" }, { id: "x", displayName: "Two" }])).toThrow("unique");
    expect(() => createTranscriptSpeakerProfileLibrary([{ id: "x", displayName: "Bad\\nName" }])).toThrow("no line breaks");
    expect(() => createTranscriptSpeakerProfileLibrary(Array.from({ length: 201 }, (_, index) => ({ id: String(index), displayName: "Speaker" })))).toThrow("200 profiles");
  });

  test("rejects unknown schema versions and malformed JSON", () => {
    expect(() => parseTranscriptSpeakerProfileLibrary("{")).toThrow("valid JSON");
    expect(() => parseTranscriptSpeakerProfileLibrary({ version: 2, profiles: [] })).toThrow("version 1");
    expect(() => parseTranscriptSpeakerProfileLibrary({ version: 1, profiles: {} })).toThrow("profiles array");
  });
});
