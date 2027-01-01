import { z } from "zod";
import { containsCardNumber } from "../../utils/cardNumber";
import { ASSISTANT_LIMITS } from "./assistant.limits";
import { assistantTools } from "./tools";
import { idSchema } from "./tools/outputs";

// The browser sends the whole conversation, so nothing in it is trusted: only text and the
// results of our own tools get through, and unknown keys are stripped.

// Gemini needs its own signature back with replayed tool calls. Nothing else may pass.
const providerMetadata = z
  .object({ google: z.object({ thoughtSignature: z.string().max(20_000).optional() }).optional() })
  .optional();

const stepStart = z.object({ type: z.literal("step-start") });

const replyText = z.object({
  type: z.literal("text"),
  text: z.string().max(ASSISTANT_LIMITS.replyLength),
  providerMetadata,
});

const toolParts = Object.entries(assistantTools).map(([name, { inputSchema, outputSchema }]) => {
  const common = {
    type: z.literal(`tool-${name}`),
    toolCallId: z.string().min(1).max(200),
    callProviderMetadata: providerMetadata,
  };
  return z.discriminatedUnion("state", [
    // Calls that were cut off. They are dropped before the model sees the conversation.
    z.object({ ...common, state: z.literal("input-streaming") }),
    z.object({ ...common, state: z.literal("input-available"), input: z.unknown() }),
    z.object({
      ...common,
      state: z.literal("output-available"),
      input: inputSchema as z.ZodTypeAny,
      output: outputSchema as unknown as z.ZodTypeAny,
    }),
    z.object({
      ...common,
      state: z.literal("output-error"),
      input: z.unknown(),
      errorText: z.string().max(2000),
    }),
  ]);
});

const assistantPart = z.union([stepStart, replyText, ...toolParts] as unknown as [
  z.ZodTypeAny,
  z.ZodTypeAny,
  ...z.ZodTypeAny[],
]);

const userMessage = z.object({
  id: z.string().max(200),
  role: z.literal("user"),
  parts: z
    .array(z.object({ type: z.literal("text"), text: z.string() }))
    .min(1)
    .max(ASSISTANT_LIMITS.partsPerMessage)
    .superRefine((parts, ctx) => {
      const text = parts.map((part) => part.text).join("");
      if (!text.trim()) {
        ctx.addIssue({ code: "custom", message: "A message can't be empty" });
      }
      if (text.length > ASSISTANT_LIMITS.messageLength) {
        ctx.addIssue({
          code: "custom",
          message: `A message can have at most ${ASSISTANT_LIMITS.messageLength} characters`,
        });
      }
      if (containsCardNumber(text)) {
        ctx.addIssue({ code: "custom", message: "Enter card details only on the checkout page" });
      }
    }),
});

const assistantMessage = z.object({
  id: z.string().max(200),
  role: z.literal("assistant"),
  parts: z.array(assistantPart).max(ASSISTANT_LIMITS.partsPerMessage),
});

const chatValidationSchema = z.object({
  body: z.object({
    messages: z
      .array(z.discriminatedUnion("role", [userMessage, assistantMessage]))
      .min(1)
      .max(ASSISTANT_LIMITS.messages)
      .refine((messages) => messages[0]?.role === "user", "The conversation must start with a shopper message")
      .refine(
        (messages) => JSON.stringify(messages).length <= ASSISTANT_LIMITS.conversationLength,
        "The conversation is too long"
      ),
    context: z.object({ productId: idSchema.optional(), shopId: idSchema.optional() }).optional(),
  }),
});

export const assistantValidations = { chatValidationSchema };
