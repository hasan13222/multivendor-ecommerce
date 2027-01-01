import type { BaseChatModel } from "@langchain/core/language_models/chat_models" with { "resolution-mode": "import" };
import config from "../../../config";
import { AI_LIMITS } from "./limits";

/** The one place that knows which provider is used. Tests replace this module with a scripted model. */
export const createChatModel = async (): Promise<BaseChatModel> => {
  const { ChatOpenAI } = await import("@langchain/openai");
  return new ChatOpenAI({
    model: config.ai.model,
    apiKey: config.ai.openai_api_key,
    maxTokens: AI_LIMITS.outputTokens,
    maxRetries: 1,
  });
};
