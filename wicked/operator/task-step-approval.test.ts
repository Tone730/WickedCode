import { describe, expect, test } from "bun:test";
import { requestTaskStepApproval } from "./task-step-approval";

describe("requestTaskStepApproval", () => {
  test("does not open a prompt when already cancelled", async () => {
    const controller = new AbortController();
    controller.abort();
    let opened = false;
    expect(await requestTaskStepApproval(controller.signal, async () => { opened = true; return true; })).toBe(false);
    expect(opened).toBe(false);
  });

  test("returns false immediately when cancelled while a native prompt is pending", async () => {
    const controller = new AbortController();
    let resolvePrompt!: (approved: boolean) => void;
    const pending = new Promise<boolean>((resolve) => { resolvePrompt = resolve; });
    const approval = requestTaskStepApproval(controller.signal, () => pending);
    controller.abort();
    expect(await approval).toBe(false);
    resolvePrompt(true);
    await Promise.resolve();
  });

  test("accepts a positive response only while the signal remains active", async () => {
    const controller = new AbortController();
    expect(await requestTaskStepApproval(controller.signal, async () => true)).toBe(true);
  });

  test("propagates prompt errors when not cancelled", async () => {
    const controller = new AbortController();
    await expect(requestTaskStepApproval(controller.signal, async () => { throw new Error("dialog failed"); }))
      .rejects.toThrow("dialog failed");
  });
});
