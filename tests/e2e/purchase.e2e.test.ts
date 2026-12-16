import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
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

// Stripe is the only external service on the purchase path. Replace it so the suite
// never calls the network, and record what the app asked Stripe for.
const stripeMock = vi.hoisted(() => ({
  createPaymentIntent: vi.fn(async () => ({ client_secret: "pi_e2e_secret" })),
}));
vi.mock("stripe", () => ({
  default: class {
    paymentIntents = { create: stripeMock.createPaymentIntent };
  },
}));

let admin: TTestUser;
let vendor: TTestUser;
let otherVendor: TTestUser;
let customer: TTestUser;
let otherCustomer: TTestUser;
let shop: { id: string };
let product: { id: string; price: number };

beforeAll(async () => {
  await resetDatabase();
  admin = await createAdmin();
  vendor = await registerAndLogin("Vendor");
  otherVendor = await registerAndLogin("Vendor");
  customer = await registerAndLogin("Customer", "Carla Customer");
  otherCustomer = await registerAndLogin("Customer");
  shop = await createShop(vendor, "Purchase Shop");
  const category = await createCategory(admin, "Kitchen");
  product = await createProduct(vendor, { shopId: shop.id, categoryId: category.id, name: "Kettle", price: 25 });
});
afterAll(() => prisma.$disconnect());

describe("cart", () => {
  it("adds a product to the cart, and adding it again bumps the quantity", async () => {
    const first = await api()
      .post("/api/cart")
      .set(customer.auth)
      .send({ userId: customer.id, productId: product.id, qty: 1 });
    expect(first.status).toBe(201);
    expect(first.body.data.qty).toBe(1);

    const second = await api()
      .post("/api/cart")
      .set(customer.auth)
      .send({ userId: customer.id, productId: product.id, qty: 1 });
    expect(second.body.data).toMatchObject({ id: first.body.data.id, qty: 2 });

    const update = await api().patch(`/api/cart/${first.body.data.id}`).set(customer.auth).send({ qty: 5 });
    expect(update.body.data.qty).toBe(5);
  });

  it("requires a login", async () => {
    const res = await api().post("/api/cart").send({ userId: customer.id, productId: product.id, qty: 1 });
    expect(res.status).toBe(401);
  });

  // Known bug: getAllCartFromDB has no where clause, so everyone sees every cart.
  it.fails("shows a customer only their own cart items", async () => {
    await api()
      .post("/api/cart")
      .set(otherCustomer.auth)
      .send({ userId: otherCustomer.id, productId: product.id, qty: 1 });

    const res = await api().get("/api/cart").set(customer.auth);
    const owners = res.body.data.map((c: { userId: string }) => c.userId);
    expect(owners.every((id: string) => id === customer.id)).toBe(true);
  });
});

