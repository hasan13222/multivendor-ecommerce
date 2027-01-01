/** Hard bounds on one assistant turn, whatever the model decides to do. */
export const AI_LIMITS = {
  modelCalls: 6,
  toolCalls: 10,
  /** LangGraph steps: a backstop above what the two limits above allow. */
  recursion: 40,
  /** Per model call. */
  outputTokens: 1000,
} as const;
