import { OrderStatus } from "@prisma/client";
import { z } from "zod";

const itemsSchema = z
  .array(
    z.object({
      productId: z.string().min(1),
      qty: z.number().int().min(1).max(1000),
    })
  )
  .min(1, "Order must contain at least one item")
  .max(100);

const quoteValidationSchema = z.object({
  body: z.object({
    items: itemsSchema,
    couponCode: z.string().trim().max(50).optional(),
  }),
});

const checkoutValidationSchema = z.object({
  body: z.object({
    items: itemsSchema,
    couponCode: z.string().trim().max(50).optional(),
    shipping: z
      .object({
        name: z.string().trim().min(1).max(100),
        phone: z.string().trim().max(30).optional(),
        city: z.string().trim().max(100).optional(),
        address: z.string().trim().max(500).optional(),
      })
      .optional(),
  }),
});

const confirmPaymentValidationSchema = z.object({
  body: z.object({
    paymentIntentId: z.string().min(1),
  }),
});

const changeOrderStatusValidationSchema = z.object({
  body: z
    .object({
      status: z.nativeEnum(OrderStatus),
    })
    .strict(),
});

export const orderValidations = {
  quoteValidationSchema,
  checkoutValidationSchema,
  confirmPaymentValidationSchema,
  changeOrderStatusValidationSchema,
};
