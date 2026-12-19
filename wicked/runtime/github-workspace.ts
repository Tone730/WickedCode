export type GitFileState = {
  path: string;
  originalPath?: string;
  indexStatus: string;
  worktreeStatus: string;
  kind: "ordinary" | "renamed" | "copied" | "untracked" | "unmerged";
};

export type GitWorkspaceStatus = {
  branch: string | null;
  upstream: string | null;
  ahead: number;
  behind: number;
  oid: string | null;
  staged: number;
  unstaged: number;
  untracked: number;
  conflicted: number;
  files: GitFileState[];
};

export type GitRemote = {
  name: string;
  fetchUrl?: string;
  pushUrl?: string;
};

function parseCount(value: string | undefined): number {
  if (!value) return 0;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
}

function parsePorcelainEntry(line: string): GitFileState | undefined {
  if (line.startsWith("? ")) {
    return { path: line.slice(2), indexStatus: "?", worktreeStatus: "?", kind: "untracked" };
  }
  if (line.startsWith("u ")) {
    const fields = line.split(" ");
    const path = fields.slice(10).join(" ");
    return { path, indexStatus: "U", worktreeStatus: "U", kind: "unmerged" };
  }
  if (!line.startsWith("1 ") && !line.startsWith("2 ")) return undefined;
  const kind = line.startsWith("2 ") ? "renamed" : "ordinary";
  const [record, oldPath] = kind === "renamed" ? line.split("\\t", 2) : [line, undefined];
  const fields = record.split(" ");
  const path = kind === "renamed" ? fields.slice(10).join(" ") : fields.slice(8).join(" ");
  const state = fields[1] ?? "  ";
  const entry: GitFileState = {
    path,
    indexStatus: state[0] ?? " ",
    worktreeStatus: state[1] ?? " ",
    kind,
  };
  if (kind === "renamed") {
    if (oldPath && oldPath !== path) entry.originalPath = oldPath;
  }
  return entry;
}

/** Parse git status --porcelain=v2 --branch --untracked-files=all output. */
export function parseGitWorkspaceStatus(output: string): GitWorkspaceStatus {
  let branch: string | null = null;
  let upstream: string | null = null;
  let ahead = 0;
  let behind = 0;
  let oid: string | null = null;
  const files: GitFileState[] = [];

  for (const line of output.split(/\r?\n/)) {
    if (!line) continue;
    if (line.startsWith("# branch.head ")) {
      const value = line.slice("# branch.head ".length);
      branch = value === "(detached)" ? null : value;
    } else if (line.startsWith("# branch.upstream ")) {
      upstream = line.slice("# branch.upstream ".length);
    } else if (line.startsWith("# branch.oid ")) {
      const value = line.slice("# branch.oid ".length);
      oid = value === "(initial)" ? null : value;
    } else if (line.startsWith("# branch.ab ")) {
      const match = line.match(/^# branch\.ab \+(\d+) -(\d+)$/);
      if (match) {
        ahead = parseCount(match[1]);
        behind = parseCount(match[2]);
      }
    } else {
      const file = parsePorcelainEntry(line);
      if (file) files.push(file);
    }
  }

  return {
    branch, upstream, ahead, behind, oid,
    staged: files.filter(file => file.indexStatus !== " " && file.indexStatus !== "." && file.indexStatus !== "?").length,
    unstaged: files.filter(file => file.worktreeStatus !== " " && file.worktreeStatus !== "." && file.worktreeStatus !== "?").length,
    untracked: files.filter(file => file.kind === "untracked").length,
    conflicted: files.filter(file => file.kind === "unmerged").length,
    files,
  };
}

/** Parse git remote -v output, retaining distinct fetch and push URLs. */
export function parseGitRemotes(output: string): GitRemote[] {
  const remotes = new Map<string, GitRemote>();
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^([^\s]+)\s+(.+?)\s+\((fetch|push)\)$/);
    if (!match) continue;
    const [, name, url, direction] = match;
    const remote = remotes.get(name) ?? { name };
    if (direction === "fetch") remote.fetchUrl = url;
    else remote.pushUrl = url;
    remotes.set(name, remote);
  }
  return [...remotes.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Derive a compact, UI-ready health summary without hiding dirty-worktree details. */
export function summarizeGitWorkspace(status: GitWorkspaceStatus) {
  const dirty = status.files.length;
  return {
    dirty,
    clean: dirty === 0 && status.conflicted === 0,
    hasConflicts: status.conflicted > 0,
    sync: status.ahead > 0 && status.behind > 0
      ? "diverged" as const
      : status.ahead > 0
        ? "ahead" as const
        : status.behind > 0
          ? "behind" as const
          : "in-sync" as const,
  };
}
