import { defineConfig } from "vitest/config";

// End-to-end API tests: the real Express app talking to a real, disposable Postgres
// database through Prisma. Point E2E_DATABASE_URL at a database whose name contains
// "test" — every table is truncated between test files.
const databaseUrl = process.env.E2E_DATABASE_URL ?? "";

export default defineConfig({
  test: {
    include: ["tests/e2e/**/*.e2e.test.ts"],
    environment: "node",
    globalSetup: ["tests/e2e/globalSetup.ts"],
    // All files share one database, so run them one at a time.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
    env: {
      NODE_ENV: "test",
      DATABASE_URL: databaseUrl,
      DIRECT_URL: databaseUrl,
      ACCESS_TOKEN_SECRET_KEY: "e2e-access-secret",
      REFRESH_TOKEN_SECRET_KEY: "e2e-refresh-secret",
      ACCESS_TOKEN_EXPIRY_TIME: "1h",
      REFRESH_TOKEN_EXPIRY_TIME: "7d",
      // Low bcrypt cost keeps the suite fast.
      SALT: "4",
      STRIPE_SECRET_KEY: "sk_test_dummy",
      STRIPE_WEBHOOK_SECRET: "whsec_test",
      SMTP_PASSWORD: "unused",
    },
  },
});
