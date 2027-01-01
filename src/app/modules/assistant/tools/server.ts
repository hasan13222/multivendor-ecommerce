import { tool } from "ai";
import { StatusCodes } from "http-status-codes";
import { z } from "zod";
import AppError from "../../../errors/AppError";
import { toPlainText } from "../../../utils/sanitizeHtml";
import { categoryServices } from "../../category/category.service";
import { productServices } from "../../product/product.service";
import { PRODUCT_SORTS } from "../../product/product.validation";
import { shopServices } from "../../shop/shop.service";
import { idSchema, toolOutputSchemas, TToolOutput } from "./outputs";

// Every tool here is a public read: the chat endpoint doesn't know who is asking, so nothing
// that needs a login or changes data may be added without verifying the user first.

const MAX_RESULTS = 6;
const MAX_COMPARED = 4;
const DESCRIPTION_LENGTH = 600;
const SHOP_DESCRIPTION_LENGTH = 200;
/** What the database puts in long_description when the vendor wrote nothing. */
const EMPTY_LONG_DESCRIPTION = "Long Desc";

type TListedProduct = Awaited<ReturnType<typeof productServices.getAllProductFromDB>>["result"][number];
type TSingleProduct = Awaited<ReturnType<typeof productServices.getSingleProductFromDB>>;
type TListedShop = Awaited<ReturnType<typeof shopServices.searchShopFromDB>>["result"][number];

// `discount` is left out on purpose: checkout doesn't apply it, so it must not be advertised.
const toProduct = (product: TListedProduct) => ({
  id: product.id,
  name: product.name,
  price: product.price,
  stock: product.stock,
  image: product.images[0] ?? null,
  category: product.category.name,
  shopId: product.shopId,
  rating: product.Reviews.length
    ? Math.round((product.Reviews.reduce((sum, { rating }) => sum + rating, 0) / product.Reviews.length) * 10) / 10
    : null,
  reviewCount: product.Reviews.length,
});

const toProductWithShop = (product: TSingleProduct) => ({ ...toProduct(product), shopName: product.shop.name });

const toShop = (shop: TListedShop) => ({
  id: shop.id,
  name: shop.name,
  logo: shop.logo,
  description: toPlainText(shop.description ?? "", SHOP_DESCRIPTION_LENGTH),
  productCount: shop._count.Product,
  followerCount: shop._count.followedShop,
});

const describe = (product: TSingleProduct) => {
  const long = product.long_description === EMPTY_LONG_DESCRIPTION ? "" : product.long_description;
  return toPlainText([product.description, long].filter(Boolean).join(" "), DESCRIPTION_LENGTH);
};

/** Turns the services' 404 into null; anything else is a real failure. */
const orNull = async <T>(promise: Promise<T>): Promise<T | null> => {
  try {
    return await promise;
  } catch (error) {
    if (error instanceof AppError && error.statusCode === StatusCodes.NOT_FOUND) return null;
    throw error;
  }
};

const price = z.number().min(0).max(1_000_000);

