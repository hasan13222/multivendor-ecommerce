import bcrypt from "bcrypt";
import request from "supertest";
import app from "../../src/app";
import { prisma } from "../../src/app/constants/prismaClient";

export { prisma };
export const api = () => request(app);

const TABLES = [
  "Review",
  "Order",
  "Cart",
  "Transaction",
  "followedShop",
  "Product",
  "Shop",
  "Category",
  "Coupon",
  "Contact",
  "Newsletter",
  "AssistantUsage",
  "Auth",
];

/** Deletes every row in every table. Call it in beforeAll of each e2e file. */
export const resetDatabase = async () => {
  const list = TABLES.map((t) => `"${t}"`).join(", ");
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} CASCADE`);
};

export const PASSWORD = "secret-pass-123!";

let counter = 0;
export const uniqueEmail = (prefix: string) => `${prefix}-${Date.now()}-${++counter}@e2e.test`;

export type TTestUser = {
  id: string;
  email: string;
  token: string;
  refreshToken: string;
  /** `{ Authorization: "Bearer <token>" }`, ready for `.set(...)`. */
  auth: { Authorization: string };
};

export const login = async (email: string, password = PASSWORD): Promise<TTestUser> => {
  const res = await api().post("/api/auth/login").send({ email, password });
  if (res.status !== 200) {
    throw new Error(`Login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  }
  const { user, token, refreshToken } = res.body.data;
  return { id: user.id, email, token, refreshToken, auth: { Authorization: `Bearer ${token}` } };
};

/** Registers a Customer or Vendor through the public API and logs them in. */
export const registerAndLogin = async (role: "Customer" | "Vendor", name = `${role} User`) => {
  const email = uniqueEmail(role.toLowerCase());
  const res = await api().post("/api/auth/register").send({ name, email, password: PASSWORD, role });
  if (res.status !== 201) {
    throw new Error(`Register failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return login(email);
};

/** Admins can't self-register, so insert one directly and log in through the API. */
export const createAdmin = async () => {
  const email = uniqueEmail("admin");
  await prisma.auth.create({
    data: {
      name: "Admin User",
      email,
      role: "Admin",
      password: await bcrypt.hash(PASSWORD, Number(process.env.SALT)),
    },
  });
  return login(email);
};

export const createShop = async (vendor: TTestUser, name = "Test Shop") => {
  const res = await api().post("/api/shop").set(vendor.auth).send({ name, description: "A shop" });
  if (res.status !== 201) throw new Error(`Create shop failed: ${JSON.stringify(res.body)}`);
  return res.body.data as { id: string; userId: string; name: string };
};

export const createCategory = async (admin: TTestUser, name: string) => {
  const res = await api().post("/api/category").set(admin.auth).send({ name });
  if (res.status !== 201) throw new Error(`Create category failed: ${JSON.stringify(res.body)}`);
  return res.body.data as { id: string; name: string };
};

type TProductInput = {
  shopId: string;
  categoryId: string;
  name: string;
  price: number;
  stock?: number;
  code?: string;
  description?: string;
};

export const createProduct = async (vendor: TTestUser, input: TProductInput) => {
  const res = await api()
    .post("/api/product")
    .set(vendor.auth)
    .send({
      discount: 0,
      stock: 10,
      code: `CODE-${++counter}`,
      description: `${input.name} description`,
      images: ["https://example.com/img.png"],
      ...input,
    });
  if (res.status !== 201) throw new Error(`Create product failed: ${JSON.stringify(res.body)}`);
  return res.body.data as { id: string; shopId: string; name: string; price: number };
};
