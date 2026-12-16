import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.join(process.cwd(), ".env") });
export default {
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
  smtp_password: process.env.SMTP_PASSWORD,
  // Defaults to the sender the app has always used, until SMTP_USER is set.
  smtp_user: process.env.SMTP_USER || "jamil8305@gmail.com",
  client_url: process.env.CLIENT_URL || "https://multivendor-ecommerce-frontend-gilt.vercel.app",
};
