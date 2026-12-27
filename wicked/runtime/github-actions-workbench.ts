const API = "https://api.github.com";
const MAX_BODY = 1_000_000;
const SAFE_REPOSITORY = /^[A-Za-z0-9_.-]{1,100}\\/[A-Za-z0-9_.-]{1,100}$/;

export type GitHubWorkflow = {
  id: number; name: string; path: string; state: string; url: string;
};
export type GitHubWorkflowRun = {
  id: number; runNumber: number; name: string; workflowName: string;
  event: string; status: string; conclusion: string | null; branch: string;
  commitSha: string; createdAt: string; updatedAt: string; url: string; jobsUrl: string;
};
export type GitHubWorkflowJob = {
  id: number; name: string; status: string; conclusion: string | null;
  startedAt: string | null; completedAt: string | null; url: string;
  failedSteps: string[];
};

type Fetcher = typeof fetch;
function repositoryPath(repository: string): string {
  if (typeof repository !== "string" || !SAFE_REPOSITORY.test(repository)) {
    throw new Error("Enter a GitHub repository as owner/repository.");
  }
  return repository.split("/").map(encodeURIComponent).join("/");
}
function boundedInteger(value: number, min: number, max: number, label: string): number {
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(label);
  return value;
}
async function request<T>(path: string, fetcher: Fetcher): Promise<T> {
  const response = await fetcher(API + path, {
    headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "WickedCode-GitHub-Workbench" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    if (response.status === 404) throw new Error("Repository or GitHub Actions resource was not found. Private repositories require an authenticated GitHub MCP connection.");
    if (response.status === 403 || response.status === 429) throw new Error("GitHub API rate limit reached. Try again later or connect the authenticated GitHub MCP server.");
    throw new Error(`GitHub Actions request failed (${response.status}).`);
  }
  const body = await response.text();
  if (body.length > MAX_BODY) throw new Error("GitHub Actions response exceeded the 1 MB safety limit.");
  try { return JSON.parse(body) as T; }
  catch { throw new Error("GitHub returned an invalid Actions response."); }
}
export function normalizeGitHubWorkflow(item: Record<string, unknown>): GitHubWorkflow | null {
  if (!Number.isSafeInteger(item.id) || typeof item.name !== "string" || typeof item.path !== "string") return null;
  return { id: Number(item.id), name: item.name.slice(0, 200), path: item.path.slice(0, 500),
    state: typeof item.state === "string" ? item.state : "unknown",
    url: typeof item.html_url === "string" ? item.html_url : "" };
}
export function normalizeGitHubWorkflowRun(item: Record<string, unknown>): GitHubWorkflowRun | null {
  if (!Number.isSafeInteger(item.id) || !Number.isSafeInteger(item.run_number)) return null;
  const repo = item.repository as Record<string, unknown> | undefined;
  const workflow = item.workflow as Record<string, unknown> | undefined;
  return {
    id: Number(item.id), runNumber: Number(item.run_number),
    name: typeof item.name === "string" ? item.name.slice(0, 200) : "Workflow run",
    workflowName: typeof workflow?.name === "string" ? workflow.name.slice(0, 200) : "",
    event: typeof item.event === "string" ? item.event : "unknown",
    status: typeof item.status === "string" ? item.status : "unknown",
    conclusion: typeof item.conclusion === "string" ? item.conclusion : null,
    branch: typeof item.head_branch === "string" ? item.head_branch.slice(0, 200) : "",
    commitSha: typeof item.head_sha === "string" ? item.head_sha.slice(0, 40) : "",
    createdAt: typeof item.created_at === "string" ? item.created_at : "",
    updatedAt: typeof item.updated_at === "string" ? item.updated_at : "",
    url: typeof item.html_url === "string" ? item.html_url : "",
    jobsUrl: typeof item.jobs_url === "string" ? item.jobs_url : "",
  };
}
export async function listGitHubWorkflows(repository: string, fetcher: Fetcher = fetch) {
  const path = repositoryPath(repository);
  const result = await request<{ workflows?: Array<Record<string, unknown>> }>(`/repos/${path}/actions/workflows?per_page=100`, fetcher);
  return { repository, workflows: (result.workflows ?? []).map(normalizeGitHubWorkflow).filter((item): item is GitHubWorkflow => item !== null) };
}
export async function listGitHubWorkflowRuns(repository: string, options: { perPage?: number; page?: number; branch?: string } = {}, fetcher: Fetcher = fetch) {
  const path = repositoryPath(repository);
  const perPage = boundedInteger(options.perPage ?? 20, 1, 50, "Workflow run page size must be from 1 to 50.");
  const page = boundedInteger(options.page ?? 1, 1, 100, "Workflow run page must be from 1 to 100.");
  if (options.branch !== undefined && (typeof options.branch !== "string" || options.branch.length > 200 || /[\\r\\n]/.test(options.branch))) {
    throw new Error("Workflow branch filter is invalid.");
  }
  const query = new URLSearchParams({ per_page: String(perPage), page: String(page) });
  if (options.branch?.trim()) query.set("branch", options.branch.trim());
  const result = await request<{ workflow_runs?: Array<Record<string, unknown>>; total_count?: number }>(`/repos/${path}/actions/runs?${query}`, fetcher);
  return { repository, totalCount: Number.isSafeInteger(result.total_count) ? Number(result.total_count) : 0,
    runs: (result.workflow_runs ?? []).map(normalizeGitHubWorkflowRun).filter((item): item is GitHubWorkflowRun => item !== null) };
}
export async function listGitHubWorkflowJobs(repository: string, runId: number, fetcher: Fetcher = fetch) {
  const path = repositoryPath(repository);
  boundedInteger(runId, 1, Number.MAX_SAFE_INTEGER, "Workflow run ID must be a positive integer.");
  const result = await request<{ jobs?: Array<Record<string, unknown>> }>(`/repos/${path}/actions/runs/${runId}/jobs?per_page=100`, fetcher);
  const jobs: GitHubWorkflowJob[] = [];
  for (const item of result.jobs ?? []) {
    if (!Number.isSafeInteger(item.id) || typeof item.name !== "string") continue;
    const steps = Array.isArray(item.steps) ? item.steps as Array<Record<string, unknown>> : [];
    jobs.push({
      id: Number(item.id), name: item.name.slice(0, 200),
      status: typeof item.status === "string" ? item.status : "unknown",
      conclusion: typeof item.conclusion === "string" ? item.conclusion : null,
      startedAt: typeof item.started_at === "string" ? item.started_at : null,
      completedAt: typeof item.completed_at === "string" ? item.completed_at : null,
      url: typeof item.html_url === "string" ? item.html_url : "",
      failedSteps: steps.filter(step => step.conclusion === "failure")
        .flatMap(step => typeof step.name === "string" ? [step.name.slice(0, 200)] : []).slice(0, 20),
    });
  }
  return { repository, runId, jobs };
}
