import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  api,
  createAdmin,
  createCategory,
  createProduct,
  createShop,
  login,
  PASSWORD,
  prisma,
  registerAndLogin,
  resetDatabase,
  uniqueEmail,
  type TTestUser,
} from "./helpers";

// Capture the reset link instead of sending mail.
const mail = vi.hoisted(() => ({ sendEmail: vi.fn(async (_to: string, _link: string) => undefined) }));
vi.mock("../../src/app/utils/sendEmail", () => mail);

let admin: TTestUser;
let vendor: TTestUser;
let otherVendor: TTestUser;
let customer: TTestUser;
let shop: { id: string };
let category: { id: string };

beforeAll(async () => {
  await resetDatabase();
  admin = await createAdmin();
  vendor = await registerAndLogin("Vendor");
  otherVendor = await registerAndLogin("Vendor");
  customer = await registerAndLogin("Customer");
  shop = await createShop(vendor, "Secure Shop");
  category = await createCategory(admin, "Security");
});
afterAll(() => prisma.$disconnect());

const tokenFromLastEmail = () => {
  const link = mail.sendEmail.mock.calls.at(-1)?.[1] as string;
  return new URL(link).searchParams.get("token") as string;
};

describe("password reset", () => {
  it("answers the same way for known and unknown emails", async () => {
    mail.sendEmail.mockClear();
    const known = await api().post("/api/auth/forget-password").send({ email: customer.email });
    const unknown = await api().post("/api/auth/forget-password").send({ email: uniqueEmail("ghost") });

    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(known.body.message).toBe(unknown.body.message);
    expect(mail.sendEmail).toHaveBeenCalledTimes(1);
    expect(mail.sendEmail.mock.calls[0][0]).toBe(customer.email);
  });

  it("answers 404 for an unknown email and sends nothing", async () => {
    mail.sendEmail.mockClear();
    const res = await api().post("/api/auth/forget-password").send({ email: uniqueEmail("ghost") });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe("User not found with this email");
    expect(mail.sendEmail).not.toHaveBeenCalled();
  });

  it("answers 404 for a blocked user's email and sends nothing", async () => {
    const blocked = await registerAndLogin("Customer");
    await prisma.auth.update({ where: { id: blocked.id }, data: { status: "Blocked" } });
    mail.sendEmail.mockClear();

    const res = await api().post("/api/auth/forget-password").send({ email: blocked.email });
    expect(res.status).toBe(404);
    expect(mail.sendEmail).not.toHaveBeenCalled();
  });

  it("resets only the token's own user, once, and ignores an email in the body", async () => {
    const victim = await registerAndLogin("Customer");
    const requester = await registerAndLogin("Customer");
    await api().post("/api/auth/forget-password").send({ email: requester.email });
    const token = tokenFromLastEmail();

    const res = await api()
      .post("/api/auth/reset-password")
      .set("Authorization", `Bearer ${token}`)
      .send({ newPassword: "new-secret-1", email: victim.email });
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe(requester.email);

    await expect(login(requester.email, "new-secret-1")).resolves.toMatchObject({ id: requester.id });
    await expect(login(victim.email, PASSWORD)).resolves.toMatchObject({ id: victim.id });

    // The token is single-use: the password hash it was bound to has changed.
    const again = await api()
      .post("/api/auth/reset-password")
      .set("Authorization", `Bearer ${token}`)
      .send({ newPassword: "new-secret-2" });
    expect(again.status).toBe(401);
  });

  it("refuses a normal access token on reset, and a reset token everywhere else", async () => {
    const withAccess = await api()
      .post("/api/auth/reset-password")
      .set(customer.auth)
      .send({ newPassword: "whatever-1" });
    expect(withAccess.status).toBe(401);

    await api().post("/api/auth/forget-password").send({ email: customer.email });
    const resetToken = tokenFromLastEmail();
    const orders = await api().get("/api/order/my-order").set("Authorization", `Bearer ${resetToken}`);
    expect(orders.status).toBe(401);
  });
});

describe("request bodies are stripped to known fields", () => {
  it("ignores status and isDeleted on register", async () => {
    const email = uniqueEmail("sneaky");
    const res = await api()
      .post("/api/auth/register")
      .send({ email, password: PASSWORD, role: "Customer", status: "Blocked", isDeleted: true });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ status: "Active", isDeleted: false });
  });

  it("does not let a product move to another shop on update", async () => {
    const otherShop = await createShop(otherVendor, "Other Shop");
    const product = await createProduct(vendor, { shopId: shop.id, categoryId: category.id, name: "Pinned", price: 5 });

    const res = await api().patch(`/api/product/${product.id}`).set(vendor.auth).send({ shopId: otherShop.id, price: 6 });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ shopId: shop.id, price: 6 });
  });
});

