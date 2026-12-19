import { describe, expect, test } from "bun:test";
import { ABLITERATOR_PROVIDER_PROFILE, findAbliteratorModel } from "./abliterator-provider";

describe("Abliterator provider profile", () => {
  test("keeps hosted endpoints and credential references separate from source", () => {
    expect(ABLITERATOR_PROVIDER_PROFILE).toMatchObject({
      openAiBaseUrl: "https://abliterator.ai/v1",
      anthropicBaseUrl: "https://abliterator.ai",
      environmentVariable: "ABLITERATOR_API_KEY",
      authentication: "bearer-secret-reference",
      usage: "prepaid-metered",
      contentHandling: "provider-and-model-controlled",
      responseTransformation: "passthrough",
    });
  });

  test("exposes both documented model choices and long context metadata", () => {
    expect(findAbliteratorModel("deepseek-v4.1-flash-abliterated")).toMatchObject({
      role: "fast", contextLength: 1048576,
    });
    expect(findAbliteratorModel("kimi-k3.1-pro-abliterated")).toMatchObject({
      role: "advanced-reasoning", contextLength: 1048576,
    });
    expect(findAbliteratorModel("unknown")).toBeUndefined();
  });
});
