import { z } from "zod";

const imageSchema = z.string().trim().url("Image must be a valid URL");

const createCategoryValidationSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1, "Name is required"),
    image: imageSchema.optional(),
  }),
});

// Every field is optional on update; image: null removes the current image.
const updateCategoryValidationSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1, "Name is required").optional(),
    image: imageSchema.nullable().optional(),
  }),
});

export const categoryValidations = {
  createCategoryValidationSchema,
  updateCategoryValidationSchema,
};
