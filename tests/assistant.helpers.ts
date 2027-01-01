import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";

type TStream = Awaited<ReturnType<MockLanguageModelV4["doStream"]>>["stream"];
type TChunk = TStream extends ReadableStream<infer C> ? C : never;

const finish = (reason: "stop" | "tool-calls"): TChunk => ({
  type: "finish",
  finishReason: { unified: reason, raw: undefined },
  usage: {
    inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 5, text: 5, reasoning: undefined },
  },
});

/** One model step that says `words`, one chunk each. */
export const textStep = (...words: string[]): TChunk[] => [
  { type: "text-start", id: "t" },
  ...words.map((delta): TChunk => ({ type: "text-delta", id: "t", delta })),
  { type: "text-end", id: "t" },
  finish("stop"),
];

let calls = 0;
/** One model step that calls a tool. */
export const toolStep = (toolName: string, input: unknown): TChunk[] => [
  { type: "tool-call", toolCallId: `call-${++calls}`, toolName, input: JSON.stringify(input) },
  finish("tool-calls"),
];

/** A model that plays the given steps in order and repeats the last one. */
export const mockModel = (steps: TChunk[][], chunkDelayInMs: number | null = null) => {
  let step = 0;
  return new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: steps[Math.min(step++, steps.length - 1)],
        initialDelayInMs: chunkDelayInMs,
        chunkDelayInMs,
      }),
    }),
  });
};

export const userMessage = (text: string, id = "u1") => ({ id, role: "user", parts: [{ type: "text", text }] });

/** The chunks of a UI message stream response. */
export const parseStream = (body: string): { type: string; [key: string]: unknown }[] =>
  body
    .split("\n\n")
    .filter((line) => line.startsWith("data: ") && line !== "data: [DONE]")
    .map((line) => JSON.parse(line.slice(6)));
