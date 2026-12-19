import { describe, expect, test } from "bun:test";
import {
  META_MUSE_PROVIDER_PROFILE,
  findMetaMuseModel,
  isMetaMuseConversationalModel,
  metaMuseSurfaceForModel,
  supportsMetaMuseVideoInput,
} from "./meta-muse-provider";

describe("Meta Muse provider profile", () => {
  test("uses official API origins and secret-reference authentication", () => {
    expect(META_MUSE_PROVIDER_PROFILE).toMatchObject({
      openAiBaseUrl: "https://api.meta.ai/v1",
      anthropicBaseUrl: "https://api.meta.ai",
      environmentVariable: "MODEL_API_KEY",
      authentication: "bearer-secret-reference",
      surfaces: ["responses", "chat-completions", "anthropic-messages"],
      contentHandling: "provider-and-model-controlled",
      responseTransformation: "passthrough",
    });
  });

  test("includes documented coding, agent, image, and transcription models", () => {
    expect(findMetaMuseModel("muse-wonder-1.0")).toMatchObject({
      family: "wonder",
      availability: "preview",
      contextTokens: 1_048_576,
    });
    expect(findMetaMuseModel("muse-spark-1.3")).toMatchObject({
      family: "spark",
      maxOutputTokens: 131_072,
    });
    expect(findMetaMuseModel("muse-ember-1.1")).toMatchObject({
      family: "ember",
      maxOutputTokens: 524_288,
    });
    expect(findMetaMuseModel("muse-image-1.0")?.outputModalities).toContain("image");
    expect(findMetaMuseModel("muse-voice-transcribe-1.0")?.inputModalities).toContain("audio");
    expect(findMetaMuseModel("missing")).toBeUndefined();
  });

  test("keeps video on Responses API and selects only supported surfaces", () => {
    const spark = findMetaMuseModel("muse-spark-1.3")!;
    expect(metaMuseSurfaceForModel(spark, "chat-completions")).toBe("chat-completions");
    expect(metaMuseSurfaceForModel(spark, "anthropic-messages")).toBe("responses");
    expect(supportsMetaMuseVideoInput(spark, "responses")).toBe(true);
    expect(supportsMetaMuseVideoInput(spark, "chat-completions")).toBe(false);
  });

  test("distinguishes general chat models from specialized media models", () => {
    expect(isMetaMuseConversationalModel(findMetaMuseModel("muse-spark-1.3")!)).toBe(true);
    expect(isMetaMuseConversationalModel(findMetaMuseModel("muse-image-1.0")!)).toBe(false);
  });
});