describe("order, payment and review", () => {
  let orderId: string;

  it("a customer places an order and sees it in their orders", async () => {
    const res = await api().post("/api/order").set(customer.auth).send([{ productId: product.id, qty: 2 }]);
    expect(res.status).toBe(201);
    expect(res.body.data.count).toBe(1);

    const mine = await api().get("/api/order/my-order").set(customer.auth);
    expect(mine.body.data).toHaveLength(1);
    expect(mine.body.data[0]).toMatchObject({
      userId: customer.id,
      qty: 2,
      status: "Processing",
      product: { id: product.id, name: "Kettle" },
    });
    orderId = mine.body.data[0].id;
  });

  it("the vendor sees the order for their shop; other vendors don't", async () => {
    const shopOrders = await api().get("/api/order/my-shop-order").set(vendor.auth);
    expect(shopOrders.body.data.map((o: { id: string }) => o.id)).toEqual([orderId]);

    const others = await api().get("/api/order/my-shop-order").set(otherVendor.auth);
    expect(others.body.data).toEqual([]);
  });

  it("the vendor marks the order delivered", async () => {
    const res = await api().patch(`/api/order/${orderId}`).set(vendor.auth).send({ status: "Delivered" });
    expect(res.status).toBe(200);

    const mine = await api().get("/api/order/my-order").set(customer.auth);
    expect(mine.body.data[0].status).toBe("Delivered");
  });

  // Known bug: changeOrderStatusIntoDb has no ownership check, and the body is not validated.
  it.fails("does not let an unrelated customer change someone else's order", async () => {
    const res = await api().patch(`/api/order/${orderId}`).set(otherCustomer.auth).send({ status: "Cancelled" });
    expect(res.body.success).toBe(false);
  });

  it("payment creates a Stripe intent in cents and records a transaction for the shop", async () => {
    stripeMock.createPaymentIntent.mockClear();

    const res = await api()
      .post("/api/order/payment")
      .set(customer.auth)
      .send({ amount: 57.5, name: "Carla Customer", productId: product.id });
    expect(res.status).toBe(200);
    expect(res.body.data.clientSecret).toBe("pi_e2e_secret");
    expect(stripeMock.createPaymentIntent).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 5750, currency: "usd" }),
    );

    const tx = await prisma.transaction.findMany({ where: { userId: customer.id } });
    expect(tx).toHaveLength(1);
    expect(tx[0]).toMatchObject({ shopId: shop.id });
  });

  it("transactions show up for the customer, the shop's vendor and the admin", async () => {
    const mine = await api().get("/api/transaction/my-transaction").set(customer.auth);
    expect(mine.body.data).toHaveLength(1);

    const shopTx = await api().get(`/api/transaction/my-shop-transaction/${shop.id}`).set(vendor.auth);
    expect(shopTx.body.data).toHaveLength(1);

    const all = await api().get("/api/transaction").set(admin.auth);
    expect(all.body.data).toHaveLength(1);

    const asCustomer = await api().get("/api/transaction").set(customer.auth);
    expect(asCustomer.status).toBe(401);
  });

  it("a customer reviews a product they bought, and the review is public", async () => {
    const res = await api()
      .post("/api/review")
      .set(customer.auth)
      .send({ productId: product.id, orderId, rating: 4.5, description: "Boils fast" });
    expect(res.status).toBe(201);

    const reviews = await api().get(`/api/review/${product.id}`);
    expect(reviews.body.data).toHaveLength(1);
    expect(reviews.body.data[0]).toMatchObject({
      rating: 4.5,
      description: "Boils fast",
      user: { name: "Carla Customer" },
    });

    const single = await api().get(`/api/product/${product.id}`);
    expect(single.body.data.Reviews).toEqual([{ rating: 4.5 }]);
  });

  it("a customer who never bought the product cannot review it", async () => {
    const res = await api()
      .post("/api/review")
      .set(otherCustomer.auth)
      .send({ productId: product.id, orderId, rating: 1, description: "Never bought it" });
    expect(res.body.success).toBe(false);
    expect(await prisma.review.count({ where: { userId: otherCustomer.id } })).toBe(0);
  });
});

describe("following shops", () => {
  it("a customer follows and unfollows a shop", async () => {
    const follow = await api().post(`/api/shop/follow/${shop.id}`).set(customer.auth);
    expect(follow.status).toBe(200);

    const followed = await api().get(`/api/shop/check-follow/${shop.id}`).set(customer.auth);
    expect(followed.body.data).toMatchObject({ userId: customer.id, shopId: shop.id });

    const shops = await api().get("/api/shop");
    const listed = shops.body.data.find((s: { id: string }) => s.id === shop.id);
    expect(listed.followedShop).toHaveLength(1);

    const unfollow = await api().delete(`/api/shop/unfollow/${shop.id}`).set(customer.auth);
    expect(unfollow.status).toBe(200);

    const after = await api().get(`/api/shop/check-follow/${shop.id}`).set(customer.auth);
    expect(after.body.data).toBeNull();
  });
});
