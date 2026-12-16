import express from "express";
import { validateRequest } from "../../middleware/validateRequest";
import { formLimiter } from "../../middleware/rateLimit";
import { contactValidations } from "./contact.validation";
import { contactController } from "./contact.controller";

const router = express.Router();

router.post(
  "/",
  formLimiter,
  validateRequest(contactValidations.createContactValidationSchema),
  contactController.createContact
);

export const contactRoutes = router;
