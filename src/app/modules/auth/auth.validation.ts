import { Role, Status } from "@prisma/client";
import { z } from "zod";

const filteredRoles = Object.values(Role).filter(role => role !== 'Admin');
const RoleEnum = z.enum(filteredRoles as [string, ...string[]]);

const passwordSchema = z.string().min(6, "Password must be at least 6 characters").max(128);

const registerUserValidationSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1).max(100).optional(),
    email: z.string().trim().email(),
    password: passwordSchema,
    role: RoleEnum,
  }),
});

const changePasswordValidationSchema = z.object({
  body: z.object({
    oldPassword: z.string(),
    newPassword: passwordSchema,
  }),
});

const loginValidationSchema = z.object({
  body: z.object({
    email: z.string().email(),
    password: z.string(),
  }),
});

const changeStatusValidationSchema = z.object({
  body: z.object({
    status: z.enum(Object.values(Status) as [string, ...string[]]),
  }),
});


const forgetPasswordValidationSchema = z.object({
  body: z.object({
    email: z.string().trim().email(),
  }),
});

const resetPasswordValidationSchema = z.object({
  body: z.object({
    newPassword: passwordSchema,
  }),
});

export const authValidations = {
  registerUserValidationSchema,
  changePasswordValidationSchema,
  loginValidationSchema,
  changeStatusValidationSchema,
  forgetPasswordValidationSchema,
  resetPasswordValidationSchema
};
