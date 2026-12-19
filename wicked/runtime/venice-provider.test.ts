import { describe, expect, test } from "bun:test";
import {
  VENICE_PROVIDER_PROFILE, canUseVeniceWebSearch, findVeniceModel,
  labelVeniceModelsWithTraits, createVeniceChatParameters, parseVeniceModels, parseVeniceTraits,
} from "./venice-provider";

describe("Venice AI provider profile", () => {
  test("uses the official OpenAI-compatible API and secret references", () => {
    expect(VENICE_PROVIDER_PROFILE).toMatchObject({
      baseUrl: "https://api.venice.ai/api/v1",
      protocol: "openai-compatible",
      authentication: "bearer-secret-reference",
      supportsStreaming: true,
      supportsToolCalls: true,
      privacyMustBeShownPerModel: true,
      contentHandling: "provider-and-model-controlled",
      responseTransformation: "passthrough",
    });
  });

  test("normalizes live model metadata without assuming shared capabilities", () => {
    const models = parseVeniceModels({ data: [
      { id: "venice-code", name: "Code model", type: "text", model_spec: {
        privacy: "private", context_length: 128000,
        capabilities: { supportsFunctionCalling: true, supportsCode: true, supportsWebSearch: true },
        pricing: { input: 0.2, output: 0.8 },
      } },
      { id: "uncensored", type: "text", model_spec: {
        privacy: "anonymized", uncensored: true,
        capabilities: { supportsReasoning: true },
      } },
      { id: "venice-code", type: "text" },
      { name: "missing id" },
    ] });
    expect(models).toHaveLength(2);
    expect(models[0]).toMatchObject({
      id: "venice-code", name: "Code model", privacy: "private", contextLength: 128000,
      inputPricePerMillion: 0.2, outputPricePerMillion: 0.8,
      capabilities: { functionCalling: true, code: true, webSearch: true, vision: false },
    });
    expect(models[1]).toMatchObject({
      id: "uncensored", privacy: "anonymized",
      capabilities: { uncensored: true, reasoning: true, functionCalling: false },
    });
    expect(canUseVeniceWebSearch(models[0])).toBe(true);
    expect(canUseVeniceWebSearch(models[1])).toBe(false);
    expect(findVeniceModel(models, "missing")).toBeUndefined();
  });

  test("parses dynamic trait-to-model mappings", () => {
    expect(parseVeniceTraits({ data: {
      default_code: "code-model",
      most_uncensored: { model_id: "uncensored-model" },
      default: { id: "general-model" },
      ignored: 42,
    } })).toEqual({
      default_code: "code-model",
      most_uncensored: "uncensored-model",
      default: "general-model",
    });
  });


  test("labels only models selected by recognized live account traits", () => {
    const models = parseVeniceModels({ data: [
      { id: "code", name: "Code", type: "text" },
      { id: "uncensored", name: "Open", type: "text" },
      { id: "other", name: "Other", type: "text" },
    ] });
    const labeled = labelVeniceModelsWithTraits(models, {
      default_code: "code",
      most_uncensored: "uncensored",
      unknown_trait: "other",
      default_vision: "missing-model",
    });
    expect(labeled.map(model => model.name)).toEqual([
      "Code (Default code)", "Open (Most uncensored)", "Other",
    ]);
    expect(labeled[0].capabilities).toEqual(models[0].capabilities);
    expect(models[0].name).toBe("Code");
    expect(labelVeniceModelsWithTraits(labeled, { default_code: "code" })[0].name)
      .toBe("Code (Default code)");
  });


  test("keeps paid Venice web search off unless explicitly enabled and confirmed", () => {
    const [model] = parseVeniceModels({ data: [{ id: "search-model", type: "text", model_spec: { capabilities: { supportsWebSearch: true } } }] });
    expect(createVeniceChatParameters(model)).toEqual({});
    expect(createVeniceChatParameters(model, { webSearchMode: "off", confirmPaidWebSearch: true })).toEqual({});
    expect(() => createVeniceChatParameters(model, { webSearchMode: "auto" })).toThrow("explicit per-request confirmation");
    expect(createVeniceChatParameters(model, { webSearchMode: "auto", webSearchProvider: "brave", webCitations: true, confirmPaidWebSearch: true })).toEqual({ venice_parameters: { enable_web_search: "auto", web_search_provider: "brave", enable_web_citations: true } });
  });

  test("refuses paid search for unknown or unsupported model capabilities", () => {
    const [model] = parseVeniceModels({ data: [{ id: "plain", type: "text" }] });
    expect(() => createVeniceChatParameters(model, { webSearchMode: "on", confirmPaidWebSearch: true })).toThrow("capability was not confirmed");
    expect(() => createVeniceChatParameters(undefined, { webSearchMode: "on", confirmPaidWebSearch: true })).toThrow("capability was not confirmed");
  });

  test("rejects malformed catalog payloads", () => {
    expect(() => parseVeniceModels({ models: [] })).toThrow("data array");
    expect(() => parseVeniceTraits(null)).toThrow("traits response");
  });
});
