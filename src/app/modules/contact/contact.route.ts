import express from "express";
import { validateRequest } from "../../middleware/validateRequest";
import { contactValidations } from "./contact.validation";
import { contactController } from "./contact.controller";

const router = express.Router();

router.post(
  "/",
  validateRequest(contactValidations.createContactValidationSchema),
  contactController.createContact
);

export const contactRoutes = router;
