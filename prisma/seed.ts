/**
 * Demo data seed. Run with `npm run seed`.
 *
 * - Additive and idempotent: every row gets a deterministic UUID derived from a
 *   stable key, and is written with `upsert`, so re-running updates the same rows
 *   instead of duplicating them. Nothing is ever deleted.
 * - Deterministic: faker is seeded, so the same data is produced every run.
 * - Connects through DIRECT_URL (session connection) rather than the pooler.
 */
import { createHash } from "crypto";
import bcrypt from "bcrypt";
import { faker } from "@faker-js/faker";
import {
  CouponStatus,
  DiscountType,
  OrderStatus,
  PrismaClient,
  Role,
} from "@prisma/client";
import config from "../src/app/config";

faker.seed(42);

const prisma = new PrismaClient({
  datasources: { db: { url: config.direct_url || config.database_url } },
});

export const DEMO_PASSWORD = "Demo@123";

/** Stable UUID (v4-shaped) from a key, e.g. id("product", 3). */
const id = (...parts: (string | number)[]): string => {
  const h = createHash("md5").update(`demo:${parts.join(":")}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

const image = (key: string, w = 600, h = 600) =>
  `https://picsum.photos/seed/${key}/${w}/${h}`;

const CATEGORIES = [
  "Electronics",
  "Fashion",
  "Home & Living",
  "Beauty",
  "Sports",
  "Books",
];

const COUPONS = [
  { name: "Welcome Offer", code: "WELCOME10", discount: 10 },
  { name: "Flash Sale", code: "FLASH20", discount: 20 },
  { name: "Big Spender", code: "SAVE50", discount: 50 },
  { name: "Expired Promo", code: "OLD2023", discount: 15, status: CouponStatus.Invalid },
];

const VENDOR_COUNT = 4;
const CUSTOMER_COUNT = 10;
const PRODUCTS_PER_SHOP = 10;

async function seedUsers(hashedPassword: string) {
  const users = [
    { key: "admin", name: "Demo Admin", email: "admin@demo.com", role: Role.Admin },
    ...Array.from({ length: VENDOR_COUNT }, (_, i) => ({
      key: `vendor-${i + 1}`,
      name: faker.person.fullName(),
      email: `vendor${i + 1}@demo.com`,
      role: Role.Vendor,
    })),
    ...Array.from({ length: CUSTOMER_COUNT }, (_, i) => ({
      key: `customer-${i + 1}`,
      name: faker.person.fullName(),
      email: `customer${i + 1}@demo.com`,
      role: Role.Customer,
    })),
  ];

  for (const u of users) {
    const data = { name: u.name, email: u.email, password: hashedPassword, role: u.role };
    // Upsert by email (unique) so an existing account with that email is reused.
    await prisma.auth.upsert({
      where: { email: u.email },
      create: { id: id("auth", u.key), ...data },
      update: data,
    });
  }

  // Read back real ids (a pre-existing account may have a different id).
  const byEmail = await prisma.auth.findMany({
    where: { email: { in: users.map((u) => u.email) } },
    select: { id: true, email: true, role: true },
  });
  return {
    vendors: byEmail.filter((u) => u.role === Role.Vendor).sort((a, b) => a.email.localeCompare(b.email)),
    customers: byEmail.filter((u) => u.role === Role.Customer).sort((a, b) => a.email.localeCompare(b.email)),
  };
}

async function main() {
  const salt = Number(config.bcrypt_salt_rounds) || 10;
  const hashedPassword = await bcrypt.hash(DEMO_PASSWORD, salt);

  // 1. Users
  const { vendors, customers } = await seedUsers(hashedPassword);

  // 2. Categories
  const categoryIds = [];
  for (const name of CATEGORIES) {
    const cid = id("category", name);
    await prisma.category.upsert({ where: { id: cid }, create: { id: cid, name }, update: { name } });
    categoryIds.push(cid);
  }

  // 3. Shops: vendors 1–2 get two shops, the rest one.
  const shops: { id: string; userId: string }[] = [];
  vendors.forEach((v, vi) => {
    const count = vi < 2 ? 2 : 1;
    for (let s = 0; s < count; s++) shops.push({ id: id("shop", vi, s), userId: v.id });
  });
  for (const shop of shops) {
    const data = {
      userId: shop.userId,
      name: `${faker.company.name()} Store`,
      logo: image(`logo-${shop.id}`, 200, 200),
      description: faker.company.catchPhrase(),
    };
    await prisma.shop.upsert({ where: { id: shop.id }, create: { id: shop.id, ...data }, update: data });
  }

  // 4. Products
  const products: { id: string; shopId: string; price: number; discount: number }[] = [];
  for (const [si, shop] of shops.entries()) {
    for (let p = 0; p < PRODUCTS_PER_SHOP; p++) {
      const pid = id("product", si, p);
      const price = faker.number.int({ min: 5, max: 500 }) * 10;
      const hasDiscount = faker.datatype.boolean({ probability: 0.6 });
      const discount = hasDiscount ? Math.round((price * faker.number.int({ min: 5, max: 30 })) / 100) : 0;
      const data = {
        shopId: shop.id,
        categoryId: categoryIds[(si + p) % categoryIds.length],
        name: faker.commerce.productName(),
        description: faker.commerce.productDescription(),
        long_description: faker.lorem.paragraphs(3),
        code: `DEMO-${si + 1}${String(p + 1).padStart(2, "0")}`,
        images: [1, 2, 3].map((n) => image(`${pid}-${n}`)),
        price,
        discount,
        discountType: hasDiscount && p % 4 === 0 ? DiscountType.Flash : DiscountType.Regular,
        // Roughly 1 in 10 out of stock.
        stock: p % 10 === 9 ? 0 : faker.number.int({ min: 5, max: 150 }),
      };
      await prisma.product.upsert({ where: { id: pid }, create: { id: pid, ...data }, update: data });
      products.push({ id: pid, shopId: shop.id, price, discount });
    }
  }

  // 5. Coupons
  for (const c of COUPONS) {
    const cid = id("coupon", c.code);
    const data = { name: c.name, code: c.code, discount: c.discount, status: c.status ?? CouponStatus.Active };
    await prisma.coupon.upsert({ where: { id: cid }, create: { id: cid, ...data }, update: data });
  }

  // 6. Follows and carts
  for (const [ci, customer] of customers.entries()) {
    for (const shop of faker.helpers.arrayElements(shops, { min: 1, max: 3 })) {
      await prisma.followedShop.upsert({
        where: { userId_shopId: { userId: customer.id, shopId: shop.id } },
        create: { userId: customer.id, shopId: shop.id },
        update: {},
      });
    }
    if (ci % 2 === 0) {
      for (const product of faker.helpers.arrayElements(products, { min: 1, max: 3 })) {
        const qty = faker.number.int({ min: 1, max: 3 });
        await prisma.cart.upsert({
          where: { userId_productId: { userId: customer.id, productId: product.id } },
          create: { id: id("cart", customer.id, product.id), userId: customer.id, productId: product.id, qty },
          update: { qty },
        });
      }
    }
  }

  // 7–9. Orders, with a transaction each and a review on delivered ones.
  const statuses = [
    ...Array(6).fill(OrderStatus.Delivered),
    ...Array(2).fill(OrderStatus.Processing),
    OrderStatus.Cancelled,
  ] as OrderStatus[];
  let orderCount = 0;
  let reviewCount = 0;
  for (const [ci, customer] of customers.entries()) {
    const n = faker.number.int({ min: 2, max: 5 });
    for (let o = 0; o < n; o++) {
      const oid = id("order", ci, o);
      const product = faker.helpers.arrayElement(products);
      const qty = faker.number.int({ min: 1, max: 3 });
      const status = faker.helpers.arrayElement(statuses);
      const createdAt = faker.date.recent({ days: 90 });
      const orderData = { userId: customer.id, productId: product.id, qty, status, createdAt };
      await prisma.order.upsert({ where: { id: oid }, create: { id: oid, ...orderData }, update: orderData });
      orderCount++;

      const tid = id("transaction", ci, o);
      const txData = {
        userId: customer.id,
        shopId: product.shopId,
        amount: (product.price - product.discount) * qty,
        createdAt,
      };
      await prisma.transaction.upsert({ where: { id: tid }, create: { id: tid, ...txData }, update: txData });

      if (status === OrderStatus.Delivered) {
        const rid = id("review", ci, o);
        const reviewData = {
          orderId: oid,
          userId: customer.id,
          productId: product.id,
          rating: faker.helpers.arrayElement([3, 3.5, 4, 4, 4.5, 5, 5]),
          description: faker.lorem.sentences({ min: 1, max: 3 }),
          createdAt: faker.date.between({ from: createdAt, to: new Date() }),
        };
        await prisma.review.upsert({ where: { id: rid }, create: { id: rid, ...reviewData }, update: reviewData });
        reviewCount++;
      }
    }
  }

  // 10. Contact messages and newsletter sign-ups
  for (let i = 0; i < 5; i++) {
    const cid = id("contact", i);
    const data = { name: faker.person.fullName(), email: faker.internet.email(), message: faker.lorem.paragraph() };
    await prisma.contact.upsert({ where: { id: cid }, create: { id: cid, ...data }, update: data });
    const nid = id("newsletter", i);
    const email = faker.internet.email();
    await prisma.newsletter.upsert({ where: { id: nid }, create: { id: nid, email }, update: { email } });
  }

  console.log("Demo data seeded:");
  console.table({
    users: 1 + vendors.length + customers.length,
    categories: categoryIds.length,
    shops: shops.length,
    products: products.length,
    coupons: COUPONS.length,
    orders: orderCount,
    transactions: orderCount,
    reviews: reviewCount,
  });
  console.log(`Logins: admin@demo.com, vendor1-${VENDOR_COUNT}@demo.com, customer1-${CUSTOMER_COUNT}@demo.com / ${DEMO_PASSWORD}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
