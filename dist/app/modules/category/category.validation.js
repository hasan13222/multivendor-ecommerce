"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.categoryValidations = void 0;
const zod_1 = require("zod");
const imageSchema = zod_1.z.string().trim().url("Image must be a valid URL");
const createCategoryValidationSchema = zod_1.z.object({
    body: zod_1.z.object({
        name: zod_1.z.string().trim().min(1, "Name is required"),
        image: imageSchema.optional(),
    }),
});
// Every field is optional on update; image: null removes the current image.
const updateCategoryValidationSchema = zod_1.z.object({
    body: zod_1.z.object({
        name: zod_1.z.string().trim().min(1, "Name is required").optional(),
        image: imageSchema.nullable().optional(),
    }),
});
exports.categoryValidations = {
    createCategoryValidationSchema,
    updateCategoryValidationSchema,
};
