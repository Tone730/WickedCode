import { describe, expect, test } from "bun:test";
import { awaitWithAbort } from "./abortable";

describe("awaitWithAbort", () => {
  test("returns the operation result when it completes first", async () => {
    const controller = new AbortController();
    await expect(awaitWithAbort(Promise.resolve("ready"), controller.signal)).resolves.toBe("ready");
  });

  test("rejects immediately on cancellation and ignores a late positive result", async () => {
    const controller = new AbortController();
    let resolveOperation!: (value: string) => void;
    const operation = new Promise<string>((resolve) => { resolveOperation = resolve; });
    const waiting = awaitWithAbort(operation, controller.signal, "cancelled");
    controller.abort();
    await expect(waiting).rejects.toThrow("cancelled");
    resolveOperation("late approval");
    await Promise.resolve();
    await expect(waiting).rejects.toThrow("cancelled");
  });

  test("rejects an already-aborted signal", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(awaitWithAbort(Promise.resolve("late"), controller.signal)).rejects.toThrow("cancelled");
  });

  test("propagates operation failures", async () => {
    const controller = new AbortController();
    await expect(awaitWithAbort(Promise.reject(new Error("dialog failed")), controller.signal)).rejects.toThrow("dialog failed");
  });
});
