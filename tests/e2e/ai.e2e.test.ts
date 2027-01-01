import { beforeAll, describe, expect, it, vi } from "vitest";
import config from "../../src/app/config";
import { ScriptedModel } from "../ai/scriptedModel";
import { parseSse } from "../ai/sse";
import {
  api,
  createAdmin,
  createCategory,
  createProduct,
  createShop,
  prisma,
  registerAndLogin,
  resetDatabase,
  type TTestUser,
} from "./helpers";

const current = vi.hoisted(() => ({ model: undefined as unknown }));
vi.mock("../../src/app/modules/ai/agent/model", () => ({ createChatModel: async () => current.model }));

/** Sends a message to a model that is scripted to call searchProducts with these arguments. */
const search = async (args: object, auth: Partial<TTestUser["auth"]> = {}) => {
  current.model = new ScriptedModel([
    { toolCalls: [{ id: "call-1", name: "searchProducts", args }] },
    { text: ["Done."] },
  ]);
  const res = await api().post("/api/ai/chat").set(auth).send({ message: "search" });
  expect(res.status).toBe(200);
  const output = parseSse(res.text).find((chunk) => chunk.type === "tool-output-available")?.output;
  return output as { total: number; products: { name: string; priceCents: number; stockStatus: string }[] };
};

describe("AI chat over the real catalog", () => {
  let customer: TTestUser;

  beforeAll(async () => {
    config.ai.enabled = true;
    await resetDatabase();
    const admin = await createAdmin();
    const vendor = await registerAndLogin("Vendor");
    const hiddenVendor = await registerAndLogin("Vendor");
    customer = await registerAndLogin("Customer");
    const { id: categoryId } = await createCategory(admin, "Skincare");
    const shop = await createShop(vendor);
    const hiddenShop = await createShop(hiddenVendor, "Hidden Shop");
    await createProduct(vendor, { shopId: shop.id, categoryId, name: "Rose lotion", price: 20 });
    await createProduct(vendor, { shopId: shop.id, categoryId, name: "Aloe lotion", price: 8, stock: 0 });
    await createProduct(hiddenVendor, { shopId: hiddenShop.id, categoryId, name: "Hidden lotion", price: 1 });
    await prisma.shop.update({ where: { id: hiddenShop.id }, data: { status: "Black" } });
  });

  it("gives a guest real prices and stock, cheapest first, without blacklisted shops", async () => {
    const output = await search({ searchTerm: "lotion", sort: "price_asc" });
    expect(output.total).toBe(2);
    expect(output.products).toMatchObject([
      { name: "Aloe lotion", priceCents: 800, stockStatus: "out_of_stock" },
      { name: "Rose lotion", priceCents: 2000, stockStatus: "in_stock" },
    ]);
  });

  it("applies price limits with cents and reports an empty result honestly", async () => {
    expect((await search({ searchTerm: "lotion", maxPrice: 19.99 })).products.map((p) => p.name)).toEqual([
      "Aloe lotion",
    ]);
    expect(await search({ searchTerm: "unicorn" })).toMatchObject({ total: 0, products: [] });
  });

  it("works for a logged-in customer, and refuses one whose account was blocked", async () => {
    expect((await search({ searchTerm: "rose" }, customer.auth)).total).toBe(1);
    await prisma.auth.update({ where: { id: customer.id }, data: { status: "Blocked" } });
    const res = await api().post("/api/ai/chat").set(customer.auth).send({ message: "hi" });
    expect(res.status).toBe(401);
  });
});
