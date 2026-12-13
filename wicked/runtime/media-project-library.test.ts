import { describe, expect, test } from "bun:test";
import { createMediaTimelineProjectLibrary, createMediaTimelineRecoveryStore, createMediaTimelineRevisionHistory, createMediaTimelineTemplateLibrary, exportMediaTimelineTemplate, importMediaTimelineTemplate, type SavedMediaTimelineProject } from "./media-project-library";

function memoryStorage(initial: unknown = []) {
  let value = initial;
  return {
    storage: { load: async () => value, save: async (next: readonly SavedMediaTimelineProject[]) => { value = next; } },
    read: () => value,
  };
}

describe("media timeline project library", () => {
  const tracks = [{ id: "video-1", kind: "video" as const, clips: [{ id: "clip-1", source: "assets/clip.mp4", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 5 }] }];

  test("saves, updates, lists, and removes projects while preserving creation time", async () => {
    const memory = memoryStorage();
    const library = createMediaTimelineProjectLibrary(memory.storage);
    const first = await library.save({ name: "  Launch edit  ", durationSeconds: 20, tracks, now: 100 });
    const updated = await library.save({ id: first.id, name: "Launch edit v2", durationSeconds: 30, tracks, now: 200 });
    expect(updated.createdAt).toBe(100);
    expect(updated.updatedAt).toBe(200);
    expect((await library.list())[0]?.name).toBe("Launch edit v2");
    expect(await library.remove(first.id)).toBe(true);
    expect(await library.remove(first.id)).toBe(false);
  });

  test("duplicates a project without changing the source", async () => {
    const memory = memoryStorage();
    const library = createMediaTimelineProjectLibrary(memory.storage);
    const original = await library.save({ name: "Master edit", durationSeconds: 20, tracks, now: 100 });
    const copy = await library.duplicate({ id: original.id, now: 200 });
    expect(copy.id).not.toBe(original.id);
    expect(copy.name).toBe("Master edit copy");
    expect(copy.createdAt).toBe(200);
    expect(copy.timeline).toEqual(original.timeline);
    expect((await library.list()).find((project) => project.id === original.id)?.name).toBe("Master edit");
  });

  test("rejects duplication of missing projects and a full library", async () => {
    const memory = memoryStorage();
    const library = createMediaTimelineProjectLibrary(memory.storage);
    await expect(library.duplicate({ id: "missing" })).rejects.toThrow("not found");
    for (let index = 0; index < 50; index++) {
      await library.save({ name: "Project " + index, durationSeconds: 20, tracks, now: index + 1 });
    }
    const first = (await library.list())[0]!;
    await expect(library.duplicate({ id: first.id })).rejects.toThrow("full");
  });

  test("recovers valid projects when stored records are malformed", async () => {
    const memory = memoryStorage([
      { id: "bad id", name: "Bad", createdAt: 1, updatedAt: 1, timeline: { durationSeconds: 20, tracks } },
      { id: "good", name: "Good", createdAt: 1, updatedAt: 2, timeline: { durationSeconds: 20, tracks } },
    ]);
    const library = createMediaTimelineProjectLibrary(memory.storage);
    expect((await library.list()).map((project) => project.id)).toEqual(["good"]);
  });

  test("rejects invalid names, missing update targets, and invalid timelines", async () => {
    const library = createMediaTimelineProjectLibrary(memoryStorage().storage);
    await expect(library.save({ name: " ", durationSeconds: 20, tracks })).rejects.toThrow("Project name");
    await expect(library.save({ id: "missing", name: "Missing", durationSeconds: 20, tracks })).rejects.toThrow("not found");
    await expect(library.save({ name: "Bad timeline", durationSeconds: 0, tracks })).rejects.toThrow("duration");
  });
});


