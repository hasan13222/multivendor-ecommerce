import express from "express";
import { validateRequest } from "../../middleware/validateRequest";
import { newsletterValidations } from "./newsletter.validation";
import { newsletterController } from "./newsletter.controller";

const router = express.Router();

router.post(
  "/",
  validateRequest(newsletterValidations.createNewsletterValidationSchema),
  newsletterController.createNewsletter
);

export const newsletterRoutes = router;
