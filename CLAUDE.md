# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Technology

- Node + Express 4 REST API in TypeScript (`strict`, CommonJS, target es2016), compiled by `tsc` from `src/` to `dist/`.
- PostgreSQL via Prisma 5 (`prisma/schema.prisma`). `npm install` runs `prisma generate` automatically.
- Zod for request validation, JWT (`jsonwebtoken`) for auth, bcrypt, Stripe (payment intents), Nodemailer (Gmail SMTP).
- Deployed on Vercel from `src/server.ts`: `@vercel/node` compiles the TypeScript at deploy time (see `vercel.json`).
- Dev server: `npm run dev` (ts-node-dev, port from `PORT`, default 5000).
- Demo data: `npm run seed` runs `prisma/seed.ts` (additive, idempotent upserts with fixed UUIDs; connects via `DIRECT_URL`). All demo logins use password `Demo@123` (`admin@demo.com`, `vendor1-4@demo.com`, `customer1-10@demo.com`). Ask before seeding the `.env` (hosted) database.

## Architecture

- `src/app.ts` sets up `trust proxy`, helmet, CORS (`config.cors_origins`), JSON parsing (1 MB limit), mounts all routes under `/api`, then `notFoundHandler` and `globalErrorHandler`.
- Feature modules live in `src/app/modules/<name>/`, each with `<name>.route.ts`, `<name>.controller.ts`, `<name>.service.ts` and optionally `<name>.validation.ts`.
- Each new module's router must be registered in the `moduleRouters` array in `src/app/routes/index.ts`.
- Layering: route → middleware (`verifyToken`, `validateRequest`) → controller → service → Prisma. Only services talk to Prisma; controllers handle HTTP only.
- Use the shared Prisma client from `src/app/constants/prismaClient.ts`; never create another `new PrismaClient()`.
- Env vars are read only through `src/app/config/index.ts`, never `process.env` directly elsewhere. Required: `DATABASE_URL`, `DIRECT_URL`, `ACCESS_TOKEN_SECRET_KEY`, `REFRESH_TOKEN_SECRET_KEY`, `ACCESS_TOKEN_EXPIRY_TIME`, `REFRESH_TOKEN_EXPIRY_TIME`, `SALT`, `NODE_ENV`, `STRIPE_SECRET_KEY`, `SMTP_PASSWORD`. `assertConfig()` (called from `server.ts`) refuses to start without `DATABASE_URL`, the two token secrets or `STRIPE_SECRET_KEY`, and warns about the rest. Optional: `CLIENT_URL` (frontend origin, used in reset links and the default CORS list), `CORS_ORIGINS` (comma-separated, overrides the CORS list), `STRIPE_WEBHOOK_SECRET` (needed for `POST /api/order/webhook`), `SMTP_USER` + `SMTP_PASSWORD` (Gmail sender; without them reset emails are skipped and logged), `PORT`, and the Eco AI settings `GEMINI_API_KEY`, `GEMINI_MODEL` (default `gemini-3.6-flash`), `ASSISTANT_DAILY_LIMIT_PER_VISITOR` (200) and `ASSISTANT_DAILY_LIMIT_TOTAL` (3000).
- Password reset uses single-use tokens from `utils/resetToken.ts`, accepted only by `verifyResetToken()`; `verifyToken` rejects them.
- Auth: `verifyToken(...roles: Role[])` checks the Bearer token, loads the active, non-deleted `Auth` user and sets `req.user` (JWT payload + `id`, with `role` from the database). It answers 401 for a missing/bad/expired token or an inactive account, and 403 for a wrong role. `verifyToken()` with no roles means any logged-in user. Roles come from the Prisma `Role` enum (`Admin`, `Vendor`, `Customer`).

## Checkout

- The server prices every order (`order/order.pricing.ts`): current product prices, 15% VAT and the coupon, in integer cents. Never accept prices or totals from the client.
- `POST /order/quote` prices a cart; `POST /order/checkout` creates the Stripe PaymentIntent and `Pending` orders; `POST /order/confirm-payment` and the Stripe webhook (`POST /api/order/webhook`, mounted in `app.ts` before `express.json()` because it needs the raw body) call `fulfilPaymentIntoDB`, which is idempotent: it marks orders `Paid`, takes stock and records one transaction per shop.
- Order lists only show `paymentStatus: "Paid"` orders. Use the shared `stripe` client from `utils/stripe.ts`.

## Eco AI assistant

- `POST /api/assistant/chat` (`modules/assistant/`) streams replies from Gemini through the Vercel AI SDK (`ai`, `@ai-sdk/google`; both ESM-only, loaded with `require` on Node 22). Without `GEMINI_API_KEY` it answers 503 and the storefront falls back to keyword search: **removing the key is how to turn the assistant off**.
- The endpoint is public and ignores any token, so tools in `tools/server.ts` may only be public reads. Tools in `tools/client.ts` have no `execute`: the browser runs them (cart, checkout summary, navigation). Never add a tool that places, pays for or changes an order.
- Tool output shapes are in `tools/outputs.ts`. The storefront has its own copy, and both repos test against the same `tests/fixtures/assistant-tool-outputs.json`: change all of them together.
- The conversation comes from the browser and is validated, not trusted (`assistant.validation.ts`). Limits are in `assistant.limits.ts`. Daily counts per visitor (hashed address) and for the site are in the `AssistantUsage` table and answer 429; rows are kept for 30 days.
- Never log or store message text. Each request logs one `assistant {...}` line: id, outcome, duration, tools, token counts.
- Tests replace `assistant.model.ts` with `MockLanguageModelV4` (`tests/assistant.helpers.ts`). `npm run eval:assistant` plays customer scenarios against the real model: it needs `GEMINI_API_KEY` and an `E2E_DATABASE_URL` whose name contains `test`, costs money, and is not part of CI. Run it after changing the instructions, a tool description or the model.

