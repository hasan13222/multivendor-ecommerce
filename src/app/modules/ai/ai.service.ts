import { randomUUID } from "crypto";
import type { BaseMessage } from "@langchain/core/messages" with { "resolution-mode": "import" };
import type { UIMessageChunk } from "ai" with { "resolution-mode": "import" };
import { StatusCodes } from "http-status-codes";
import config from "../../config";
import AppError from "../../errors/AppError";
import { createEcoAgent, TToolOutputs } from "./agent/agent";
import { AI_LIMITS } from "./agent/limits";
import { createChatModel } from "./agent/model";
import { loadAiRuntime } from "./agent/runtime";
import { TAiActor } from "./ai.types";
import { TAiErrorCode } from "./contracts/errors";
import { createStreamBridge } from "./stream/bridge";
import { getAllowedTools } from "./tools/registry";

type TChatTurn = {
  actor: TAiActor;
  message: string;
  /** Aborted when the client goes away. */
  disconnected: AbortSignal;
};

type TAgentState = { messages?: BaseMessage[] };

const LIMIT_ERRORS = ["ModelCallLimitMiddlewareError", "GraphRecursionError"];

const sumTokens = (messages: BaseMessage[]) =>
  messages.reduce((sum, message) => {
    const usage = (message as { usage_metadata?: { total_tokens?: number } }).usage_metadata;
    return sum + (usage?.total_tokens ?? 0);
  }, 0);

/** Runs the agent for one user message and returns the browser-safe UI message stream. */
const streamChatTurn = async ({ actor, message, disconnected }: TChatTurn): Promise<ReadableStream<UIMessageChunk>> => {
  if (!config.ai.enabled) {
    throw new AppError(StatusCodes.SERVICE_UNAVAILABLE, "Eco AI is not available right now");
  }

  const runId = randomUUID();
  const startedAt = Date.now();
  const deadline = AbortSignal.timeout(config.ai.run_timeout_ms);
  const signal = AbortSignal.any([disconnected, deadline]);

  const [{ adapter, langchain }, model] = await Promise.all([loadAiRuntime(), createChatModel()]);
  const toolOutputs: TToolOutputs = new Map();
  const agent = createEcoAgent({ langchain, model, actor, tools: getAllowedTools(actor), toolOutputs });

  const agentStream = await agent.stream(
    { messages: [{ role: "user", content: message }] },
    // Not "tools": in that mode the adapter repeats every output and exposes raw tool errors.
    { streamMode: ["values", "messages"], recursionLimit: AI_LIMITS.recursion, signal }
  );

  let failure: TAiErrorCode | null = null;
  let finalMessages: BaseMessage[] = [];

  // Message text is never logged, only what the run cost and how it ended.
  const logRun = (status: string) =>
    console.info(
      JSON.stringify({
        event: "ai_chat_run",
        runId,
        role: actor.kind === "user" ? actor.role : "guest",
        status,
        durationMs: Date.now() - startedAt,
        toolCalls: toolOutputs.size,
        totalTokens: sumTokens(finalMessages),
      })
    );

  const onFailure = (error?: Error) => {
    if (disconnected.aborted) return logRun("disconnected");
    if (deadline.aborted) failure = "timeout";
    else if (error && LIMIT_ERRORS.includes(error.name)) failure = "limit_reached";
    else {
      failure = "unavailable";
      console.error(`AI chat run ${runId} failed`, error);
    }
    logRun(failure);
  };

  return adapter
    .toUIMessageStream<TAgentState>(agentStream, {
      sendFinish: false, // the bridge ends the message, once it knows how the run went
      onError: onFailure,
      onAbort: () => onFailure(),
      onFinish: (state) => {
        finalMessages = state?.messages ?? [];
        logRun("completed");
      },
    })
    .pipeThrough(
      createStreamBridge({
        messageId: runId,
        toolOutputs,
        getFailure: () => failure,
        getFinalText: () => {
          const last = finalMessages[finalMessages.length - 1];
          return last?.getType() === "ai" ? last.text : "";
        },
      })
    );
};

export const aiServices = { streamChatTurn };
