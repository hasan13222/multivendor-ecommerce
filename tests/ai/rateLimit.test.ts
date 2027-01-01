import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("AI rate limit", () => {
  it("blocks a guest after 20 messages, outside the test environment", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AI_ENABLED", "false");
    vi.resetModules();
    const { default: app } = await import("../../src/app");
    const ask = () => request(app).post("/api/ai/chat").send({ message: "hi" });

    for (let i = 0; i < 20; i++) expect((await ask()).status).toBe(503);
    const blocked = await ask();
    expect(blocked.status).toBe(429);
    expect(blocked.body.success).toBe(false);
  });
});
