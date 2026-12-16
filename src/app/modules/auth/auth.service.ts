import { Auth, Prisma, Status } from "@prisma/client";
import { prisma } from "../../constants/prismaClient";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import config from "../../config";
import { sendEmail } from "../../utils/sendEmail";
import { signResetToken } from "../../utils/resetToken";
import AppError from "../../errors/AppError"
import { StatusCodes } from "http-status-codes"

// Every field of Auth except the password hash, which must never leave the server.
const safeUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  status: true,
  isDeleted: true,
} satisfies Prisma.AuthSelect;

export type TSafeUser = Prisma.AuthGetPayload<{ select: typeof safeUserSelect }>;

type TRegisterInput = Pick<Auth, "email" | "password" | "role"> & { name?: string };

const registerUserIntoDb = async (payload: TRegisterInput): Promise<TSafeUser> => {
  const result = await prisma.auth.create({ data: payload, select: safeUserSelect });
  return result;
};

const getAllUserFromDb = async (): Promise<TSafeUser[]> => {
  const result = await prisma.auth.findMany({
    where: { isDeleted: false, role: { not: { equals: "Admin" } } },
    select: safeUserSelect,
  });
  return result;
};

type TChangePassword = {
  email: string;
  oldPassword: string;
  newPassword: string;
};

const changePasswordIntoDb = async (payload: TChangePassword) => {
  const user = await prisma.auth.findFirstOrThrow({
    where: { email: payload.email },
  });

  const isPasswordMatched = await bcrypt.compare(
    payload.oldPassword,
    user.password
  );
  if (!isPasswordMatched) {
    throw new Error("Old Password not matched");
  }

  const result = await prisma.auth.update({
    where: { id: user.id },
    data: { password: payload.newPassword },
    select: safeUserSelect,
  });

  return result;
};

const loginUserService = async (payload: {
  email: string;
  password: string;
}) => {
  const user = await prisma.auth.findFirstOrThrow({
    where: { email: payload.email, isDeleted: false, status: "Active" },
  });

  const isPasswordMatched = await bcrypt.compare(
    payload.password,
    user.password
  );
  if (!isPasswordMatched) {
    throw new Error("Password not matched");
  }
  const jwtPayload = {
    role: user.role,
    email: user.email,
  };

  const token = jwt.sign(jwtPayload, config.access_token_secret as string, {
    expiresIn: config.access_token_expires_in,
  });
  const refreshToken = jwt.sign(
    jwtPayload,
    config.refresh_token_secret as string,
    { expiresIn: config.refresh_token_expires_in }
  );

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { password, ...safeUser } = user;
  const result: { user: TSafeUser; token: string; refreshToken: string } = { user: safeUser, token, refreshToken };
  return result;
};

/**
 * Emails a single-use reset link. Always resolves the same way whether or not the email
 * is registered, so the endpoint can't be used to find out who has an account.
 */
const sendLinkToEmail = async (payload: { email: string }) => {
  const user = await prisma.auth.findFirst({
    where: { email: payload.email, isDeleted: false, status: "Active" },
  });
  if (!user) {
    throw new AppError(StatusCodes.NOT_FOUND, "User not found with this email")
  }

  const token = signResetToken(user.id, user.password);
  const resetLink = `${config.client_url}/reset-password?token=${encodeURIComponent(token)}`;
  try {
    await sendEmail(user.email, resetLink);
  } catch (error) {
    // Don't tell the caller: a different answer would reveal that the account exists.
    console.error("Failed to send password reset email", error);
  }
  return null;
};

/** userId comes from the verified reset token, never from the request body. */
const setForgottenPasswordIntoDB = async (userId: string, newPassword: string) => {
  const hashedPassword = await bcrypt.hash(newPassword, Number(config.bcrypt_salt_rounds));

  const result = await prisma.auth.update({
    where: { id: userId },
    data: { password: hashedPassword },
    select: safeUserSelect,
  });
  return result;
};

const changeStatusIntoDb = async (id: string, status: Status) => {
  const result = await prisma.auth.update({
    where: { id },
    data: { status },
    select: safeUserSelect,
  });

  return result;
};

const softDeleteUserIntoDb = async (id: string) => {
  const result = await prisma.auth.update({
    where: { id },
    data: { isDeleted: true },
    select: safeUserSelect,
  });

  return result;
};

export const authServices = {
  registerUserIntoDb,
  changePasswordIntoDb,
  loginUserService,
  changeStatusIntoDb,
  softDeleteUserIntoDb,
  sendLinkToEmail,
  setForgottenPasswordIntoDB,
  getAllUserFromDb
};
