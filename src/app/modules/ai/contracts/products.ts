import { z } from "zod";

/** Bump when a UI payload changes in a way an older frontend can't read. */
export const UI_CONTRACT_VERSION = 1;

/** A product as the browser and the model may see it. Money is in cents; Product.price is whole dollars. */
export const productSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  imageUrl: z.string().url().nullable(),
  priceCents: z.number().int().nonnegative(),
  currency: z.literal("USD"),
  stock: z.number().int(),
  stockStatus: z.enum(["in_stock", "out_of_stock"]),
  category: z.string(),
  shopId: z.string(),
  rating: z.number().min(0).max(5).nullable(),
  reviewCount: z.number().int().nonnegative(),
});

export const productListSchema = z.object({
  v: z.literal(UI_CONTRACT_VERSION),
  kind: z.literal("products"),
  products: z.array(productSummarySchema),
  /** How many products match, which may be more than are listed. */
  total: z.number().int().nonnegative(),
});

export type TProductSummary = z.infer<typeof productSummarySchema>;
export type TProductList = z.infer<typeof productListSchema>;
