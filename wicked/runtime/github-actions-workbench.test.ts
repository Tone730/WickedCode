import { describe, expect, test } from "bun:test";
import {
  listGitHubWorkflows, listGitHubWorkflowRuns, listGitHubWorkflowJobs,
  normalizeGitHubWorkflowRun,
} from "./github-actions-workbench";

const response = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
const fakeFetch = (data: unknown, status = 200) => (async () => response(data, status)) as unknown as typeof fetch;

describe("GitHub Actions workbench", () => {
  test("rejects malformed repository identifiers before network access", async () => {
    await expect(listGitHubWorkflows("https://github.com/owner/repo")).rejects.toThrow("owner/repository");
    await expect(listGitHubWorkflowRuns("owner/repo?token=secret")).rejects.toThrow("owner/repository");
  });

  test("normalizes workflow run fields without exposing arbitrary API objects", () => {
    expect(normalizeGitHubWorkflowRun({
      id: 12, run_number: 7, name: "CI", event: "pull_request", status: "completed",
      conclusion: "failure", head_branch: "feature", head_sha: "a".repeat(40),
      created_at: "2026-12-27T10:00:00Z", updated_at: "2026-12-27T10:01:00Z",
      html_url: "https://github.com/o/r/actions/runs/12", jobs_url: "https://api.github.com/jobs",
      workflow: { name: "Runtime tests" }, repository: { full_name: "o/r" },
      secrets: "must-not-appear",
    })).toMatchObject({ id: 12, runNumber: 7, workflowName: "Runtime tests", conclusion: "failure" });
  });

  test("lists workflows using a bounded, read-only endpoint", async () => {
    const result = await listGitHubWorkflows("owner/repo", fakeFetch({
      workflows: [{ id: 1, name: "CI", path: ".github/workflows/ci.yml", state: "active", html_url: "https://github.com/owner/repo/actions" }],
    }));
    expect(result.workflows).toEqual([{ id: 1, name: "CI", path: ".github/workflows/ci.yml", state: "active", url: "https://github.com/owner/repo/actions" }]);
  });

  test("validates pagination and branch filters before network access", async () => {
    await expect(listGitHubWorkflowRuns("owner/repo", { perPage: 100 })).rejects.toThrow("page size");
    await expect(listGitHubWorkflowRuns("owner/repo", { page: 0 })).rejects.toThrow("page must");
    await expect(listGitHubWorkflowRuns("owner/repo", { branch: "main\\n&per_page=100" })).rejects.toThrow("branch filter");
  });

  test("lists workflow runs and extracts only failed step names", async () => {
    const runs = await listGitHubWorkflowRuns("owner/repo", { perPage: 10, branch: "develop" }, fakeFetch({
      total_count: 1, workflow_runs: [{
        id: 12, run_number: 4, name: "Build", event: "push", status: "completed", conclusion: "failure",
        head_branch: "develop", head_sha: "b".repeat(40), workflow: { name: "Windows CI" },
      }],
    }));
    expect(runs).toMatchObject({ totalCount: 1, runs: [{ id: 12, workflowName: "Windows CI", branch: "develop", conclusion: "failure" }] });
    const jobs = await listGitHubWorkflowJobs("owner/repo", 12, fakeFetch({ jobs: [{
      id: 3, name: "runtime-tests", status: "completed", conclusion: "failure",
      steps: [{ name: "Install", conclusion: "success" }, { name: "Typecheck", conclusion: "failure" }],
    }] }));
    expect(jobs.jobs[0]).toMatchObject({ id: 3, failedSteps: ["Typecheck"] });
  });

  test("reports inaccessible/private resources without attempting credential workarounds", async () => {
    await expect(listGitHubWorkflows("owner/private", fakeFetch({}, 404))).rejects.toThrow("authenticated GitHub MCP connection");
    await expect(listGitHubWorkflows("owner/repo", fakeFetch({}, 429))).rejects.toThrow("rate limit");
  });
});
