import { createGoogle } from "@ai-sdk/google";
import type { LanguageModel } from "ai";
import config from "../../config";

/** The model behind Eco AI, or null when no key is set. Tests replace this module. */
export const getAssistantModel = (): LanguageModel | null =>
  config.gemini_api_key
    ? createGoogle({ apiKey: config.gemini_api_key })(config.gemini_model)
    : null;
