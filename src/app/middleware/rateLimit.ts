import rateLimit from "express-rate-limit";
import config from "../config";

/**
 * Slows down password guessing and form spam. Counts are kept in memory per server
 * instance, so on serverless hosting this is a speed bump, not a hard limit.
 * Disabled in tests, which log in many times from one address.
 */
const limiter = (limit: number, windowMinutes: number) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skip: () => config.node_env === "test",
    message: { success: false, message: "Too many requests, please try again later." },
  });

/** Login, register, refresh and password reset. */
export const authLimiter = limiter(20, 15);
/** Contact form and newsletter sign-up. */
export const formLimiter = limiter(10, 60);
/** Eco AI chat. The hard daily limits live in assistant.usage.ts. */
export const assistantLimiter = limiter(20, 1);
