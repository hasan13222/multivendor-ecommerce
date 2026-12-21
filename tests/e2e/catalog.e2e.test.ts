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
let otherVendor: TTestUser;
let customer: TTestUser;
let shop: { id: string };
let electronics: { id: string; name: string };
let books: { id: string; name: string };

beforeAll(async () => {
  await resetDatabase();
  admin = await createAdmin();
  vendor = await registerAndLogin("Vendor", "Vera Vendor");
  otherVendor = await registerAndLogin("Vendor", "Otto Vendor");
  customer = await registerAndLogin("Customer");
  shop = await createShop(vendor, "Vera's Gadgets");
  electronics = await createCategory(admin, "Electronics");
  books = await createCategory(admin, "Books");
});
afterAll(() => prisma.$disconnect());

describe("shops", () => {
  it("a vendor creates a shop that belongs to them", async () => {
    const mine = await api().get("/api/shop/shop/mine").set(vendor.auth);
    expect(mine.status).toBe(200);
    expect(mine.body.data).toMatchObject({ id: shop.id, userId: vendor.id, status: "White" });

    const publicView = await api().get(`/api/shop/${shop.id}`);
    expect(publicView.body.data.name).toBe("Vera's Gadgets");
  });

  it("a customer cannot create a shop", async () => {
    const res = await api().post("/api/shop").set(customer.auth).send({ name: "Nope" });
    expect(res.status).toBe(403);
  });

  it("only the owner can update a shop", async () => {
    const other = await api().patch(`/api/shop/${shop.id}`).set(otherVendor.auth).send({ name: "Hijacked" });
    expect(other.status).toBe(403);

    const owner = await api()
      .patch(`/api/shop/${shop.id}`)
      .set(vendor.auth)
      .send({ description: "Gadgets and gizmos" });
    expect(owner.status).toBe(200);
    expect(owner.body.data).toMatchObject({ name: "Vera's Gadgets", description: "Gadgets and gizmos" });
  });
});

describe("categories", () => {
  it("only an admin can create categories, and anyone can list them", async () => {
    const asVendor = await api().post("/api/category").set(vendor.auth).send({ name: "Toys" });
    expect(asVendor.status).toBe(403);

    const list = await api().get("/api/category");
    expect(list.status).toBe(200);
    expect(list.body.data.map((c: { name: string }) => c.name).sort()).toEqual(["Books", "Electronics"]);
  });

  it("an admin can set, change and remove a category image", async () => {
    const created = await api()
      .post("/api/category")
      .set(admin.auth)
      .send({ name: "Toys", image: "https://i.ibb.co/a/toys.png" });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ name: "Toys", image: "https://i.ibb.co/a/toys.png" });
    const toysId = created.body.data.id;

    const badImage = await api().patch(`/api/category/${toysId}`).set(admin.auth).send({ image: "toys.png" });
    expect(badImage.status).toBe(400);
    expect(badImage.body.success).toBe(false);
    expect(badImage.body.errorSources.map((e: { path: string }) => e.path)).toEqual(["image"]);

    const changed = await api()
      .patch(`/api/category/${toysId}`)
      .set(admin.auth)
      .send({ image: "https://i.ibb.co/b/toys.png" });
    expect(changed.status).toBe(200);
    expect(changed.body.data).toMatchObject({ name: "Toys", image: "https://i.ibb.co/b/toys.png" });

    const list = await api().get("/api/category");
    expect(list.body.data.find((c: { id: string }) => c.id === toysId).image).toBe("https://i.ibb.co/b/toys.png");

    const cleared = await api().patch(`/api/category/${toysId}`).set(admin.auth).send({ image: null });
    expect(cleared.body.data).toMatchObject({ name: "Toys", image: null });

    await api().delete(`/api/category/${toysId}`).set(admin.auth);
  });
});

