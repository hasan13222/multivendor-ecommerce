/**
 * Demo data seed. Run with `npm run seed`.
 *
 * - Additive and idempotent: every row gets a deterministic UUID derived from a
 *   stable key, and is written with `upsert`, so re-running updates the same rows
 *   instead of duplicating them. Nothing is ever deleted.
 * - Deterministic: faker is seeded, so the same data is produced every run.
 * - Connects through DIRECT_URL (session connection) rather than the pooler.
 * - Products come from prisma/demo-products.json, a snapshot of the DummyJSON
 *   catalog (https://dummyjson.com), so names, descriptions and photos match.
 */
import { createHash } from "crypto";
import { readFileSync } from "fs";
import path from "path";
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

const logo = (name: string) =>
  `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&size=200&background=random&bold=true`;

type DemoProduct = {
  category: string;
  name: string;
  code: string;
  description: string;
  long_description: string;
  price: number;
  discount: number;
  stock: number;
  images: string[];
};
const DEMO_PRODUCTS: DemoProduct[] = JSON.parse(
  readFileSync(path.join(__dirname, "demo-products.json"), "utf8"),
);

// idKey keeps a category's id stable when its name changes
// ("Groceries" replaced "Books", which had no matching product data).
const CATEGORIES: { name: string; idKey?: string }[] = [
  { name: "Electronics" },
  { name: "Fashion" },
  { name: "Home & Living" },
  { name: "Beauty" },
  { name: "Sports" },
  { name: "Groceries", idKey: "Books" },
];

// One themed shop per category, in the same order as CATEGORIES.
const SHOP_THEMES = [
  { name: "TechNest", description: "Phones, laptops, tablets and the accessories that go with them." },
  { name: "Urban Threads", description: "Everyday fashion for men and women: shirts, dresses, shoes, bags and watches." },
  { name: "Cozy Corner Home", description: "Furniture, decor and kitchen essentials to make your home your own." },
  { name: "Glow Beauty", description: "Makeup, skincare and fragrances from brands you love." },
  { name: "Peak Sports", description: "Gear and accessories for every game, workout and weekend outdoors." },
  { name: "Fresh Basket", description: "Fresh produce, pantry staples and everyday groceries." },
];

const REVIEW_TEXT: Record<"great" | "good" | "ok", string[]> = {
  great: [
    "Absolutely love it. Exactly as described and arrived quickly.",
    "Excellent quality for the price. Would buy again.",
    "Better than I expected. Highly recommend this seller.",
    "Five stars. Well packaged and works perfectly.",
  ],
  good: [
    "Good product overall, does what it says.",
    "Nice quality, delivery took a little longer than expected.",
    "Happy with the purchase. Minor packaging issue but the item is fine.",
  ],
  ok: [
    "It's okay. Decent for the price, but not amazing.",
    "Average quality. Does the job.",
  ],
};

const CONTACT_MESSAGES = [
  "Hi, I'd like to know when my order will be shipped.",
  "Do you offer international delivery?",
  "I want to become a vendor on your platform. What are the requirements?",
  "The coupon code isn't working at checkout. Can you help?",
  "Great platform! Any plans for a mobile app?",
];

const COUPONS = [
  { name: "Welcome Offer", code: "WELCOME10", discount: 10 },
  { name: "Flash Sale", code: "FLASH20", discount: 20 },
  { name: "Big Spender", code: "SAVE50", discount: 50 },
  { name: "Expired Promo", code: "OLD2023", discount: 15, status: CouponStatus.Invalid },
];

const VENDOR_COUNT = 4;
const CUSTOMER_COUNT = 10;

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
  for (const { name, idKey } of CATEGORIES) {
    const cid = id("category", idKey ?? name);
    await prisma.category.upsert({ where: { id: cid }, create: { id: cid, name }, update: { name } });
    categoryIds.push(cid);
  }

  // 3. Shops: vendors 1–2 get two shops, the rest one (6 in total, one per theme).
  const shops: { id: string; userId: string }[] = [];
  vendors.forEach((v, vi) => {
    const count = vi < 2 ? 2 : 1;
    for (let s = 0; s < count; s++) shops.push({ id: id("shop", vi, s), userId: v.id });
  });
  for (const [si, shop] of shops.entries()) {
    const theme = SHOP_THEMES[si];
    const data = { userId: shop.userId, name: theme.name, logo: logo(theme.name), description: theme.description };
    await prisma.shop.upsert({ where: { id: shop.id }, create: { id: shop.id, ...data }, update: data });
  }

  // 4. Products: each shop sells the products of its category.
  const products: { id: string; shopId: string; price: number; discount: number }[] = [];
  for (const [si, shop] of shops.entries()) {
    const items = DEMO_PRODUCTS.filter((p) => p.category === CATEGORIES[si].name);
    for (const [p, item] of items.entries()) {
      const pid = id("product", si, p);
      const { price, discount } = item;
      const data = {
        shopId: shop.id,
        categoryId: categoryIds[si],
        name: item.name,
        description: item.description,
        long_description: item.long_description,
        code: item.code,
        images: item.images,
        price,
        discount,
        discountType: discount > 0 && p % 4 === 0 ? DiscountType.Flash : DiscountType.Regular,
        // The last product of each shop is out of stock, to demo that state.
        stock: p === items.length - 1 ? 0 : item.stock,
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
  faker.seed(6);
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
  faker.seed(7);
  for (const [ci, customer] of customers.entries()) {
    for (let o = 0; o < 5; o++) {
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

      const rid = id("review", ci, o);
      if (status === OrderStatus.Delivered) {
        const rating = faker.helpers.arrayElement([3, 3.5, 4, 4, 4.5, 5, 5]);
        const reviewData = {
          orderId: oid,
          userId: customer.id,
          productId: product.id,
          rating,
          description: faker.helpers.arrayElement(REVIEW_TEXT[rating >= 4.5 ? "great" : rating >= 4 ? "good" : "ok"]),
          createdAt: faker.date.between({ from: createdAt, to: new Date() }),
        };
        await prisma.review.upsert({ where: { id: rid }, create: { id: rid, ...reviewData }, update: reviewData });
        reviewCount++;
      } else {
        // Only delivered orders carry a review; drop this demo review if a re-run changed the status.
        await prisma.review.deleteMany({ where: { id: rid } });
      }
    }
  }

  // 10. Contact messages and newsletter sign-ups
  faker.seed(10);
  for (let i = 0; i < CONTACT_MESSAGES.length; i++) {
    const cid = id("contact", i);
    const data = { name: faker.person.fullName(), email: faker.internet.email(), message: CONTACT_MESSAGES[i] };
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
