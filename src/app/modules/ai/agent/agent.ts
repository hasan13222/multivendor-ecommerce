import type { BaseChatModel } from "@langchain/core/language_models/chat_models" with { "resolution-mode": "import" };
import AppError from "../../../errors/AppError";
import { TAiActor } from "../ai.types";
import { TAiTool } from "../tools/defineTool";
import { ECOHUB_INSTRUCTIONS } from "./instructions";
import { AI_LIMITS } from "./limits";
import { TAiRuntime } from "./runtime";

/** Browser-safe tool results of one run, by tool call id. The stream bridge reads them. */
export type TToolOutputs = Map<string, unknown>;

type TAgentOptions = {
  langchain: TAiRuntime["langchain"];
  model: BaseChatModel;
  actor: TAiActor;
  tools: TAiTool[];
  toolOutputs: TToolOutputs;
};

/** What the model may know about a failed tool call. Unexpected errors are logged, not described. */
const describeToolError = (langchain: TAiRuntime["langchain"], toolName: string, error: unknown) => {
  if (error instanceof AppError) return error.message;
  if (error instanceof langchain.ToolInvocationError) {
    return `The arguments for ${toolName} were not valid. Check its schema and try once more.`;
  }
  console.error(`AI tool ${toolName} failed`, error);
  return `${toolName} is not working right now. Tell the user instead of guessing.`;
};

/** One tool-calling loop for one turn. Built per request, because its tools are bound to the actor. */
export const createEcoAgent = ({ langchain, model, actor, tools, toolOutputs }: TAgentOptions) =>
  langchain.createAgent({
    model,
    systemPrompt: ECOHUB_INSTRUCTIONS,
    tools: tools.map((aiTool) =>
      langchain.tool(
        async (input: unknown, runtime: { toolCall?: { id?: string }; signal?: AbortSignal }) => {
          const { ui, model: forModel } = await aiTool.run(input, { actor, signal: runtime.signal });
          if (runtime.toolCall?.id) toolOutputs.set(runtime.toolCall.id, ui);
          return JSON.stringify(forModel);
        },
        { name: aiTool.name, description: aiTool.description, schema: aiTool.input }
      )
    ),
    middleware: [
      langchain.modelCallLimitMiddleware({ runLimit: AI_LIMITS.modelCalls, exitBehavior: "error" }),
      langchain.toolCallLimitMiddleware({ runLimit: AI_LIMITS.toolCalls }),
      langchain.toolErrorMiddleware({
        onError: (error, request) => describeToolError(langchain, request.toolCall.name, error),
      }),
    ],
  });
