# EcoHub audit (Phase 0)

Read from the source of both repos at backend `46bde68` and frontend `dc3acbc`. "FE" is `multivendor-ecommerce-frontend`, "BE" this repo.

## Backend

Express 4, Prisma 5, PostgreSQL, Zod 3.25.76, TypeScript 5.7, Node 22 in CI. Feature modules in `src/app/modules`, all mounted under `/api`.

| Module | Routes (access) |
|---|---|
| auth | `GET /` (Admin), `POST /register`, `/login`, `/refresh-token`, `/forget-password`, `/reset-password` (public, limited), `/change-password` (any user), `/change-account-status/:id`, `/delete-account/:id` (Admin) |
| product | `GET /`, `GET /:id`, `GET /shop/:shopId`, `POST /cart` (look up by ids), all public; `POST /`, `PATCH /:id`, `DELETE /:id` (Vendor, Admin) |
| shop | `GET /`, `GET /:id` (public); `POST /`, `PATCH /:id`, `DELETE /:id`, `GET /shop/mine` (Vendor, Admin); follow, unfollow, check-follow (any user); `PATCH /change-shop-status/:id` (Admin) |
| category | `GET /` (public); `POST`, `PATCH /:id`, `DELETE /:id` (Admin) |
| cart | `GET /`, `POST /`, `PATCH /:id`, `DELETE /:id` (any user) |
| order | `POST /quote`, `/checkout`, `/confirm-payment`, `GET /my-order`, `/my-shop-order` (any user); `PATCH /:id` (Vendor, Customer); `POST /webhook` (Stripe signature) |
| coupon | `GET /?code=` (public); `GET /all`, `POST`, `PATCH /:id`, `DELETE /:id` (Admin) |
| review | `GET /:productId` (public); `POST /` (any user, own delivered order) |
| transaction | `GET /` (Admin); `/my-transaction` (any user); `/my-shop-transaction/:shopId` (Vendor, Admin) |
| contact, newsletter | `POST /` (public, limited) |

**Auth.** Bearer JWT with email and role. `verifyToken` ignores the role in the token: it reloads the account from the database on every request and rejects blocked or deleted ones, so role changes apply at once. No cookies are used, so CSRF does not apply. Ownership checks are in the services: `assertCanManageShop` for shops and products, `userId` filters elsewhere. These services are safe to call from tools with a server-derived actor.

**Money.** `Product.price`, `Order.price`, `Coupon.discount` and `Transaction.amount` are whole US dollars (`Int`). `order.pricing.ts` computes in cents; VAT is 15%; `toQuoteResponse` returns dollars with decimals. `Product.discount` has **no defined meaning**: vendors can enter it, but the server never applies it and the storefront never shows it. Only the seed script treats it as dollars off. The agent must not mention it.

**Checkout.** `priceCart` prices from the database, then `checkoutIntoDB` creates a Stripe PaymentIntent and `Pending` orders, one row per product, grouped only by `paymentIntentId`. The browser confirms the card with Stripe Elements. `fulfilPaymentIntoDB` (from `confirm-payment` or the webhook) is idempotent: it marks orders `Paid`, takes stock, and records one transaction per shop.

- `checkoutIntoDB` itself has no idempotency key: two calls make two intents and two sets of pending orders.
- Stock is not reserved. A paid order for sold-out stock sets stock to 0 and logs a warning.
- Cancelling an order changes its status only. There is no refund and no restock.
- `changeOrderStatusIntoDb` checks and then updates, without a condition, so two concurrent changes can both pass.

**Schema gaps for the agent.** `Product` has no draft/published status, no version and no `updatedAt`. Orders know only Processing, Delivered and Cancelled. There are no addresses, no profile route and no analytics route. A vendor has one shop. Deleting a product that was ever ordered fails with 409.

**Visibility.** Products of blacklisted (`Black`) shops are hidden, but `GET /shop` and `GET /shop/:id` return blacklisted shops. Shop tools must filter `status: "White"`.

## The cart: browser only

The cart in use is **Redux plus `localStorage.cartItems`** (`{ productId, qty }[]`), written directly by `SingleProduct.tsx`, `Cart.tsx` and `CheckoutForm.tsx`. The FE never calls `/api/cart`; its `cartApi.ts` only looks up products through `/product/cart`. The BE `Cart` table and routes work but nothing in the UI uses them, so existing rows (for example from the seed) are unrelated to what people see.

- One shop per cart is enforced only in `SingleProduct.tsx`. Neither `cartServices` nor `priceCart` checks it.
- The UI refuses to add a product already in the cart; `createCartIntoDB` adds the quantities together.
- Logout clears the cart. Session expiry does not.
- The coupon is local state in `CheckoutForm`; it is not part of any cart.

## Frontend

Vite, React 18, Redux Toolkit, antd, Tailwind. Static hosting on Vercel, so it has no server of its own.

- **API client:** `redux/api/baseApi.ts` adds the token, refreshes it once on 401 and retries. The refresh function is private to that file; a chat transport needs it exported.
- **Cache tags:** products, shopProduct, singleProduct, cartProducts, categories, reviews, MyOrder, MyShopOrder, followedShop, checkFollowedShop, usershop, allShop, allUsers, coupons, transactions. There is none for the cart.
- **Reusable UI:** `ui/Product`, `ui/Shop`, `ui/PriceOdometer`, `ui/Review`, `ui/LoadError`, `form/ProductForm`, `form/ShopForm`, `form/CheckoutForm`, the order tables through `utils/orderRows`, and the recharts charts in the dashboards.
- **Filters:** `useProductFilters` / `productQuerySlice`, driven by `setFilterValues`.
- **Vendor and admin pages:** products, shop, orders, transactions; categories, coupons, users, shops. Vendor and admin analytics are computed in the browser from full lists; the vendor chart multiplies by today's price, not the price paid. `pages/admin/ManageProducts.tsx` exists but has no route.

### Eco AI today

`components/assistant/*` with `utils/assistantQuery.ts`. There is **no AI SDK and no language model**: a regular-expression parser turns the text into a product search. `useAssistantChat` has one seam for replacing it, `answer`. The open state and a question from the hero search are in `assistantSlice`; messages are component state.

`EcoAssistant` renders only on `/`, `/products…`, `/shops`, `/about` and `/contact`. On the cart, checkout and dashboards it unmounts and the conversation is lost. Later phases must change that.

## Deployment

- BE: one Vercel function, `src/server.ts` through `@vercel/node` and the legacy `builds` key in `vercel.json`. Files compile to CommonJS.
- Packages that are ESM-only cannot be loaded with `require()` there. Commit `e0b52f1` pinned `sanitize-html` for a Vercel error that fits this.
- Memory is per instance: rate limits are a speed bump, and nothing may rely on in-process state.
- Work stops when the response ends, and there is no queue or scheduler.
- FE: static files with a rewrite to `index.html`. The chat endpoint therefore lives in the BE and is called across origins; CORS is set from `CORS_ORIGINS` or `CLIENT_URL`.

## Problems found, not changed here

1. `GET /product?minPrice=1.50` also returns $1 products: Prisma cuts the fraction off for the `Int` column. `searchProducts` rounds first.
2. `npm audit` reports high-severity advisories that predate this work: `sanitize-html` (XSS bypasses, fixed in 2.18.2 and later) and `zod` below 4.6.6 (memory use on huge inputs). The new packages added none.
3. Blacklisted shops are public through `/shop`.
4. FE `tests/e2e/tmp-debug.spec.ts` looks like a leftover debugging file.
