export const ASSISTANT_LIMITS = {
  /** Characters in one shopper message. */
  messageLength: 1000,
  /** Messages in one request. The storefront sends its most recent ones. */
  messages: 30,
  partsPerMessage: 100,
  /** Characters in one text part of an assistant message sent back as history. */
  replyLength: 20_000,
  /** Characters of the whole conversation as JSON, which bounds the input tokens paid for. */
  conversationLength: 150_000,
  stepsPerRequest: 6,
  /** Across the extra requests that browser tools cause. */
  stepsPerMessage: 12,
  requestMs: 45_000,
  toolMs: 10_000,
  outputTokensPerStep: 1000,
  usageRetentionDays: 30,
} as const;
