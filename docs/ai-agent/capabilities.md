# Capability matrix

One row per tool in plan section 4. "Approval" is **auto** (runs when asked) or **confirm** (a pending action the user approves in the UI, never the model). Update the Status column each phase.

| Tool | UI action today | Backend | Who | UI component | Approval | Phase | Status / gap |
|---|---|---|---|---|---|---|---|
| searchProducts | Search and filters | `getAllProductFromDB` | public | Product grid | auto | 0 | **Done** |
| getProductDetails | Product page | `getSingleProductFromDB` | public | ProductDetailsCard | auto | 1 | ready |
| compareProducts | none | `getCartProductFromDB` (by ids) | public | ProductComparison | auto | 1 | needs category and ratings in the query |
| searchShops | Shops page | `getAllShopFromDB` | public | Shop grid | auto | 1 | gap: no search or limit; must hide `Black` shops |
| getShopDetails | Shop page | `getSingleShopFromDB`, `getShopProductFromDB` | public | Shop card | auto | 1 | must hide `Black` shops |
| getCategories | Filter list | `getAllCategoryFromDB` | public | text | auto | 1 | ready |
| getCart | Cart page | `getMyCartFromDB` | Customer* | CartSummary | auto | 3 | gap: UI doesn't use the server cart |
| addToCart | Add to cart | `createCartIntoDB` | Customer* | CartSummary | auto | 3 | gap: stock, one-shop rule, idempotency |
| updateCartQuantity | + and − | `updateCartIntoDB` | Customer* | CartSummary | auto | 3 | gap: stock check |
| removeFromCart | Remove | `deleteCartIntoDB` | Customer* | CartSummary | auto | 3 | ready |
| applyCoupon | Checkout coupon field | `getQuoteFromDB(items, code)` | Customer* | CheckoutSummary | auto | 3 | no stored coupon: validate, then carry the code |
| prepareCheckout | Checkout page | `getQuoteFromDB` | Customer* | CheckoutSummary | auto | 4 | ready |
| placeOrder | Place Order | `checkoutIntoDB`, Stripe Elements | Customer* | approval card | confirm | 4 | gap: idempotency; the card is entered only in the existing form |
| getOrders, trackOrder | My orders | `getMyOrderFromDB` | Customer* | OrderTimeline | auto | 4 | gap: no single-order read or paging; three statuses only |
| cancelOrder | Cancel in order list | `changeOrderStatusIntoDb` | buyer | approval card | confirm | 4 | gap: atomic update; no refund or restock |
| getProfile | none | none | any user | text | auto | 4 | gap: needs a small read of the caller's account |
| updateProfile | Change password only | `changePasswordIntoDb` | any user | none | none | none | **unsupported.** Passwords never go through chat |
| manageAddresses | none | none | none | none | none | none | **unsupported**: no address model |
| getMyProducts | Manage shop | `getMyShopFromDB`, `getShopProductFromDB` | Vendor | product list | auto | 5 | ready |
| createProductDraft | Product form | `createProductIntoDB` | Vendor | ProductDraftPreview | auto | 5 | gap: no draft status |
| updateProduct, updateInventory, updatePrice | Product form | `updateProductIntoDB` | Vendor, owner | ProductDraftPreview | auto | 5 | gap: no version to detect conflicts |
| publishProduct | none | none | Vendor, owner | approval card | confirm | 5 | gap: no draft status |
| deleteProduct | Delete | `deleteProductIntoDB` | Vendor, owner | approval card | confirm | 5 | 409 if ever ordered: report it |
| previewBulkPriceUpdate | none | none | Vendor, owner | diff table | auto | 5 | gap: new service |
| applyBulkPriceUpdate | none | none | Vendor, owner | approval card | confirm | 5 | gap: new service. The model can only start it |
| getMyShop | My shop | `getMyShopFromDB` | Vendor | Shop card | auto | 5 | ready |
| updateShop | Shop form | `updateShopIntoDB` | Vendor, owner | preview | auto | 5 | ready |
| getShopOrders | Shop orders | `getMyShopOrderFromDB` | Vendor | order table | auto | 5 | gap: no paging |
| updateOrderStatus | Deliver, cancel | `changeOrderStatusIntoDb` | Vendor, owner | approval card | confirm | 5 | gap: atomic update |
| getSalesAnalytics | Vendor dashboard (in the browser) | `getMyShopTransactionFromDB` | Vendor | SalesChart | auto | 5 | gap: new server query; use `Order.price`, never today's price |
| getUsers, getVendors | Manage users | `getAllUserFromDb` | Admin | table | auto | 6 | gap: no search or paging |
| manageVendorStatus (users) | Block, delete | `changeStatusIntoDb`, `softDeleteUserIntoDb` | Admin | approval card | confirm | 6 | ready; admins can't be changed |
| manageVendorStatus (shops) | Blacklist shop | `changeShopStatusIntoDb` | Admin | approval card | confirm | 6 | ready |
| manageCategories | Categories page | `categoryServices` | Admin | approval card | confirm | 6 | ready; delete is 409 while in use |
| manageCoupons | Coupons page | `couponServices` | Admin | approval card | confirm | 6 | ready |
| moderateProducts | none (page has no route) | `updateProductIntoDB`, `deleteProductIntoDB` | Admin | approval card | confirm | 6 | ready |
| getTransactions | Admin dashboard | `getAllTransactionFromDB` | Admin | table | auto | 6 | gap: no paging |
| navigateToProduct, navigateToShop | Links | client only | public | none | auto | 2 | ids checked against earlier results |
| setProductFilters, highlightProduct | Filters | client only | public | none | auto | 2 | ready (`setFilterValues`) |
| openCart, navigateToCheckout | Links | client only | public, any user | none | auto | 3, 4 | the assistant is hidden on these pages today |
| openProductForm | Add product | client only | Vendor | ProductForm | auto | 5 | uses `productSlice` |

\* The existing cart and order routes accept any logged-in role, and the UI lets vendors and admins buy too. The tools are offered to every logged-in user to match.
