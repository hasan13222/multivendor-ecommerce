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

/** Assistant messages, which cost money: per account when logged in, else per address. Runs after optionalAuth. */
export const aiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: (req) => (req.user ? 60 : 20),
  keyGenerator: (req) => (req.user ? `user:${req.user.id}` : `ip:${req.ip}`),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => config.node_env === "test",
  message: { success: false, message: "You're sending messages too quickly. Please try again later." },
});
