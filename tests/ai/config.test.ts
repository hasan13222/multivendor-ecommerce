import { afterEach, describe, expect, it, vi } from "vitest";

const loadAiConfig = async (env: Record<string, string>) => {
  // Empty strings rather than deletions: dotenv never overrides a variable that exists.
  for (const [name, value] of Object.entries({ OPENAI_API_KEY: "", AI_MODEL: "", AI_ENABLED: "", ...env })) {
    vi.stubEnv(name, value);
  }
  vi.resetModules();
  return (await import("../../src/app/config")).default.ai;
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("AI configuration", () => {
  it.each([
    [{}, false],
    [{ OPENAI_API_KEY: "k" }, false],
    [{ AI_MODEL: "m" }, false],
    [{ OPENAI_API_KEY: "k", AI_MODEL: "m" }, true],
    [{ OPENAI_API_KEY: "k", AI_MODEL: "m", AI_ENABLED: "false" }, false],
  ])("%j -> enabled: %s", async (env, enabled) => {
    expect((await loadAiConfig(env)).enabled).toBe(enabled);
  });
});
