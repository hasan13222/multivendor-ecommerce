import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The live model is replaced: never call Google from tests.
const mocks = vi.hoisted(() => ({ getAssistantModel: vi.fn() }));
vi.mock("../../src/app/modules/assistant/assistant.model", () => mocks);

import config from "../../src/app/config";
import { serverTools } from "../../src/app/modules/assistant/tools/server";
import { toolOutputSchemas, type TToolName, type TToolOutput } from "../../src/app/modules/assistant/tools/outputs";
import { mockModel, parseStream, textStep, toolStep, userMessage } from "../assistant.helpers";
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

let admin: TTestUser;
let shop: { id: string };
let blackShop: { id: string };
let hidden: { id: string };
const ids: Record<string, string> = {};

/** Runs a server tool the way the SDK does and checks the result against the shared schema. */
const run = async <T extends TToolName & keyof typeof serverTools>(name: T, input: object): Promise<TToolOutput<T>> => {
  const execute = serverTools[name].execute as unknown as (input: object, options: object) => Promise<unknown>;
  const output = await execute(input, { toolCallId: "t", messages: [] });
  return toolOutputSchemas[name].parse(output) as TToolOutput<T>;
};

beforeAll(async () => {
  await resetDatabase();
  admin = await createAdmin();
  const vendor = await registerAndLogin("Vendor");
  const other = await registerAndLogin("Vendor");
  shop = await createShop(vendor, "Glow Shop");
  blackShop = await createShop(other, "Glow Shadow");
  const skincare = await createCategory(admin, "Skincare");
  const tools = await createCategory(admin, "Tools");
  const add = async (name: string, price: number, categoryId = skincare.id, over = {}) => {
    ids[name] = (await createProduct(vendor, { shopId: shop.id, categoryId, name, price, ...over })).id;
  };
  await add("Rich Lotion", 30);
  await add("Body Lotion", 12, skincare.id, {
    description: "Soft & light",
    long_description: `<p>For <b>dry</b> skin.</p><p>${"word ".repeat(300)}</p>`,
  });
  await add("Hand Lotion", 20);
  await add("Face Lotion", 21);
  await add("Hammer", 5, tools.id);
  for (let i = 0; i < 4; i++) await add(`Cream ${i}`, 40 + i);
  hidden = await createProduct(other, { shopId: blackShop.id, categoryId: skincare.id, name: "Shadow Lotion", price: 1 });
  await prisma.shop.update({ where: { id: blackShop.id }, data: { status: "Black" } });
});
afterAll(() => prisma.$disconnect());

describe("product tools", () => {
  it("search by words, category and price limit, cheapest first", async () => {
    const output = await run("searchProducts", {
      searchTerm: "lotion",
      category: "skincare",
      maxPrice: 20.5,
      sort: "price_asc",
    });
    if ("error" in output) throw new Error(output.error);
    expect(output.products.map(({ name, price }) => [name, price])).toEqual([
      ["Body Lotion", 12],
      ["Hand Lotion", 20],
    ]);
    expect(output.total).toBe(2);
    expect(output.filters).toEqual({ searchTerm: "lotion", category: "Skincare", maxPrice: 20, sort: "price_asc" });
  });

  it("return at most six products with the full total", async () => {
    const output = await run("searchProducts", {});
    if ("error" in output) throw new Error(output.error);
    expect(output.products).toHaveLength(6);
    expect(output.total).toBe(9);
  });

  it("return an empty result and a typed error for an unknown category", async () => {
    expect(await run("searchProducts", { searchTerm: "spaceship" })).toMatchObject({ products: [], total: 0 });
    expect(await run("searchProducts", { category: "Boats" })).toMatchObject({ error: "unknown_category" });
  });

  it("list the categories", async () => {
    expect((await run("getCategories", {})).categories.sort()).toEqual(["Skincare", "Tools"]);
  });

  it("describe a product in plain, shortened text at the checkout price", async () => {
    const output = await run("getProductDetails", { productId: ids["Body Lotion"] });
    if ("error" in output) throw new Error(output.error);
    expect(output.product).toMatchObject({ price: 12, shopName: "Glow Shop", rating: null, reviewCount: 0 });
    expect(output.product.description).toMatch(/^Soft & light For dry skin\. word/);
    expect(output.product.description.length).toBeLessThanOrEqual(600);
  });

  it("report removed products and those of blacklisted shops as not found", async () => {
    expect(await run("getProductDetails", { productId: "gone" })).toMatchObject({ error: "not_found" });
    expect(await run("getProductDetails", { productId: hidden.id })).toMatchObject({ error: "not_found" });
    expect(await run("compareProducts", { productIds: [ids.Hammer, hidden.id] })).toMatchObject({ error: "not_found" });
  });

  it("compare two to four products", async () => {
    const all = Object.values(ids);
    const output = await run("compareProducts", { productIds: all.slice(0, 4) });
    if ("error" in output) throw new Error(output.error);
    expect(output.products.map(({ id }) => id)).toEqual(all.slice(0, 4));
    expect(await run("compareProducts", { productIds: all.slice(0, 5) })).toMatchObject({ error: "too_many_products" });
    expect(await run("compareProducts", { productIds: [all[0], all[0]] })).toMatchObject({ error: "too_few_products" });
  });
});

