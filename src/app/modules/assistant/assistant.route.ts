import express from "express";
import { assistantLimiter } from "../../middleware/rateLimit";
import { validateRequest } from "../../middleware/validateRequest";
import { assistantController } from "./assistant.controller";
import { logAssistantRequest } from "./assistant.log";
import { assistantValidations } from "./assistant.validation";

const router = express.Router();

// Public, and it ignores any token: the tools it runs here are all public reads.
router.post(
  "/chat",
  logAssistantRequest,
  assistantLimiter,
  validateRequest(assistantValidations.chatValidationSchema),
  assistantController.chat
);

export const assistantRoutes = router;
