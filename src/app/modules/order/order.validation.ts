import { OrderStatus } from "@prisma/client";
import { z } from "zod";

const createOrderValidationSchema = z.object({
  body: z
    .array(
      z.object({
        productId: z.string().min(1),
        qty: z.number().int().min(1).max(1000),
      })
    )
    .min(1, "Order must contain at least one item")
    .max(100),
});

const changeOrderStatusValidationSchema = z.object({
  body: z
    .object({
      status: z.nativeEnum(OrderStatus),
    })
    .strict(),
});

export const orderValidations = {
  createOrderValidationSchema,
  changeOrderStatusValidationSchema,
};