describe("shop tools", () => {
  it("never return a blacklisted shop", async () => {
    const found = await run("searchShops", { searchTerm: "glow" });
    expect(found.shops).toEqual([
      { id: shop.id, name: "Glow Shop", logo: null, description: "A shop", productCount: 9, followerCount: 0 },
    ]);
    expect(found.total).toBe(1);
    expect(await run("searchShops", { searchTerm: "shadow" })).toEqual({ shops: [], total: 0 });
    expect(await run("getShopDetails", { shopId: blackShop.id })).toMatchObject({ error: "not_found" });
    expect(await run("getShopDetails", { shopId: shop.id })).toMatchObject({ shop: { name: "Glow Shop" } });
  });

  it("leave the existing shop endpoints as they were", async () => {
    expect((await api().get("/api/shop")).body.data).toHaveLength(2);
    expect((await api().get(`/api/shop/${blackShop.id}`)).body.data.status).toBe("Black");
  });
});

describe("chat endpoint", () => {
  const ask = (address = "203.0.113.1") =>
    api()
      .post("/api/assistant/chat")
      .set("X-Forwarded-For", address)
      .send({ messages: [userMessage("show lotions")] });
  const limits = { visitor: config.assistant_daily_limit_per_visitor, total: config.assistant_daily_limit_total };

  beforeEach(async () => {
    await prisma.assistantUsage.deleteMany();
    config.assistant_daily_limit_per_visitor = limits.visitor;
    config.assistant_daily_limit_total = limits.total;
    mocks.getAssistantModel.mockReturnValue(mockModel([textStep("Hello")]));
  });
  afterAll(() => {
    config.assistant_daily_limit_per_visitor = limits.visitor;
    config.assistant_daily_limit_total = limits.total;
  });

  it("runs a catalogue tool and streams its result", async () => {
    mocks.getAssistantModel.mockReturnValue(
      mockModel([toolStep("searchProducts", { searchTerm: "hammer" }), textStep("Found a hammer")])
    );
    const chunks = parseStream((await ask()).text);
    const output = chunks.find((chunk) => chunk.type === "tool-output-available")?.output;
    expect(output).toMatchObject({ total: 1, products: [{ name: "Hammer", price: 5 }] });
  });

  it("counts requests and tokens without storing the address", async () => {
    await ask();
    await ask();
    const rows = await prisma.assistantUsage.findMany();
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row).toMatchObject({ requests: 2, inputTokens: 20, outputTokens: 10 });
    expect(rows.map((row) => row.scope)).toContain("total");
    expect(JSON.stringify(rows)).not.toContain("203.0.113.1");
  });

  it("answers 429 over the visitor's limit, for that visitor only", async () => {
    config.assistant_daily_limit_per_visitor = 1;
    expect((await ask()).status).toBe(200);
    const model = mockModel([textStep("no")]);
    mocks.getAssistantModel.mockReturnValue(model);
    expect((await ask()).status).toBe(429);
    expect(model.doStreamCalls).toHaveLength(0);
    expect((await ask("203.0.113.2")).status).toBe(200);
  });

  it("answers 429 to everyone over the site's limit", async () => {
    config.assistant_daily_limit_total = 1;
    expect((await ask()).status).toBe(200);
    expect((await ask("203.0.113.3")).status).toBe(429);
    // The refused request used up nothing.
    expect(await prisma.assistantUsage.count()).toBe(2);
  });

  it("lets parallel requests use exactly the allowance", async () => {
    config.assistant_daily_limit_per_visitor = 5;
    const statuses = (await Promise.all(Array.from({ length: 12 }, () => ask()))).map((res) => res.status);
    expect(statuses.filter((status) => status === 200)).toHaveLength(5);
    expect(statuses.filter((status) => status === 429)).toHaveLength(7);

    await prisma.assistantUsage.deleteMany();
    config.assistant_daily_limit_total = 4;
    config.assistant_daily_limit_per_visitor = 100;
    const mixed = await Promise.all(Array.from({ length: 10 }, (_, i) => ask(`198.51.100.${i}`)));
    expect(mixed.filter((res) => res.status === 200)).toHaveLength(4);
  });

  it("deletes counts older than 30 days on the first request of a day", async () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    await prisma.assistantUsage.createMany({
      data: [
        { day: daysAgo(40), scope: "total", requests: 1 },
        { day: daysAgo(10), scope: "total", requests: 1 },
      ],
    });
    await ask();
    expect(await prisma.assistantUsage.count({ where: { scope: "total" } })).toBe(2);
  });
});