describe("media timeline template library", () => {
  test("saves reusable track layouts and applies them without copying source clips", async () => {
    let value: unknown = [];
    const library = createMediaTimelineTemplateLibrary({
      load: async () => value,
      save: async (next) => { value = [...next]; },
    });
    const tracks = [
      { id: "video-main", kind: "video" as const, clips: [{ id: "clip-main", source: "media/secret.mp4", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 5 }] },
      { id: "audio-bed", kind: "audio" as const, clips: [] },
      { id: "captions", kind: "caption" as const, clips: [] },
    ];
    const saved = await library.save({ name: "Vertical short", durationSeconds: 45, tracks, now: 100 });
    expect(saved.tracks.map((track) => track.kind)).toEqual(["video", "audio", "caption"]);
    expect(JSON.stringify(saved)).not.toContain("secret.mp4");
    const applied = library.apply(saved);
    expect(applied.durationSeconds).toBe(45);
    expect(applied.tracks.map((track) => track.clips)).toEqual([[], [], []]);
    expect((await library.list())).toHaveLength(1);
  });

  test("duplicates a template independently without copying media content", async () => {
    let value: unknown = [];
    const library = createMediaTimelineTemplateLibrary({
      load: async () => value,
      save: async (next) => { value = [...next]; },
    });
    const original = await library.save({
      name: "Vertical short",
      durationSeconds: 40,
      tracks: [{ id: "video", kind: "video", clips: [{ id: "clip-private", source: "/private/source.mp4", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 8 }] }],
      now: 100,
    });
    const copy = await library.duplicate({ id: original.id, now: 200 });
    expect(copy.id).not.toBe(original.id);
    expect(copy.name).toBe("Vertical short copy");
    expect(copy.createdAt).toBe(200);
    expect(copy.tracks).toEqual([{ id: "video", kind: "video" }]);
    expect(JSON.stringify(copy)).not.toContain("/private/source.mp4");
    expect(await library.list()).toHaveLength(2);
    await expect(library.duplicate({ id: "missing" })).rejects.toThrow("not found");
  });

  test("updates and removes templates, recovers valid entries, and rejects invalid input", async () => {
    let value: unknown = [
      { id: "bad id", name: "Invalid", createdAt: 1, updatedAt: 1, durationSeconds: 10, tracks: [{ id: "v", kind: "video" }] },
      { id: "valid", name: "Valid", createdAt: 1, updatedAt: 2, durationSeconds: 10, tracks: [{ id: "v", kind: "video" }] },
    ];
    const library = createMediaTimelineTemplateLibrary({
      load: async () => value,
      save: async (next) => { value = [...next]; },
    });
    expect((await library.list()).map((template) => template.id)).toEqual(["valid"]);
    const updated = await library.save({ id: "valid", name: "Updated", durationSeconds: 20, tracks: [{ id: "v", kind: "video", clips: [] }], now: 3 });
    expect(updated.createdAt).toBe(1);
    expect(updated.name).toBe("Updated");
    await expect(library.save({ name: "Bad", durationSeconds: 0, tracks: [{ id: "v", kind: "video", clips: [] }] })).rejects.toThrow();
    expect(await library.remove("valid")).toBe(true);
    expect(await library.remove("valid")).toBe(false);
  });
});

describe("media timeline recovery snapshots", () => {
  test("saves, restores, and clears the latest recovery snapshot", async () => {
    let value: unknown;
    const store = createMediaTimelineRecoveryStore({
      load: async () => value,
      save: async (next) => { value = next; },
      clear: async () => { value = undefined; },
    });
    const tracks = [{ id: "video-1", kind: "video" as const, clips: [] }];
    expect(await store.load()).toBeUndefined();
    const saved = await store.save({ name: "Draft", durationSeconds: 15, tracks, now: 500 });
    expect(saved.updatedAt).toBe(500);
    expect((await store.load())?.timeline).toEqual(saved.timeline);
    await store.clear();
    expect(await store.load()).toBeUndefined();
  });

  test("ignores a corrupted recovery snapshot", async () => {
    const store = createMediaTimelineRecoveryStore({
      load: async () => ({ id: "bad", name: "", createdAt: -1 }),
      save: async () => {},
      clear: async () => {},
    });
    expect(await store.load()).toBeUndefined();
  });
});


