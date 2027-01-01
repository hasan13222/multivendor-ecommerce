import express from "express";
import { optionalAuth } from "../../middleware/optionalAuth";
import { aiLimiter } from "../../middleware/rateLimit";
import { validateRequest } from "../../middleware/validateRequest";
import { aiController } from "./ai.controller";
import { aiValidations } from "./ai.validation";

const router = express.Router();

router.post(
  "/chat",
  optionalAuth,
  aiLimiter,
  validateRequest(aiValidations.chatValidationSchema),
  aiController.chat
);

export const aiRoutes = router;
