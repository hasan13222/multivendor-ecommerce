import app from "./app";
import { Server } from "http";
import settings, { assertConfig } from "./app/config";

/**
 * Read by Vercel's build, which looks for exactly this name and shape: the seconds one request
 * may run. Assistant answers stream for up to AI_RUN_TIMEOUT_MS, which must stay below it.
 */
export const config = { maxDuration: 60 };

assertConfig();

const port = Number(settings.port) || 5000;
const server: Server = app.listen(port, () => {
  console.log(`Multi Vendor Ecommerce is listening on port ${port}`);
});

// A stray rejected promise should be logged, not take the whole server down.
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled promise rejection", reason);
});

// After an uncaught exception the process state is unknown: close cleanly, then exit.
process.on("uncaughtException", (error) => {
  console.error("Uncaught exception, shutting down", error);
  server.close(() => process.exit(1));
  setTimeout(() => process.exit(1), 5000).unref();
});
