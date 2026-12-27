import { describe, expect, test } from "bun:test";
import { inspectGitHubRepository, normalizeGitHubRepository } from "./github-repository-inspector";

const response = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
const fetchSequence = (values: unknown[]) => {
  let index = 0;
  return (async () => response(values[index++])) as unknown as typeof fetch;
};

describe("GitHub repository inspector", () => {
  test("rejects URL-shaped or credential-bearing repository identifiers before fetch", async () => {
    await expect(inspectGitHubRepository("https://github.com/owner/repo")).rejects.toThrow("owner/repository");
    await expect(inspectGitHubRepository("owner/repo?token=x")).rejects.toThrow("owner/repository");
  });
  test("normalizes only bounded public metadata and handles absent license", () => {
    expect(normalizeGitHubRepository({ full_name: "owner/repo", stargazers_count: 3, forks_count: 2, open_issues_count: 1, private: false }))
      .toMatchObject({ repository: "owner/repo", stars: 3, license: "NOASSERTION", visibility: "public" });
    expect(normalizeGitHubRepository({ full_name: "bad" })).toBeNull();
  });
  test("returns bounded repository, branch and commit summaries", async () => {
    const result = await inspectGitHubRepository("owner/repo", fetchSequence([
      { full_name: "owner/repo", description: "A project", html_url: "https://github.com/owner/repo", stargazers_count: 8, forks_count: 2, open_issues_count: 4, subscribers_count: 6, default_branch: "main", license: { spdx_id: "MIT" }, created_at: "2026-01-01", updated_at: "2026-12-01", pushed_at: "2026-12-02" },
      [{ name: "main", protected: true, commit: { sha: "a".repeat(40), html_url: "https://github.com/owner/repo/commit/abc" } }, { name: "bad" }],
      [{ sha: "b".repeat(40), html_url: "https://github.com/owner/repo/commit/def", commit: { message: "Fix tests\nMore details", author: { name: "Dev", date: "2026-12-01T00:00:00Z" } }, author: { login: "dev" } }],
    ]));
    expect(result.summary).toMatchObject({ repository: "owner/repo", defaultBranch: "main", stars: 8, license: "MIT" });
    expect(result.branches).toEqual([{ name: "main", protected: true, commitSha: "a".repeat(40), commitUrl: "https://github.com/owner/repo/commit/abc" }]);
    expect(result.commits[0]).toMatchObject({ sha: "b".repeat(40), message: "Fix tests", author: "dev" });
    expect(result.readOnly).toBe(true);
  });
  test("explains private repositories and API rate limits", async () => {
    const missing = (async () => response({}, 404)) as unknown as typeof fetch;
    const limited = (async () => response({}, 429)) as unknown as typeof fetch;
    await expect(inspectGitHubRepository("owner/repo", missing)).rejects.toThrow("authenticated GitHub MCP");
    await expect(inspectGitHubRepository("owner/repo", limited)).rejects.toThrow("rate limit");
  });
});