## Conventions

- Controllers: wrap in `catchAsync`, respond only via `sendResponse(res, { status, message, data, meta? })` using `StatusCodes` from `http-status-codes`.
- Errors: `throw new AppError(StatusCodes.X, "message")`, never a bare `Error` (that becomes a 500). Let `globalErrorHandler` format them; it also maps Zod (400), Prisma P2002/P2003 (409), P2025 (404) and JWT errors (401), and hides unexpected 500 messages outside development. Don't build error JSON in controllers.
- Each module exports one object per layer: `export const <name>Routes = router`, `<name>Controller = { ... }`, `<name>Services = { ... }`, `<name>Validations = { ... }`.
- Service function names end with their DB action, e.g. `createOrderIntoDB`, `getMyOrderFromDB`.
- Zod schemas wrap the payload in `body` (and optionally `query`): `z.object({ body: ... })`. `validateRequest` replaces `req.body`/`req.query` with the parsed result, so unknown keys are stripped: list every field a route accepts. It doesn't validate params.
- Never take an owner id (`userId`) from the body: use `req.user.id`. Use `assertCanManageShop` (`utils/shopAccess.ts`) for vendor-or-admin shop ownership.
- Rich-text HTML (e.g. `long_description`) must go through `sanitizeRichText` before it is saved.
- List queries usually sort by `orderBy: { createdAt: "desc" }`.
- Schema changes: edit `prisma/schema.prisma`, then `npx prisma migrate dev --name <snake_case_description>`. Never edit an existing migration under `prisma/migrations/`.

## Workflow

- Branch off `main` and open a PR into `main`. Never commit directly to `main`.
- PR descriptions must follow `.github/pull_request_template.md`: `# Description`, `## Evidence` (test output, plus `curl` checks for endpoint changes), `# Type of change` with the matching box ticked. `gh pr create --body` skips the template, so fill it in yourself.
- Use Conventional Commits (`feat:`, `fix:`, `refactor:`, `test:`, `chore:`, …). Older history is informal, so don't copy its style.

## Guardrails

- **Only TypeScript is committed.** `dist/` is build output and is git-ignored; never commit it. Vercel builds from `src/` itself.
- Never commit `.env` or put secrets, keys or credentials in source. Add new settings to `config/index.ts` and read them from env.
- Don't use `prisma migrate reset` or `db push`, and don't run any destructive SQL, against `DATABASE_URL` without asking first. It may point at a shared or hosted database.
- Users are soft-deleted (`isDeleted`), and `status` must be `Active`. Respect these flags in queries; don't hard-delete users.
- Put `authLimiter` / `formLimiter` (`middleware/rateLimit.ts`, skipped when `NODE_ENV=test`) on new unauthenticated endpoints that accept credentials or free text.
- List endpoints must cap their page size (see `MAX_PRODUCT_LIMIT`) and validate query strings with a `query` schema.
- Protect every new mutating route with `verifyToken(...)` using the narrowest roles that work. Check ownership in the service (e.g. that a vendor's shop belongs to `req.user.id`), not just the role.
- Lint with `npm run lint` (flat config in `eslint.config.mjs`). Don't add new lint errors. Lint errors fail CI. Existing warnings are known. Prettier has no config, so don't reformat files you aren't otherwise changing.

## Testing

- Vitest + Supertest. Tests live in the top-level `tests/` folder (`tests/**/*.test.ts`), **never in `src/`**. `tsconfig.json` only includes `src`, so tests are never compiled into `dist/`.
- `npm test` runs once; `npm run test:watch` watches; run a single file with `npx vitest run tests/auth.test.ts`.
- Import the Express app with `import app from "../src/app"` and call it via `request(app)`. Don't start the server.
- Test env vars are set in `vitest.config.mts`. The `test` CI job has no database, so unit tests must not need a live DB (stick to routing, auth rejection, validation and error shape), or must mock `prisma` from `src/app/constants/prismaClient`.
- E2E tests live in `tests/e2e/*.e2e.test.ts` and run with `npm run test:e2e` (config: `vitest.e2e.config.mts`; `npm test` excludes them). They drive the real app against a real Postgres database:
  - Set `E2E_DATABASE_URL` to a **disposable** database whose name contains `test` (e.g. `postgresql://postgres:postgres@localhost:5432/ecommerce_test`). `tests/e2e/globalSetup.ts` refuses any other name, runs `prisma migrate deploy`, and each file truncates every table in `beforeAll`. Never point it at the `.env` database.
  - Files run one at a time (shared DB). Use the helpers in `tests/e2e/helpers.ts` (`registerAndLogin`, `createAdmin`, `createShop`, `createCategory`, `createProduct`, `resetDatabase`).
  - Stripe is replaced with `vi.mock("stripe", ...)` in `purchase.e2e.test.ts` (intents and webhook signatures are simulated), and email with `vi.mock` of `utils/sendEmail` in `security.e2e.test.ts`. Never call real external services from e2e tests.
  - Known bugs are recorded as `it.fails`. When you fix one, flip it to `it`.
- CI (`.github/workflows/ci.yml`) runs on push to `main` and on PRs. Job `test`: `npm ci` → lint → build (type-check) → `npm test`. Job `e2e`: a Postgres 16 service container, then `npm run test:e2e`.
- Before finishing a change, run `npm run lint`, `npm run build` and `npm test` (and `npm run test:e2e` if you have a test database). For endpoints that need the DB, also check them by hand against `npm run dev` with `curl`, and say which ones you checked.
