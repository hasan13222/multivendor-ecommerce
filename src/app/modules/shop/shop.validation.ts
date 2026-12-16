import { z } from "zod";
import { ShopStatus } from "@prisma/client";

const shopFields = {
  name: z.string().trim().min(1).max(100),
  logo: z.string().url().optional(),
  description: z.string().max(2000).optional(),
};

const createShopValidationSchema = z.object({
  body: z.object(shopFields),
});

// status is not editable here: only an admin may change it, via change-shop-status.
const updateShopValidationSchema = z.object({
  body: z.object(shopFields).partial().strict(),
});

const changeShopStatusValidationSchema = z.object({
  body: z.object({ status: z.nativeEnum(ShopStatus) }).strict(),
});

export const shopValidations = {
  createShopValidationSchema,
  updateShopValidationSchema,
  changeShopStatusValidationSchema,
};
