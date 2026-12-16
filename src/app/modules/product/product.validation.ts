import { DiscountType } from "@prisma/client";
import { z } from "zod";

const money = z.number().int().min(0);

const productFields = {
  categoryId: z.string().min(1),
  name: z.string().trim().min(1).max(200),
  description: z.string().max(5000).nullish(),
  long_description: z.string().max(50000).nullish(),
  code: z.string().max(100).nullish(),
  images: z.array(z.string().url()).max(10),
  price: money,
  discount: money,
  discountType: z.nativeEnum(DiscountType),
  stock: z.number().int().min(0),
};

const createProductValidationSchema = z.object({
  body: z.object({
    ...productFields,
    shopId: z.string().min(1),
    images: productFields.images.default([]),
    discountType: productFields.discountType.optional(),
  }),
});

// shopId is not accepted: a product can't move to another shop.
const updateProductValidationSchema = z.object({
  body: z.object(productFields).partial(),
});

const cartProductsValidationSchema = z.object({
  body: z.array(z.string().min(1)).max(100),
});

export const productValidations = {
  createProductValidationSchema,
  updateProductValidationSchema,
  cartProductsValidationSchema,
};
