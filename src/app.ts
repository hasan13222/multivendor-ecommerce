import express, { Application, Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import config from "./app/config";
import { notFoundHandler } from "./app/middleware/notFoundHandller";
import { globalErrorHandler } from "./app/middleware/globalErrorHandler";
import router from "./app/routes";
import { orderController } from "./app/modules/order/order.controller";

const app: Application = express();

// Behind Vercel's proxy: use the client's address (for rate limiting), not the proxy's.
app.set("trust proxy", 1);

// An API for another origin: allow cross-origin reads (CORS still decides who may call it).
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

// cors middleware
app.use(cors({ origin: config.cors_origins, credentials: true }));

// Stripe webhooks are verified against the raw body, so this route must come before express.json().
app.post("/api/order/webhook", express.raw({ type: "application/json" }), orderController.stripeWebhook);

// json parser
app.use(express.json({ limit: "1mb" }));

// application routes
app.use("/api", router);

// root route response
app.get("/", (req: Request, res: Response) => {
  res.send("Hello ! Welcome to Multi Vendor Ecommerce.");
});

// route not found handle
app.all("*", notFoundHandler);

// global error handler
app.use(globalErrorHandler);
export default app;
