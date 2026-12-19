import { describe, expect, test } from "bun:test";
import { canUseDeepSeekFim, findDeepSeekCapabilityProfile } from "./deepseek-api-profile";

describe("DeepSeek API capability profiles", () => {
  test("exposes documented core protocol and tool capabilities for supported model IDs", () => {
    for (const model of ["deepseek-flash", "deepseek-v4-pro"]) {
      const profile = findDeepSeekCapabilityProfile(model);
      expect(profile).toBeDefined();
      expect(profile?.protocols).toEqual(["chat-completions", "responses", "anthropic-messages"]);
      expect(profile?.toolCalls).toBe(true);
      expect(profile?.jsonOutput).toBe(true);
      expect(profile?.reasoningContentMustRoundTrip).toBe(true);
    }
  });

  test("gates the expanded DeepSeek app feature set to the documented Flash model", () => {
    const flash = findDeepSeekCapabilityProfile("deepseek-flash");
    const pro = findDeepSeekCapabilityProfile("deepseek-v4-pro");
    expect(flash?.appFeatures.webSearch).toBe(true);
    expect(flash?.appFeatures.deepThinkingSearch).toBe(true);
    expect(flash?.appFeatures.fileInput).toBe(true);
    expect(flash?.appFeatures.standaloneOcr).toBe(true);
    expect(flash?.appFeatures.standaloneAsr).toBe(true);
    expect(flash?.appFeatures.standaloneTts).toBe(true);
    expect(pro?.appFeatures.webSearch).toBe(false);
    expect(pro?.appFeatures.fileInput).toBe(false);
  });

  test("does not infer support for unknown model aliases", () => {
    expect(findDeepSeekCapabilityProfile("deepseek-unknown")).toBeUndefined();
    expect(canUseDeepSeekFim("deepseek-unknown", false)).toBe(false);
  });

  test("only permits beta FIM completion for non-thinking requests", () => {
    expect(canUseDeepSeekFim("deepseek-flash", false)).toBe(true);
    expect(canUseDeepSeekFim("deepseek-flash", true)).toBe(false);
    expect(canUseDeepSeekFim("deepseek-v4-pro", false)).toBe(true);
  });
});
