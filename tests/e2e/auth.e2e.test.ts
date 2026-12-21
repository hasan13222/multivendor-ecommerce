import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  api,
  createAdmin,
  login,
  PASSWORD,
  prisma,
  registerAndLogin,
  resetDatabase,
  uniqueEmail,
  type TTestUser,
} from "./helpers";

beforeAll(resetDatabase);
afterAll(() => prisma.$disconnect());

describe("register and login", () => {
  it("registers a customer, logs in and uses the token on a protected route", async () => {
    const email = uniqueEmail("customer");
    const register = await api()
      .post("/api/auth/register")
      .send({ name: "Jane", email, password: PASSWORD, role: "Customer" });

    expect(register.status).toBe(201);
    expect(register.body.data).toMatchObject({ email, name: "Jane", role: "Customer", status: "Active" });
    // The password hash is never sent back.
    expect(register.body.data).not.toHaveProperty("password");
    // The stored password is a bcrypt hash, never the plain text.
    const stored = await prisma.auth.findUniqueOrThrow({ where: { email } });
    expect(stored.password).not.toBe(PASSWORD);
    expect(stored.password).toMatch(/^\$2[aby]\$/);

    const loginRes = await api().post("/api/auth/login").send({ email, password: PASSWORD });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.token).toEqual(expect.any(String));
    expect(loginRes.body.data.refreshToken).toEqual(expect.any(String));
    expect(loginRes.body.data.user).toMatchObject({ email, role: "Customer" });
    expect(loginRes.body.data.user).not.toHaveProperty("password");

    const orders = await api()
      .get("/api/order/my-order")
      .set("Authorization", `Bearer ${loginRes.body.data.token}`);
    expect(orders.status).toBe(200);
    expect(orders.body.data).toEqual([]);
  });

  it("refuses to register an Admin through the public endpoint", async () => {
    const res = await api()
      .post("/api/auth/register")
      .send({ name: "Mallory", email: uniqueEmail("mallory"), password: PASSWORD, role: "Admin" });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errorSources.map((e: { path: string }) => e.path)).toContain("role");
    expect(await prisma.auth.count({ where: { role: "Admin" } })).toBe(0);
  });

  it("refuses a second account with the same email", async () => {
    const email = uniqueEmail("dupe");
    const body = { name: "Dupe", email, password: PASSWORD, role: "Customer" };
    expect((await api().post("/api/auth/register").send(body)).status).toBe(201);

    const second = await api().post("/api/auth/register").send(body);
    expect(second.body.success).toBe(false);
    expect(second.status).toBe(409);
    expect(second.body.message).toBe("An account with this email already exists");
    expect(await prisma.auth.count({ where: { email } })).toBe(1);
  });

  it("rejects a wrong password and an unknown email without issuing a token", async () => {
    const user = await registerAndLogin("Customer");

    const wrongPassword = await api().post("/api/auth/login").send({ email: user.email, password: "nope" });
    expect(wrongPassword.body.success).toBe(false);
    expect(wrongPassword.body.data).toBeUndefined();

    const unknown = await api()
      .post("/api/auth/login")
      .send({ email: uniqueEmail("ghost"), password: PASSWORD });
    expect(unknown.body.success).toBe(false);
    expect(unknown.body.data).toBeUndefined();
  });

  it("answers a wrong password with 401, not 500", async () => {
    const user = await registerAndLogin("Customer");
    const res = await api().post("/api/auth/login").send({ email: user.email, password: "nope" });
    expect(res.status).toBe(401);
  });
});

