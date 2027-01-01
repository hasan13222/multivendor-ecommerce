import type { UIMessageChunk } from "ai" with { "resolution-mode": "import" };
import { TToolOutputs } from "../agent/agent";
import { aiErrorData, TAiErrorCode } from "../contracts/errors";

type TBridgeOptions = {
  messageId: string;
  toolOutputs: TToolOutputs;
  /** Read once the source has ended: why it failed, or null if it completed. */
  getFailure: () => TAiErrorCode | null;
  /** Read once the source has ended: the last assistant message, in case it was never streamed. */
  getFinalText: () => string;
};

/**
 * The only way from the agent to the browser. It is an allowlist: text, steps and the life
 * cycle of tool calls pass; anything else the adapter emits (reasoning, raw state, sources,
 * provider metadata, future chunk types) is dropped. In particular:
 * - the adapter puts raw error messages into `error` chunks: they become one `data-error`;
 * - a tool's output is replaced by its validated UI payload, never what the model was given.
 */
export const createStreamBridge = ({ messageId, toolOutputs, getFailure, getFinalText }: TBridgeOptions) => {
  const openTexts = new Set<string>();
  // Whether the answer since the last tool call has reached the browser.
  let answerStreamed = false;

  return new TransformStream<UIMessageChunk, UIMessageChunk>({
    transform(chunk, controller) {
      switch (chunk.type) {
        case "start":
          controller.enqueue({ type: "start", messageId });
          break;
        case "start-step":
        case "finish-step":
          controller.enqueue({ type: chunk.type });
          break;
        case "text-start":
          openTexts.add(chunk.id);
          controller.enqueue({ type: "text-start", id: chunk.id });
          break;
        case "text-delta":
          answerStreamed = true;
          controller.enqueue({ type: "text-delta", id: chunk.id, delta: chunk.delta });
          break;
        case "text-end":
          openTexts.delete(chunk.id);
          controller.enqueue({ type: "text-end", id: chunk.id });
          break;
        // Without `dynamic`, the client gets typed `tool-<name>` parts.
        case "tool-input-start":
          answerStreamed = false;
          controller.enqueue({ type: "tool-input-start", toolCallId: chunk.toolCallId, toolName: chunk.toolName });
          break;
        case "tool-input-available":
          controller.enqueue({
            type: "tool-input-available",
            toolCallId: chunk.toolCallId,
            toolName: chunk.toolName,
            input: chunk.input,
          });
          break;
        case "tool-output-available":
        case "tool-output-error": {
          const { toolCallId } = chunk;
          controller.enqueue(
            chunk.type === "tool-output-available" && toolOutputs.has(toolCallId)
              ? { type: "tool-output-available", toolCallId, output: toolOutputs.get(toolCallId) }
              : { type: "tool-output-error", toolCallId, errorText: "This step didn't work." }
          );
          break;
        }
      }
    },
    flush(controller) {
      for (const id of openTexts) controller.enqueue({ type: "text-end", id });

      const failure = getFailure();
      if (failure) {
        controller.enqueue({ type: "data-error", id: `${messageId}-error`, data: aiErrorData(failure) });
        controller.enqueue({ type: "finish", finishReason: "error" });
        return;
      }
      // A model that doesn't stream only leaves its answer in the final state.
      const finalText = answerStreamed ? "" : getFinalText();
      if (finalText) {
        const id = `${messageId}-text`;
        controller.enqueue({ type: "text-start", id });
        controller.enqueue({ type: "text-delta", id, delta: finalText });
        controller.enqueue({ type: "text-end", id });
      }
      controller.enqueue({ type: "finish", finishReason: "stop" });
    },
  });
};
