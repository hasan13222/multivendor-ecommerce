import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../src/app";

// Rejected before the database is touched, so no DB is needed.
describe("GET /api/coupon", () => {
  it("rejects a request with no code with 400", async () => {
    const res = await request(app).get("/api/coupon");
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ success: false, message: "Coupon code is required" });
  });

  it("rejects a blank code with 400", async () => {
    const res = await request(app).get("/api/coupon").query({ code: "   " });
    expect(res.status).toBe(400);
  });
});
