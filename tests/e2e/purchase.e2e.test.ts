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
const stripeMock = vi.hoisted(() => {
  let n = 0;
  const intents = new Map<string, { id: string; amount: number; status: string; amount_received: number }>();
  return {
    intents,
    create: vi.fn(async (params: { amount: number }) => {
      const id = `pi_e2e_${++n}`;
      intents.set(id, { id, amount: params.amount, status: "requires_payment_method", amount_received: 0 });
      return { id, client_secret: `${id}_secret` };
    }),
    retrieve: vi.fn(async (id: string) => intents.get(id)),
    cancel: vi.fn(async (id: string) => intents.get(id)),
    /** What Stripe does when the card is charged. */
    succeed: (id: string) => {
      const intent = intents.get(id)!;
      intent.status = "succeeded";
      intent.amount_received = intent.amount;
    },
    constructEvent: vi.fn((body: Buffer, signature: string) => {
      if (signature !== "valid-signature") throw new Error("bad signature");
      return JSON.parse(body.toString());
    }),
  };
});
vi.mock("stripe", () => ({
  default: class {
    paymentIntents = { create: stripeMock.create, retrieve: stripeMock.retrieve, cancel: stripeMock.cancel };
    webhooks = { constructEvent: stripeMock.constructEvent };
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

  it("shows a customer only their own cart items", async () => {
    await api()
      .post("/api/cart")
      .set(otherCustomer.auth)
      .send({ userId: otherCustomer.id, productId: product.id, qty: 1 });

    const res = await api().get("/api/cart").set(customer.auth);
    const owners = res.body.data.map((c: { userId: string }) => c.userId);
    expect(owners.every((id: string) => id === customer.id)).toBe(true);
  });
});

describe("checkout, payment and review", () => {
  let orderId: string;

  it("prices a cart on the server, ignoring any client-side price", async () => {
    const res = await api()
      .post("/api/order/quote")
      .set(customer.auth)
      .send({ items: [{ productId: product.id, qty: 2, price: 1 }] });
    expect(res.status).toBe(200);
    // 2 x $25 = $50, plus 15% VAT
    expect(res.body.data).toMatchObject({ subtotal: 50, vat: 7.5, discount: 0, total: 57.5 });
  });

  it("applies an active coupon and rejects an unknown one", async () => {
    await prisma.coupon.create({ data: { name: "Five", code: "FIVE", discount: 5 } });
    const ok = await api()
      .post("/api/order/quote")
      .set(customer.auth)
      .send({ items: [{ productId: product.id, qty: 2 }], couponCode: "FIVE" });
    expect(ok.body.data).toMatchObject({ discount: 5, total: 52.5, couponCode: "FIVE" });

    const bad = await api()
      .post("/api/order/quote")
      .set(customer.auth)
      .send({ items: [{ productId: product.id, qty: 2 }], couponCode: "NOPE" });
    expect(bad.status).toBe(400);
  });

  it("refuses more than the stock", async () => {
    const res = await api()
      .post("/api/order/quote")
      .set(customer.auth)
      .send({ items: [{ productId: product.id, qty: 11 }] });
    expect(res.status).toBe(409);
  });

  it("checkout charges the server's total in whole cents and keeps orders pending until paid", async () => {
    stripeMock.create.mockClear();
    const res = await api()
      .post("/api/order/checkout")
      .set(customer.auth)
      .send({ items: [{ productId: product.id, qty: 2 }], shipping: { name: "Carla Customer", city: "Dhaka" } });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ total: 57.5, clientSecret: expect.any(String) });
    expect(stripeMock.create).toHaveBeenCalledWith(expect.objectContaining({ amount: 5750, currency: "usd" }));

    // Not paid yet: nothing in the order lists, no transaction, stock untouched.
    expect((await api().get("/api/order/my-order").set(customer.auth)).body.data).toEqual([]);
    expect(await prisma.transaction.count()).toBe(0);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(10);

    // The client can't fake success: Stripe still says unpaid.
    const early = await api()
      .post("/api/order/confirm-payment")
      .set(customer.auth)
      .send({ paymentIntentId: res.body.data.paymentIntentId });
    expect(early.body.data).toMatchObject({ paid: false });

    stripeMock.succeed(res.body.data.paymentIntentId);
    const confirm = await api()
      .post("/api/order/confirm-payment")
      .set(customer.auth)
      .send({ paymentIntentId: res.body.data.paymentIntentId });
    expect(confirm.body.data).toMatchObject({ paid: true });

    const mine = await api().get("/api/order/my-order").set(customer.auth);
    expect(mine.body.data).toHaveLength(1);
    expect(mine.body.data[0]).toMatchObject({
      userId: customer.id,
      qty: 2,
      price: 25,
      status: "Processing",
      paymentStatus: "Paid",
      product: { id: product.id, name: "Kettle" },
    });
    orderId = mine.body.data[0].id;

    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(8);
    const tx = await prisma.transaction.findMany({ where: { userId: customer.id } });
    expect(tx).toHaveLength(1);
    expect(tx[0]).toMatchObject({ shopId: shop.id, amount: 58 });
  });

  it("the webhook fulfils a payment once, even if confirm already did", async () => {
    const res = await api()
      .post("/api/order/checkout")
      .set(otherCustomer.auth)
      .send({ items: [{ productId: product.id, qty: 1 }] });
    const intentId = res.body.data.paymentIntentId;
    stripeMock.succeed(intentId);

    const event = {
      type: "payment_intent.succeeded",
      data: { object: { id: intentId, amount_received: 2875 } },
    };
    const send = (signature: string) =>
      api()
        .post("/api/order/webhook")
        .set("stripe-signature", signature)
        .set("Content-Type", "application/json")
        .send(JSON.stringify(event));

    expect((await send("forged")).status).toBe(400);
    expect((await send("valid-signature")).status).toBe(200);
    expect((await send("valid-signature")).status).toBe(200);
    await api().post("/api/order/confirm-payment").set(otherCustomer.auth).send({ paymentIntentId: intentId });

    expect(await prisma.order.count({ where: { userId: otherCustomer.id, paymentStatus: "Paid" } })).toBe(1);
    expect(await prisma.transaction.count({ where: { userId: otherCustomer.id } })).toBe(1);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(7);
  });

  it("a declined card that is retried and then succeeds still places the order", async () => {
    const buyer = await registerAndLogin("Customer");
    const res = await api()
      .post("/api/order/checkout")
      .set(buyer.auth)
      .send({ items: [{ productId: product.id, qty: 1 }] });
    const intentId = res.body.data.paymentIntentId;
    const webhook = (type: string, amount = 0) =>
      api()
        .post("/api/order/webhook")
        .set("stripe-signature", "valid-signature")
        .set("Content-Type", "application/json")
        .send(JSON.stringify({ type, data: { object: { id: intentId, amount_received: amount } } }));

    await webhook("payment_intent.payment_failed");
    expect(await prisma.order.count({ where: { paymentIntentId: intentId, paymentStatus: "Pending" } })).toBe(1);

    stripeMock.succeed(intentId);
    await webhook("payment_intent.succeeded", 2875);
    expect(await prisma.order.count({ where: { paymentIntentId: intentId, paymentStatus: "Paid" } })).toBe(1);
  });

  it("a cancelled intent marks its orders Failed", async () => {
    const buyer = await registerAndLogin("Customer");
    const res = await api()
      .post("/api/order/checkout")
      .set(buyer.auth)
      .send({ items: [{ productId: product.id, qty: 1 }] });
    await api()
      .post("/api/order/webhook")
      .set("stripe-signature", "valid-signature")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ type: "payment_intent.canceled", data: { object: { id: res.body.data.paymentIntentId } } }));
    expect(await prisma.order.findFirstOrThrow({ where: { userId: buyer.id } })).toMatchObject({ paymentStatus: "Failed" });
  });

  it("another customer can't confirm someone else's payment", async () => {
    const res = await api()
      .post("/api/order/checkout")
      .set(customer.auth)
      .send({ items: [{ productId: product.id, qty: 1 }] });
    const other = await api()
      .post("/api/order/confirm-payment")
      .set(otherCustomer.auth)
      .send({ paymentIntentId: res.body.data.paymentIntentId });
    expect(other.status).toBe(404);
  });

  it("the vendor sees the paid order for their shop; other vendors don't", async () => {
    const shopOrders = await api().get("/api/order/my-shop-order").set(vendor.auth);
    expect(shopOrders.body.data.map((o: { id: string }) => o.id)).toContain(orderId);

    const others = await api().get("/api/order/my-shop-order").set(otherVendor.auth);
    expect(others.body.data).toEqual([]);
  });

  it("the vendor marks the order delivered", async () => {
    const res = await api().patch(`/api/order/${orderId}`).set(vendor.auth).send({ status: "Delivered" });
    expect(res.status).toBe(200);

    const mine = await api().get("/api/order/my-order").set(customer.auth);
    expect(mine.body.data.find((o: { id: string }) => o.id === orderId).status).toBe("Delivered");
  });

  it("does not let an unrelated customer change someone else's order", async () => {
    const res = await api().patch(`/api/order/${orderId}`).set(otherCustomer.auth).send({ status: "Cancelled" });
    expect(res.body.success).toBe(false);
  });

  it("transactions show up for the customer, the shop's vendor and the admin", async () => {
    const mine = await api().get("/api/transaction/my-transaction").set(customer.auth);
    expect(mine.body.data).toHaveLength(1);

    const shopTx = await api().get(`/api/transaction/my-shop-transaction/${shop.id}`).set(vendor.auth);
    expect(shopTx.body.data).toHaveLength(3);

    const all = await api().get("/api/transaction").set(admin.auth);
    expect(all.body.data).toHaveLength(3);

    const asCustomer = await api().get("/api/transaction").set(customer.auth);
    expect(asCustomer.status).toBe(403);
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
    const intruder = await registerAndLogin("Customer");
    const res = await api()
      .post("/api/review")
      .set(intruder.auth)
      .send({ productId: product.id, orderId, rating: 1, description: "Never bought it" });
    expect(res.body.success).toBe(false);
    expect(await prisma.review.count({ where: { userId: intruder.id } })).toBe(0);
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
    // Only a count is public, not who the followers are.
    expect(listed._count.followedShop).toBe(1);
    expect(listed).not.toHaveProperty("followedShop");

    // Following again is harmless.
    expect((await api().post(`/api/shop/follow/${shop.id}`).set(customer.auth)).status).toBe(200);

    const unfollow = await api().delete(`/api/shop/unfollow/${shop.id}`).set(customer.auth);
    expect(unfollow.status).toBe(200);

    const after = await api().get(`/api/shop/check-follow/${shop.id}`).set(customer.auth);
    expect(after.body.data).toBeNull();
  });
});
