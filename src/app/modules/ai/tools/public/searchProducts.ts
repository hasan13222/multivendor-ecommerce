import { z } from "zod";
import { productServices } from "../../../product/product.service";
import { productListSchema, TProductList, TProductSummary, UI_CONTRACT_VERSION } from "../../contracts/products";
import { defineTool } from "../defineTool";

const MAX_RESULTS = 8;

type TListedProduct = Awaited<ReturnType<typeof productServices.getAllProductFromDB>>["result"][number];

const toSummary = (product: TListedProduct): TProductSummary => {
  const ratings = product.Reviews.map((review) => review.rating);
  return {
    id: product.id,
    name: product.name,
    imageUrl: product.images.find((url) => /^https?:\/\//i.test(url)) ?? null,
    priceCents: product.price * 100,
    currency: "USD",
    stock: product.stock,
    stockStatus: product.stock > 0 ? "in_stock" : "out_of_stock",
    category: product.category.name,
    shopId: product.shopId,
    rating: ratings.length ? ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length : null,
    reviewCount: ratings.length,
  };
};

export const searchProducts = defineTool({
  name: "searchProducts",
  description:
    "Search EcoHub's products by words in their name, description or code, with optional category and price filters. " +
    "Returns current prices and stock. Use one or two key words: the whole text must match.",
  access: "public",
  input: z.object({
    searchTerm: z.string().trim().max(100).optional().describe("Key words, e.g. 'body lotion'"),
    category: z.string().trim().max(100).optional().describe("Exact category name, if known"),
    minPrice: z.number().min(0).max(1_000_000).optional().describe("Lowest price in US dollars"),
    maxPrice: z.number().min(0).max(1_000_000).optional().describe("Highest price in US dollars"),
    sort: z.enum(["popular", "price_asc", "price_desc"]).optional().describe("Default: popular"),
    limit: z.number().int().min(1).max(MAX_RESULTS).default(5),
  }),
  output: productListSchema,
  execute: async ({ searchTerm, category, minPrice, maxPrice, sort, limit }): Promise<TProductList> => {
    const { result, meta } = await productServices.getAllProductFromDB({
      searchTerm: searchTerm || undefined,
      category: category || undefined,
      // Prices are whole dollars, and Prisma cuts a fraction off: "from 1.50" would include 1.
      minPrice: minPrice === undefined ? undefined : Math.ceil(minPrice),
      maxPrice: maxPrice === undefined ? undefined : Math.floor(maxPrice),
      sort,
      limit,
    });
    return { v: UI_CONTRACT_VERSION, kind: "products", products: result.map(toSummary), total: meta.total };
  },
  toModel: ({ products, total }) => ({
    total,
    products: products.map(({ id, name, priceCents, stock, category, rating }) => ({
      id,
      name,
      priceUsd: priceCents / 100,
      stock,
      category,
      rating,
    })),
  }),
});
