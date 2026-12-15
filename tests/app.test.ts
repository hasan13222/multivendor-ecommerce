import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../src/app";

describe("app", () => {
  it("GET / returns the welcome message", async () => {
    const res = await request(app).get("/");
    expect(res.status).toBe(200);
    expect(res.text).toContain("Multi Vendor Ecommerce");
  });

  it("unknown route returns 404 with the not-found shape", async () => {
    const res = await request(app).get("/api/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ success: false, message: "Route not found" });
  });
});
