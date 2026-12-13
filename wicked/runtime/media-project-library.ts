import { createMediaTimeline, type MediaTimeline, type MediaTimelineTrack } from "./media-project";

export type SavedMediaTimelineProject = {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  timeline: MediaTimeline;
};

export type MediaTimelineProjectStorage = {
  load(): Promise<unknown>;
  save(value: readonly SavedMediaTimelineProject[]): Promise<void>;
};

const MAX_PROJECTS = 50;
const MAX_NAME_LENGTH = 80;
const ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

function validateProject(value: unknown): SavedMediaTimelineProject {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Saved project must be an object.");
  const item = value as Record<string, unknown>;
  if (typeof item.id !== "string" || !ID_PATTERN.test(item.id)) throw new Error("Saved project ID is invalid.");
  if (typeof item.name !== "string" || !item.name.trim() || item.name.length > MAX_NAME_LENGTH) throw new Error("Saved project name must be 1–80 characters.");
  if (typeof item.createdAt !== "number" || !Number.isFinite(item.createdAt) || item.createdAt < 0 ||
      typeof item.updatedAt !== "number" || !Number.isFinite(item.updatedAt) || item.updatedAt < item.createdAt) {
    throw new Error("Saved project timestamps are invalid.");
  }
  if (!item.timeline || typeof item.timeline !== "object" || Array.isArray(item.timeline)) throw new Error("Saved project timeline is invalid.");
  const timeline = item.timeline as Record<string, unknown>;
  if (!Array.isArray(timeline.tracks)) throw new Error("Saved project tracks are invalid.");
  return {
    id: item.id,
    name: item.name.trim(),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    timeline: createMediaTimeline(timeline.durationSeconds as number, timeline.tracks as MediaTimelineTrack[]),
  };
}

