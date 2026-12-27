import { parseSkillMarkdown, type SkillScope, type WickedSkill } from "./skill-library";

const API = "https://api.github.com";
const MAX_RESPONSE = 2_000_000;
const MAX_TREE_ITEMS = 20_000;
const SAFE_REPO = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const SAFE_REVISION = /^[a-f0-9]{40}$/;
const SAFE_PATH = /^(?:[A-Za-z0-9_.@ -]+\/)*[A-Za-z0-9_.@ -]+\.md$/i;

type GithubRepo = {
  full_name?: string; description?: string | null; html_url?: string; default_branch?: string;
  stargazers_count?: number; forks_count?: number; updated_at?: string;
  license?: { spdx_id?: string | null; name?: string; url?: string | null } | null;
};
type GithubTree = { tree?: Array<{ path?: string; type?: string; size?: number }> };
type GithubContent = { content?: string; encoding?: string; size?: number };

export type MarketplaceRepository = {
  repository: string; description: string; url: string; stars: number; forks: number;
  updatedAt: string; license: string; defaultBranch: string;
};
export type MarketplaceSkillPreview = {
  repository: MarketplaceRepository; path: string; revision: string;
  license: string; licenseUrl: string | null; content: string;
  contentSha: string; warning: string;
};

async function githubJson<T>(path: string): Promise<T> {
  const response = await fetch(API + path, {
    headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "WickedCode-Skill-Marketplace" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    if (response.status === 404) throw new Error("GitHub resource was not found.");
    if (response.status === 403 || response.status === 429) throw new Error("GitHub API rate limit reached. Try again later.");
    throw new Error(`GitHub request failed (${response.status}).`);
  }
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > MAX_RESPONSE) throw new Error("GitHub response exceeded the marketplace size limit.");
  return await response.json() as T;
}
function repoPath(repository: string): string {
  if (!SAFE_REPO.test(repository)) throw new Error("Use a GitHub owner/repository identifier.");
  return repository.split("/").map(encodeURIComponent).join("/");
}
function normalizeSkillPath(path: string): string {
  if (typeof path !== "string" || path.length > 512 || path.startsWith("/") || path.split("/").some((part) => part === "." || part === "..") || !SAFE_PATH.test(path)) {
    throw new Error("Skill path must be a safe Markdown file path inside the repository.");
  }
  return path.split("/").map(encodeURIComponent).join("/");
}
function decodeBase64(value: string): string {
  const binary = atob(value.replace(/\s/g, ""));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}
function toRepository(repository: string, data: GithubRepo): MarketplaceRepository {
  return {
    repository, description: typeof data.description === "string" ? data.description.slice(0, 500) : "",
    url: typeof data.html_url === "string" ? data.html_url : `https://github.com/${repository}`,
    stars: Number.isFinite(data.stargazers_count) ? Number(data.stargazers_count) : 0,
    forks: Number.isFinite(data.forks_count) ? Number(data.forks_count) : 0,
    updatedAt: typeof data.updated_at === "string" ? data.updated_at : "",
    license: data.license?.spdx_id || data.license?.name || "NOASSERTION",
    defaultBranch: typeof data.default_branch === "string" ? data.default_branch : "main",
  };
}

export async function searchGithubSkillRepositories(query: string, limit = 20) {
  if (typeof query !== "string" || !query.trim() || query.length > 128) throw new Error("Enter a search term up to 128 characters.");
  const bounded = Math.max(1, Math.min(25, Math.floor(limit)));
  const q = encodeURIComponent(`(${query.trim()}) in:name,description,readme skill`);
  const result = await githubJson<{ items?: GithubRepo[] }>(`/search/repositories?q=${q}&sort=stars&order=desc&per_page=${bounded}`);
  return { repositories: (result.items ?? []).slice(0, bounded).map((item) => toRepository(String(item.full_name ?? ""), item)).filter((item) => SAFE_REPO.test(item.repository)) };
}

export async function inspectGithubSkill(repository: string, path: string): Promise<MarketplaceSkillPreview> {
  const encodedRepo = repoPath(repository);
  const encodedPath = normalizeSkillPath(path);
  const repo = await githubJson<GithubRepo>(`/repos/${encodedRepo}`);
  const [commit, license] = await Promise.all([
    githubJson<{ sha?: string }>(`/repos/${encodedRepo}/commits/${encodeURIComponent(repo.default_branch ?? "main")}`),
    githubJson<{ license?: { spdx_id?: string | null; name?: string; url?: string | null } | null }>(`/repos/${encodedRepo}/license`).catch((): { license?: { spdx_id?: string | null; name?: string; url?: string | null } | null } => ({})),
  ]);
  const revision = commit.sha ?? "";
  if (!SAFE_REVISION.test(revision)) throw new Error("GitHub did not return a verifiable commit revision.");
  const tree = await githubJson<GithubTree>(`/repos/${encodedRepo}/git/trees/${revision}?recursive=1`);
  const items = tree.tree ?? [];
  if (items.length > MAX_TREE_ITEMS) throw new Error("Repository tree exceeds the inspection limit.");
  const found = items.find((entry) => entry.type === "blob" && entry.path === path);
  if (!found || typeof found.size !== "number" || found.size > 64_000) throw new Error("Selected skill file was not found or exceeds 64 KB.");
  const file = await githubJson<GithubContent>(`/repos/${encodedRepo}/contents/${encodedPath}?ref=${revision}`);
  if (file.encoding !== "base64" || typeof file.content !== "string") throw new Error("GitHub did not return a supported text file.");
  const markdown = decodeBase64(file.content);
  if (markdown.length > 64_000) throw new Error("Selected skill exceeds 64 KB.");
  const licenseData = (license as { license?: GithubRepo["license"] }).license ?? repo.license;
  const licenseName = licenseData?.spdx_id || licenseData?.name || "NOASSERTION";
  return {
    repository: toRepository(repository, repo), path, revision, license: licenseName,
    licenseUrl: typeof licenseData?.url === "string" ? licenseData.url : null,
    content: markdown, contentSha: typeof (file as GithubContent & { sha?: string }).sha === "string" ? (file as GithubContent & { sha?: string }).sha! : "",
    warning: licenseName === "NOASSERTION" ? "No repository license was detected. Review licensing before using or redistributing this skill." : "Review this license and the complete skill instructions before installation.",
  };
}

