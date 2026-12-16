import { z } from "zod";

const createNewsletterValidationSchema = z.object({
  body: z.object({
    email: z.string().trim().email(),
  }),
});

export const newsletterValidations = { createNewsletterValidationSchema };