describe("products", () => {
  let phone: { id: string };
  let laptop: { id: string };
  let novel: { id: string };

  beforeAll(async () => {
    phone = await createProduct(vendor, { shopId: shop.id, categoryId: electronics.id, name: "Smart Phone", price: 300 });
    laptop = await createProduct(vendor, { shopId: shop.id, categoryId: electronics.id, name: "Laptop Pro", price: 1200 });
    novel = await createProduct(vendor, { shopId: shop.id, categoryId: books.id, name: "Mystery Novel", price: 15 });
  });

  it("refuses to delete a category that still has products", async () => {
    const res = await api().delete(`/api/category/${books.id}`).set(admin.auth);
    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/1 product still uses this category/);

    const list = await api().get("/api/category");
    expect(list.body.data.map((c: { id: string }) => c.id)).toContain(books.id);
  });

  it("returns 404 when deleting a category that does not exist", async () => {
    const res = await api().delete("/api/category/00000000-0000-0000-0000-000000000000").set(admin.auth);
    expect(res.status).toBe(404);
  });

  it("lists products publicly with category and pagination meta", async () => {
    const res = await api().get("/api/product");
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(3);
    expect(res.body.meta.total).toBe(3);
    expect(res.body.data[0].category).toHaveProperty("name");
  });

  it("searches by name, case-insensitively", async () => {
    const res = await api().get("/api/product").query({ searchTerm: "laptop" });
    expect(res.body.data.map((p: { id: string }) => p.id)).toEqual([laptop.id]);
  });

  it("filters by category and price range", async () => {
    const byCategory = await api().get("/api/product").query({ category: "Books" });
    expect(byCategory.body.data.map((p: { id: string }) => p.id)).toEqual([novel.id]);

    const byPrice = await api().get("/api/product").query({ minPrice: 100, maxPrice: 500 });
    expect(byPrice.body.data.map((p: { id: string }) => p.id)).toEqual([phone.id]);
  });

  it("sorts by price either way, and rejects an unknown sort", async () => {
    const ids = (res: { body: { data: { id: string }[] } }) => res.body.data.map((p) => p.id);

    const cheapest = await api().get("/api/product").query({ sort: "price_asc" });
    expect(ids(cheapest)).toEqual([novel.id, phone.id, laptop.id]);

    const dearest = await api().get("/api/product").query({ sort: "price_desc" });
    expect(ids(dearest)).toEqual([laptop.id, phone.id, novel.id]);

    const empty = await api().get("/api/product").query({ sort: "" });
    expect(empty.status).toBe(200);

    const bad = await api().get("/api/product").query({ sort: "random" });
    expect(bad.status).toBe(400);
  });

  it("paginates with limit and page", async () => {
    const page1 = await api().get("/api/product").query({ limit: 2, page: 1 });
    const page2 = await api().get("/api/product").query({ limit: 2, page: 2 });

    expect(page1.body.data).toHaveLength(2);
    expect(page2.body.data).toHaveLength(1);
    expect(page2.body.meta).toMatchObject({ total: 3, limit: 2 });
    const ids = [...page1.body.data, ...page2.body.data].map((p: { id: string }) => p.id);
    expect(new Set(ids).size).toBe(3);
  });

  it("returns one product with its shop and category, and cart products by id", async () => {
    const single = await api().get(`/api/product/${phone.id}`);
    expect(single.body.data).toMatchObject({
      id: phone.id,
      name: "Smart Phone",
      shop: { id: shop.id },
      category: { name: "Electronics" },
    });

    const cart = await api().post("/api/product/cart").send([phone.id, novel.id]);
    expect(cart.body.data.map((p: { id: string }) => p.id).sort()).toEqual([phone.id, novel.id].sort());
  });

  it("lists a shop's products", async () => {
    const res = await api().get(`/api/product/shop/${shop.id}`);
    expect(res.body.data).toHaveLength(3);
  });

  it("rejects an invalid product body with field errors", async () => {
    const res = await api()
      .post("/api/product")
      .set(vendor.auth)
      .send({ shopId: shop.id, name: "No price" });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    const paths = res.body.errorSources.map((e: { path: string }) => e.path);
    expect(paths).toEqual(expect.arrayContaining(["categoryId", "price", "stock"]));
  });

  it("only the owning vendor can update or delete a product", async () => {
    const otherUpdate = await api().patch(`/api/product/${phone.id}`).set(otherVendor.auth).send({ price: 1 });
    expect(otherUpdate.status).toBe(403);
    const otherDelete = await api().delete(`/api/product/${phone.id}`).set(otherVendor.auth);
    expect(otherDelete.status).toBe(403);

    const ownerUpdate = await api().patch(`/api/product/${phone.id}`).set(vendor.auth).send({ price: 275 });
    expect(ownerUpdate.status).toBe(200);
    expect(ownerUpdate.body.data.price).toBe(275);
  });

  it("a vendor deletes their own product", async () => {
    const temp = await createProduct(vendor, { shopId: shop.id, categoryId: books.id, name: "Temp", price: 1 });
    const res = await api().delete(`/api/product/${temp.id}`).set(vendor.auth);
    expect(res.status).toBe(200);
    expect(await prisma.product.findUnique({ where: { id: temp.id } })).toBeNull();
  });

  it("a customer cannot create products", async () => {
    const res = await api()
      .post("/api/product")
      .set(customer.auth)
      .send({ shopId: shop.id, categoryId: books.id, name: "X", code: "X", price: 1, discount: 0, stock: 1 });
    expect(res.status).toBe(403);
  });

  it("does not let a vendor add a product to another vendor's shop", async () => {
    const res = await api()
      .post("/api/product")
      .set(otherVendor.auth)
      .send({ shopId: shop.id, categoryId: books.id, name: "Intruder", code: "INT", price: 1, discount: 0, stock: 1 });
    expect(res.body.success).toBe(false);
  });
});

