import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../src/app";

describe("verifyToken", () => {
  it("rejects a protected route without a token", async () => {
    const res = await request(app).get("/api/order/my-order");
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe("You are not authorized");
  });

  it("rejects an invalid token before touching the database", async () => {
    const res = await request(app)
      .get("/api/order/my-order")
      .set("Authorization", "Bearer not-a-real-jwt");
    expect(res.body.success).toBe(false);
    expect(res.status).not.toBe(200);
  });
});

describe("validateRequest", () => {
  it("returns zod errorSources for an invalid login body", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: "not-an-email" });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe("Validation error");
    const paths = res.body.errorSources.map((e: { path: string }) => e.path);
    expect(paths).toEqual(expect.arrayContaining(["email", "password"]));
  });
});