export function createMediaTimelineProjectLibrary(storage: MediaTimelineProjectStorage) {
  async function read(): Promise<SavedMediaTimelineProject[]> {
    const stored = await storage.load();
    if (stored === undefined || stored === null) return [];
    if (!Array.isArray(stored)) return [];
    const valid: SavedMediaTimelineProject[] = [];
    const ids = new Set<string>();
    for (const entry of stored.slice(0, MAX_PROJECTS)) {
      try {
        const project = validateProject(entry);
        if (ids.has(project.id)) continue;
        ids.add(project.id);
        valid.push(project);
      } catch {
        // Ignore an individual damaged record; preserve other recoverable projects.
      }
    }
    return valid.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async function list(): Promise<SavedMediaTimelineProject[]> {
    return (await read()).map((project) => ({ ...project, timeline: createMediaTimeline(project.timeline.durationSeconds, project.timeline.tracks) }));
  }

  async function save(input: { id?: string; name: string; durationSeconds: number; tracks: readonly MediaTimelineTrack[]; now?: number }): Promise<SavedMediaTimelineProject> {
    if (typeof input.name !== "string" || !input.name.trim() || input.name.length > MAX_NAME_LENGTH) throw new Error("Project name must be 1–80 characters.");
    const projects = await read();
    const now = input.now ?? Date.now();
    if (!Number.isFinite(now) || now < 0) throw new Error("Project timestamp is invalid.");
    const existing = input.id ? projects.find((project) => project.id === input.id) : undefined;
    if (input.id && !existing) throw new Error("Saved project was not found.");
    const id = existing?.id ?? "media-" + now.toString(36) + "-" + Math.random().toString(36).slice(2, 10);
    const project: SavedMediaTimelineProject = {
      id,
      name: input.name.trim(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      timeline: createMediaTimeline(input.durationSeconds, input.tracks),
    };
    const next = [project, ...projects.filter((item) => item.id !== id)].slice(0, MAX_PROJECTS);
    await storage.save(next);
    return project;
  }

  async function duplicate(input: { id: string; name?: string; now?: number }): Promise<SavedMediaTimelineProject> {
    if (typeof input.id !== "string" || !ID_PATTERN.test(input.id)) throw new Error("Saved project ID is invalid.");
    const projects = await read();
    const source = projects.find((project) => project.id === input.id);
    if (!source) throw new Error("Saved project was not found.");
    if (projects.length >= MAX_PROJECTS) throw new Error("Project library is full. Delete a project before duplicating.");
    const now = input.now ?? Date.now();
    if (!Number.isFinite(now) || now < 0) throw new Error("Project timestamp is invalid.");
    const name = input.name ?? (source.name + " copy");
    if (typeof name !== "string" || !name.trim() || name.length > MAX_NAME_LENGTH) throw new Error("Project name must be 1–80 characters.");
    let id = "media-" + now.toString(36) + "-" + Math.random().toString(36).slice(2, 10);
    while (projects.some((project) => project.id === id)) id = "media-" + now.toString(36) + "-" + Math.random().toString(36).slice(2, 10);
    const project: SavedMediaTimelineProject = {
      id, name: name.trim(), createdAt: now, updatedAt: now,
      timeline: createMediaTimeline(source.timeline.durationSeconds, source.timeline.tracks),
    };
    await storage.save([project, ...projects]);
    return project;
  }

  async function remove(id: string): Promise<boolean> {
    if (typeof id !== "string" || !ID_PATTERN.test(id)) throw new Error("Saved project ID is invalid.");
    const projects = await read();
    const next = projects.filter((project) => project.id !== id);
    if (next.length === projects.length) return false;
    await storage.save(next);
    return true;
  }

  return { list, save, duplicate, remove };
}


export type MediaTimelineRecoveryStorage = {
  load(): Promise<unknown>;
  save(value: SavedMediaTimelineProject): Promise<void>;
  clear(): Promise<void>;
};

/** A single latest recovery snapshot, separate from named projects. */
export function createMediaTimelineRecoveryStore(storage: MediaTimelineRecoveryStorage) {
  async function load(): Promise<SavedMediaTimelineProject | undefined> {
    const value = await storage.load();
    if (value === undefined || value === null) return undefined;
    try {
      return validateProject(value);
    } catch {
      return undefined;
    }
  }

  async function save(input: { name: string; durationSeconds: number; tracks: readonly MediaTimelineTrack[]; now?: number }): Promise<SavedMediaTimelineProject> {
    const now = input.now ?? Date.now();
    if (!Number.isFinite(now) || now < 0) throw new Error("Recovery timestamp is invalid.");
    const project: SavedMediaTimelineProject = {
      id: "recovery-latest",
      name: input.name.trim().slice(0, MAX_NAME_LENGTH) || "Untitled recovery",
      createdAt: now,
      updatedAt: now,
      timeline: createMediaTimeline(input.durationSeconds, input.tracks),
    };
    await storage.save(project);
    return project;
  }

  async function clear(): Promise<void> {
    await storage.clear();
  }

  return { load, save, clear };
}


export type MediaTimelineProjectRevision = {
  id: string;
  projectId: string;
  projectName: string;
  savedAt: number;
  timeline: MediaTimeline;
};

export type MediaTimelineRevisionStorage = {
  load(): Promise<unknown>;
  save(value: readonly MediaTimelineProjectRevision[]): Promise<void>;
};

const MAX_REVISIONS_PER_PROJECT = 15;
const MAX_REVISIONS_TOTAL = 300;

function validateRevision(value: unknown): MediaTimelineProjectRevision {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Revision must be an object.");
  const item = value as Record<string, unknown>;
  if (typeof item.id !== "string" || !ID_PATTERN.test(item.id)) throw new Error("Revision ID is invalid.");
  if (typeof item.projectId !== "string" || !ID_PATTERN.test(item.projectId)) throw new Error("Revision project ID is invalid.");
  if (typeof item.projectName !== "string" || !item.projectName.trim() || item.projectName.length > MAX_NAME_LENGTH) throw new Error("Revision project name is invalid.");
  if (typeof item.savedAt !== "number" || !Number.isFinite(item.savedAt) || item.savedAt < 0) throw new Error("Revision timestamp is invalid.");
  if (!item.timeline || typeof item.timeline !== "object" || Array.isArray(item.timeline)) throw new Error("Revision timeline is invalid.");
  const timeline = item.timeline as Record<string, unknown>;
  if (!Array.isArray(timeline.tracks)) throw new Error("Revision tracks are invalid.");
  return {
    id: item.id,
    projectId: item.projectId,
    projectName: item.projectName.trim(),
    savedAt: item.savedAt,
    timeline: createMediaTimeline(timeline.durationSeconds as number, timeline.tracks as MediaTimelineTrack[]),
  };
}

/** Bounded, recoverable snapshots taken before overwriting named projects. */
export function createMediaTimelineRevisionHistory(storage: MediaTimelineRevisionStorage) {
  async function read(): Promise<MediaTimelineProjectRevision[]> {
    const stored = await storage.load();
    if (!Array.isArray(stored)) return [];
    const valid: MediaTimelineProjectRevision[] = [];
    const ids = new Set<string>();
    for (const item of stored.slice(0, MAX_REVISIONS_TOTAL)) {
      try {
        const revision = validateRevision(item);
        if (ids.has(revision.id)) continue;
        ids.add(revision.id);
        valid.push(revision);
      } catch {
        // Keep valid revisions when an individual record is damaged.
      }
    }
    return valid.sort((a, b) => b.savedAt - a.savedAt);
  }

  async function list(projectId: string): Promise<MediaTimelineProjectRevision[]> {
    if (!ID_PATTERN.test(projectId)) throw new Error("Project ID is invalid.");
    return (await read()).filter((revision) => revision.projectId === projectId);
  }

  async function capture(project: SavedMediaTimelineProject, now = Date.now()): Promise<MediaTimelineProjectRevision> {
    if (!Number.isFinite(now) || now < 0) throw new Error("Revision timestamp is invalid.");
    const revisions = await read();
    const revision: MediaTimelineProjectRevision = {
      id: "revision-" + now.toString(36) + "-" + Math.random().toString(36).slice(2, 10),
      projectId: project.id,
      projectName: project.name,
      savedAt: now,
      timeline: createMediaTimeline(project.timeline.durationSeconds, project.timeline.tracks),
    };
    const next = [revision, ...revisions.filter((item) => item.projectId !== project.id || item.id !== revision.id)]
      .reduce((items, item) => {
        if (items.filter((entry) => entry.projectId === item.projectId).length < MAX_REVISIONS_PER_PROJECT) items.push(item);
        return items;
      }, [] as MediaTimelineProjectRevision[])
      .slice(0, MAX_REVISIONS_TOTAL);
    await storage.save(next);
    return revision;
  }

  async function removeProject(projectId: string): Promise<void> {
    const revisions = await read();
    await storage.save(revisions.filter((revision) => revision.projectId !== projectId));
  }

  return { list, capture, removeProject };
}
