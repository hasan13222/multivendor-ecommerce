import express from "express";
import { verifyToken } from "../../middleware/verifyToken";
import { validateRequest } from "../../middleware/validateRequest";
import { orderValidations } from "./order.validation";
import { orderController } from "./order.controller";

const router = express.Router();

router.post(
  "/",
  verifyToken(),
  validateRequest(orderValidations.createOrderValidationSchema),
  orderController.createOrder
);
router.post("/payment", verifyToken(), orderController.orderPayment);
router.get("/my-order", verifyToken(), orderController.getMyOrder);
router.get("/my-shop-order", verifyToken(), orderController.getMyShopOrder);
router.patch(
  "/:id",
  verifyToken("Vendor", "Customer"),
  validateRequest(orderValidations.changeOrderStatusValidationSchema),
  orderController.changeOrderStatus
);

export const orderRoutes = router;
