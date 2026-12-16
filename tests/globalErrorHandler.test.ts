import express from "express";
import request from "supertest";
import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { globalErrorHandler } from "../src/app/middleware/globalErrorHandler";

const appThrowing = (error: unknown) => {
  const app = express();
  app.get("/", () => {
    throw error;
  });
  app.use(globalErrorHandler);
  return app;
};

const prismaError = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError("raw prisma message", { code, clientVersion: "5", meta });

describe("globalErrorHandler", () => {
  it.each([
    ["P2002", 409],
    ["P2025", 404],
    ["P2003", 409],
  ])("maps Prisma %s to %i without leaking the raw message", async (code, status) => {
    const res = await request(appThrowing(prismaError(code, { target: ["email"] }))).get("/");
    expect(res.status).toBe(status);
    expect(res.body.success).toBe(false);
    expect(res.body.message).not.toContain("raw prisma message");
  });

  it("hides unexpected error messages outside development", async () => {
    const res = await request(appThrowing(new Error("db password is hunter2"))).get("/");
    expect(res.status).toBe(500);
    expect(res.body.message).toBe("Something went wrong");
    expect(res.body.stack).toBeNull();
  });
});
