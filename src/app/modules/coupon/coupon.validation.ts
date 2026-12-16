import { CouponStatus } from "@prisma/client";
import { z } from "zod";

const couponFields = {
  name: z.string().trim().min(1).max(100),
  code: z.string().trim().min(1).max(50),
  discount: z.number().int().min(0),
  status: z.nativeEnum(CouponStatus),
};

const createCouponValidationSchema = z.object({
  body: z.object({ ...couponFields, status: couponFields.status.optional() }),
});

const updateCouponValidationSchema = z.object({
  body: z.object(couponFields).partial(),
});

export const couponValidations = {
  createCouponValidationSchema,
  updateCouponValidationSchema,
};
