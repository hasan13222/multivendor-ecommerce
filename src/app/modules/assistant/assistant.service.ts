import {
  convertToModelMessages,
  isStepCount,
  streamText,
  toUIMessageStream,
  type LanguageModel,
  type UIMessage,
  type UIMessageChunk,
} from "ai";
import { ASSISTANT_LIMITS } from "./assistant.limits";
import type { TAssistantRequest } from "./assistant.log";
import { buildInstructions, type TPageContext } from "./assistant.prompt";
import { assistantUsage, type TUsageTicket } from "./assistant.usage";
import { assistantTools } from "./tools";

type TReplyInput = {
  model: LanguageModel;
  messages: UIMessage[];
  context?: TPageContext;
  ticket: TUsageTicket;
  request: TAssistantRequest;
  /** Aborted when the shopper stops the reply or disconnects. */
  abortSignal: AbortSignal;
};

/** Steps already spent on the current shopper message by earlier requests (browser tools cause them). */
const countStepsSpent = (messages: UIMessage[]) => {
  const last = messages[messages.length - 1];
  return last.role === "assistant" ? last.parts.filter((part) => part.type === "step-start").length : 0;
};

const streamReply = async ({ model, messages, context, ticket, request, abortSignal }: TReplyInput) => {
  const stepsSpent = countStepsSpent(messages);
  // Tools are off in the last allowed step, so the model has to answer with what it has.
  const isLastStep = (stepNumber: number) =>
    stepNumber >= ASSISTANT_LIMITS.stepsPerRequest - 1 || stepsSpent + stepNumber >= ASSISTANT_LIMITS.stepsPerMessage;

  const result = streamText({
    model,
    instructions: buildInstructions(context),
    messages: await convertToModelMessages(messages, { tools: assistantTools, ignoreIncompleteToolCalls: true }),
    tools: assistantTools,
    stopWhen: isStepCount(ASSISTANT_LIMITS.stepsPerRequest),
    prepareStep: ({ stepNumber }) => (isLastStep(stepNumber) ? { toolChoice: "none" } : {}),
    maxOutputTokens: ASSISTANT_LIMITS.outputTokensPerStep,
    // Thinking counts towards the output limit, so keep it from crowding out the answer.
    reasoning: "minimal",
    maxRetries: 1,
    timeout: { totalMs: ASSISTANT_LIMITS.requestMs, toolMs: ASSISTANT_LIMITS.toolMs },
    abortSignal,
    onStepEnd: ({ usage, toolCalls }) => {
      request.inputTokens += usage.inputTokens ?? 0;
      request.outputTokens += usage.outputTokens ?? 0;
      request.tools.push(...toolCalls.map(({ toolName }) => toolName));
    },
    // Provider errors can quote the conversation, so only their name is logged.
    onError: ({ error }) => console.error("assistant error", request.id, error instanceof Error ? error.name : "unknown"),
  });

  request.outcome = "completed";
  let recorded = false;
  const record = async () => {
    if (recorded) return;
    recorded = true;
    try {
      await assistantUsage.recordTokensIntoDB(ticket, request.inputTokens, request.outputTokens);
    } catch {
      console.error("assistant usage not recorded", request.id);
    }
  };

  abortSignal.addEventListener("abort", () => void record());

  return toUIMessageStream({
    stream: result.stream,
    tools: assistantTools,
    sendReasoning: false,
    onError: () => "The reply was interrupted.",
  }).pipeThrough(
    new TransformStream<UIMessageChunk, UIMessageChunk>({
      transform: (chunk, controller) => {
        if (chunk.type === "error" && request.outcome === "completed") request.outcome = "failed";
        if (chunk.type === "abort" && !abortSignal.aborted) {
          // Only the time limit gets here: tell the panel the reply is incomplete.
          request.outcome = "timeout";
          controller.enqueue({ type: "error", errorText: "The reply took too long." });
          return;
        }
        controller.enqueue(chunk);
      },
      // Before the response ends: a serverless instance may freeze right after that.
      flush: record,
    })
  );
};

export const assistantServices = { streamReply };
