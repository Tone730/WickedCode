import { describe, expect, test } from "bun:test";
import {
  rankWickedBotModels,
  WickedBot,
  type WickedBotModel,
  type WickedBotProviderAdapter,
} from "./wicked-bot";

const localModel: WickedBotModel = {
  id: "qwen-local",
  providerId: "ollama",
  providerKind: "ollama",
  displayName: "Qwen Local",
  capabilities: ["chat", "tools"],
  local: true,
  available: true,
};

const hostedModel: WickedBotModel = {
  id: "grok-cloud",
  providerId: "hosted",
  providerKind: "openai-compatible",
  displayName: "Hosted model",
  capabilities: ["chat", "vision"],
  local: false,
  available: true,
};

function adapter(
  providerId: string,
  models: readonly WickedBotModel[],
  generate: WickedBotProviderAdapter["generate"],
): WickedBotProviderAdapter {
  return { providerId, listModels: async () => models, generate };
}

describe("Wicked Bot model gateway", () => {
  test("prefers local models and excludes hosted models by default", () => {
    expect(rankWickedBotModels([hostedModel, localModel]).map((model) => model.id))
      .toEqual(["qwen-local"]);
  });

  test("requires explicit hosted fallback opt-in", () => {
    expect(rankWickedBotModels([hostedModel], { allowHostedFallback: true }).map((model) => model.id))
      .toEqual(["grok-cloud"]);
  });

  test("filters models by required capabilities", () => {
    expect(rankWickedBotModels([localModel, hostedModel], {
      allowHostedFallback: true,
      requiredCapabilities: ["chat", "vision"],
    }).map((model) => model.id)).toEqual(["grok-cloud"]);
  });

  test("does not send a local failure to a hosted provider without opt-in", async () => {
    let hostedCalls = 0;
    const bot = new WickedBot([
      adapter("ollama", [localModel], async () => { throw new Error("local runtime unavailable"); }),
      adapter("hosted", [hostedModel], async () => { hostedCalls++; return { content: "cloud" }; }),
    ]);
    await expect(bot.generate({ messages: [{ role: "user", content: "hello" }] }))
      .rejects.toThrow("local runtime unavailable");
    expect(hostedCalls).toBe(0);
  });

  test("uses hosted fallback only when explicitly enabled", async () => {
    const bot = new WickedBot([
      adapter("ollama", [localModel], async () => { throw new Error("offline"); }),
      adapter("hosted", [hostedModel], async () => ({ content: "fallback response" })),
    ]);
    const result = await bot.generate({
      messages: [{ role: "user", content: "hello" }],
      preferences: { allowHostedFallback: true },
    });
    expect(result.content).toBe("fallback response");
    expect(result.attemptedModels).toEqual(["qwen-local", "grok-cloud"]);
  });
  test("streams provider deltas and returns the selected model", async () => {
    const bot = new WickedBot([{
      providerId: "ollama",
      listModels: async () => [localModel],
      generate: async () => ({ content: "unused" }),
      stream: async (_input, onDelta) => {
        onDelta("first ");
        onDelta("second");
        return { content: "first second", finishReason: "stop" };
      },
    }]);
    const deltas: string[] = [];
    const result = await bot.stream({ messages: [{ role: "user", content: "hello" }] }, (delta) => deltas.push(delta));
    expect(deltas).toEqual(["first ", "second"]);
    expect(result).toMatchObject({ content: "first second", selectedModel: localModel, attemptedModels: ["qwen-local"] });
  });

  test("uses ordinary generation as a streaming fallback for older adapters", async () => {
    const bot = new WickedBot([adapter("ollama", [localModel], async () => ({ content: "complete answer" }))]);
    const deltas: string[] = [];
    const result = await bot.stream({ messages: [{ role: "user", content: "hello" }] }, (delta) => deltas.push(delta));
    expect(deltas).toEqual(["complete answer"]);
    expect(result.content).toBe("complete answer");
  });

});
