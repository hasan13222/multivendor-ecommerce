import express from "express";
import { verifyToken } from "../../middleware/verifyToken";
import { validateRequest } from "../../middleware/validateRequest";
import { couponValidations } from "./coupon.validation";
import { couponController } from "./coupon.controller";

const router = express.Router();

router.post(
  "/",
  verifyToken("Admin"),
  validateRequest(couponValidations.createCouponValidationSchema),
  couponController.createCoupon
);
router.patch(
  "/:id",
  verifyToken("Admin"),
  validateRequest(couponValidations.updateCouponValidationSchema),
  couponController.updateCoupon
);
router.delete("/:id", verifyToken("Admin"), couponController.deleteCoupon);
router.get("/", couponController.getCoupon);
// Listing every code would give all discounts away, so only admins may do it.
router.get("/all", verifyToken("Admin"), couponController.getAllCoupon);

export const couponRoutes = router;
