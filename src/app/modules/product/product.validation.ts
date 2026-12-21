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

// Query-string values arrive as strings. Empty values (the storefront sends `category=`)
// mean "no filter"; anything else must be a valid number.
const optionalNumber = z.preprocess(
  (value) => (value === "" || value === undefined ? undefined : Number(value)),
  z.number().finite().min(0).optional()
);

export const MAX_PRODUCT_LIMIT = 1000;

// "" (what the storefront sends by default) keeps the popular order.
export const PRODUCT_SORTS = ["popular", "price_asc", "price_desc"] as const;

const productListQuerySchema = z.object({
  query: z.object({
    searchTerm: z.string().max(100).optional(),
    category: z.string().max(100).optional(),
    minPrice: optionalNumber,
    maxPrice: optionalNumber,
    sort: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.enum(PRODUCT_SORTS).optional()
    ),
    limit: z.preprocess(
      (value) => (value === "" || value === undefined ? undefined : Number(value)),
      z.number().int().min(1).optional()
    ).transform((value) => (value === undefined ? undefined : Math.min(value, MAX_PRODUCT_LIMIT))),
    page: z.preprocess(
      (value) => (value === "" || value === undefined ? undefined : Number(value)),
      z.number().int().min(1).optional()
    ),
  }),
});

const shopProductQuerySchema = z.object({
  query: productListQuerySchema.shape.query.pick({ limit: true }),
});

export const productValidations = {
  productListQuerySchema,
  shopProductQuerySchema,
  createProductValidationSchema,
  updateProductValidationSchema,
  cartProductsValidationSchema,
};
