import { describe, expect, it } from "bun:test";
import { createSlashCommandService } from "./slash-command-service";

describe("slash command service", () => {
  it("persists custom commands and restores them on the next service instance", async () => {
    let saved: unknown;
    const persistence = {
      load: async () => saved,
      save: async (commands: unknown) => { saved = structuredClone(commands); },
    };
    const first = await createSlashCommandService(persistence);
    await first.save({ name: "ship-it", description: "Prepare a release checklist.", prompt: "Prepare a release checklist.", mode: "read", aliases: ["release-check"] });
    const second = await createSlashCommandService(persistence);
    expect(second.list(false).map((item) => item.name)).toEqual(["ship-it"]);
    expect(second.suggest("/release", 5)[0]?.command.name).toBe("ship-it");
  });

  it("keeps user arguments separate from command instructions", async () => {
    const service = await createSlashCommandService({ load: async () => undefined, save: async () => {} });
    const invocation = service.prepare("/review inspect this file");
    expect(invocation?.instruction).toContain("Review the supplied changes");
    expect(invocation?.userRequest).toBe("inspect this file");
    expect(invocation?.mode).toBe("read");
  });

  it("does not let custom commands replace built-ins and ignores corrupt persisted data", async () => {
    const service = await createSlashCommandService({ load: async () => [{ name: "review", description: "override", prompt: "bad", mode: "build" }], save: async () => {} });
    expect(service.list().some((item) => item.name === "review")).toBe(true);
    await expect(service.save({ name: "review", description: "override", prompt: "bad", mode: "build" })).rejects.toThrow();
    expect(service.prepare("hello /review")).toBeNull();
  });
});
