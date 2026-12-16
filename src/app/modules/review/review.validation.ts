import { z } from "zod";

const createReviewValidationSchema = z.object({
  body: z.object({
    productId: z.string().min(1),
    orderId: z.string().min(1),
    rating: z.number().min(1).max(5).multipleOf(0.5),
    description: z.string().trim().max(2000).default(""),
  }),
});

export const reviewValidations = {
  createReviewValidationSchema,
};
