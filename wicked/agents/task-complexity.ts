import type { AgentRole } from "./model-assignment";

export type TaskComplexityTier = "quick" | "standard" | "complex";

export interface TaskComplexityInput {
  prompt: string;
  /** Optional signals supplied by the caller; the scorer never inspects project files itself. */
  changedFileCount?: number;
  requiresTools?: boolean;
  requiresVision?: boolean;
  highImpact?: boolean;
}

export interface TaskComplexityAssessment {
  score: number;
  tier: TaskComplexityTier;
  reasons: string[];
  suggestedRoles: AgentRole[];
}

/**
 * Transparent, deterministic pre-routing heuristic. This does not select a model,
 * grant tools, or bypass approvals; callers still resolve model capabilities and policy.
 */
export function assessTaskComplexity(input: TaskComplexityInput): TaskComplexityAssessment {
  const prompt = typeof input.prompt === "string" ? input.prompt.trim() : "";
  const normalized = prompt.toLocaleLowerCase();
  let score = 0;
  const reasons: string[] = [];

  const add = (points: number, reason: string) => {
    score += points;
    reasons.push(reason);
  };

  if (prompt.length > 600) add(8, "Long task description");
  if (prompt.length > 1600) add(10, "Very detailed task description");

  const numberedSteps = (prompt.match(/(?:^|\n)\s*(?:\d+[.)]|[-*])\s+/g) ?? []).length;
  if (numberedSteps >= 3) add(12, "Multiple explicit steps");

  if (/\b(refactor|migrat|architect|redesign|integrat|rebuild|implement)\w*/.test(normalized)) {
    add(12, "Substantial implementation work");
  }
  if (/\b(debug|diagnos|regression|race condition|memory leak|stack trace)\w*/.test(normalized)) {
    add(10, "Debugging or failure analysis");
  }
  if (/\b(api|database|authentication|authorization|protocol|provider|pipeline)\b/.test(normalized)) {
    add(8, "Multiple technical boundaries may be involved");
  }
  if (/\b(test suite|unit test|integration test|benchmark|coverage)\b/.test(normalized)) {
    add(6, "Validation work requested");
  }
  if (/\b(roblox|luau|studio|fivem|cfx\.re|unreal|uefn|unity)\b/.test(normalized)) {
    add(6, "Specialized game-development domain");
  }
  if (input.changedFileCount !== undefined) {
    if (!Number.isSafeInteger(input.changedFileCount) || input.changedFileCount < 0) {
      reasons.push("Ignored invalid changed-file count");
    } else if (input.changedFileCount >= 8) {
      add(12, "Broad change surface");
    } else if (input.changedFileCount >= 3) {
      add(6, "Several files are in scope");
    }
  }
  if (input.requiresTools) add(5, "Tool-assisted execution needed");
  if (input.requiresVision) add(5, "Visual input analysis needed");
  if (input.highImpact) add(12, "High-impact change needs additional review");

  score = Math.min(100, score);
  const tier: TaskComplexityTier = score >= 50 ? "complex" : score >= 22 ? "standard" : "quick";
  const roles: AgentRole[] = [];

  if (/\b(debug|diagnos|regression|stack trace|crash)\w*/.test(normalized)) roles.push("debugger");
  if (/\b(roblox|luau|studio)\b/.test(normalized)) roles.push("roblox-luau");
  if (/\b(fivem|cfx\.re)\b/.test(normalized)) roles.push("fivem");
  if (/\b(unreal|uefn|unity|gameplay|game developer)\b/.test(normalized)) roles.push("game-developer");
  if (/\b(security|auth|permission|vulnerab|exploit|anti-cheat)\w*/.test(normalized)) roles.push("game-security");
  if (/\b(document|readme|guide|write docs)\w*/.test(normalized)) roles.push("documentation");
  if (/\b(test|coverage|benchmark)\w*/.test(normalized)) roles.push("tester");
  if (/\b(research|compare|investigat|evaluate)\w*/.test(normalized)) roles.push("researcher");
  if (/\b(refactor|migrat|architect|redesign|integrat|rebuild|implement|build|create|fix|change)\w*/.test(normalized)) roles.push("coder");

  if (tier === "complex") {
    roles.unshift("planner");
    if (!roles.includes("reviewer")) roles.push("reviewer");
    if (!roles.includes("tester")) roles.push("tester");
  } else if (tier === "standard" && roles.length > 1 && !roles.includes("reviewer")) {
    roles.push("reviewer");
  }
  if (roles.length === 0) roles.push("researcher");
  return { score, tier, reasons, suggestedRoles: [...new Set(roles)] };
}
