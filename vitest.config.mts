import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    // E2E tests need a real Postgres database: run them with `npm run test:e2e`.
    exclude: ["tests/e2e/**", "node_modules/**"],
    environment: "node",
    env: {
      NODE_ENV: "test",
      ACCESS_TOKEN_SECRET_KEY: "test-access-secret",
      STRIPE_SECRET_KEY: "sk_test_dummy",
    },
  },
});
