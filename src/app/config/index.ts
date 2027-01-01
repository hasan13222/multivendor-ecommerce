import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.join(process.cwd(), ".env") });

const DEFAULT_CLIENT_URL = "https://multivendor-ecommerce-frontend-gilt.vercel.app";

const list = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const DEFAULT_AI_RUN_TIMEOUT_MS = 45_000;

const config = {
  port: process.env.PORT,
  database_url: process.env.DATABASE_URL,
  direct_url: process.env.DIRECT_URL,
  bcrypt_salt_rounds: process.env.SALT,
  node_env: process.env.NODE_ENV,
  access_token_secret: process.env.ACCESS_TOKEN_SECRET_KEY,
  refresh_token_secret: process.env.REFRESH_TOKEN_SECRET_KEY,
  access_token_expires_in: process.env.ACCESS_TOKEN_EXPIRY_TIME,
  refresh_token_expires_in: process.env.REFRESH_TOKEN_EXPIRY_TIME,
  stripe_secret: process.env.STRIPE_SECRET_KEY,
  stripe_webhook_secret: process.env.STRIPE_WEBHOOK_SECRET,
  smtp_user: process.env.SMTP_USER,
  smtp_password: process.env.SMTP_PASSWORD,
  /** The storefront's origin, used in emailed links. */
  client_url: process.env.CLIENT_URL || DEFAULT_CLIENT_URL,
  /** Origins allowed by CORS: CORS_ORIGINS (comma-separated), else localhost and CLIENT_URL. */
  cors_origins: list(process.env.CORS_ORIGINS).length
    ? list(process.env.CORS_ORIGINS)
    : ["http://localhost:5173", process.env.CLIENT_URL || DEFAULT_CLIENT_URL],
  ai: {
    /** Off without a key and a model name, or when AI_ENABLED=false (the kill switch). */
    enabled:
      process.env.AI_ENABLED?.trim().toLowerCase() !== "false" &&
      Boolean(process.env.OPENAI_API_KEY && process.env.AI_MODEL),
    openai_api_key: process.env.OPENAI_API_KEY,
    model: process.env.AI_MODEL,
    /** One assistant turn is stopped after this long. Keep it below the host's function limit. */
    run_timeout_ms: Number(process.env.AI_RUN_TIMEOUT_MS) || DEFAULT_AI_RUN_TIMEOUT_MS,
  },
};

// The server can't work at all without these.
const REQUIRED = {
  DATABASE_URL: config.database_url,
  ACCESS_TOKEN_SECRET_KEY: config.access_token_secret,
  REFRESH_TOKEN_SECRET_KEY: config.refresh_token_secret,
  STRIPE_SECRET_KEY: config.stripe_secret,
};

// Features degrade without these, so they only warn.
const RECOMMENDED = {
  ACCESS_TOKEN_EXPIRY_TIME: config.access_token_expires_in,
  REFRESH_TOKEN_EXPIRY_TIME: config.refresh_token_expires_in,
  SALT: config.bcrypt_salt_rounds,
  STRIPE_WEBHOOK_SECRET: config.stripe_webhook_secret,
  SMTP_USER: config.smtp_user,
  SMTP_PASSWORD: config.smtp_password,
};

/** Called once at startup (server.ts): fail fast on missing secrets instead of at request time. */
export const assertConfig = () => {
  const missing = Object.entries(REQUIRED).filter(([, value]) => !value).map(([name]) => name);
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }
  const unset = Object.entries(RECOMMENDED).filter(([, value]) => !value).map(([name]) => name);
  if (unset.length) {
    console.warn(`Environment variables not set (some features will not work): ${unset.join(", ")}`);
  }
};

export default config;
