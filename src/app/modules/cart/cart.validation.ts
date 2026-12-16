import { z } from "zod";

const qtySchema = z.number().int().min(1).max(1000);

// The cart owner is always the logged-in user (req.user.id), never a body field.
const createCartValidationSchema = z.object({
  body: z.object({
    productId: z.string().min(1),
    qty: qtySchema.default(1),
  }),
});

const updateCartValidationSchema = z.object({
  body: z
    .object({
      qty: qtySchema,
    })
    .strict(),
});

export const cartValidations = {
  createCartValidationSchema,
  updateCartValidationSchema,
};
