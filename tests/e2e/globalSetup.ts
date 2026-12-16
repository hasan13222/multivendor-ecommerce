import { execSync } from "node:child_process";

/**
 * Runs once before the e2e suite: checks that E2E_DATABASE_URL points at a disposable
 * database, then applies every Prisma migration to it.
 */
export default function setup() {
  const url = process.env.E2E_DATABASE_URL;
  if (!url) {
    throw new Error(
      "E2E_DATABASE_URL is not set. Point it at a disposable Postgres database whose name contains 'test', " +
        "e.g. postgresql://postgres:postgres@localhost:5432/ecommerce_test",
    );
  }

  const dbName = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
  if (!/test/i.test(dbName)) {
    throw new Error(
      `Refusing to run e2e tests against database "${dbName}": its name must contain "test", ` +
        "because the suite deletes every row in every table.",
    );
  }

  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url, PRISMA_HIDE_UPDATE_MESSAGE: "1" },
  });
}
