import express from "express";
import { validateRequest } from "../../middleware/validateRequest";
import { formLimiter } from "../../middleware/rateLimit";
import { newsletterValidations } from "./newsletter.validation";
import { newsletterController } from "./newsletter.controller";

const router = express.Router();

router.post(
  "/",
  formLimiter,
  validateRequest(newsletterValidations.createNewsletterValidationSchema),
  newsletterController.createNewsletter
);

export const newsletterRoutes = router;
