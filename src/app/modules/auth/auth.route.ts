import express from "express";
import { authController } from "./auth.controller";
import { validateRequest } from "../../middleware/validateRequest";
import { authValidations } from "./auth.validation";
import { verifyToken } from "../../middleware/verifyToken";
import { verifyResetToken } from "../../middleware/verifyResetToken";
import { authLimiter } from "../../middleware/rateLimit";

const router = express.Router();

router.get("/", verifyToken("Admin"), authController.getAllUser);
router.post(
  "/register",
  authLimiter,
  validateRequest(authValidations.registerUserValidationSchema),
  authController.registerUser
);
router.post(
  "/login",
  authLimiter,
  validateRequest(authValidations.loginValidationSchema),
  authController.loginUser
);
router.post(
  "/change-password",
  verifyToken(),
  validateRequest(authValidations.changePasswordValidationSchema),
  authController.changePassword
);
router.post("/refresh-token", authLimiter, authController.refreshToken);
router.post(
  "/change-account-status/:id",
  verifyToken("Admin"),
  validateRequest(authValidations.changeStatusValidationSchema),
  authController.changeStatus
);
router.post(
  "/delete-account/:id",
  verifyToken("Admin"),
  authController.deleteUser
);
router.post('/forget-password', authLimiter, validateRequest(authValidations.forgetPasswordValidationSchema), authController.forgetPassword)
router.post('/reset-password', authLimiter, verifyResetToken(), validateRequest(authValidations.resetPasswordValidationSchema), authController.resetPassword)

export const authRoutes = router;