describe("blacklisted shops", () => {
  it("hides a blacklisted shop's products and blocks new ones", async () => {
    const shady = await createShop(otherVendor, "Shady Shop");
    const item = await createProduct(otherVendor, { shopId: shady.id, categoryId: books.id, name: "Shady Book", price: 9 });

    const status = await api()
      .patch(`/api/shop/change-shop-status/${shady.id}`)
      .set(admin.auth)
      .send({ status: "Black" });
    expect(status.status).toBe(200);
    expect(status.body.data.status).toBe("Black");

    const list = await api().get("/api/product");
    expect(list.body.data.map((p: { id: string }) => p.id)).not.toContain(item.id);

    const create = await api()
      .post("/api/product")
      .set(otherVendor.auth)
      .send({ shopId: shady.id, categoryId: books.id, name: "More", code: "M", price: 1, discount: 0, stock: 1 });
    expect(create.body.success).toBe(false);
  });

  it("only an admin can change a shop's status", async () => {
    const res = await api()
      .patch(`/api/shop/change-shop-status/${shop.id}`)
      .set(vendor.auth)
      .send({ status: "Black" });
    expect(res.status).toBe(403);
  });
});

describe("coupons", () => {
  beforeAll(async () => {
    await prisma.coupon.createMany({
      data: [
        { name: "Ten off", code: "TEN", discount: 10, status: "Active" },
        { name: "Twenty off", code: "TWENTY", discount: 20, status: "Active" },
        { name: "Expired", code: "OLD", discount: 50, status: "Invalid" },
      ],
    });
  });

  it("looks a coupon up by the code in the query string", async () => {
    const res = await api().get("/api/coupon").query({ code: "TWENTY" });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ code: "TWENTY", discount: 20 });
  });

  it("returns no coupon for an unknown or inactive code", async () => {
    const unknown = await api().get("/api/coupon").query({ code: "NOPE" });
    expect(unknown.status).toBe(200);
    expect(unknown.body.data).toBeNull();

    const inactive = await api().get("/api/coupon").query({ code: "OLD" });
    expect(inactive.body.data).toBeNull();
  });
});
