import { describe, expect, test } from "bun:test";
import {
  assertStudentBaseModelIdentity,
  getStudentBaseModelIdentity,
} from "./student-base-model-identity";

describe("student GGUF base identity", () => {
  test("pins the supported Qwen student checkpoint to its GGUF architecture and model variant", () => {
    const expected = getStudentBaseModelIdentity("qwen2.5-coder-1.5b-instruct");
    expect(expected).toEqual({
      catalogId: "qwen2.5-coder-1.5b-instruct",
      architecture: "qwen2",
      nameIncludes: "qwen2.5-coder-1.5b",
    });
    expect(() => assertStudentBaseModelIdentity({
      architecture: "qwen2",
      name: "Qwen2.5-Coder-1.5B-Instruct",
    }, expected)).not.toThrow();
  });

  test("rejects a different architecture even when the model name looks similar", () => {
    const expected = getStudentBaseModelIdentity("qwen2.5-coder-1.5b-instruct");
    expect(() => assertStudentBaseModelIdentity({
      architecture: "llama",
      name: "Qwen2.5-Coder-1.5B-Instruct",
    }, expected)).toThrow("does not match");
  });

  test("rejects a same-family but different model size or variant", () => {
    const expected = getStudentBaseModelIdentity("qwen2.5-coder-1.5b-instruct");
    expect(() => assertStudentBaseModelIdentity({
      architecture: "qwen2",
      name: "Qwen2.5-Coder-7B-Instruct",
    }, expected)).toThrow("does not match");
  });

  test("does not expose an unverified GGUF base for a checkpoint", () => {
    expect(() => getStudentBaseModelIdentity("smollm2-1.7b-instruct")).toThrow("No verified GGUF");
  });
});
