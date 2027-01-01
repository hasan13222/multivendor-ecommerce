import { z } from "zod";

/**
 * What every assistant tool returns. The storefront declares the same shapes, and both
 * repositories check them against the same fixture (tests/fixtures/assistant-tool-outputs.json),
 * so change the schema, the fixture and the storefront together.
 */
export const idSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, "Invalid id");

const error = <T extends [string, ...string[]]>(...codes: T) =>
  z.object({ error: z.enum(codes), message: z.string().max(500) }).strict();

const product = z
  .object({
    id: idSchema,
    name: z.string(),
    /** Whole dollars: the unit price checkout charges. */
    price: z.number(),
    stock: z.number(),
    image: z.string().nullable(),
    category: z.string(),
    shopId: idSchema,
    /** Average of 1-5, or null without reviews. */
    rating: z.number().nullable(),
    reviewCount: z.number(),
  })
  .strict();

const productWithShop = product.extend({ shopName: z.string() }).strict();
const productDetails = productWithShop.extend({ description: z.string() }).strict();

const shop = z
  .object({
    id: idSchema,
    name: z.string(),
    logo: z.string().nullable(),
    description: z.string(),
    productCount: z.number(),
    followerCount: z.number(),
  })
  .strict();

const filters = z
  .object({
    searchTerm: z.string().optional(),
    category: z.string().optional(),
    minPrice: z.number().optional(),
    maxPrice: z.number().optional(),
    sort: z.enum(["popular", "price_asc", "price_desc"]).optional(),
  })
  .strict();

const cartItem = z
  .object({
    productId: idSchema,
    name: z.string(),
    price: z.number(),
    stock: z.number(),
    quantity: z.number(),
  })
  .strict();

const cartChange = <T extends [string, ...string[]]>(...statuses: T) =>
  z
    .object({
      status: z.enum(statuses),
      productId: idSchema,
      name: z.string().optional(),
      quantity: z.number(),
    })
    .strict();

const cartError = z
  .object({
    error: z.enum([
      "already_in_cart",
      "other_shop",
      "out_of_stock",
      "invalid_qty",
      "not_in_cart",
      "not_found",
      "failed",
    ]),
    message: z.string().max(500),
    /** Units in stock, when that is the problem. */
    available: z.number().optional(),
    /** Quantity already in the cart, for already_in_cart. */
    quantity: z.number().optional(),
  })
  .strict();

export const toolOutputSchemas = {
  searchProducts: z.union([
    z.object({ products: z.array(product), total: z.number(), filters }).strict(),
    error("unknown_category"),
  ]),
  getProductDetails: z.union([z.object({ product: productDetails }).strict(), error("not_found")]),
  compareProducts: z.union([
    z.object({ products: z.array(productWithShop) }).strict(),
    error("too_many_products", "too_few_products", "not_found"),
  ]),
  getCategories: z.object({ categories: z.array(z.string()) }).strict(),
  searchShops: z.object({ shops: z.array(shop), total: z.number() }).strict(),
  getShopDetails: z.union([z.object({ shop }).strict(), error("not_found")]),
  getCart: z.union([z.object({ items: z.array(cartItem) }).strict(), error("failed")]),
  addToCart: z.union([cartChange("added", "replaced", "declined"), cartError]),
  updateCartQuantity: z.union([cartChange("updated"), cartError]),
  removeFromCart: z.union([cartChange("removed"), cartError]),
  prepareCheckout: z.union([
    z
      .object({
        status: z.literal("ready"),
        items: z.array(
          z.object({ productId: idSchema, name: z.string(), quantity: z.number(), price: z.number() }).strict()
        ),
        subtotal: z.number(),
        vat: z.number(),
        discount: z.number(),
        total: z.number(),
        couponCode: z.string().nullable(),
      })
      .strict(),
    error("login_required", "empty_cart", "out_of_stock", "unavailable", "invalid_coupon", "failed"),
  ]),
  openPage: z.union([
    z
      .object({
        status: z.literal("opened"),
        page: z.enum(["product", "shop", "products", "shops", "cart", "checkout"]),
      })
      .strict(),
    error("invalid_page", "invalid_id"),
  ]),
} as const;

export type TToolName = keyof typeof toolOutputSchemas;
export type TToolOutput<T extends TToolName> = z.infer<(typeof toolOutputSchemas)[T]>;
