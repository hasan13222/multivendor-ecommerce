import { tool } from "ai";
import { z } from "zod";
import { idSchema, toolOutputSchemas } from "./outputs";

// These run in the shopper's browser, which checks every argument again. They have no
// `execute`, so the server only passes the call on. There is deliberately no tool that
// places, pays for or changes an order.

const quantity = z.number().describe("A whole number, 1 or more");

export const clientTools = {
  getCart: tool({
    description: "Read and show the shopper's current cart.",
    inputSchema: z.object({}),
    outputSchema: toolOutputSchemas.getCart,
  }),
  addToCart: tool({
    description:
      "Add a product to the cart. Only when the shopper asked for it. If the cart holds another shop's products, " +
      "the shopper is shown a button to confirm replacing it.",
    inputSchema: z.object({ productId: idSchema, quantity: quantity.optional().describe("Defaults to 1") }),
    outputSchema: toolOutputSchemas.addToCart,
  }),
  updateCartQuantity: tool({
    description: "Set the quantity of a product that is already in the cart. Only when the shopper asked for it.",
    inputSchema: z.object({ productId: idSchema, quantity }),
    outputSchema: toolOutputSchemas.updateCartQuantity,
  }),
  removeFromCart: tool({
    description: "Remove a product from the cart. Only when the shopper asked for it.",
    inputSchema: z.object({ productId: idSchema }),
    outputSchema: toolOutputSchemas.removeFromCart,
  }),
  prepareCheckout: tool({
    description:
      "Show a checkout summary of the current cart, priced by the server, with a button to the checkout page. " +
      "This does not buy anything.",
    inputSchema: z.object({
      couponCode: z.string().max(50).optional().describe("Only a code the shopper typed. Never guess one."),
    }),
    outputSchema: toolOutputSchemas.prepareCheckout,
  }),
  openPage: tool({
    description:
      "Take the shopper to a storefront page, when they ask to go there. product and shop need an id. " +
      "products accepts the search filters.",
    inputSchema: z.object({
      page: z.enum(["product", "shop", "products", "shops", "cart", "checkout"]),
      id: idSchema.optional().describe("The product or shop id"),
      searchTerm: z.string().max(100).optional(),
      category: z.string().max(100).optional(),
      minPrice: z.number().min(0).optional(),
      maxPrice: z.number().min(0).optional(),
      sort: z.enum(["popular", "price_asc", "price_desc"]).optional(),
    }),
    outputSchema: toolOutputSchemas.openPage,
  }),
};