export type MarketplaceSkillRevision = { revision: string; date: string; message: string; url: string };

/** Return a bounded, read-only revision history for one Markdown skill file. */
export async function listGithubSkillRevisions(repository: string, path: string, limit = 20): Promise<MarketplaceSkillRevision[]> {
  const encodedRepo = repoPath(repository);
  const encodedPath = normalizeSkillPath(path);
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) throw new Error("Revision history limit must be from 1 to 20.");
  const commits = await githubJson<Array<{ sha?: string; html_url?: string; commit?: { message?: string; author?: { date?: string } } }>>(
    `/repos/${encodedRepo}/commits?path=${encodedPath}&per_page=${limit}`,
  );
  return (Array.isArray(commits) ? commits : []).slice(0, limit).flatMap((item) => {
    if (!SAFE_REVISION.test(item.sha ?? "")) return [];
    return [{ revision: item.sha!, date: typeof item.commit?.author?.date === "string" ? item.commit.author.date : "",
      message: typeof item.commit?.message === "string" ? item.commit.message.slice(0, 500) : "Updated skill",
      url: typeof item.html_url === "string" ? item.html_url : `https://github.com/${repository}/commits/HEAD/${path}` }];
  });
}

export async function installReviewedGithubSkill(
  preview: { repository: string; path: string; revision: string; scope: "user" | "project" },
  save: (skill: WickedSkill) => Promise<WickedSkill>,
): Promise<WickedSkill> {
  const repository = preview.repository;
  const encodedRepo = repoPath(repository);
  const encodedPath = normalizeSkillPath(preview.path);
  if (!SAFE_REVISION.test(preview.revision)) throw new Error("Installation requires an immutable 40-character commit revision.");
  if (preview.scope !== "user" && preview.scope !== "project") throw new Error("Choose user or project scope.");
  const repo = await githubJson<GithubRepo>(`/repos/${encodedRepo}`);
  const [commit, license, file] = await Promise.all([
    githubJson<{ sha?: string }>(`/repos/${encodedRepo}/commits/${preview.revision}`),
    githubJson<{ license?: { spdx_id?: string | null; name?: string; url?: string | null } | null }>(`/repos/${encodedRepo}/license`).catch(() => ({ license: null } as { license?: { spdx_id?: string | null; name?: string; url?: string | null } | null })),
    githubJson<GithubContent & { sha?: string }>(`/repos/${encodedRepo}/contents/${encodedPath}?ref=${preview.revision}`),
  ]);
  if (commit.sha !== preview.revision) throw new Error("Pinned source revision could not be verified.");
  if (file.encoding !== "base64" || typeof file.content !== "string" || (file.size ?? 0) > 64_000) throw new Error("Selected skill file is unavailable or too large.");
  const markdown = decodeBase64(file.content);
  const skill = parseSkillMarkdown(markdown, preview.scope, `github/${repository}/${preview.revision}/${preview.path}`);
  const licenseData = license.license ?? repo.license;
  return save({
    ...skill,
    source: {
      provider: "github", repository, path: preview.path, revision: preview.revision,
      license: licenseData?.spdx_id || licenseData?.name || "NOASSERTION",
      licenseUrl: typeof licenseData?.url === "string" ? licenseData.url : undefined,
      contentSha: file.sha ?? "",
    },
  } as WickedSkill);
}

export async function listGithubSkillFiles(repository: string) {
  const encodedRepo = repoPath(repository);
  const repo = await githubJson<GithubRepo>(`/repos/${encodedRepo}`);
  const commit = await githubJson<{ sha?: string }>(`/repos/${encodedRepo}/commits/${encodeURIComponent(repo.default_branch ?? "main")}`);
  const revision = commit.sha ?? "";
  if (!SAFE_REVISION.test(revision)) throw new Error("GitHub did not return a verifiable commit revision.");
  const tree = await githubJson<GithubTree>(`/repos/${encodedRepo}/git/trees/${revision}?recursive=1`);
  const skills = (tree.tree ?? []).filter((entry) => entry.type === "blob" && /(?:^|\/)SKILL\.md$/i.test(entry.path ?? "") && (entry.size ?? 0) <= 64_000).slice(0, 200).map((entry) => ({ path: entry.path!, size: entry.size ?? 0 }));
  return { repository: toRepository(repository, repo), revision, skills };
}