describe("media timeline revision history", () => {
  test("captures project revisions and keeps them isolated by project", async () => {
    let value: unknown[] = [];
    const history = createMediaTimelineRevisionHistory({
      load: async () => value,
      save: async (next) => { value = [...next]; },
    });
    const project: SavedMediaTimelineProject = {
      id: "project-1", name: "Edit", createdAt: 10, updatedAt: 20,
      timeline: { durationSeconds: 20, tracks: [{ id: "video-1", kind: "video", clips: [] }] },
    };
    await history.capture(project, 30);
    await history.capture({ ...project, name: "Edit v2", timeline: { ...project.timeline, durationSeconds: 25 } }, 40);
    const revisions = await history.list(project.id);
    expect(revisions).toHaveLength(2);
    expect(revisions[0]?.savedAt).toBe(40);
    expect(revisions[1]?.timeline.durationSeconds).toBe(20);
    expect(await history.list("project-2")).toHaveLength(0);
    await history.removeProject(project.id);
    expect(await history.list(project.id)).toHaveLength(0);
  });

  test("bounds history to the latest 15 revisions per project", async () => {
    let value: unknown[] = [];
    const history = createMediaTimelineRevisionHistory({
      load: async () => value,
      save: async (next) => { value = [...next]; },
    });
    const project: SavedMediaTimelineProject = {
      id: "project-1", name: "Edit", createdAt: 1, updatedAt: 1,
      timeline: { durationSeconds: 20, tracks: [{ id: "video-1", kind: "video", clips: [] }] },
    };
    for (let index = 1; index <= 18; index++) await history.capture(project, index);
    const revisions = await history.list(project.id);
    expect(revisions).toHaveLength(15);
    expect(revisions[0]?.savedAt).toBe(18);
    expect(revisions[14]?.savedAt).toBe(4);
  });
});


describe("portable media timeline templates", () => {
  test("round-trips a clean track layout without exporting media paths", async () => {
    const library = createMediaTimelineTemplateLibrary({
      load: async () => [],
      save: async () => {},
    });
    const saved = await library.save({
      name: "Podcast layout",
      durationSeconds: 90,
      tracks: [
        { id: "video", kind: "video", clips: [{ id: "secret-clip", source: "private/recording.mp4", startSeconds: 0, sourceOffsetSeconds: 0, durationSeconds: 10 }] },
        { id: "voice", kind: "audio", clips: [] },
        { id: "music", kind: "audio", clips: [] },
        { id: "captions", kind: "caption", clips: [] },
      ],
      now: 123,
    });
    const bundle = exportMediaTimelineTemplate(saved);
    expect(bundle).not.toContain("private/recording.mp4");
    expect(bundle).not.toContain("secret-clip");
    expect(importMediaTimelineTemplate(bundle)).toEqual({
      name: "Podcast layout",
      durationSeconds: 90,
      tracks: [
        { id: "video", kind: "video" },
        { id: "voice", kind: "audio" },
        { id: "music", kind: "audio" },
        { id: "captions", kind: "caption" },
      ],
    });
  });

  test("imports a portable layout into the library with empty tracks", async () => {
    let stored: unknown = [];
    const library = createMediaTimelineTemplateLibrary({
      load: async () => stored,
      save: async (value) => { stored = value; },
    });
    const bundle = JSON.stringify({
      schemaVersion: 1,
      kind: "wicked-media-timeline-template",
      name: "Imported podcast",
      durationSeconds: 75,
      tracks: [{ id: "voice", kind: "audio" }, { id: "picture", kind: "video" }],
    });
    const imported = importMediaTimelineTemplate(bundle);
    const saved = await library.save({
      name: imported.name,
      durationSeconds: imported.durationSeconds,
      tracks: imported.tracks.map((track) => ({ ...track, clips: [] })),
      now: 456,
    });
    expect(saved.name).toBe("Imported podcast");
    expect(saved.tracks).toEqual([{ id: "voice", kind: "audio" }, { id: "picture", kind: "video" }]);
    expect(await library.list()).toEqual([saved]);
  });

  test("rejects malformed, unsupported, oversized, and invalid layouts", () => {
    expect(() => importMediaTimelineTemplate("{")).toThrow("valid JSON");
    expect(() => importMediaTimelineTemplate(JSON.stringify({ schemaVersion: 2, kind: "wicked-media-timeline-template" }))).toThrow("Unsupported");
    expect(() => importMediaTimelineTemplate(" ".repeat(65 * 1024))).toThrow("64 KiB");
    expect(() => importMediaTimelineTemplate(JSON.stringify({
      schemaVersion: 1,
      kind: "wicked-media-timeline-template",
      name: "Broken",
      durationSeconds: 20,
      tracks: [{ id: "same", kind: "video" }, { id: "same", kind: "audio" }],
    }))).toThrow("unique");
  });
});
