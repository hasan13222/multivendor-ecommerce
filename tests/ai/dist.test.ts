import { execFile, spawn } from "node:child_process";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseSse, textOf } from "./sse";

const run = promisify(execFile);
const root = path.resolve(__dirname, "../..");
// Inside node_modules, so the compiled files find their packages and git ignores them.
const outDir = path.join(root, "node_modules/.cache/ai-dist-test");

/**
 * Vitest runs the TypeScript as ES modules, so it can't notice that the compiled CommonJS
 * server fails to load the ESM-only AI packages. This compiles the server and runs it under
 * plain Node, with require() of ES modules switched off, as strict hosts do. The provider is
 * a stub on this machine that speaks OpenAI's streaming format.
 */
describe("the compiled server under plain Node", () => {
  let provider: http.Server;

  beforeAll(async () => {
    await run(process.execPath, [path.join(root, "node_modules/typescript/bin/tsc"), "--outDir", outDir], { cwd: root });
    provider = http.createServer((req, res) => {
      req.resume();
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      const send = (delta: object, finish_reason: string | null = null) =>
        res.write(
          `data: ${JSON.stringify({
            id: "stub-1",
            object: "chat.completion.chunk",
            created: 0,
            model: "stub",
            choices: [{ index: 0, delta, finish_reason }],
          })}\n\n`
        );
      send({ role: "assistant", content: "Hello " });
      send({ content: "from dist" });
      send({}, "stop");
      res.end("data: [DONE]\n\n");
    });
    await new Promise<void>((resolve) => provider.listen(0, "127.0.0.1", resolve));
  }, 120_000);

  afterAll(() => {
    provider?.close();
  });

  const withServer = async (env: Record<string, string>, use: (url: string) => Promise<void>) => {
    const script = `
      const server = require("./app").default.listen(0, "127.0.0.1", () => console.log("PORT=" + server.address().port));
    `;
    const child = spawn(process.execPath, ["--no-experimental-require-module", "-e", script], {
      cwd: outDir, // no .env here, so no real settings can leak in
      env: {
        PATH: process.env.PATH,
        NODE_ENV: "test",
        ACCESS_TOKEN_SECRET_KEY: "test",
        STRIPE_SECRET_KEY: "sk_test_dummy",
        DATABASE_URL: "postgresql://nobody@127.0.0.1:1/none_test",
        ...env,
      },
    });
    try {
      const port = await new Promise<string>((resolve, reject) => {
        let output = "";
        const read = (data: Buffer) => {
          output += data;
          const match = output.match(/PORT=(\d+)/);
          if (match) resolve(match[1]);
        };
        child.stdout.on("data", read);
        child.stderr.on("data", read);
        child.once("exit", () => reject(new Error(`Server did not start: ${output}`)));
      });
      await use(`http://127.0.0.1:${port}/api/ai/chat`);
    } finally {
      child.kill();
    }
  };

  const ask = (url: string) =>
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "hi" }),
    });

  it("streams through the real provider client", async () => {
    const { port } = provider.address() as AddressInfo;
    await withServer(
      { OPENAI_API_KEY: "stub", AI_MODEL: "stub", OPENAI_BASE_URL: `http://127.0.0.1:${port}/v1` },
      async (url) => {
        const res = await ask(url);
        expect(res.status).toBe(200);
        expect(textOf(parseSse(await res.text()))).toBe("Hello from dist");
      }
    );
  }, 30_000);

  it("boots and answers 503 without a key", async () => {
    await withServer({}, async (url) => {
      expect((await ask(url)).status).toBe(503);
    });
  }, 30_000);
});
