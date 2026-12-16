import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
let vendor: TTestUser;
let customer: TTestUser;
let shop: { id: string };
let category: { id: string };
let product: { id: string };

beforeAll(async () => {
  await resetDatabase();
  admin = await createAdmin();
  vendor = await registerAndLogin("Vendor");
  customer = await registerAndLogin("Customer");
  shop = await createShop(vendor, "Hard Shop");
  category = await createCategory(admin, "Hardware");
  product = await createProduct(vendor, { shopId: shop.id, categoryId: category.id, name: "Hammer", price: 12 });
});
afterAll(() => prisma.$disconnect());

describe("http hardening", () => {
  it("sends security headers and allows the storefront origin", async () => {
    const res = await api().get("/").set("Origin", "http://localhost:5173");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:5173");

    const other = await api().get("/").set("Origin", "https://evil.example");
    expect(other.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("answers malformed JSON with 400", async () => {
    const res = await api().post("/api/auth/login").set("Content-Type", "application/json").send("{not json");
    expect(res.status).toBe(400);
  });
});

describe("product queries", () => {
  it("rejects a non-numeric price filter instead of failing with 500", async () => {
    const res = await api().get("/api/product").query({ minPrice: "abc" });
    expect(res.status).toBe(400);
  });

  it("treats empty filters as no filter and caps the page size", async () => {
    const res = await api().get("/api/product").query({ category: "", minPrice: "", limit: 999999 });
    expect(res.status).toBe(200);
    expect(res.body.meta.limit).toBe(1000);
  });

  it("answers an unknown product with 404", async () => {
    const res = await api().get("/api/product/00000000-0000-0000-0000-000000000000");
    expect(res.status).toBe(404);
  });

  it("rejects a non-array cart body", async () => {
    expect((await api().post("/api/product/cart").send({ ids: [] })).status).toBe(400);
  });
});

describe("reviews", () => {
  it("only reviews delivered, paid orders, once, with a 1-5 rating", async () => {
    const order = await prisma.order.create({
      data: { userId: customer.id, productId: product.id, qty: 1, price: 12, paymentStatus: "Paid" },
    });
    const review = (rating = 5) =>
      api().post("/api/review").set(customer.auth).send({ productId: product.id, orderId: order.id, rating });

    expect((await review()).status).toBe(403); // still Processing
    await prisma.order.update({ where: { id: order.id }, data: { status: "Delivered" } });

    expect((await review(6)).status).toBe(400);
    expect((await review()).status).toBe(201);
    expect((await review()).status).toBe(409);
  });
});

describe("shops", () => {
  it("a vendor can have only one shop", async () => {
    const res = await api().post("/api/shop").set(vendor.auth).send({ name: "Second Shop" });
    expect(res.status).toBe(409);
  });

  it("won't delete a shop that still has products", async () => {
    const res = await api().delete(`/api/shop/${shop.id}`).set(vendor.auth);
    expect(res.status).toBe(409);
  });

  it("deletes an empty shop with its followers", async () => {
    const other = await registerAndLogin("Vendor");
    const empty = await createShop(other, "Empty Shop");
    await api().post(`/api/shop/follow/${empty.id}`).set(customer.auth);
    const res = await api().delete(`/api/shop/${empty.id}`).set(other.auth);
    expect(res.status).toBe(200);
    expect(await prisma.shop.findUnique({ where: { id: empty.id } })).toBeNull();
  });

  it("an admin can manage any shop", async () => {
    const res = await api().patch(`/api/shop/${shop.id}`).set(admin.auth).send({ description: "Checked" });
    expect(res.status).toBe(200);
  });
});

describe("admin accounts", () => {
  it("can't be blocked or deleted through the API", async () => {
    const otherAdmin = await createAdmin();
    const block = await api()
      .post(`/api/auth/change-account-status/${otherAdmin.id}`)
      .set(admin.auth)
      .send({ status: "Blocked" });
    expect(block.status).toBe(403);
    const del = await api().post(`/api/auth/delete-account/${admin.id}`).set(admin.auth);
    expect(del.status).toBe(403);
  });
});
