import { describe, expect, test } from "bun:test";
import { parseGitRemotes, parseGitWorkspaceStatus, summarizeGitWorkspace } from "./github-workspace";

describe("Git workspace dashboard parsers", () => {
  test("parses branch, upstream, ahead/behind and all worktree states", () => {
    const status = parseGitWorkspaceStatus([
      "# branch.oid abc123",
      "# branch.head develop",
      "# branch.upstream origin/develop",
      "# branch.ab +2 -1",
      "1 M. N... 100644 100644 100644 aaaaaaa bbbbbbb src/index.ts",
      "1 .M N... 100644 100644 100644 aaaaaaa bbbbbbb README.md",
      "? assets/new image.png",
      "u UU N... 100644 100644 100644 100644 aaaaaaa bbbbbbb ccccccc src/conflict.ts",
    ].join("\n"));

    expect(status).toMatchObject({
      branch: "develop", upstream: "origin/develop", ahead: 2, behind: 1, oid: "abc123",
      staged: 2, unstaged: 2, untracked: 1, conflicted: 1,
    });
    expect(status.files.map(file => file.path)).toEqual([
      "src/index.ts", "README.md", "assets/new image.png", "src/conflict.ts",
    ]);
    expect(summarizeGitWorkspace(status)).toMatchObject({
      dirty: 3, clean: false, hasConflicts: true, sync: "diverged",
    });
  });

  test("parses renamed paths with spaces and preserves original path", () => {
    const status = parseGitWorkspaceStatus(
      "2 R. N... 100644 100644 100644 100644 aaaaaaa bbbbbbb R100 new name.ts\told name.ts",
    );
    expect(status.files[0]).toMatchObject({
      path: "new name.ts", originalPath: "old name.ts", kind: "renamed",
      indexStatus: "R", worktreeStatus: ".",
    });
  });

  test("handles detached and initial branches without inventing an oid", () => {
    expect(parseGitWorkspaceStatus("# branch.oid (initial)\n# branch.head (detached)")).toMatchObject({
      branch: null, oid: null, ahead: 0, behind: 0, clean: undefined,
    });
  });

  test("parses distinct fetch and push remotes", () => {
    expect(parseGitRemotes([
      "origin https://github.com/Tone730/WickedCode.git (fetch)",
      "origin git@github.com:Tone730/WickedCode.git (push)",
      "upstream https://github.com/anomalyco/opencode.git (fetch)",
      "upstream https://github.com/anomalyco/opencode.git (push)",
      "malformed line",
    ].join("\n"))).toEqual([
      { name: "origin", fetchUrl: "https://github.com/Tone730/WickedCode.git", pushUrl: "git@github.com:Tone730/WickedCode.git" },
      { name: "upstream", fetchUrl: "https://github.com/anomalyco/opencode.git", pushUrl: "https://github.com/anomalyco/opencode.git" },
    ]);
  });

  test("marks a clean synchronized workspace", () => {
    const status = parseGitWorkspaceStatus("# branch.head main\n# branch.ab +0 -0");
    expect(summarizeGitWorkspace(status)).toEqual({
      dirty: 0, clean: true, hasConflicts: false, sync: "in-sync",
    });
  });
});
