import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    env: {
      NODE_ENV: "test",
      ACCESS_TOKEN_SECRET_KEY: "test-access-secret",
      STRIPE_SECRET_KEY: "sk_test_dummy",
    },
  },
});