describe("ownership", () => {
  it("only the shop's vendor or an admin can read its transactions", async () => {
    const asOwner = await api().get(`/api/transaction/my-shop-transaction/${shop.id}`).set(vendor.auth);
    expect(asOwner.status).toBe(200);

    const asOther = await api().get(`/api/transaction/my-shop-transaction/${shop.id}`).set(otherVendor.auth);
    expect(asOther.status).toBe(403);

    const asAdmin = await api().get(`/api/transaction/my-shop-transaction/${shop.id}`).set(admin.auth);
    expect(asAdmin.status).toBe(200);
  });

  it("cart items can only be changed by their owner", async () => {
    const product = await createProduct(vendor, { shopId: shop.id, categoryId: category.id, name: "Cart Item", price: 3 });
    const add = await api().post("/api/cart").set(customer.auth).send({ productId: product.id, qty: 1, userId: otherVendor.id });
    expect(add.status).toBe(201);
    expect(add.body.data.userId).toBe(customer.id);

    const intruder = await registerAndLogin("Customer");
    const update = await api().patch(`/api/cart/${add.body.data.id}`).set(intruder.auth).send({ qty: 9 });
    expect(update.status).toBe(404);
    const remove = await api().delete(`/api/cart/${add.body.data.id}`).set(intruder.auth);
    expect(remove.status).toBe(404);
  });

  it("a customer can cancel their own processing order but not mark it delivered", async () => {
    const product = await createProduct(vendor, { shopId: shop.id, categoryId: category.id, name: "Order Item", price: 4 });
    const order = await prisma.order.create({
      data: { userId: customer.id, productId: product.id, qty: 1, price: 4, paymentStatus: "Paid" },
    });
    await api().post("/api/order").set(customer.auth).send([{ productId: product.id, qty: 1 }]);
    const order = await prisma.order.findFirstOrThrow({ where: { userId: customer.id, productId: product.id } });

    const deliver = await api().patch(`/api/order/${order.id}`).set(customer.auth).send({ status: "Delivered" });
    expect(deliver.status).toBe(403);

    const cancel = await api().patch(`/api/order/${order.id}`).set(customer.auth).send({ status: "Cancelled" });
    expect(cancel.status).toBe(200);

    const again = await api().patch(`/api/order/${order.id}`).set(vendor.auth).send({ status: "Delivered" });
    expect(again.status).toBe(409);
  });

  it("rejects an empty checkout or a zero quantity", async () => {
    expect((await api().post("/api/order/checkout").set(customer.auth).send({ items: [] })).status).toBe(400);
    const zero = await api()
      .post("/api/order/checkout")
      .set(customer.auth)
      .send({ items: [{ productId: "x", qty: 0 }] });
    expect(zero.status).toBe(400);
  });

  it("no longer accepts unpaid orders or client-priced payments", async () => {
    expect((await api().post("/api/order").set(customer.auth).send([])).status).toBe(404);
    expect((await api().post("/api/order/payment").set(customer.auth).send({ amount: 1 })).status).toBe(404);
  });
});

describe("coupons", () => {
  it("only admins can list every coupon", async () => {
    expect((await api().get("/api/coupon/all")).status).toBe(401);
    expect((await api().get("/api/coupon/all").set(customer.auth)).status).toBe(401);
    expect((await api().get("/api/coupon/all").set(admin.auth)).status).toBe(200);
  });

  it("validates coupon bodies", async () => {
    const res = await api().post("/api/coupon").set(admin.auth).send({ name: "Bad", code: "BAD", discount: "lots" });
    expect(res.status).toBe(400);
  });
});

describe("rich text", () => {
  it("strips scripts and event handlers from long_description", async () => {
    const product = await createProduct(vendor, { shopId: shop.id, categoryId: category.id, name: "Rich", price: 7 });
    const res = await api()
      .patch(`/api/product/${product.id}`)
      .set(vendor.auth)
      .send({ long_description: '<p onclick="steal()">Hi</p><script>alert(1)</script><img src="x" onerror="steal()"><a href="javascript:steal()">x</a>' });
    expect(res.status).toBe(200);
    const html: string = res.body.data.long_description;
    expect(html).toContain("<p>Hi</p>");
    expect(html).not.toMatch(/script|onclick|onerror|javascript:/i);
  });
});

describe("public forms", () => {
  it("validates contact and newsletter bodies", async () => {
    expect((await api().post("/api/contact").send({ name: "A" })).status).toBe(400);
    expect((await api().post("/api/newsletter").send({ email: "nope" })).status).toBe(400);
    const ok = await api().post("/api/newsletter").send({ email: "reader@e2e.test", id: "forced-id" });
    expect(ok.status).toBe(201);
    expect(ok.body.data.id).not.toBe("forced-id");
  });
});
