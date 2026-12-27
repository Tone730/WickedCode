const API = "https://api.github.com";
const MAX_BODY = 1_000_000;
const SAFE_REPOSITORY = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
type Fetcher = typeof fetch;
type ApiRecord = Record<string, unknown>;

function repoPath(repository: string): string {
  if (typeof repository !== "string" || !SAFE_REPOSITORY.test(repository)) throw new Error("Enter a GitHub repository as owner/repository.");
  return repository.split("/").map(encodeURIComponent).join("/");
}
async function request<T>(path: string, fetcher: Fetcher): Promise<T> {
  const response = await fetcher(API + path, {
    headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "WickedCode-Repository-Inspector" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    if (response.status === 404) throw new Error("Repository was not found or is private. Connect the authenticated GitHub MCP server for private repository access.");
    if (response.status === 403 || response.status === 429) throw new Error("GitHub API rate limit reached. Try again later or connect authenticated GitHub MCP.");
    throw new Error(`GitHub repository inspection failed (${response.status}).`);
  }
  const body = await response.text();
  if (body.length > MAX_BODY) throw new Error("GitHub repository response exceeded the 1 MB safety limit.");
  try { return JSON.parse(body) as T; } catch { throw new Error("GitHub returned an invalid repository response."); }
}
function safeText(value: unknown, max = 300): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}
export type GitHubRepositorySummary = {
  repository: string; description: string; url: string; visibility: string; defaultBranch: string;
  stars: number; forks: number; openIssues: number; watchers: number; license: string;
  createdAt: string; updatedAt: string; pushedAt: string; archived: boolean; disabled: boolean;
};
export type GitHubBranchSummary = { name: string; protected: boolean; commitSha: string; commitUrl: string };
export type GitHubCommitSummary = { sha: string; message: string; author: string; date: string; url: string };

export function normalizeGitHubRepository(item: ApiRecord): GitHubRepositorySummary | null {
  if (typeof item.full_name !== "string" || !Number.isSafeInteger(item.stargazers_count)) return null;
  const license = item.license as ApiRecord | null;
  return {
    repository: item.full_name.slice(0, 201), description: safeText(item.description, 1000),
    url: safeText(item.html_url, 2048), visibility: safeText(item.visibility || (item.private === true ? "private" : "public"), 32),
    defaultBranch: safeText(item.default_branch, 200), stars: Number(item.stargazers_count),
    forks: Number.isSafeInteger(item.forks_count) ? Number(item.forks_count) : 0,
    openIssues: Number.isSafeInteger(item.open_issues_count) ? Number(item.open_issues_count) : 0,
    watchers: Number.isSafeInteger(item.subscribers_count) ? Number(item.subscribers_count) : 0,
    license: safeText(license?.spdx_id || license?.name || "NOASSERTION", 100),
    createdAt: safeText(item.created_at, 40), updatedAt: safeText(item.updated_at, 40),
    pushedAt: safeText(item.pushed_at, 40), archived: item.archived === true, disabled: item.disabled === true,
  };
}
export function normalizeGitHubBranch(item: ApiRecord): GitHubBranchSummary | null {
  const commit = item.commit as ApiRecord | undefined;
  if (typeof item.name !== "string" || typeof commit?.sha !== "string") return null;
  return { name: item.name.slice(0, 200), protected: item.protected === true, commitSha: commit.sha.slice(0, 40), commitUrl: safeText(commit.html_url, 2048) };
}
export function normalizeGitHubCommit(item: ApiRecord): GitHubCommitSummary | null {
  if (typeof item.sha !== "string") return null;
  const commit = item.commit as ApiRecord | undefined;
  const author = commit?.author as ApiRecord | undefined;
  const person = commit?.committer as ApiRecord | undefined;
  const account = item.author as ApiRecord | null;
  return {
    sha: item.sha.slice(0, 40), message: safeText(commit?.message, 1000).split("\n")[0],
    author: safeText(account?.login || author?.name || person?.name || "Unknown", 120),
    date: safeText(author?.date || person?.date, 40), url: safeText(item.html_url, 2048),
  };
}

/** Read-only repository overview. Fetches bounded metadata, branches, and commit history. */
export async function inspectGitHubRepository(repository: string, fetcher: Fetcher = fetch) {
  const path = repoPath(repository);
  const [rawRepo, rawBranches, rawCommits] = await Promise.all([
    request<ApiRecord>(`/repos/${path}`, fetcher),
    request<ApiRecord[]>(`/repos/${path}/branches?per_page=20`, fetcher),
    request<ApiRecord[]>(`/repos/${path}/commits?per_page=10`, fetcher),
  ]);
  const summary = normalizeGitHubRepository(rawRepo);
  if (!summary) throw new Error("GitHub returned incomplete repository metadata.");
  return {
    summary,
    branches: rawBranches.slice(0, 20).map(normalizeGitHubBranch).filter((x): x is GitHubBranchSummary => x !== null),
    commits: rawCommits.slice(0, 10).map(normalizeGitHubCommit).filter((x): x is GitHubCommitSummary => x !== null),
    readOnly: true as const,
  };
}
