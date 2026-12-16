import express from "express";
import { verifyToken } from "../../middleware/verifyToken";
import { validateRequest } from "../../middleware/validateRequest";
import { orderValidations } from "./order.validation";
import { orderController } from "./order.controller";

const router = express.Router();

// POST /order/webhook is mounted in app.ts, before express.json(), because Stripe's
// signature check needs the raw body.

router.post(
  "/quote",
  verifyToken(),
  validateRequest(orderValidations.quoteValidationSchema),
  orderController.getQuote
);
router.post(
  "/checkout",
  verifyToken(),
  validateRequest(orderValidations.checkoutValidationSchema),
  orderController.checkout
);
router.post(
  "/confirm-payment",
  verifyToken(),
  validateRequest(orderValidations.confirmPaymentValidationSchema),
  orderController.confirmPayment
);
router.get("/my-order", verifyToken(), orderController.getMyOrder);
router.get("/my-shop-order", verifyToken(), orderController.getMyShopOrder);
router.patch(
  "/:id",
  verifyToken("Vendor", "Customer"),
  validateRequest(orderValidations.changeOrderStatusValidationSchema),
  orderController.changeOrderStatus
);

export const orderRoutes = router;
