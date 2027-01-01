import { z } from "zod";

export const MAX_USER_MESSAGE_LENGTH = 2000;

// Only the new user turn is accepted. Earlier messages, tool results, roles and approvals
// sent by a client are stripped here: the server owns the conversation.
const chatValidationSchema = z.object({
  body: z.object({
    message: z.string().trim().min(1).max(MAX_USER_MESSAGE_LENGTH),
  }),
});

export const aiValidations = { chatValidationSchema };
