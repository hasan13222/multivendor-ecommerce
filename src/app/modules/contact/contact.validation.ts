import { z } from "zod";

const createContactValidationSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1).max(100),
    email: z.string().trim().email(),
    message: z.string().trim().min(1).max(5000),
  }),
});

export const contactValidations = { createContactValidationSchema };