describe("tokens and passwords", () => {
  it("issues a working access token from a refresh token", async () => {
    const user = await registerAndLogin("Customer");

    const res = await api().post("/api/auth/refresh-token").send({ refresh_token: user.refreshToken });
    expect(res.status).toBe(200);

    const orders = await api()
      .get("/api/order/my-order")
      .set("Authorization", `Bearer ${res.body.data.token}`);
    expect(orders.status).toBe(200);
  });

  it("answers a bad refresh token with 403, not 500", async () => {
    const res = await api().post("/api/auth/refresh-token").send({ refresh_token: "not-a-jwt" });
    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it("never sends a password hash from the admin user list", async () => {
    const admin = await createAdmin();
    await registerAndLogin("Customer");
    const res = await api().get("/api/auth").set(admin.auth);
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    for (const user of res.body.data) {
      expect(user).not.toHaveProperty("password");
    }
  });

  it("changes the password: the new one works and the old one stops working", async () => {
    const user = await registerAndLogin("Customer");
    const newPassword = "brand-new-pass-1!";

    const res = await api()
      .post("/api/auth/change-password")
      .set(user.auth)
      .send({ oldPassword: PASSWORD, newPassword });
    expect(res.status).toBe(200);

    await expect(login(user.email, newPassword)).resolves.toMatchObject({ email: user.email });
    const old = await api().post("/api/auth/login").send({ email: user.email, password: PASSWORD });
    expect(old.body.success).toBe(false);
  });

  it("does not change the password when the old one is wrong", async () => {
    const user = await registerAndLogin("Customer");

    const res = await api()
      .post("/api/auth/change-password")
      .set(user.auth)
      .send({ oldPassword: "wrong", newPassword: "whatever-1!" });
    expect(res.body.success).toBe(false);
    await expect(login(user.email)).resolves.toMatchObject({ email: user.email });
  });
});

describe("admin user management", () => {
  let admin: TTestUser;

  beforeAll(async () => {
    admin = await createAdmin();
  });

  it("lists users for an admin only, without admins in the list", async () => {
    const customer = await registerAndLogin("Customer");

    const asAdmin = await api().get("/api/auth").set(admin.auth);
    expect(asAdmin.status).toBe(200);
    const emails = asAdmin.body.data.map((u: { email: string }) => u.email);
    expect(emails).toContain(customer.email);
    expect(emails).not.toContain(admin.email);

    const asCustomer = await api().get("/api/auth").set(customer.auth);
    expect(asCustomer.status).toBe(403);
  });

  it("blocking a user invalidates their token and stops them logging in", async () => {
    const user = await registerAndLogin("Customer");

    const block = await api()
      .post(`/api/auth/change-account-status/${user.id}`)
      .set(admin.auth)
      .send({ status: "Blocked" });
    expect(block.status).toBe(200);
    expect(block.body.data.status).toBe("Blocked");

    const withOldToken = await api().get("/api/order/my-order").set(user.auth);
    expect(withOldToken.body.success).toBe(false);
    expect(withOldToken.status).toBe(401);

    const relogin = await api().post("/api/auth/login").send({ email: user.email, password: PASSWORD });
    expect(relogin.body.success).toBe(false);

    // Unblocking restores access.
    await api()
      .post(`/api/auth/change-account-status/${user.id}`)
      .set(admin.auth)
      .send({ status: "Active" });
    await expect(login(user.email)).resolves.toMatchObject({ id: user.id });
  });

  it("soft-deletes a user: the row stays, but they can't log in and drop out of the list", async () => {
    const user = await registerAndLogin("Vendor");

    const res = await api().post(`/api/auth/delete-account/${user.id}`).set(admin.auth);
    expect(res.status).toBe(200);

    const row = await prisma.auth.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.isDeleted).toBe(true);

    const relogin = await api().post("/api/auth/login").send({ email: user.email, password: PASSWORD });
    expect(relogin.body.success).toBe(false);

    const list = await api().get("/api/auth").set(admin.auth);
    expect(list.body.data.map((u: { id: string }) => u.id)).not.toContain(user.id);
  });

  it("does not let a vendor block another user", async () => {
    const vendor = await registerAndLogin("Vendor");
    const victim = await registerAndLogin("Customer");

    const res = await api()
      .post(`/api/auth/change-account-status/${victim.id}`)
      .set(vendor.auth)
      .send({ status: "Blocked" });
    expect(res.status).toBe(403);
    const row = await prisma.auth.findUniqueOrThrow({ where: { id: victim.id } });
    expect(row.status).toBe("Active");
  });
});

describe("error answers", () => {
  it("gives the same 401 answer for an unknown email and a wrong password", async () => {
    const user = await registerAndLogin("Customer");
    const wrong = await api().post("/api/auth/login").send({ email: user.email, password: "nope-nope" });
    const unknown = await api().post("/api/auth/login").send({ email: uniqueEmail("ghost"), password: "nope-nope" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.message).toBe(unknown.body.message);
  });

  it("answers a wrong old password with 400", async () => {
    const user = await registerAndLogin("Customer");
    const res = await api()
      .post("/api/auth/change-password")
      .set(user.auth)
      .send({ oldPassword: "wrong-one", newPassword: "whatever-1!" });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Old password is incorrect");
  });

  it("answers duplicates with 409 and missing records with 404, without query details", async () => {
    const email = uniqueEmail("dupe409");
    const body = { name: "Dupe", email, password: PASSWORD, role: "Customer" };
    await api().post("/api/auth/register").send(body);
    const dupe = await api().post("/api/auth/register").send(body);
    expect(dupe.status).toBe(409);
    expect(dupe.body.message).not.toMatch(/prisma|invocation/i);

    const admin = await createAdmin();
    const missing = await api()
      .post("/api/auth/delete-account/00000000-0000-0000-0000-000000000000")
      .set(admin.auth);
    expect(missing.status).toBe(404);
  });

  it("refuses a refresh token for a blocked account", async () => {
    const admin = await createAdmin();
    const user = await registerAndLogin("Customer");
    await api().post(`/api/auth/change-account-status/${user.id}`).set(admin.auth).send({ status: "Blocked" });
    const res = await api().post("/api/auth/refresh-token").send({ refresh_token: user.refreshToken });
    expect(res.status).toBe(403);
  });

  it("uses the current role from the database, not the token's", async () => {
    const user = await registerAndLogin("Customer");
    await prisma.auth.update({ where: { id: user.id }, data: { role: "Vendor" } });
    // The token still says Customer, but the account is now a Vendor.
    const res = await api().get("/api/shop/shop/mine").set(user.auth);
    expect(res.status).toBe(200);
  });
});
