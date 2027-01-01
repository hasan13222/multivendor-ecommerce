import type { CallbackManagerForLLMRun } from "@langchain/core/callbacks/manager";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { AIMessageChunk, type BaseMessage } from "@langchain/core/messages";
import { ChatGenerationChunk, type ChatResult } from "@langchain/core/outputs";

export type TScriptedTurn = {
  /** Streamed one chunk at a time. */
  text?: string[];
  toolCalls?: { id: string; name: string; args: unknown }[];
  error?: Error;
  /** Wait before each text chunk; ends early if the run is aborted. */
  delayMs?: number;
};

/** A chat model that replays a script, one turn per call, and never touches the network. */
export class ScriptedModel extends BaseChatModel {
  /** The messages of every call, in order. */
  readonly calls: BaseMessage[][] = [];
  /** Names of the tools the agent offered to the model. */
  offeredTools: string[] = [];
  aborted = false;

  constructor(private readonly turns: TScriptedTurn[]) {
    super({ maxRetries: 0 });
  }

  _llmType() {
    return "scripted";
  }

  override bindTools(tools: { name?: string }[]) {
    this.offeredTools = tools.map((tool) => String(tool.name));
    return this;
  }

  async _generate(): Promise<ChatResult> {
    throw new Error("The scripted model only streams");
  }

  override async *_streamResponseChunks(
    messages: BaseMessage[],
    options: this["ParsedCallOptions"],
    runManager?: CallbackManagerForLLMRun
  ): AsyncGenerator<ChatGenerationChunk> {
    const index = this.calls.length;
    this.calls.push(messages);
    // The last turn repeats, so a script can loop forever.
    const turn = this.turns[Math.min(index, this.turns.length - 1)];
    const id = `scripted-${index}`;

    if (turn.error) throw turn.error;
    for (const text of turn.text ?? []) {
      if (turn.delayMs) await this.pause(turn.delayMs, options.signal);
      const chunk = new ChatGenerationChunk({ text, message: new AIMessageChunk({ id, content: text }) });
      yield chunk;
      await runManager?.handleLLMNewToken(text, undefined, undefined, undefined, undefined, { chunk });
    }
    if (turn.toolCalls) {
      yield new ChatGenerationChunk({
        text: "",
        message: new AIMessageChunk({
          id,
          content: "",
          tool_call_chunks: turn.toolCalls.map((call, i) => ({
            type: "tool_call_chunk" as const,
            index: i,
            id: call.id,
            name: call.name,
            args: JSON.stringify(call.args),
          })),
        }),
      });
    }
  }

  private pause(ms: number, signal?: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, ms);
      signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        this.aborted = true;
        reject(signal.reason);
      });
    });
  }
}