export const serverTools = {
  searchProducts: tool({
    description:
      "Search the product catalogue. Returns up to 6 products plus the total number of matches. " +
      "The words are matched as one phrase, so pass one or two product words (e.g. 'lotion'), never a whole sentence. " +
      "For the cheapest product use sort price_asc.",
    inputSchema: z.object({
      searchTerm: z.string().max(100).optional().describe("One or two words from the product name"),
      category: z.string().max(100).optional().describe("A category name from getCategories"),
      minPrice: price.optional().describe("Lowest price in dollars"),
      maxPrice: price.optional().describe("Highest price in dollars"),
      sort: z.enum(PRODUCT_SORTS).optional(),
    }),
    outputSchema: toolOutputSchemas.searchProducts,
    execute: async (input): Promise<TToolOutput<"searchProducts">> => {
      let category: string | undefined;
      if (input.category?.trim()) {
        // The catalogue filters on the exact name; the model may get its case wrong.
        const wanted = input.category.trim().toLowerCase();
        const categories = await categoryServices.getAllCategoryFromDB();
        category = categories.find(({ name }) => name.toLowerCase() === wanted)?.name;
        if (!category) {
          return { error: "unknown_category", message: "There is no such category. Use getCategories for the names." };
        }
      }
      const filters = {
        searchTerm: input.searchTerm?.trim() || undefined,
        category,
        // Prices are whole dollars, so rounding inwards keeps the limits exact.
        minPrice: input.minPrice === undefined ? undefined : Math.ceil(input.minPrice),
        maxPrice: input.maxPrice === undefined ? undefined : Math.floor(input.maxPrice),
        sort: input.sort,
      };
      const { result, meta } = await productServices.getAllProductFromDB({ ...filters, limit: MAX_RESULTS });
      return { products: result.map(toProduct), total: meta.total, filters };
    },
  }),

  getProductDetails: tool({
    description: "Get one product's current price, stock, rating, shop and description.",
    inputSchema: z.object({ productId: idSchema }),
    outputSchema: toolOutputSchemas.getProductDetails,
    execute: async ({ productId }): Promise<TToolOutput<"getProductDetails">> => {
      const product = await orNull(productServices.getSingleProductFromDB(productId));
      if (!product) return { error: "not_found", message: "This product is no longer available." };
      return { product: { ...toProductWithShop(product), description: describe(product) } };
    },
  }),

  compareProducts: tool({
    description: "Compare two to four products side by side by price, stock, rating, category and shop.",
    // The two-to-four rule is checked below so that breaking it gives a typed error.
    inputSchema: z.object({ productIds: z.array(idSchema).max(50).describe("Two to four product ids") }),
    outputSchema: toolOutputSchemas.compareProducts,
    execute: async ({ productIds }): Promise<TToolOutput<"compareProducts">> => {
      const ids = [...new Set(productIds)];
      if (ids.length > MAX_COMPARED) {
        return { error: "too_many_products", message: "Only up to four products can be compared. Ask which ones." };
      }
      if (ids.length < 2) {
        return { error: "too_few_products", message: "At least two different products are needed." };
      }
      const products = await Promise.all(ids.map((id) => orNull(productServices.getSingleProductFromDB(id))));
      const found = products.filter((product): product is TSingleProduct => product !== null);
      if (found.length !== ids.length) {
        const missing = ids.filter((_, index) => !products[index]);
        return { error: "not_found", message: `No longer available: ${missing.join(", ")}` };
      }
      return { products: found.map(toProductWithShop) };
    },
  }),

  getCategories: tool({
    description: "List the product category names.",
    inputSchema: z.object({}),
    outputSchema: toolOutputSchemas.getCategories,
    execute: async (): Promise<TToolOutput<"getCategories">> => {
      const categories = await categoryServices.getAllCategoryFromDB();
      return { categories: categories.map(({ name }) => name) };
    },
  }),

  searchShops: tool({
    description: "Find shops by a word in their name or description. Without a word, returns the most followed shops.",
    inputSchema: z.object({ searchTerm: z.string().max(100).optional() }),
    outputSchema: toolOutputSchemas.searchShops,
    execute: async ({ searchTerm }): Promise<TToolOutput<"searchShops">> => {
      const { result, total } = await shopServices.searchShopFromDB({
        searchTerm: searchTerm?.trim() || undefined,
        limit: MAX_RESULTS,
      });
      return { shops: result.map(toShop), total };
    },
  }),

  getShopDetails: tool({
    description: "Get one shop's name, description, and number of products and followers.",
    inputSchema: z.object({ shopId: idSchema }),
    outputSchema: toolOutputSchemas.getShopDetails,
    execute: async ({ shopId }): Promise<TToolOutput<"getShopDetails">> => {
      const shop = await orNull(shopServices.getSingleShopFromDB(shopId));
      if (!shop || shop.status !== "White") return { error: "not_found", message: "This shop was not found." };
      return { shop: toShop(shop) };
    },
  }),
};
